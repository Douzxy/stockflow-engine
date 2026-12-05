package repository

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// OrderRepository executes ACID transactional orders and deadlock-free inter-warehouse transfers.
type OrderRepository struct {
	pool *pgxpool.Pool
}

// NewOrderRepository creates an OrderRepository.
func NewOrderRepository(pool *pgxpool.Pool) *OrderRepository {
	return &OrderRepository{pool: pool}
}

type lockedStockRow struct {
	WarehouseID  string
	ProductID    string
	Quantity     int
	MinThreshold int
}

// CreateOrder atomically locks all target warehouse_stocks rows sorted by (warehouse_id ASC, product_id ASC),
// validates active products & available quantities, deducts stock, and writes order + mutation records.
func (r *OrderRepository) CreateOrder(
	ctx context.Context,
	userID string,
	idemKey string,
	items []model.CreateOrderItemRequest,
) (model.Order, []events.StockEventItem, error) {
	// Sort defensively here as well so lock acquisition order is always deterministic.
	sorted := make([]model.CreateOrderItemRequest, len(items))
	copy(sorted, items)
	sort.Slice(sorted, func(i, j int) bool {
		if sorted[i].WarehouseID != sorted[j].WarehouseID {
			return sorted[i].WarehouseID < sorted[j].WarehouseID
		}
		return sorted[i].ProductID < sorted[j].ProductID
	})

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return model.Order{}, nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Collect unique product IDs & warehouse IDs to verify active status and unit_price.
	prodPrices := make(map[string]int64, len(sorted))
	uniqueProdIDs := make([]string, 0, len(sorted))
	seenProd := make(map[string]struct{}, len(sorted))
	whIDs := make([]string, len(sorted))
	prodIDs := make([]string, len(sorted))

	for i, it := range sorted {
		whIDs[i] = it.WarehouseID
		prodIDs[i] = it.ProductID
		if _, ok := seenProd[it.ProductID]; !ok {
			seenProd[it.ProductID] = struct{}{}
			uniqueProdIDs = append(uniqueProdIDs, it.ProductID)
		}
	}

	prodRows, err := tx.Query(ctx, `
		SELECT id, unit_price, is_active
		FROM products
		WHERE id = ANY($1::uuid[])
	`, uniqueProdIDs)
	if err != nil {
		return model.Order{}, nil, fmt.Errorf("fetch products: %w", err)
	}
	for prodRows.Next() {
		var id string
		var price int64
		var active bool
		if err := prodRows.Scan(&id, &price, &active); err != nil {
			prodRows.Close()
			return model.Order{}, nil, fmt.Errorf("scan product: %w", err)
		}
		if active {
			prodPrices[id] = price
		}
	}
	if err := prodRows.Err(); err != nil {
		prodRows.Close()
		return model.Order{}, nil, err
	}
	prodRows.Close()

	for _, pid := range uniqueProdIDs {
		if _, ok := prodPrices[pid]; !ok {
			return model.Order{}, nil, ErrNotFound
		}
	}

	// Acquire row locks deterministically using UNNEST + ORDER BY (warehouse_id ASC, product_id ASC) FOR UPDATE.
	stockRows, err := tx.Query(ctx, `
		SELECT ws.warehouse_id, ws.product_id, ws.quantity, ws.min_threshold
		FROM warehouse_stocks ws
		JOIN unnest($1::uuid[], $2::uuid[]) AS req(warehouse_id, product_id)
		  ON ws.warehouse_id = req.warehouse_id AND ws.product_id = req.product_id
		ORDER BY ws.warehouse_id ASC, ws.product_id ASC
		FOR UPDATE OF ws
	`, whIDs, prodIDs)
	if err != nil {
		return model.Order{}, nil, fmt.Errorf("lock warehouse stocks: %w", err)
	}

	lockedMap := make(map[string]lockedStockRow, len(sorted))
	for stockRows.Next() {
		var row lockedStockRow
		if err := stockRows.Scan(&row.WarehouseID, &row.ProductID, &row.Quantity, &row.MinThreshold); err != nil {
			stockRows.Close()
			return model.Order{}, nil, fmt.Errorf("scan locked stock: %w", err)
		}
		lockedMap[row.WarehouseID+"|"+row.ProductID] = row
	}
	if err := stockRows.Err(); err != nil {
		stockRows.Close()
		return model.Order{}, nil, err
	}
	stockRows.Close()

	var totalAmount int64
	for _, it := range sorted {
		key := it.WarehouseID + "|" + it.ProductID
		st, ok := lockedMap[key]
		if !ok {
			return model.Order{}, nil, &StockInsufficientError{
				WarehouseID: it.WarehouseID,
				ProductID:   it.ProductID,
				Available:   0,
				Requested:   it.Quantity,
			}
		}
		if st.Quantity < it.Quantity {
			return model.Order{}, nil, &StockInsufficientError{
				WarehouseID: it.WarehouseID,
				ProductID:   it.ProductID,
				Available:   st.Quantity,
				Requested:   it.Quantity,
			}
		}
		totalAmount += prodPrices[it.ProductID] * int64(it.Quantity)
	}

	orderNumber := "ORD-" + uuid.NewString()[:12]
	var order model.Order
	err = tx.QueryRow(ctx, `
		INSERT INTO orders (order_number, user_id, status, total_amount, idempotency_key)
		VALUES ($1, $2, 'confirmed', $3, $4)
		RETURNING id, order_number, user_id, status, total_amount, idempotency_key, created_at
	`, orderNumber, userID, totalAmount, idemKey).Scan(
		&order.ID, &order.OrderNumber, &order.UserID, &order.Status,
		&order.TotalAmount, &order.IdempotencyKey, &order.CreatedAt,
	)
	if err != nil {
		return model.Order{}, nil, fmt.Errorf("insert order: %w", err)
	}

	order.Items = make([]model.OrderItem, 0, len(sorted))
	evtItems := make([]events.StockEventItem, 0, len(sorted))

	for _, it := range sorted {
		key := it.WarehouseID + "|" + it.ProductID
		st := lockedMap[key]
		newBalance := st.Quantity - it.Quantity
		unitPrice := prodPrices[it.ProductID]

		if _, err := tx.Exec(ctx, `
			UPDATE warehouse_stocks
			SET quantity = $1, updated_at = now()
			WHERE warehouse_id = $2 AND product_id = $3
		`, newBalance, it.WarehouseID, it.ProductID); err != nil {
			return model.Order{}, nil, fmt.Errorf("deduct stock: %w", err)
		}

		var oi model.OrderItem
		if err := tx.QueryRow(ctx, `
			INSERT INTO order_items (order_id, warehouse_id, product_id, quantity, unit_price)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING id, order_id, warehouse_id, product_id, quantity, unit_price
		`, order.ID, it.WarehouseID, it.ProductID, it.Quantity, unitPrice).Scan(
			&oi.ID, &oi.OrderID, &oi.WarehouseID, &oi.ProductID, &oi.Quantity, &oi.UnitPrice,
		); err != nil {
			return model.Order{}, nil, fmt.Errorf("insert order item: %w", err)
		}
		order.Items = append(order.Items, oi)

		if _, err := tx.Exec(ctx, `
			INSERT INTO stock_mutations (
				warehouse_id, product_id, mutation_type, delta, balance_after,
				reference_type, reference_id, actor_id, note
			)
			VALUES ($1, $2, 'order_out', $3, $4, 'order', $5, $6, $7)
		`, it.WarehouseID, it.ProductID, -it.Quantity, newBalance, order.ID, userID, "Order "+order.OrderNumber); err != nil {
			return model.Order{}, nil, fmt.Errorf("insert stock mutation: %w", err)
		}

		evtItems = append(evtItems, events.StockEventItem{
			WarehouseID:  it.WarehouseID,
			ProductID:    it.ProductID,
			Delta:        -it.Quantity,
			BalanceAfter: newBalance,
			MinThreshold: st.MinThreshold,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return model.Order{}, nil, fmt.Errorf("commit order: %w", err)
	}

	return order, evtItems, nil
}

func (r *OrderRepository) ListOrders(ctx context.Context, userID string, isAdmin bool, page, limit int) ([]model.Order, int64, error) {
	whereSQL := "1=1"
	args := make([]any, 0, 3)
	if !isAdmin {
		args = append(args, userID)
		whereSQL = "user_id = $1"
	}

	var total int64
	if err := r.pool.QueryRow(ctx, "SELECT count(*) FROM orders WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count orders: %w", err)
	}

	offset := (page - 1) * limit
	argsWithPage := append(append([]any{}, args...), limit, offset)
	query := fmt.Sprintf(`
		SELECT id, order_number, user_id, status, total_amount, idempotency_key, created_at
		FROM orders
		WHERE %s
		ORDER BY created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, len(args)+1, len(args)+2)

	rows, err := r.pool.Query(ctx, query, argsWithPage...)
	if err != nil {
		return nil, 0, fmt.Errorf("list orders: %w", err)
	}
	defer rows.Close()

	out := make([]model.Order, 0)
	for rows.Next() {
		var o model.Order
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.UserID, &o.Status, &o.TotalAmount, &o.IdempotencyKey, &o.CreatedAt); err != nil {
			return nil, 0, fmt.Errorf("scan order: %w", err)
		}
		out = append(out, o)
	}
	return out, total, rows.Err()
}

func (r *OrderRepository) GetOrder(ctx context.Context, orderID string) (model.Order, error) {
	var o model.Order
	err := r.pool.QueryRow(ctx, `
		SELECT id, order_number, user_id, status, total_amount, idempotency_key, created_at
		FROM orders
		WHERE id = $1
		LIMIT 1
	`, orderID).Scan(&o.ID, &o.OrderNumber, &o.UserID, &o.Status, &o.TotalAmount, &o.IdempotencyKey, &o.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Order{}, ErrNotFound
		}
		return model.Order{}, fmt.Errorf("get order: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT id, order_id, warehouse_id, product_id, quantity, unit_price
		FROM order_items
		WHERE order_id = $1
		ORDER BY warehouse_id ASC, product_id ASC
	`, orderID)
	if err != nil {
		return model.Order{}, fmt.Errorf("get order items: %w", err)
	}
	defer rows.Close()

	o.Items = make([]model.OrderItem, 0)
	for rows.Next() {
		var it model.OrderItem
		if err := rows.Scan(&it.ID, &it.OrderID, &it.WarehouseID, &it.ProductID, &it.Quantity, &it.UnitPrice); err != nil {
			return model.Order{}, fmt.Errorf("scan order item: %w", err)
		}
		o.Items = append(o.Items, it)
	}
	return o, rows.Err()
}

// TransferStock atomically transfers product inventory between two warehouses using
// deterministic ascending lock ordering by (warehouse_id ASC, product_id ASC) to prevent deadlocks.
func (r *OrderRepository) TransferStock(
	ctx context.Context,
	actorID string,
	req model.CreateTransferRequest,
) (model.StockTransfer, []events.StockEventItem, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("begin transfer tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Verify both warehouses and product exist and are active.
	var activeCount int
	if err := tx.QueryRow(ctx, `
		SELECT count(*) FROM warehouses WHERE id IN ($1, $2) AND is_active = true
	`, req.FromWarehouseID, req.ToWarehouseID).Scan(&activeCount); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("check warehouses: %w", err)
	}
	if activeCount != 2 {
		return model.StockTransfer{}, nil, ErrNotFound
	}

	var prodExists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1 AND is_active = true)`, req.ProductID).Scan(&prodExists); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("check product: %w", err)
	}
	if !prodExists {
		return model.StockTransfer{}, nil, ErrNotFound
	}

	// Ensure destination row exists before sorted lock acquisition (no-op if already present).
	if _, err := tx.Exec(ctx, `
		INSERT INTO warehouse_stocks (warehouse_id, product_id, quantity, min_threshold)
		VALUES ($1, $2, 0, 5)
		ON CONFLICT (warehouse_id, product_id) DO NOTHING
	`, req.ToWarehouseID, req.ProductID); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("ensure dest stock: %w", err)
	}

	// Lock both warehouse_stocks rows sorted strictly by warehouse_id ASC, product_id ASC.
	lockRows, err := tx.Query(ctx, `
		SELECT warehouse_id, product_id, quantity, min_threshold
		FROM warehouse_stocks
		WHERE product_id = $1 AND warehouse_id IN ($2, $3)
		ORDER BY warehouse_id ASC, product_id ASC
		FOR UPDATE
	`, req.ProductID, req.FromWarehouseID, req.ToWarehouseID)
	if err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("lock transfer stocks: %w", err)
	}

	stocks := make(map[string]lockedStockRow, 2)
	for lockRows.Next() {
		var row lockedStockRow
		if err := lockRows.Scan(&row.WarehouseID, &row.ProductID, &row.Quantity, &row.MinThreshold); err != nil {
			lockRows.Close()
			return model.StockTransfer{}, nil, fmt.Errorf("scan transfer lock: %w", err)
		}
		stocks[row.WarehouseID] = row
	}
	if err := lockRows.Err(); err != nil {
		lockRows.Close()
		return model.StockTransfer{}, nil, err
	}
	lockRows.Close()

	src, ok := stocks[req.FromWarehouseID]
	if !ok {
		return model.StockTransfer{}, nil, &StockInsufficientError{
			WarehouseID: req.FromWarehouseID,
			ProductID:   req.ProductID,
			Available:   0,
			Requested:   req.Quantity,
		}
	}
	if src.Quantity < req.Quantity {
		return model.StockTransfer{}, nil, &StockInsufficientError{
			WarehouseID: req.FromWarehouseID,
			ProductID:   req.ProductID,
			Available:   src.Quantity,
			Requested:   req.Quantity,
		}
	}
	dst := stocks[req.ToWarehouseID]

	newSrcQty := src.Quantity - req.Quantity
	newDstQty := dst.Quantity + req.Quantity

	if _, err := tx.Exec(ctx, `
		UPDATE warehouse_stocks SET quantity = $1, updated_at = now()
		WHERE warehouse_id = $2 AND product_id = $3
	`, newSrcQty, req.FromWarehouseID, req.ProductID); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("deduct source stock: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE warehouse_stocks SET quantity = $1, updated_at = now()
		WHERE warehouse_id = $2 AND product_id = $3
	`, newDstQty, req.ToWarehouseID, req.ProductID); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("credit destination stock: %w", err)
	}

	var tr model.StockTransfer
	if err := tx.QueryRow(ctx, `
		INSERT INTO stock_transfers (from_warehouse_id, to_warehouse_id, product_id, quantity, initiated_by, note)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, from_warehouse_id, to_warehouse_id, product_id, quantity, initiated_by, COALESCE(note, ''), created_at
	`, req.FromWarehouseID, req.ToWarehouseID, req.ProductID, req.Quantity, actorID, req.Note).Scan(
		&tr.ID, &tr.FromWarehouseID, &tr.ToWarehouseID, &tr.ProductID,
		&tr.Quantity, &tr.InitiatedBy, &tr.Note, &tr.CreatedAt,
	); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("insert stock transfer: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO stock_mutations (
			warehouse_id, product_id, mutation_type, delta, balance_after,
			reference_type, reference_id, actor_id, note
		)
		VALUES
			($1, $2, 'transfer_out', $3, $4, 'transfer', $5, $6, $7),
			($8, $2, 'transfer_in',  $9, $10, 'transfer', $5, $6, $7)
	`,
		req.FromWarehouseID, req.ProductID, -req.Quantity, newSrcQty, tr.ID, actorID, req.Note,
		req.ToWarehouseID, req.Quantity, newDstQty,
	); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("insert transfer mutations: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return model.StockTransfer{}, nil, fmt.Errorf("commit transfer: %w", err)
	}

	evtItems := []events.StockEventItem{
		{
			WarehouseID:  req.FromWarehouseID,
			ProductID:    req.ProductID,
			Delta:        -req.Quantity,
			BalanceAfter: newSrcQty,
			MinThreshold: src.MinThreshold,
		},
		{
			WarehouseID:  req.ToWarehouseID,
			ProductID:    req.ProductID,
			Delta:        req.Quantity,
			BalanceAfter: newDstQty,
			MinThreshold: dst.MinThreshold,
		},
	}

	return tr, evtItems, nil
}
