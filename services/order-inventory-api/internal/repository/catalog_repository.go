package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrDuplicateCodeOrSKU = errors.New("warehouse code or product sku already exists")
	ErrInsufficientStock  = errors.New("insufficient stock")
)

// StockInsufficientError provides structured error details for 409 responses.
type StockInsufficientError struct {
	WarehouseID string
	ProductID   string
	Available   int
	Requested   int
}

func (e *StockInsufficientError) Error() string {
	return fmt.Sprintf("insufficient stock at warehouse %s for product %s: available %d, requested %d",
		e.WarehouseID, e.ProductID, e.Available, e.Requested)
}

func (e *StockInsufficientError) Is(target error) bool {
	return target == ErrInsufficientStock
}

// CatalogRepository handles PostgreSQL operations for warehouses, products, and stocks.
type CatalogRepository struct {
	pool *pgxpool.Pool
}

// NewCatalogRepository creates a CatalogRepository.
func NewCatalogRepository(pool *pgxpool.Pool) *CatalogRepository {
	return &CatalogRepository{pool: pool}
}

func (r *CatalogRepository) ListWarehouses(ctx context.Context, page, limit int) ([]model.Warehouse, int64, error) {
	var total int64
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM warehouses WHERE is_active = true`).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count warehouses: %w", err)
	}

	offset := (page - 1) * limit
	rows, err := r.pool.Query(ctx, `
		SELECT id, code, name, city, is_active, created_at
		FROM warehouses
		WHERE is_active = true
		ORDER BY code ASC
		LIMIT $1 OFFSET $2
	`, limit, offset)
	if err != nil {
		return nil, 0, fmt.Errorf("list warehouses: %w", err)
	}
	defer rows.Close()

	out := make([]model.Warehouse, 0)
	for rows.Next() {
		var w model.Warehouse
		if err := rows.Scan(&w.ID, &w.Code, &w.Name, &w.City, &w.IsActive, &w.CreatedAt); err != nil {
			return nil, 0, fmt.Errorf("scan warehouse: %w", err)
		}
		out = append(out, w)
	}
	return out, total, rows.Err()
}

func (r *CatalogRepository) CreateWarehouse(ctx context.Context, req model.CreateWarehouseRequest) (model.Warehouse, error) {
	var w model.Warehouse
	err := r.pool.QueryRow(ctx, `
		INSERT INTO warehouses (code, name, city)
		VALUES ($1, $2, $3)
		RETURNING id, code, name, city, is_active, created_at
	`, req.Code, req.Name, req.City).Scan(&w.ID, &w.Code, &w.Name, &w.City, &w.IsActive, &w.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.Warehouse{}, ErrDuplicateCodeOrSKU
		}
		return model.Warehouse{}, fmt.Errorf("create warehouse: %w", err)
	}
	return w, nil
}

func (r *CatalogRepository) ListProducts(ctx context.Context, search, category string, page, limit int) ([]model.Product, int64, error) {
	conds := []string{"is_active = true"}
	args := make([]any, 0, 4)

	if search != "" {
		args = append(args, "%"+search+"%")
		conds = append(conds, fmt.Sprintf("(sku ILIKE $%d OR name ILIKE $%d)", len(args), len(args)))
	}
	if category != "" {
		args = append(args, category)
		conds = append(conds, fmt.Sprintf("category = $%d", len(args)))
	}
	whereSQL := strings.Join(conds, " AND ")

	var total int64
	if err := r.pool.QueryRow(ctx, "SELECT count(*) FROM products WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count products: %w", err)
	}

	offset := (page - 1) * limit
	argsWithPage := append(append([]any{}, args...), limit, offset)
	query := fmt.Sprintf(`
		SELECT id, sku, name, category, unit_price, is_active, created_at, updated_at
		FROM products
		WHERE %s
		ORDER BY sku ASC
		LIMIT $%d OFFSET $%d
	`, whereSQL, len(args)+1, len(args)+2)

	rows, err := r.pool.Query(ctx, query, argsWithPage...)
	if err != nil {
		return nil, 0, fmt.Errorf("list products: %w", err)
	}
	defer rows.Close()

	out := make([]model.Product, 0)
	for rows.Next() {
		var p model.Product
		if err := rows.Scan(&p.ID, &p.SKU, &p.Name, &p.Category, &p.UnitPrice, &p.IsActive, &p.CreatedAt, &p.UpdatedAt); err != nil {
			return nil, 0, fmt.Errorf("scan product: %w", err)
		}
		out = append(out, p)
	}
	return out, total, rows.Err()
}

func (r *CatalogRepository) CreateProduct(ctx context.Context, req model.CreateProductRequest) (model.Product, error) {
	var p model.Product
	err := r.pool.QueryRow(ctx, `
		INSERT INTO products (sku, name, category, unit_price)
		VALUES ($1, $2, $3, $4)
		RETURNING id, sku, name, category, unit_price, is_active, created_at, updated_at
	`, req.SKU, req.Name, req.Category, req.UnitPrice).Scan(
		&p.ID, &p.SKU, &p.Name, &p.Category, &p.UnitPrice, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.Product{}, ErrDuplicateCodeOrSKU
		}
		return model.Product{}, fmt.Errorf("create product: %w", err)
	}
	return p, nil
}

func (r *CatalogRepository) GetProductDetail(ctx context.Context, productID string) (model.ProductDetail, error) {
	var d model.ProductDetail
	err := r.pool.QueryRow(ctx, `
		SELECT id, sku, name, category, unit_price, is_active, created_at, updated_at
		FROM products
		WHERE id = $1
		LIMIT 1
	`, productID).Scan(
		&d.ID, &d.SKU, &d.Name, &d.Category, &d.UnitPrice, &d.IsActive, &d.CreatedAt, &d.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.ProductDetail{}, ErrNotFound
		}
		return model.ProductDetail{}, fmt.Errorf("get product: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT ws.warehouse_id, w.code, w.name, ws.quantity, ws.min_threshold, ws.updated_at
		FROM warehouse_stocks ws
		JOIN warehouses w ON w.id = ws.warehouse_id
		WHERE ws.product_id = $1 AND w.is_active = true
		ORDER BY w.code ASC
	`, productID)
	if err != nil {
		return model.ProductDetail{}, fmt.Errorf("get product stocks: %w", err)
	}
	defer rows.Close()

	d.Stocks = make([]model.WarehouseStockItem, 0)
	for rows.Next() {
		var s model.WarehouseStockItem
		if err := rows.Scan(&s.WarehouseID, &s.WarehouseCode, &s.WarehouseName, &s.Quantity, &s.MinThreshold, &s.UpdatedAt); err != nil {
			return model.ProductDetail{}, fmt.Errorf("scan product stock: %w", err)
		}
		d.Stocks = append(d.Stocks, s)
	}
	return d, rows.Err()
}

