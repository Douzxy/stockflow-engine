# System Architecture — StockFlow Engine

## 1. High-Level Topology

```mermaid
flowchart TB
    subgraph Clients
        SW["Swagger UI / curl / Postman"]
        K6["k6 Load Tester"]
    end

    subgraph Edge["Services (Local Docker Ports / Cloud Render Services)"]
        GO["order-inventory-api (Go + Chi)\n:8080\nAuth, Catalog, Stock, Orders, Transfers"]
        PY["analytics-service (Python + FastAPI)\n:8000\nForecast, Anomalies, Alerts, CSV/PDF + Worker"]
    end

    subgraph Data["Shared State (Docker Compose Locally / Neon + Upstash in Cloud)"]
        PG[("PostgreSQL 16 / Neon\nACID Store + Ledger")]
        RD[("Redis 7 / Upstash TLS\nCache + Rate Limit + Idempotency + Streams")]
    end

    SW --> GO
    SW --> PY
    K6 --> GO
    GO <-->|"pgxpool (SELECT FOR UPDATE)"| PG
    GO <-->|"go-redis (sf:cache / sf:rl / sf:idem)"| RD
    GO -->|"XADD sf:events:stock"| RD
    RD -->|"XREADGROUP BLOCK 5000"| PY
    PY -->|"psycopg async (Read Analytics / Write Alerts)"| PG
```

---

## 2. Database Schema (PostgreSQL 16 / Neon)

All tables live in `public` schema and are created via numbered SQL migrations under `migrations/`.

```mermaid
erDiagram
    users ||--o{ orders : places
    users ||--o{ stock_transfers : initiates
    users ||--o{ stock_mutations : audits
    warehouses ||--o{ warehouse_stocks : holds
    products ||--o{ warehouse_stocks : stored_in
    orders ||--|{ order_items : contains
    warehouses ||--o{ order_items : fulfills_from
    products ||--o{ order_items : ordered
    warehouses ||--o{ stock_transfers : source_or_target
    products ||--o{ stock_transfers : transfers
    warehouses ||--o{ stock_mutations : occurs_at
    products ||--o{ stock_mutations : tracks
    warehouses ||--o{ low_stock_alerts : triggers
    products ||--o{ low_stock_alerts : alerts_for

    users {
        uuid id PK
        text email UK
        text password_hash
        text full_name
        text role "admin | staff"
        timestamptz created_at
    }

    warehouses {
        uuid id PK
        text code UK
        text name
        text city
        boolean is_active
        timestamptz created_at
    }

    products {
        uuid id PK
        text sku UK
        text name
        text category
        bigint unit_price "minor units / IDR integer >= 0"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    warehouse_stocks {
        uuid id PK
        uuid warehouse_id FK
        uuid product_id FK
        integer quantity "CHECK (quantity >= 0)"
        integer min_threshold "CHECK (min_threshold >= 0)"
        timestamptz updated_at
    }

    orders {
        uuid id PK
        text order_number UK
        uuid user_id FK
        text status "confirmed | cancelled"
        bigint total_amount
        text idempotency_key
        timestamptz created_at
    }

    order_items {
        uuid id PK
        uuid order_id FK
        uuid warehouse_id FK
        uuid product_id FK
        integer quantity "CHECK (quantity > 0)"
        bigint unit_price
    }

    stock_transfers {
        uuid id PK
        uuid from_warehouse_id FK
        uuid to_warehouse_id FK
        uuid product_id FK
        integer quantity "CHECK (quantity > 0)"
        uuid initiated_by FK
        text note
        timestamptz created_at
    }

    stock_mutations {
        uuid id PK
        uuid warehouse_id FK
        uuid product_id FK
        text mutation_type "order_out | adjustment_in | adjustment_out | transfer_in | transfer_out"
        integer delta
        integer balance_after
        text reference_type "order | transfer | adjustment"
        uuid reference_id
        uuid actor_id FK
        text note
        timestamptz created_at
    }

    low_stock_alerts {
        uuid id PK
        uuid warehouse_id FK
        uuid product_id FK
        integer current_quantity
        integer min_threshold
        text status "open | resolved"
        text last_event_id
        timestamptz triggered_at
        timestamptz resolved_at
    }
```

