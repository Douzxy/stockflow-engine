package model

import "time"

// Warehouse represents a physical fulfillment hub.
type Warehouse struct {
	ID        string    `json:"id"`
	Code      string    `json:"code"`
	Name      string    `json:"name"`
	City      string    `json:"city"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
}

// CreateWarehouseRequest defines POST /api/v1/warehouses input.
type CreateWarehouseRequest struct {
	Code string `json:"code"`
	Name string `json:"name"`
	City string `json:"city"`
}

// Product represents an inventory SKU.
type Product struct {
	ID        string    `json:"id"`
	SKU       string    `json:"sku"`
	Name      string    `json:"name"`
	Category  string    `json:"category"`
	UnitPrice int64     `json:"unit_price"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// WarehouseStockItem represents per-warehouse quantity for a product detail response.
type WarehouseStockItem struct {
	WarehouseID   string    `json:"warehouse_id"`
	WarehouseCode string    `json:"warehouse_code"`
	WarehouseName string    `json:"warehouse_name"`
	Quantity      int       `json:"quantity"`
	MinThreshold  int       `json:"min_threshold"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// ProductDetail combines a Product with its stock breakdown across warehouses.
type ProductDetail struct {
	Product
	Stocks []WarehouseStockItem `json:"stocks"`
}

// CreateProductRequest defines POST /api/v1/products input.
type CreateProductRequest struct {
	SKU       string `json:"sku"`
	Name      string `json:"name"`
	Category  string `json:"category"`
	UnitPrice int64  `json:"unit_price"`
}

// UpdateProductRequest defines PATCH /api/v1/products/{id} input.
type UpdateProductRequest struct {
	Name      *string `json:"name"`
	Category  *string `json:"category"`
	UnitPrice *int64  `json:"unit_price"`
	IsActive  *bool   `json:"is_active"`
}

// AdjustStockRequest defines POST /api/v1/stocks/adjust input.
type AdjustStockRequest struct {
	WarehouseID  string `json:"warehouse_id"`
	ProductID    string `json:"product_id"`
	Delta        int    `json:"delta"`
	MinThreshold *int   `json:"min_threshold"`
	Note         string `json:"note"`
}

// AdjustStockResult returns the updated stock balance and audit mutation ID.
type AdjustStockResult struct {
	WarehouseID  string    `json:"warehouse_id"`
	ProductID    string    `json:"product_id"`
	Quantity     int       `json:"quantity"`
	MinThreshold int       `json:"min_threshold"`
	MutationID   string    `json:"mutation_id"`
	UpdatedAt    time.Time `json:"updated_at"`
}
