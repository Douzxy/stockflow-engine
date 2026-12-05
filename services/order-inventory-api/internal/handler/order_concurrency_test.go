package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func createTestWarehouseAndProduct(t *testing.T, srvURL, adminToken string) (string, string, string) {
	t.Helper()
	wh1Code := "WH-C1-" + uuid.NewString()[:6]
	wh2Code := "WH-C2-" + uuid.NewString()[:6]
	sku := "SKU-C-" + uuid.NewString()[:6]

	st, _, body := doJSONRequest(t, srvURL, http.MethodPost, "/api/v1/warehouses", adminToken, model.CreateWarehouseRequest{
		Code: wh1Code, Name: "Conc Hub 1", City: "Jakarta",
	})
	require.Equal(t, http.StatusCreated, st, string(body))
	var wh1 struct{ Data model.Warehouse }
	require.NoError(t, json.Unmarshal(body, &wh1))

	st, _, body = doJSONRequest(t, srvURL, http.MethodPost, "/api/v1/warehouses", adminToken, model.CreateWarehouseRequest{
		Code: wh2Code, Name: "Conc Hub 2", City: "Bandung",
	})
	require.Equal(t, http.StatusCreated, st, string(body))
	var wh2 struct{ Data model.Warehouse }
	require.NoError(t, json.Unmarshal(body, &wh2))

	st, _, body = doJSONRequest(t, srvURL, http.MethodPost, "/api/v1/products", adminToken, model.CreateProductRequest{
		SKU: sku, Name: "Race Test Item", Category: "Electronics", UnitPrice: 100000,
	})
	require.Equal(t, http.StatusCreated, st, string(body))
	var prod struct{ Data model.Product }
	require.NoError(t, json.Unmarshal(body, &prod))

	return wh1.Data.ID, wh2.Data.ID, prod.Data.ID
}

