# StockFlow Engine

High-concurrency Multi-Warehouse Inventory, Order Checkout, and Demand Analytics platform built as a polyglot microservices monorepo with **Next.js 15 (`shadcn/ui`)**, **Go**, **Python FastAPI**, **PostgreSQL 16**, and **Redis 7**.

Designed to run locally with a single `docker compose up --build` command while deployed 100% on free-tier cloud infrastructure (**Vercel**, **Neon PostgreSQL**, and **Upstash Redis**, with [render.yaml](./render.yaml) blueprint support).

> **Live Demo**
> - **Web Operational Console (Next.js 15 + `shadcn/ui`):** https://stockflow.edopriyatna.my.id
> - **Go Order & Inventory Swagger UI (`/docs`):** https://stockflow-api.edopriyatna.my.id/docs
> - **Python FastAPI Analytics Swagger UI (`/docs`):** https://stockflow-analytics.edopriyatna.my.id/docs
> - **Demo Login:** Admin `admin@stockflow.dev` / `admin123456` · Staff `staff@stockflow.dev` / `staff123456`

---

## System Architecture

```mermaid
flowchart LR
    WebUI["Next.js 15 Console (:3000)"] -->|"REST JSON + JWT + Idempotency-Key"| GoAPI["Go Service: order-inventory-api (:8080)"]
    WebUI -->|"Forecast + Alerts + CSV/PDF"| PyWorker["Python Service: analytics-service (:8000)"]
    Client["Swagger UI / k6"] -->|"REST JSON + JWT + Idempotency-Key"| GoAPI
    GoAPI -->|"ACID Tx + SELECT FOR UPDATE"| PG[("PostgreSQL 16 / Neon")]
    GoAPI -->|"Cache / Rate Limit / Idempotency"| Redis[("Redis 7 / Upstash TLS")]
    GoAPI -->|"XADD sf:events:stock"| Redis
    Redis -->|"XREADGROUP analytics-workers"| PyWorker
    PyWorker -->|"Low-Stock Alerts + Analytics + PDF/CSV"| PG
```

---

## Application & API Previews

### WMS Command Center (`/`)
KPI overview, Recharts Stock vs. Reorder chart with hub filter pills, Warehouse Capacity, Recent Orders, Open Alerts, and Low-Stock Reorder Queue.
![StockFlow WMS Command Center](./docs/screenshots/web-command-center.png)

### Inventory Catalog & Live Redis `X-Cache` Inspector (`/inventory`)
1-click category filter pills, sortable columns, live `X-Cache: HIT/MISS` inspection, and per-warehouse stock adjustment drawer.
![StockFlow Inventory Catalog & Redis X-Cache Inspector](./docs/screenshots/web-inventory-cache.png)

### Multi-Warehouse Order Checkout & Idempotency Replay (`/orders`)
Searchable `cmdk` warehouse/SKU comboboxes, visible `Idempotency-Key` with live **Idempotent Replay Verified** proof, and order history.
![StockFlow Multi-Warehouse Order Checkout & Idempotency Replay](./docs/screenshots/web-orders-idempotency.png)

### Demand Forecast, Z-Score Anomalies & Exports (`/analytics`)
Days-of-stock & reorder recommendations chart, `StockHealthBar` coverage matrix, z-score anomaly feed, and authenticated CSV/PDF exports.
![StockFlow Demand Forecast, Z-Score Anomalies & Exports](./docs/screenshots/web-analytics-forecast.png)

<details>
<summary><strong>Backend API Docs & Automated PDF Report Previews</strong> (Go Swagger UI, FastAPI Swagger UI, ReportLab PDF)</summary>

### Go Order & Inventory API (`/docs`)
![StockFlow Go Order and Inventory Swagger UI](./docs/screenshots/swagger-go-api.png)

### Python FastAPI Analytics, Alerts & Reports (`/docs`)
![StockFlow Python FastAPI Analytics Swagger UI](./docs/screenshots/swagger-python-api.png)

### Automated Multi-Warehouse Stock Report (`stock-summary.pdf`)
![StockFlow Automated Multi-Warehouse Stock Report PDF](./docs/screenshots/sample-stock-report.png)

</details>

---