func (r *CatalogRepository) UpdateProduct(ctx context.Context, productID string, req model.UpdateProductRequest) (model.Product, error) {
	setClauses := []string{"updated_at = now()"}
	args := make([]any, 0, 5)

	if req.Name != nil {
		args = append(args, strings.TrimSpace(*req.Name))
		setClauses = append(setClauses, fmt.Sprintf("name = $%d", len(args)))
	}
	if req.Category != nil {
		args = append(args, strings.TrimSpace(*req.Category))
		setClauses = append(setClauses, fmt.Sprintf("category = $%d", len(args)))
	}
	if req.UnitPrice != nil {
		args = append(args, *req.UnitPrice)
		setClauses = append(setClauses, fmt.Sprintf("unit_price = $%d", len(args)))
	}
	if req.IsActive != nil {
		args = append(args, *req.IsActive)
		setClauses = append(setClauses, fmt.Sprintf("is_active = $%d", len(args)))
	}

	args = append(args, productID)
	query := fmt.Sprintf(`
		UPDATE products SET %s WHERE id = $%d
		RETURNING id, sku, name, category, unit_price, is_active, created_at, updated_at
	`, strings.Join(setClauses, ", "), len(args))

	var p model.Product
	err := r.pool.QueryRow(ctx, query, args...).Scan(
		&p.ID, &p.SKU, &p.Name, &p.Category, &p.UnitPrice, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Product{}, ErrNotFound
		}
		return model.Product{}, fmt.Errorf("update product: %w", err)
	}
	return p, nil
}