func doOrderPost(srvURL, token, idemKey string, payload any) (int, http.Header, []byte, error) {
	b, err := json.Marshal(payload)
	if err != nil {
		return 0, nil, nil, err
	}
	req, err := http.NewRequest(http.MethodPost, srvURL+"/api/v1/orders", bytes.NewReader(b))
	if err != nil {
		return 0, nil, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	if idemKey != "" {
		req.Header.Set("Idempotency-Key", idemKey)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, nil, nil, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header, raw, err
}

func TestIntegration_OrderIdempotencyAndAtomicRollback(t *testing.T) {
	pool, redisClient, authSvc, router := setupTestEnv(t, 500)
	srv := httptest.NewServer(router)
	defer srv.Close()

	adminID := "10000000-0000-0000-0000-000000000001"
	staffID := "10000000-0000-0000-0000-000000000002"
	adminToken, err := authSvc.SignToken(model.User{ID: adminID, Email: "admin@stockflow.dev", Role: model.RoleAdmin})
	require.NoError(t, err)
	staffToken, err := authSvc.SignToken(model.User{ID: staffID, Email: "staff@stockflow.dev", Role: model.RoleStaff})
	require.NoError(t, err)

	wh1, wh2, prodID := createTestWarehouseAndProduct(t, srv.URL, adminToken)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, "DELETE FROM order_items WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM orders WHERE id NOT IN (SELECT DISTINCT order_id FROM order_items)")
		_, _ = pool.Exec(ctx, "DELETE FROM stock_mutations WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouse_stocks WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM products WHERE id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouses WHERE id IN ($1, $2)", wh1, wh2)
	})

	// Seed stock: wh1=10, wh2=2
	st, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
		WarehouseID: wh1, ProductID: prodID, Delta: 10, Note: "seed wh1",
	})
	require.Equal(t, http.StatusOK, st)
	st, _, _ = doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
		WarehouseID: wh2, ProductID: prodID, Delta: 2, Note: "seed wh2",
	})
	require.Equal(t, http.StatusOK, st)

	// 1. Missing Idempotency-Key -> 400
	st, _, raw, err := doOrderPost(srv.URL, staffToken, "", model.CreateOrderRequest{
		Items: []model.CreateOrderItemRequest{{WarehouseID: wh1, ProductID: prodID, Quantity: 1}},
	})
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, st, string(raw))

	// 2. Partial multi-item failure (wh1 has 10, wh2 only 2 < 5) must rollback wh1 cleanly
	st, _, raw, err = doOrderPost(srv.URL, staffToken, "idem-fail-"+uuid.NewString(), model.CreateOrderRequest{
		Items: []model.CreateOrderItemRequest{
			{WarehouseID: wh1, ProductID: prodID, Quantity: 3},
			{WarehouseID: wh2, ProductID: prodID, Quantity: 5},
		},
	})
	require.NoError(t, err)
	assert.Equal(t, http.StatusConflict, st, string(raw))

	var qtyWh1 int
	require.NoError(t, pool.QueryRow(context.Background(), "SELECT quantity FROM warehouse_stocks WHERE warehouse_id=$1 AND product_id=$2", wh1, prodID).Scan(&qtyWh1))
	assert.Equal(t, 10, qtyWh1, "wh1 stock must remain untouched after rollback")

	// 3. Idempotent order replay + conflict
	idemKey := "idem-ok-" + uuid.NewString()
	t.Cleanup(func() {
		_ = redisClient.Del(context.Background(), fmt.Sprintf("sf:idem:%s:%s", staffID, idemKey)).Err()
	})
	payload := model.CreateOrderRequest{
		Items: []model.CreateOrderItemRequest{{WarehouseID: wh1, ProductID: prodID, Quantity: 3}},
	}

	st, hdr, firstBody, err := doOrderPost(srv.URL, staffToken, idemKey, payload)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, st, string(firstBody))
	assert.Empty(t, hdr.Get("X-Idempotency-Replayed"))

	st, hdr, secondBody, err := doOrderPost(srv.URL, staffToken, idemKey, payload)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, st)
	assert.Equal(t, "true", hdr.Get("X-Idempotency-Replayed"))
	assert.JSONEq(t, string(firstBody), string(secondBody))

	// Stock must be 10 - 3 = 7 (deducted once!)
	require.NoError(t, pool.QueryRow(context.Background(), "SELECT quantity FROM warehouse_stocks WHERE warehouse_id=$1 AND product_id=$2", wh1, prodID).Scan(&qtyWh1))
	assert.Equal(t, 7, qtyWh1)

	// Reusing same Idempotency-Key with different payload -> 422 IDEMPOTENCY_CONFLICT
	st, _, diffBody, err := doOrderPost(srv.URL, staffToken, idemKey, model.CreateOrderRequest{
		Items: []model.CreateOrderItemRequest{{WarehouseID: wh1, ProductID: prodID, Quantity: 4}},
	})
	require.NoError(t, err)
	assert.Equal(t, http.StatusUnprocessableEntity, st, string(diffBody))
}

