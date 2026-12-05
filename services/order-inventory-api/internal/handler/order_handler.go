package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/middleware"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
	"github.com/go-chi/chi/v5"
)

// OrderHandler exposes checkout orders and inter-warehouse transfer HTTP endpoints.
type OrderHandler struct {
	svc       *service.OrderService
	idemStore *redispkg.IdempotencyStore
}

// NewOrderHandler constructs an OrderHandler.
func NewOrderHandler(svc *service.OrderService, idemStore *redispkg.IdempotencyStore) *OrderHandler {
	return &OrderHandler{svc: svc, idemStore: idemStore}
}

func (h *OrderHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}

	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idemKey == "" {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeMissingIdempotencyKey, "Idempotency-Key header is required", nil)
		return
	}

	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Failed to read request body", nil)
		return
	}

	var req model.CreateOrderRequest
	if err := json.Unmarshal(rawBody, &req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}

	reqHash := redispkg.HashBody(rawBody)
	if h.idemStore != nil {
		cachedStatus, cachedBody, replayed, err := h.idemStore.Begin(r.Context(), claims.UserID, idemKey, reqHash)
		if err != nil {
			switch {
			case errors.Is(err, redispkg.ErrIdempotencyInFlight):
				httpx.Error(w, r, http.StatusConflict, model.ErrCodeIdempotencyInFlight, err.Error(), nil)
			case errors.Is(err, redispkg.ErrIdempotencyConflict):
				httpx.Error(w, r, http.StatusUnprocessableEntity, model.ErrCodeIdempotencyConflict, err.Error(), nil)
			default:
				httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Idempotency check failed", nil)
			}
			return
		}
		if replayed {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("X-Idempotency-Replayed", "true")
			w.WriteHeader(cachedStatus)
			_, _ = w.Write(cachedBody)
			return
		}
	}

	order, err := h.svc.CreateOrder(r.Context(), claims.UserID, idemKey, req)
	if err != nil {
		if h.idemStore != nil {
			h.idemStore.Release(r.Context(), claims.UserID, idemKey)
		}
		handleCatalogErr(w, r, err, "Failed to create order")
		return
	}

	envelope := model.SuccessEnvelope{
		Data: order,
		Meta: &model.Meta{RequestID: httpx.RequestID(r.Context())},
	}
	payloadBytes, err := json.Marshal(envelope)
	if err != nil {
		if h.idemStore != nil {
			h.idemStore.Release(r.Context(), claims.UserID, idemKey)
		}
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to serialize order response", nil)
		return
	}

	if h.idemStore != nil {
		h.idemStore.Complete(r.Context(), claims.UserID, idemKey, reqHash, http.StatusCreated, payloadBytes)
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusCreated)
	_, _ = w.Write(payloadBytes)
}

func (h *OrderHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}
	page, limit := parsePagination(r)
	isAdmin := claims.Role == model.RoleAdmin
	orders, total, err := h.svc.ListOrders(r.Context(), claims.UserID, isAdmin, page, limit)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to list orders", nil)
		return
	}
	httpx.Success(w, r, http.StatusOK, orders, &model.Meta{Page: &page, Limit: &limit, Total: &total})
}

func (h *OrderHandler) GetOrder(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}
	id := chi.URLParam(r, "id")
	order, err := h.svc.GetOrder(r.Context(), id)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to load order")
		return
	}
	if claims.Role != model.RoleAdmin && order.UserID != claims.UserID {
		httpx.Error(w, r, http.StatusForbidden, model.ErrCodeForbidden, "You do not have access to this order", nil)
		return
	}
	httpx.Success(w, r, http.StatusOK, order, nil)
}

func (h *OrderHandler) CreateTransfer(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}
	var req model.CreateTransferRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}
	tr, err := h.svc.TransferStock(r.Context(), claims.UserID, req)
	if err != nil {
		handleCatalogErr(w, r, err, "Failed to transfer stock")
		return
	}
	httpx.Success(w, r, http.StatusCreated, tr, nil)
}
