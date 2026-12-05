package handler_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIntegration_CatalogCacheStockAdjustAndStream(t *testing.T) {
	pool, redisClient, authSvc, router := setupTestEnv(t, 120)
	srv := httptest.NewServer(router)
	defer srv.Close()

	adminToken, err := authSvc.SignToken(model.User{
		ID:    "10000000-0000-0000-0000-000000000001",
		Email: "admin@stockflow.dev",
		Role:  model.RoleAdmin,
	})
	require.NoError(t, err)

	staffToken, err := authSvc.SignToken(model.User{
		ID:    "10000000-0000-0000-0000-000000000002",
		Email: "staff@stockflow.dev",
		Role:  model.RoleStaff,
	})
	require.NoError(t, err)

	whCode := "WH-T-" + uuid.NewString()[:6]
	sku := "SKU-T-" + uuid.NewString()[:6]

	var whID, prodID string
	t.Cleanup(func() {
		ctx := context.Background()
		if whID != "" && prodID != "" {
			_, _ = pool.Exec(ctx, "DELETE FROM stock_mutations WHERE warehouse_id = $1 AND product_id = $2", whID, prodID)
			_, _ = pool.Exec(ctx, "DELETE FROM low_stock_alerts WHERE warehouse_id = $1 AND product_id = $2", whID, prodID)
			_, _ = pool.Exec(ctx, "DELETE FROM warehouse_stocks WHERE warehouse_id = $1 AND product_id = $2", whID, prodID)
		}
		if prodID != "" {
			_, _ = pool.Exec(ctx, "DELETE FROM products WHERE id = $1", prodID)
		}
		if whID != "" {
			_, _ = pool.Exec(ctx, "DELETE FROM warehouses WHERE id = $1", whID)
		}
	})

	// 1. Staff cannot create warehouse or product (403 FORBIDDEN)
	status, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/warehouses", staffToken, model.CreateWarehouseRequest{
		Code: whCode, Name: "Denied Hub", City: "Depok",
	})
	assert.Equal(t, http.StatusForbidden, status)

	// 2. Admin creates warehouse & product
	status, _, whBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/warehouses", adminToken, model.CreateWarehouseRequest{
		Code: whCode, Name: "Test Hub", City: "Tangerang",
	})
	require.Equal(t, http.StatusCreated, status, string(whBody))
	var whEnv struct {
		Data model.Warehouse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(whBody, &whEnv))
	whID = whEnv.Data.ID

	// Duplicate warehouse code -> 409 DUPLICATE_CONFLICT
	status, _, _ = doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/warehouses", adminToken, model.CreateWarehouseRequest{
		Code: whCode, Name: "Dup Hub", City: "Tangerang",
	})
	assert.Equal(t, http.StatusConflict, status)

	status, _, prodBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/products", adminToken, model.CreateProductRequest{
		SKU: sku, Name: "Test Sensor", Category: "Hardware", UnitPrice: 250000,
	})
	require.Equal(t, http.StatusCreated, status, string(prodBody))
	var prodEnv struct {
		Data model.Product `json:"data"`
	}
	require.NoError(t, json.Unmarshal(prodBody, &prodEnv))
	prodID = prodEnv.Data.ID

	// 3. Redis Cache verification on GET /products/{id} and GET /products?search=...
	listPath := fmt.Sprintf("/api/v1/products?search=%s", sku)
	status, hdr, _ := doJSONRequest(t, srv.URL, http.MethodGet, listPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "MISS", hdr.Get("X-Cache"))

	status, hdr, _ = doJSONRequest(t, srv.URL, http.MethodGet, listPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "HIT", hdr.Get("X-Cache"))

	detailPath := "/api/v1/products/" + prodID
	status, hdr, _ = doJSONRequest(t, srv.URL, http.MethodGet, detailPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "MISS", hdr.Get("X-Cache"))

	status, hdr, _ = doJSONRequest(t, srv.URL, http.MethodGet, detailPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "HIT", hdr.Get("X-Cache"))

	// PATCH invalidates cache
	newPrice := int64(300000)
	status, _, _ = doJSONRequest(t, srv.URL, http.MethodPatch, detailPath, adminToken, model.UpdateProductRequest{
		UnitPrice: &newPrice,
	})
	require.Equal(t, http.StatusOK, status)

	status, hdr, updatedBody := doJSONRequest(t, srv.URL, http.MethodGet, detailPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "MISS", hdr.Get("X-Cache"))
	assert.Contains(t, string(updatedBody), "300000")

	status, hdr, _ = doJSONRequest(t, srv.URL, http.MethodGet, listPath, staffToken, nil)
	require.Equal(t, http.StatusOK, status)
	assert.Equal(t, "MISS", hdr.Get("X-Cache"))

	// 4. Stock adjustment (+10 then -4) + negative guard + Stream event verification
	beforeLen, err := redisClient.XLen(context.Background(), events.StockStreamKey).Result()
	require.NoError(t, err)

	thresh := 5
	status, _, adjBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
		WarehouseID:  whID,
		ProductID:    prodID,
		Delta:        10,
		MinThreshold: &thresh,
		Note:         "Initial test stock",
	})
	require.Equal(t, http.StatusOK, status, string(adjBody))

	// Negative adjustment exceeding stock (-15 when qty=10) -> 409 INSUFFICIENT_STOCK
	status, _, negBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
		WarehouseID: whID,
		ProductID:   prodID,
		Delta:       -15,
		Note:        "Should fail",
	})
	assert.Equal(t, http.StatusConflict, status, string(negBody))
	var errEnv model.ErrorEnvelope
	require.NoError(t, json.Unmarshal(negBody, &errEnv))
	assert.Equal(t, model.ErrCodeInsufficientStock, errEnv.Error.Code)

	afterLen, err := redisClient.XLen(context.Background(), events.StockStreamKey).Result()
	require.NoError(t, err)
	assert.Greater(t, afterLen, beforeLen)
}