func TestIntegration_Concurrency50GoroutinesZeroOverselling(t *testing.T) {
	pool, _, authSvc, router := setupTestEnv(t, 500)
	srv := httptest.NewServer(router)
	defer srv.Close()

	adminID := "10000000-0000-0000-0000-000000000001"
	staffID := "10000000-0000-0000-0000-000000000002"
	adminToken, err := authSvc.SignToken(model.User{ID: adminID, Email: "admin@stockflow.dev", Role: model.RoleAdmin})
	require.NoError(t, err)
	staffToken, err := authSvc.SignToken(model.User{ID: staffID, Email: "staff@stockflow.dev", Role: model.RoleStaff})
	require.NoError(t, err)

	wh1, wh2, prodID := createTestWarehouseAndProduct(t, srv.URL, adminToken)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, "DELETE FROM order_items WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM orders WHERE id NOT IN (SELECT DISTINCT order_id FROM order_items)")
		_, _ = pool.Exec(ctx, "DELETE FROM stock_mutations WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouse_stocks WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM products WHERE id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouses WHERE id IN ($1, $2)", wh1, wh2)
	})

	// Seed exact stock = 5
	st, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
		WarehouseID: wh1, ProductID: prodID, Delta: 5, Note: "race seed",
	})
	require.Equal(t, http.StatusOK, st)

	const totalGoroutines = 50
	var createdCount atomic.Int32
	var conflictCount atomic.Int32
	var otherCount atomic.Int32
	var wg sync.WaitGroup
	startGate := make(chan struct{})

	for i := 0; i < totalGoroutines; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-startGate
			idemKey := fmt.Sprintf("race-%s-%d", uuid.NewString()[:8], idx)
			code, _, _, err := doOrderPost(srv.URL, staffToken, idemKey, model.CreateOrderRequest{
				Items: []model.CreateOrderItemRequest{{WarehouseID: wh1, ProductID: prodID, Quantity: 1}},
			})
			if err != nil {
				otherCount.Add(1)
				return
			}
			switch code {
			case http.StatusCreated:
				createdCount.Add(1)
			case http.StatusConflict:
				conflictCount.Add(1)
			default:
				otherCount.Add(1)
			}
		}(i)
	}

	close(startGate)
	wg.Wait()

	assert.Equal(t, int32(0), otherCount.Load(), "expected zero 5xx or unexpected status codes")
	assert.Equal(t, int32(5), createdCount.Load(), "exactly 5 concurrent orders must succeed")
	assert.Equal(t, int32(45), conflictCount.Load(), "remaining 45 concurrent orders must receive 409 INSUFFICIENT_STOCK")

	var finalQty int
	require.NoError(t, pool.QueryRow(context.Background(), "SELECT quantity FROM warehouse_stocks WHERE warehouse_id=$1 AND product_id=$2", wh1, prodID).Scan(&finalQty))
	assert.Equal(t, 0, finalQty, "final database stock must be strictly 0")
}

func TestIntegration_OpposingConcurrentTransfersZeroDeadlocks(t *testing.T) {
	pool, _, authSvc, router := setupTestEnv(t, 500)
	srv := httptest.NewServer(router)
	defer srv.Close()

	adminID := "10000000-0000-0000-0000-000000000001"
	adminToken, err := authSvc.SignToken(model.User{ID: adminID, Email: "admin@stockflow.dev", Role: model.RoleAdmin})
	require.NoError(t, err)

	wh1, wh2, prodID := createTestWarehouseAndProduct(t, srv.URL, adminToken)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, "DELETE FROM stock_transfers WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM stock_mutations WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouse_stocks WHERE product_id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM products WHERE id = $1", prodID)
		_, _ = pool.Exec(ctx, "DELETE FROM warehouses WHERE id IN ($1, $2)", wh1, wh2)
	})

	// Seed 100 in each warehouse (total 200)
	for _, wid := range []string{wh1, wh2} {
		st, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/stocks/adjust", adminToken, model.AdjustStockRequest{
			WarehouseID: wid, ProductID: prodID, Delta: 100, Note: "transfer race seed",
		})
		require.Equal(t, http.StatusOK, st)
	}

	const pairs = 10 // 20 concurrent opposing transfers
	var unexpectedErrs atomic.Int32
	var wg sync.WaitGroup
	startGate := make(chan struct{})

	for i := 0; i < pairs; i++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-startGate
			st, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/transfers", adminToken, model.CreateTransferRequest{
				FromWarehouseID: wh1, ToWarehouseID: wh2, ProductID: prodID, Quantity: 2, Note: "A->B",
			})
			if st != http.StatusCreated {
				unexpectedErrs.Add(1)
			}
		}()
		go func() {
			defer wg.Done()
			<-startGate
			st, _, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/transfers", adminToken, model.CreateTransferRequest{
				FromWarehouseID: wh2, ToWarehouseID: wh1, ProductID: prodID, Quantity: 2, Note: "B->A",
			})
			if st != http.StatusCreated {
				unexpectedErrs.Add(1)
			}
		}()
	}

	close(startGate)
	wg.Wait()

	assert.Equal(t, int32(0), unexpectedErrs.Load(), "zero deadlocks or 5xx errors expected on opposing transfers")

	var sumQty int
	require.NoError(t, pool.QueryRow(context.Background(), "SELECT COALESCE(SUM(quantity), 0) FROM warehouse_stocks WHERE product_id = $1", prodID).Scan(&sumQty))
	assert.Equal(t, 200, sumQty, "combined stock across warehouses must stay invariant at 200")
}
