package service

import (
	"context"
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

// OrderService orchestrates multi-warehouse order checkout and inter-warehouse transfers.
type OrderService struct {
	repo      *repository.OrderRepository
	cache     *redispkg.CatalogCache
	publisher *events.StreamPublisher
	logger    *slog.Logger
}

// NewOrderService constructs an OrderService.
func NewOrderService(
	repo *repository.OrderRepository,
	cache *redispkg.CatalogCache,
	publisher *events.StreamPublisher,
	logger *slog.Logger,
) *OrderService {
	return &OrderService{
		repo:      repo,
		cache:     cache,
		publisher: publisher,
		logger:    logger,
	}
}

// CreateOrder validates items, merges duplicate (warehouse_id, product_id) pairs, executes
// the locked ACID transaction, invalidates catalog cache, and emits order.created.
func (s *OrderService) CreateOrder(ctx context.Context, userID, idemKey string, req model.CreateOrderRequest) (model.Order, error) {
	if len(req.Items) == 0 {
		return model.Order{}, fmt.Errorf("%w: items must contain at least one entry", ErrValidation)
	}

	merged := make(map[string]model.CreateOrderItemRequest, len(req.Items))
	orderKeys := make([]string, 0, len(req.Items))
	prodIDSet := make(map[string]struct{}, len(req.Items))

	for _, it := range req.Items {
		if _, err := uuid.Parse(it.WarehouseID); err != nil {
			return model.Order{}, fmt.Errorf("%w: invalid warehouse_id", ErrValidation)
		}
		if _, err := uuid.Parse(it.ProductID); err != nil {
			return model.Order{}, fmt.Errorf("%w: invalid product_id", ErrValidation)
		}
		if it.Quantity <= 0 {
			return model.Order{}, fmt.Errorf("%w: quantity must be positive", ErrValidation)
		}

		k := it.WarehouseID + "|" + it.ProductID
		if existing, exists := merged[k]; exists {
			existing.Quantity += it.Quantity
			merged[k] = existing
		} else {
			merged[k] = it
			orderKeys = append(orderKeys, k)
		}
		prodIDSet[it.ProductID] = struct{}{}
	}

	normalizedItems := make([]model.CreateOrderItemRequest, 0, len(orderKeys))
	for _, k := range orderKeys {
		normalizedItems = append(normalizedItems, merged[k])
	}

	order, evtItems, err := s.repo.CreateOrder(ctx, userID, idemKey, normalizedItems)
	if err != nil {
		return model.Order{}, err
	}

	prodIDs := make([]string, 0, len(prodIDSet))
	for pid := range prodIDSet {
		prodIDs = append(prodIDs, pid)
	}
	s.cache.InvalidateCatalog(ctx, prodIDs...)

	evt := events.StockEvent{
		EventID:     uuid.NewString(),
		EventType:   "order.created",
		OccurredAt:  time.Now().UTC().Format(time.RFC3339),
		ReferenceID: order.ID,
		OrderNumber: order.OrderNumber,
		TotalAmount: order.TotalAmount,
		Items:       evtItems,
	}
	if err := s.publisher.Publish(ctx, evt); err != nil && s.logger != nil {
		s.logger.Error("publish_order_created_failed", "event_id", evt.EventID, "order_id", order.ID, "error", err.Error())
	}

	return order, nil
}

func (s *OrderService) ListOrders(ctx context.Context, userID string, isAdmin bool, page, limit int) ([]model.Order, int64, error) {
	return s.repo.ListOrders(ctx, userID, isAdmin, page, limit)
}

func (s *OrderService) GetOrder(ctx context.Context, orderID string) (model.Order, error) {
	if _, err := uuid.Parse(orderID); err != nil {
		return model.Order{}, fmt.Errorf("%w: invalid order id", ErrValidation)
	}
	return s.repo.GetOrder(ctx, orderID)
}

// TransferStock validates and executes an atomic inter-warehouse stock transfer.
func (s *OrderService) TransferStock(ctx context.Context, actorID string, req model.CreateTransferRequest) (model.StockTransfer, error) {
	if _, err := uuid.Parse(req.FromWarehouseID); err != nil {
		return model.StockTransfer{}, fmt.Errorf("%w: invalid from_warehouse_id", ErrValidation)
	}
	if _, err := uuid.Parse(req.ToWarehouseID); err != nil {
		return model.StockTransfer{}, fmt.Errorf("%w: invalid to_warehouse_id", ErrValidation)
	}
	if req.FromWarehouseID == req.ToWarehouseID {
		return model.StockTransfer{}, fmt.Errorf("%w: from_warehouse_id and to_warehouse_id must differ", ErrValidation)
	}
	if _, err := uuid.Parse(req.ProductID); err != nil {
		return model.StockTransfer{}, fmt.Errorf("%w: invalid product_id", ErrValidation)
	}
	if req.Quantity <= 0 {
		return model.StockTransfer{}, fmt.Errorf("%w: quantity must be positive", ErrValidation)
	}
	req.Note = strings.TrimSpace(req.Note)

	tr, evtItems, err := s.repo.TransferStock(ctx, actorID, req)
	if err != nil {
		return model.StockTransfer{}, err
	}

	s.cache.InvalidateCatalog(ctx, req.ProductID)

	evt := events.StockEvent{
		EventID:     uuid.NewString(),
		EventType:   "stock.transferred",
		OccurredAt:  time.Now().UTC().Format(time.RFC3339),
		ReferenceID: tr.ID,
		Items:       evtItems,
	}
	if err := s.publisher.Publish(ctx, evt); err != nil && s.logger != nil {
		s.logger.Error("publish_stock_transferred_failed", "event_id", evt.EventID, "transfer_id", tr.ID, "error", err.Error())
	}

	return tr, nil
}