## Tech Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Web Console (`apps/web`)** | Next.js 15, TypeScript (strict), Tailwind CSS v4, `shadcn/ui` (Radix UI + `cmdk`), TanStack Query v5 & Table v8, RHF + Zod, Recharts, Vitest, Playwright | Precision operational dashboard (`/`, `/inventory`, `/warehouses`, `/orders`, `/analytics`, `/alerts`) with Redis `X-Cache` inspector, Idempotency replay, RBAC UI, and authenticated CSV/PDF exports |
| **Transactional Core** | Go 1.24+, Chi v5, `pgx/v5`, `go-redis/v9`, `golang-jwt/v5`, `bcrypt`, `log/slog`, `testify` | JWT RBAC auth, multi-warehouse stock management, deadlock-free order checkout & transfers, Redis caching, rate limiting, idempotency |
| **Analytics & Worker** | Python 3.12, FastAPI, Pydantic v2, `psycopg` v3 async, `redis-py` async, ReportLab, `pytest`, `httpx`, `ruff` | Redis Streams consumer, low-stock alert generator, demand forecasting (*days-of-stock* & reorder point), stock anomaly detection, CSV/PDF reports |
| **Primary Database** | PostgreSQL 16 (Local Docker / Neon Serverless) | Normalized relational schema (`users`, `warehouses`, `products`, `warehouse_stocks`, `orders`, `order_items`, `stock_transfers`, `stock_mutations`, `low_stock_alerts`) |
| **Cache & Broker** | Redis 7 (Local Docker / Upstash TLS) | Catalog cache, fixed-window rate limiter, idempotency cache, Redis Streams (`sf:events:stock`) |
| **Infra & QA** | Docker & Docker Compose, GitHub Actions CI, OpenAPI 3.0 / Swagger UI, `k6` (`grafana/k6`), Vitest, Playwright E2E | Single-command local stack, automated `go test -race`, `pytest`, `Vitest`, `Playwright E2E` CI, load/concurrency verification |

---

## Measured Verification & Benchmark Results

Verified locally against PostgreSQL 16 + Redis 7 (`loadtests/checkout_concurrency.js`):

- **50 Parallel Checkout Race (`k6`, stock = `10`):**
  - `orders_created_201`: **10** (exact)
  - `orders_rejected_409`: **40** (`INSUFFICIENT_STOCK`)
  - `server_errors_5xx`: **0**
  - Final database stock: **0** (`51/51` checks passed, `0` overselling)
- **Redis Cached Catalog Read (`GET /api/v1/products/{id}`):** `p(95) = 620.25us` (`avg = 432.03us`)
- **Go Concurrency & Deadlock Suite (`go test -race ./...`):** 50-goroutine checkout race & 20-goroutine opposing warehouse transfer deadlock tests pass with zero data races
- **Python Analytics Suite (`pytest -v`):** 9/9 tests passing (idempotent alert upsert/auto-resolve, demand forecast, z-score anomaly detection, ReportLab PDF & CSV exports, TLS URI parsing)
- **Frontend Unit & Component Suite (`npm run test`, Vitest):** `6/6` test files, `13/13` tests passing (Zod envelope & header parsing, `409`/`422`/`429` error handling, RBAC UI gating, transfer validation, `Idempotency-Key` replay/conflict, authenticated Blob export)
- **End-to-End Browser Suite (`npx playwright test`):** `3/3` containerized Playwright E2E scenarios passing against live Next.js (`:3000`), Go (`:8081`), and Python (`:8000`) services (Admin/Staff RBAC & `X-Cache`, multi-warehouse checkout + Idempotency replay, Analytics chart & authenticated CSV/PDF exports)
- **Frontend Static & Production Build Checks:** `eslint .` (`0` errors/warnings), `tsc --noEmit` (`strict: true`, `0` errors), and `next build` (`11/11` routes) passing cleanly

---

## Local Quick Start & Demo Credentials

```bash
cp .env.example .env
make up
make migrate
make seed
docker compose up -d --build
```

- **Web Operational Console (Next.js):** `http://localhost:3000`
- **Interactive Swagger UI (Go Order & Inventory API):** `http://localhost:8080/docs` (or custom `$ORDER_API_PORT/docs`)
- **Interactive Swagger UI (Python FastAPI Analytics):** `http://localhost:8000/docs`
- **Cloud Free-Tier Blueprint:** Deploy via [render.yaml](./render.yaml) with **Neon PostgreSQL** + **Upstash Redis** (see [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)).
- **Note:** If host port `8080` is already in use locally, override `ORDER_API_PORT=8081` in `.env`.
- **Demo Admin:** `admin@stockflow.dev` / `admin123456`
- **Demo Staff:** `staff@stockflow.dev` / `staff123456`

---

## Documentation

- [Product Requirements (PRD)](./docs/PRD.md)
- [System Architecture & Database ERD](./docs/ARCHITECTURE.md)
- [API & Redis Streams Event Contract](./docs/API_CONTRACT.md)
- [Frontend Architecture & Design System](./docs/FRONTEND_DESIGN.md)
- [Local & Free-Tier Cloud Deployment Guide](./docs/DEPLOYMENT.md)
