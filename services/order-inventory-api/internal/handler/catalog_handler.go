package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/middleware"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
	"github.com/go-chi/chi/v5"
)

// CatalogHandler exposes warehouse, product, and stock adjustment HTTP endpoints.
type CatalogHandler struct {
	svc *service.CatalogService
}

// NewCatalogHandler constructs a CatalogHandler.
func NewCatalogHandler(svc *service.CatalogService) *CatalogHandler {
	return &CatalogHandler{svc: svc}
}

func (h *CatalogHandler) ListWarehouses(w http.ResponseWriter, r *http.Request) {
	page, limit := parsePagination(r)
	items, total, err := h.svc.ListWarehouses(r.Context(), page, limit)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to list warehouses", nil)
		return
	}
	httpx.Success(w, r, http.StatusOK, items, &model.Meta{Page: &page, Limit: &limit, Total: &total})
}

func (h *CatalogHandler) CreateWarehouse(w http.ResponseWriter, r *http.Request) {
	var req model.CreateWarehouseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}
	wh, err := h.svc.CreateWarehouse(r.Context(), req)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to create warehouse")
		return
	}
	httpx.Success(w, r, http.StatusCreated, wh, nil)
}

func (h *CatalogHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	page, limit := parsePagination(r)
	q := r.URL.Query()
	items, total, hit, err := h.svc.ListProducts(r.Context(), q.Get("search"), q.Get("category"), page, limit)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to list products", nil)
		return
	}
	if hit {
		w.Header().Set("X-Cache", "HIT")
	} else {
		w.Header().Set("X-Cache", "MISS")
	}
	httpx.Success(w, r, http.StatusOK, items, &model.Meta{Page: &page, Limit: &limit, Total: &total})
}

func (h *CatalogHandler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	var req model.CreateProductRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}
	p, err := h.svc.CreateProduct(r.Context(), req)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to create product")
		return
	}
	httpx.Success(w, r, http.StatusCreated, p, nil)
}

func (h *CatalogHandler) GetProduct(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	detail, hit, err := h.svc.GetProductDetail(r.Context(), id)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to load product")
		return
	}
	if hit {
		w.Header().Set("X-Cache", "HIT")
	} else {
		w.Header().Set("X-Cache", "MISS")
	}
	httpx.Success(w, r, http.StatusOK, detail, nil)
}

func (h *CatalogHandler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var req model.UpdateProductRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}
	p, err := h.svc.UpdateProduct(r.Context(), id, req)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to update product")
		return
	}
	httpx.Success(w, r, http.StatusOK, p, nil)
}

func (h *CatalogHandler) AdjustStock(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}
	var req model.AdjustStockRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}
	res, err := h.svc.AdjustStock(r.Context(), claims.UserID, req)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to adjust stock")
		return
	}
	httpx.Success(w, r, http.StatusOK, res, nil)
}

func parsePagination(r *http.Request) (int, int) {
	page := 1
	limit := 20
	if p, err := strconv.Atoi(r.URL.Query().Get("page")); err == nil && p > 0 {
		page = p
	}
	if l, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && l > 0 {
		limit = min(l, 100)
	}
	return page, limit
}

func handleCatalogErr(w http.ResponseWriter, r *http.Request, err error, fallbackMsg string) {
	var stockErr *repository.StockInsufficientError
	switch {
	case errors.As(err, &stockErr):
		httpx.Error(w, r, http.StatusConflict, model.ErrCodeInsufficientStock, stockErr.Error(), map[string]any{
			"warehouse_id": stockErr.WarehouseID,
			"product_id":   stockErr.ProductID,
			"available":    stockErr.Available,
			"requested":    stockErr.Requested,
		})
	case errors.Is(err, service.ErrValidation):
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, err.Error(), nil)
	case errors.Is(err, repository.ErrDuplicateCodeOrSKU):
		httpx.Error(w, r, http.StatusConflict, model.ErrCodeDuplicateConflict, err.Error(), nil)
	case errors.Is(err, repository.ErrNotFound):
		httpx.Error(w, r, http.StatusNotFound, model.ErrCodeNotFound, "Resource not found", nil)
	default:
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, fallbackMsg, nil)
	}
}
