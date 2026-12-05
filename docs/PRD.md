# Product Requirements Document (PRD) — StockFlow Engine

## 1. Executive Summary

**StockFlow Engine** is a production-grade backend platform for **Multi-Warehouse Inventory, Order Checkout, and Demand Analytics**. It solves the highest-risk backend failures faced by retail chains, omnichannel e-commerce stores, distributors, and SaaS ERP vendors: concurrent overselling, duplicate network checkout submissions, database read exhaustion, reactive stockouts, and slow operational reporting.

It exposes RESTful JSON APIs backed by interactive **OpenAPI / Swagger UI** documentation across two focused microservices:
- **`order-inventory-api` (Go):** High-concurrency transactional core (`:8080`)
- **`analytics-service` (Python FastAPI):** Async event worker, demand forecasting, anomaly detection, and CSV/PDF reporting (`:8000`)

---

## 2. Problem Statements

| Pain Point | What Happens in Naive CRUD Apps | How StockFlow Engine Solves It |
| :--- | :--- | :--- |
| **Overselling / Race Conditions** | Two buyers order the last 1 unit simultaneously; both succeed and stock becomes `-1`. | PostgreSQL ACID transaction with deterministic `SELECT ... FOR UPDATE` row locking + `CHECK (quantity >= 0)` constraint. |
| **Duplicate Submits** | Slow mobile network causes user or webhook to retry `POST /orders`, deducting stock twice. | Mandatory `Idempotency-Key` header stored in Redis (`sf:idem:*`) replays the original response or rejects payload mismatches. |
| **Read Bottlenecks & Abuse** | High-traffic catalog reads overwhelm PostgreSQL; bots spam endpoints. | Redis catalog caching with automatic write invalidation + Redis fixed-window rate limiting per user/IP. |
| **Reactive Stockouts & Manual Reports** | Teams discover zero stock only after failed orders; CSV/PDF exports block transactional DB threads. | Go publishes mutation events asynchronously to Redis Streams; Python FastAPI worker generates low-stock alerts, forecasts *days-to-stockout*, flags anomalies, and builds CSV/PDF exports out-of-band. |

---

## 3. Target Users & Roles

1. **`admin`:**
   - Full CRUD over warehouses, products, and warehouse stock thresholds/adjustments.
   - Can place orders, execute inter-warehouse stock transfers, inspect analytics, acknowledge/resolve low-stock alerts, and export reports.
2. **`staff`:**
   - Can browse warehouses/products/stocks, create orders (`POST /api/v1/orders`), read order details, and view analytics/alerts/reports.
   - Blocked (`403 Forbidden`) from modifying master catalog prices, creating warehouses, performing manual administrative stock overrides, or deleting records.

---

## 4. Functional Requirements

### 4.1 Transactional Core (`order-inventory-api`)
- **FR-1 Auth & RBAC:** Register, login with JWT HS256 bearer token, inspect current user (`/auth/me`), enforce `admin` / `staff` permissions.
- **FR-2 Multi-Warehouse Catalog:** Manage warehouses (`code`, `name`, `city`), products (`sku`, `name`, `unit_price`, `category`), and per-warehouse inventory rows (`quantity`, `min_threshold`) with Redis catalog caching.
- **FR-3 Stock Adjustments:** Explicit audited stock top-up / adjustment endpoint recording an immutable `stock_mutations` ledger entry and emitting a `stock.mutated` event.
- **FR-4 Multi-Item Order Checkout:** Deduct stock atomically across one or more `(warehouse_id, product_id)` pairs inside a single PostgreSQL transaction with `Idempotency-Key` protection and `order.created` event publishing.
- **FR-5 Inter-Warehouse Stock Transfer:** Move stock atomically between `source_warehouse_id` and `target_warehouse_id` with deadlock-free lock ordering, ledger audit entries (`transfer_out` + `transfer_in`), and `stock.transferred` event publishing.

### 4.2 Analytics & Async Worker (`analytics-service`)
- **FR-6 Low-Stock Alert Worker:** Consume `sf:events:stock` via Redis consumer group `analytics-workers` and persist open alerts when `quantity <= min_threshold`, plus resolve alerts automatically when stock is replenished above threshold.
- **FR-7 Demand Forecasting:** Calculate average daily outflow over a lookback window (default `30` days), `days_until_stockout`, `recommended_reorder_qty` (covering target 14-day buffer), and urgency level (`critical`, `warning`, `healthy`).
- **FR-8 Anomaly Detection:** Compute mean and population standard deviation (`stddev`) over historical daily outflow per product/warehouse and flag abnormal single mutations or spike days (`z_score >= 2.0`).
- **FR-9 Reporting Export:** Generate streaming CSV (`text/csv`) and formatted multi-row PDF (`application/pdf` via ReportLab) stock & movement summary reports.

---

## 5. Non-Functional Requirements

- **Correctness:** 0% overselling under 50+ parallel checkout requests against limited stock (`k6` & `go test -race` verified).
- **Observability:** Structured JSON logs with `X-Request-ID` propagation, plus `/healthz` (liveness) and `/readyz` (PostgreSQL + Redis readiness) on both services.
- **Environment Portability:** Runs cleanly via `docker compose up --build` locally AND deploys cleanly on free-tier **Neon PostgreSQL**, **Upstash Redis (`rediss://`)**, and **Render** without code changes.
- **Security:** Parameterized SQL only, `bcrypt` password hashing, JWT signature verification, non-root Docker containers, zero secrets in version control.

---

## 6. Explicit Non-Goals (v1)

- No browser frontend UI (API + interactive Swagger UI + OpenAPI specs only).
- No real third-party payment gateway integration (Midtrans/Xendit webhooks are out of scope; orders record `total_amount` and status `confirmed`).
- No multi-tenant `organization_id` isolation in v1 (single company multi-warehouse deployment).
