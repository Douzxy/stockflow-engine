package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/google/uuid"
)

// CatalogService handles catalog reads/writes, Redis cache management, and stock event publishing.
type CatalogService struct {
	repo      *repository.CatalogRepository
	cache     *redispkg.CatalogCache
	publisher *events.StreamPublisher
	logger    *slog.Logger
}

// NewCatalogService constructs a CatalogService.
func NewCatalogService(
	repo *repository.CatalogRepository,
	cache *redispkg.CatalogCache,
	publisher *events.StreamPublisher,
	logger *slog.Logger,
) *CatalogService {
	return &CatalogService{
		repo:      repo,
		cache:     cache,
		publisher: publisher,
		logger:    logger,
	}
}

func (s *CatalogService) ListWarehouses(ctx context.Context, page, limit int) ([]model.Warehouse, int64, error) {
	return s.repo.ListWarehouses(ctx, page, limit)
}

func (s *CatalogService) CreateWarehouse(ctx context.Context, req model.CreateWarehouseRequest) (model.Warehouse, error) {
	req.Code = strings.TrimSpace(strings.ToUpper(req.Code))
	req.Name = strings.TrimSpace(req.Name)
	req.City = strings.TrimSpace(req.City)
	if req.Code == "" || req.Name == "" || req.City == "" {
		return model.Warehouse{}, fmt.Errorf("%w: code, name, and city are required", ErrValidation)
	}
	return s.repo.CreateWarehouse(ctx, req)
}

type cachedProductList struct {
	Items []model.Product `json:"items"`
	Total int64           `json:"total"`
}

func (s *CatalogService) ListProducts(ctx context.Context, search, category string, page, limit int) ([]model.Product, int64, bool, error) {
	search = strings.TrimSpace(search)
	category = strings.TrimSpace(category)

	cacheKey := s.cache.ListKey(ctx, search, category, page, limit)
	if raw, hit := s.cache.Get(ctx, cacheKey); hit {
		var cached cachedProductList
		if err := json.Unmarshal(raw, &cached); err == nil {
			return cached.Items, cached.Total, true, nil
		}
	}

	items, total, err := s.repo.ListProducts(ctx, search, category, page, limit)
	if err != nil {
		return nil, 0, false, err
	}

	if encoded, err := json.Marshal(cachedProductList{Items: items, Total: total}); err == nil {
		s.cache.SetList(ctx, cacheKey, encoded)
	}
	return items, total, false, nil
}

func (s *CatalogService) CreateProduct(ctx context.Context, req model.CreateProductRequest) (model.Product, error) {
	req.SKU = strings.TrimSpace(strings.ToUpper(req.SKU))
	req.Name = strings.TrimSpace(req.Name)
	req.Category = strings.TrimSpace(req.Category)
	if req.SKU == "" || req.Name == "" || req.Category == "" || req.UnitPrice < 0 {
		return model.Product{}, fmt.Errorf("%w: valid sku, name, category, and non-negative unit_price are required", ErrValidation)
	}

	p, err := s.repo.CreateProduct(ctx, req)
	if err != nil {
		return model.Product{}, err
	}
	s.cache.InvalidateCatalog(ctx, p.ID)
	return p, nil
}

func (s *CatalogService) GetProductDetail(ctx context.Context, productID string) (model.ProductDetail, bool, error) {
	if _, err := uuid.Parse(productID); err != nil {
		return model.ProductDetail{}, false, fmt.Errorf("%w: invalid product id", ErrValidation)
	}

	if raw, hit := s.cache.Get(ctx, s.cache.DetailKey(productID)); hit {
		var cached model.ProductDetail
		if err := json.Unmarshal(raw, &cached); err == nil {
			return cached, true, nil
		}
	}

	detail, err := s.repo.GetProductDetail(ctx, productID)
	if err != nil {
		return model.ProductDetail{}, false, err
	}
	if encoded, err := json.Marshal(detail); err == nil {
		s.cache.SetDetail(ctx, productID, encoded)
	}
	return detail, false, nil
}

func (s *CatalogService) UpdateProduct(ctx context.Context, productID string, req model.UpdateProductRequest) (model.Product, error) {
	if _, err := uuid.Parse(productID); err != nil {
		return model.Product{}, fmt.Errorf("%w: invalid product id", ErrValidation)
	}
	if req.Name == nil && req.Category == nil && req.UnitPrice == nil && req.IsActive == nil {
		return model.Product{}, fmt.Errorf("%w: at least one updatable field is required", ErrValidation)
	}
	if req.Name != nil && strings.TrimSpace(*req.Name) == "" {
		return model.Product{}, fmt.Errorf("%w: name cannot be empty", ErrValidation)
	}
	if req.Category != nil && strings.TrimSpace(*req.Category) == "" {
		return model.Product{}, fmt.Errorf("%w: category cannot be empty", ErrValidation)
	}
	if req.UnitPrice != nil && *req.UnitPrice < 0 {
		return model.Product{}, fmt.Errorf("%w: unit_price must be non-negative", ErrValidation)
	}

	p, err := s.repo.UpdateProduct(ctx, productID, req)
	if err != nil {
		return model.Product{}, err
	}
	s.cache.InvalidateCatalog(ctx, productID)
	return p, nil
}

func (s *CatalogService) AdjustStock(ctx context.Context, actorID string, req model.AdjustStockRequest) (model.AdjustStockResult, error) {
	if _, err := uuid.Parse(req.WarehouseID); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("%w: invalid warehouse_id", ErrValidation)
	}
	if _, err := uuid.Parse(req.ProductID); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("%w: invalid product_id", ErrValidation)
	}
	if req.Delta == 0 {
		return model.AdjustStockResult{}, fmt.Errorf("%w: delta must be non-zero", ErrValidation)
	}
	if req.MinThreshold != nil && *req.MinThreshold < 0 {
		return model.AdjustStockResult{}, fmt.Errorf("%w: min_threshold must be non-negative", ErrValidation)
	}
	req.Note = strings.TrimSpace(req.Note)

	res, err := s.repo.AdjustStock(ctx, actorID, req)
	if err != nil {
		return model.AdjustStockResult{}, err
	}

	s.cache.InvalidateCatalog(ctx, req.ProductID)

	evt := events.StockEvent{
		EventID:     uuid.NewString(),
		EventType:   "stock.mutated",
		OccurredAt:  time.Now().UTC().Format(time.RFC3339),
		ReferenceID: res.MutationID,
		Items: []events.StockEventItem{
			{
				WarehouseID:  res.WarehouseID,
				ProductID:    res.ProductID,
				Delta:        req.Delta,
				BalanceAfter: res.Quantity,
				MinThreshold: res.MinThreshold,
			},
		},
	}
	if err := s.publisher.Publish(ctx, evt); err != nil && s.logger != nil {
		s.logger.Error("publish_stock_mutated_failed", "event_id", evt.EventID, "error", err.Error())
	}

	return res, nil
}
