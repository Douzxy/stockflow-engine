-- ============================================================================
-- StockFlow Engine — Initial PostgreSQL Schema (TICKET-001)
-- Compatible with PostgreSQL 16+ (Local Docker & Neon Serverless)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    full_name     text NOT NULL,
    role          text NOT NULL CHECK (role IN ('admin', 'staff')),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2. WAREHOUSES
CREATE TABLE IF NOT EXISTS warehouses (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code       text NOT NULL UNIQUE,
    name       text NOT NULL,
    city       text NOT NULL,
    is_active  boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. PRODUCTS
CREATE TABLE IF NOT EXISTS products (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sku        text NOT NULL UNIQUE,
    name       text NOT NULL,
    category   text NOT NULL,
    unit_price bigint NOT NULL CHECK (unit_price >= 0),
    is_active  boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. WAREHOUSE STOCKS
CREATE TABLE IF NOT EXISTS warehouse_stocks (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    warehouse_id  uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    product_id    uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity      integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    min_threshold integer NOT NULL DEFAULT 5 CHECK (min_threshold >= 0),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_warehouse_product UNIQUE (warehouse_id, product_id)
);

-- 5. ORDERS
CREATE TABLE IF NOT EXISTS orders (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number    text NOT NULL UNIQUE,
    user_id         uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status          text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    total_amount    bigint NOT NULL CHECK (total_amount >= 0),
    idempotency_key text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_user_idempotency
    ON orders (user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- 6. ORDER ITEMS
CREATE TABLE IF NOT EXISTS order_items (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id     uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    product_id   uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity     integer NOT NULL CHECK (quantity > 0),
    unit_price   bigint NOT NULL CHECK (unit_price >= 0)
);

-- 7. STOCK TRANSFERS
CREATE TABLE IF NOT EXISTS stock_transfers (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    from_warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    to_warehouse_id   uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    product_id        uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity          integer NOT NULL CHECK (quantity > 0),
    initiated_by      uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    note              text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_transfer_distinct_warehouses CHECK (from_warehouse_id <> to_warehouse_id)
);

-- 8. STOCK MUTATIONS (Immutable Audit Ledger)
CREATE TABLE IF NOT EXISTS stock_mutations (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    warehouse_id   uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    product_id     uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    mutation_type  text NOT NULL CHECK (mutation_type IN (
        'order_out',
        'adjustment_in',
        'adjustment_out',
        'transfer_in',
        'transfer_out'
    )),
    delta          integer NOT NULL CHECK (delta <> 0),
    balance_after  integer NOT NULL CHECK (balance_after >= 0),
    reference_type text NOT NULL CHECK (reference_type IN ('order', 'transfer', 'adjustment')),
    reference_id   uuid NOT NULL,
    actor_id       uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    note           text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

-- 9. LOW STOCK ALERTS
CREATE TABLE IF NOT EXISTS low_stock_alerts (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    warehouse_id     uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    product_id       uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    current_quantity integer NOT NULL CHECK (current_quantity >= 0),
    min_threshold    integer NOT NULL CHECK (min_threshold >= 0),
    status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    last_event_id    text,
    triggered_at     timestamptz NOT NULL DEFAULT now(),
    resolved_at      timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_open_alert
    ON low_stock_alerts (warehouse_id, product_id)
    WHERE status = 'open';

-- ============================================================================
-- ANALYTICAL & LOOKUP INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_warehouse_stocks_product
    ON warehouse_stocks (product_id);

CREATE INDEX IF NOT EXISTS idx_orders_user_created
    ON orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_created
    ON orders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order
    ON order_items (order_id);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_created
    ON stock_transfers (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_mutations_prod_wh_time
    ON stock_mutations (product_id, warehouse_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_low_stock_alerts_status
    ON low_stock_alerts (status, triggered_at DESC);