// AdjustStock transactionally updates warehouse_stocks and appends an immutable stock_mutations entry.
func (r *CatalogRepository) AdjustStock(ctx context.Context, actorID string, req model.AdjustStockRequest) (model.AdjustStockResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Verify warehouse & product exist and are active.
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM warehouses WHERE id = $1 AND is_active = true)`, req.WarehouseID).Scan(&exists); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("check warehouse: %w", err)
	}
	if !exists {
		return model.AdjustStockResult{}, ErrNotFound
	}
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1 AND is_active = true)`, req.ProductID).Scan(&exists); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("check product: %w", err)
	}
	if !exists {
		return model.AdjustStockResult{}, ErrNotFound
	}

	// Ensure stock row exists then lock it FOR UPDATE.
	if _, err := tx.Exec(ctx, `
		INSERT INTO warehouse_stocks (warehouse_id, product_id, quantity, min_threshold)
		VALUES ($1, $2, 0, COALESCE($3, 5))
		ON CONFLICT (warehouse_id, product_id) DO NOTHING
	`, req.WarehouseID, req.ProductID, req.MinThreshold); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("ensure stock row: %w", err)
	}

	var curQty, curThresh int
	if err := tx.QueryRow(ctx, `
		SELECT quantity, min_threshold
		FROM warehouse_stocks
		WHERE warehouse_id = $1 AND product_id = $2
		FOR UPDATE
	`, req.WarehouseID, req.ProductID).Scan(&curQty, &curThresh); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("lock stock row: %w", err)
	}

	nextQty := curQty + req.Delta
	if nextQty < 0 {
		return model.AdjustStockResult{}, &StockInsufficientError{
			WarehouseID: req.WarehouseID,
			ProductID:   req.ProductID,
			Available:   curQty,
			Requested:   -req.Delta,
		}
	}

	nextThresh := curThresh
	if req.MinThreshold != nil {
		nextThresh = *req.MinThreshold
	}

	var res model.AdjustStockResult
	res.WarehouseID = req.WarehouseID
	res.ProductID = req.ProductID
	if err := tx.QueryRow(ctx, `
		UPDATE warehouse_stocks
		SET quantity = $1, min_threshold = $2, updated_at = now()
		WHERE warehouse_id = $3 AND product_id = $4
		RETURNING quantity, min_threshold, updated_at
	`, nextQty, nextThresh, req.WarehouseID, req.ProductID).Scan(&res.Quantity, &res.MinThreshold, &res.UpdatedAt); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("update stock: %w", err)
	}

	mutType := "adjustment_in"
	if req.Delta < 0 {
		mutType = "adjustment_out"
	}

	if err := tx.QueryRow(ctx, `
		INSERT INTO stock_mutations (
			warehouse_id, product_id, mutation_type, delta, balance_after,
			reference_type, reference_id, actor_id, note
		)
		VALUES ($1, $2, $3, $4, $5, 'adjustment', gen_random_uuid(), $6, $7)
		RETURNING id
	`, req.WarehouseID, req.ProductID, mutType, req.Delta, nextQty, actorID, req.Note).Scan(&res.MutationID); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("insert mutation: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return model.AdjustStockResult{}, fmt.Errorf("commit adjust: %w", err)
	}

	return res, nil
}
