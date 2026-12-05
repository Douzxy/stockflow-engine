package model

import "time"

// CreateOrderItemRequest represents a line item in POST /api/v1/orders.
type CreateOrderItemRequest struct {
	WarehouseID string `json:"warehouse_id"`
	ProductID   string `json:"product_id"`
	Quantity    int    `json:"quantity"`
}

// CreateOrderRequest defines POST /api/v1/orders input.
type CreateOrderRequest struct {
	Items []CreateOrderItemRequest `json:"items"`
}

// OrderItem represents a persisted order line item.
type OrderItem struct {
	ID          string `json:"id"`
	OrderID     string `json:"order_id"`
	WarehouseID string `json:"warehouse_id"`
	ProductID   string `json:"product_id"`
	Quantity    int    `json:"quantity"`
	UnitPrice   int64  `json:"unit_price"`
}

// Order represents a confirmed customer or merchant order.
type Order struct {
	ID             string      `json:"id"`
	OrderNumber    string      `json:"order_number"`
	UserID         string      `json:"user_id"`
	Status         string      `json:"status"`
	TotalAmount    int64       `json:"total_amount"`
	IdempotencyKey *string     `json:"idempotency_key,omitempty"`
	CreatedAt      time.Time   `json:"created_at"`
	Items          []OrderItem `json:"items,omitempty"`
}

// CreateTransferRequest defines POST /api/v1/transfers input.
type CreateTransferRequest struct {
	FromWarehouseID string `json:"from_warehouse_id"`
	ToWarehouseID   string `json:"to_warehouse_id"`
	ProductID       string `json:"product_id"`
	Quantity        int    `json:"quantity"`
	Note            string `json:"note"`
}

// StockTransfer represents an atomic inter-warehouse stock transfer.
type StockTransfer struct {
	ID              string    `json:"id"`
	FromWarehouseID string    `json:"from_warehouse_id"`
	ToWarehouseID   string    `json:"to_warehouse_id"`
	ProductID       string    `json:"product_id"`
	Quantity        int       `json:"quantity"`
	InitiatedBy     string    `json:"initiated_by"`
	Note            string    `json:"note,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}