### Key Constraints & Indexes
- `warehouse_stocks`: `UNIQUE (warehouse_id, product_id)`, `CHECK (quantity >= 0)`, `CHECK (min_threshold >= 0)`.
- `orders`: `UNIQUE (user_id, idempotency_key)` where `idempotency_key IS NOT NULL` (DB-level backup behind Redis idempotency).
- `stock_transfers`: `CHECK (from_warehouse_id <> to_warehouse_id)`, `CHECK (quantity > 0)`.
- `low_stock_alerts`: Partial unique index `CREATE UNIQUE INDEX uq_open_alert ON low_stock_alerts(warehouse_id, product_id) WHERE status = 'open'` so duplicate open alerts are impossible even under at-least-once event redelivery.
- Analytical indexes: `idx_stock_mutations_prod_wh_time ON stock_mutations (product_id, warehouse_id, created_at DESC)`, `idx_orders_created ON orders (created_at DESC)`.

---

## 3. Concurrency, Idempotency & Deadlock Prevention

### 3.1 Multi-Item Order Checkout Flow
1. Extract `Idempotency-Key` header + compute `request_hash = sha256(body)`.
2. Check Redis `sf:idem:<user_id>:<key>`:
   - Cache hit & `status == "done"` & hash matches → return cached HTTP status + JSON body immediately.
   - Cache hit & `status == "done"` & hash differs → return `422 Unprocessable Entity`.
   - Cache hit & `status == "processing"` → return `409 Conflict`.
   - Miss → `SET sf:idem:<user_id>:<key> '{"status":"processing"}' EX 86400 NX`.
3. Sort all requested items deterministically by `(warehouse_id ASC, product_id ASC)` and aggregate quantities if the caller repeats the same `(warehouse_id, product_id)` pair.
4. Start PostgreSQL transaction (`BEGIN`):
   - Acquire pessimistic locks in sorted order via `SELECT ... FROM warehouse_stocks WHERE (warehouse_id, product_id) IN (...) ORDER BY warehouse_id ASC, product_id ASC FOR UPDATE`.
   - Lock `products` pricing via `SELECT id, unit_price, is_active FROM products WHERE id = ANY($1)`.
   - Validate all stock rows exist and `stock.quantity >= requested_qty` (otherwise rollback, delete Redis processing key, and return `409 INSUFFICIENT_STOCK`).
   - Update `warehouse_stocks.quantity = quantity - requested_qty`, insert `orders`, `order_items`, and `stock_mutations` (`mutation_type = 'order_out'`).
   - Commit transaction.
5. Invalidate product/stock cache keys in Redis (`sf:cache:products:*`), store final HTTP 201 JSON payload in `sf:idem:<user_id>:<key>` (`TTL 24h`), and `XADD sf:events:stock` for each mutated item.

### 3.2 Deadlock-Free Inter-Warehouse Transfer Flow
Suppose Transfer A moves SKU-1 from `WH-A -> WH-B` and Transfer B simultaneously moves SKU-1 from `WH-B -> WH-A`.
- Both transactions sort the pair `(from_warehouse_id, product_id)` vs `(to_warehouse_id, product_id)` by `warehouse_id ASC, product_id ASC` before issuing `SELECT ... FOR UPDATE`.
- Because both acquire row locks in identical order (`WH-A` first, then `WH-B`), cyclic deadlocks are mathematically impossible.
- If destination `(to_warehouse_id, product_id)` does not yet have a `warehouse_stocks` row, `INSERT ... ON CONFLICT DO NOTHING` is executed or locked cleanly before updating `quantity`.

---

## 4. Redis Keyspace & Streams Design

| Key Pattern | Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `sf:cache:products:version` | String (int) | None | Cache-busting version counter incremented on any product/stock write |
| `sf:cache:products:list:v{ver}:...` | String (JSON) | 60s | Cached paginated catalog listing |
| `sf:cache:product:{id}` | String (JSON) | 120s | Cached product detail + warehouse stock breakdown |
| `sf:rl:{scope}:{identifier}` | String (int) | 60s | Fixed-window rate limiter (`INCR` + `EXPIRE`) |
| `sf:idem:{user_id}:{key}` | String (JSON) | 24h | Order idempotency state (`processing` / cached `response`) |
| `sf:events:stock` | Stream (`MAXLEN ~ 10000`) | Stream cap | Domain events emitted by Go (`stock.mutated`, `order.created`, `stock.transferred`) |

### Streams Consumer Group (`analytics-workers`)
- Python worker reads via `XREADGROUP GROUP analytics-workers <consumer_name> COUNT 10 BLOCK 5000 STREAMS sf:events:stock >`.
- `BLOCK 5000` means an idle worker uses ~12 commands/minute (~520K/month max if running 24/7 — can be tuned to `BLOCK 15000` or disabled on idle web demos via `STREAM_WORKER_ENABLED` for Upstash 500K/month safety; see `docs/DEPLOYMENT.md`).
