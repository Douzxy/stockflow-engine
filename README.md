# StockFlow Engine

High-concurrency Multi-Warehouse Inventory, Order Checkout, and Demand Analytics backend system built as a polyglot microservices monorepo with **Go**, **Python FastAPI**, **PostgreSQL 16**, and **Redis 7**.

Designed to run locally with a single `docker compose up --build` command while remaining 100% cloud-ready for free-tier production hosting (**Neon PostgreSQL**, **Upstash Redis**, and **Render**).

---

## System Architecture

```mermaid
flowchart LR
    Client["Client / Swagger UI / k6"] -->|"REST JSON + JWT + Idempotency-Key"| GoAPI["Go Service: order-inventory-api (:8080)"]
    GoAPI -->|"ACID Tx + SELECT FOR UPDATE"| PG[("PostgreSQL 16 / Neon")]
    GoAPI -->|"Cache / Rate Limit / Idempotency"| Redis[("Redis 7 / Upstash TLS")]
    GoAPI -->|"XADD sf:events:stock"| Redis
    Redis -->|"XREADGROUP analytics-workers"| PyWorker["Python Service: analytics-service (:8000)"]
    PyWorker -->|"Low-Stock Alerts + Analytics + PDF/CSV"| PG
```

---

## Locked Tech Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Transactional Core** | Go 1.24+, Chi v5, `pgx/v5`, `go-redis/v9`, `golang-jwt/v5`, `bcrypt`, `log/slog`, `testify` | JWT RBAC auth, multi-warehouse stock management, deadlock-free order checkout & transfers, Redis caching, rate limiting, idempotency |
| **Analytics & Worker** | Python 3.12, FastAPI, Pydantic v2, `psycopg` v3 async, `redis-py` async, ReportLab, `pytest`, `httpx`, `ruff` | Redis Streams consumer, low-stock alert generator, demand forecasting (*days-of-stock* & reorder point), stock anomaly detection, CSV/PDF reports |
| **Primary Database** | PostgreSQL 16 (Local Docker / Neon Serverless) | Normalized relational schema (`users`, `warehouses`, `products`, `warehouse_stocks`, `orders`, `order_items`, `stock_transfers`, `stock_mutations`, `low_stock_alerts`) |
| **Cache & Broker** | Redis 7 (Local Docker / Upstash TLS) | Catalog cache, fixed-window/sliding rate limiter, idempotency cache, Redis Streams (`sf:events:stock`) |
| **Infra & QA** | Docker & Docker Compose, GitHub Actions CI, OpenAPI/Swagger, `k6` (`grafana/k6`) | Single-command local stack, automated `go test -race` + `pytest` CI, load/concurrency verification |

---

## Documentation Map

Read in this order before modifying code:

1. [AGENTS.md](./AGENTS.md) — Root AI & engineering constitution
2. [services/order-inventory-api/AGENTS.md](./services/order-inventory-api/AGENTS.md) — Go service rules
3. [services/analytics-service/AGENTS.md](./services/analytics-service/AGENTS.md) — Python FastAPI service rules
4. [docs/PRD.md](./docs/PRD.md) — Business problem, scope, and requirements
5. [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Database ERD, locking strategy, Redis topology
6. [docs/API_CONTRACT.md](./docs/API_CONTRACT.md) — Canonical REST endpoints & Redis Stream event schemas
7. [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) — Local Docker & Free-Tier Cloud (Neon + Upstash + Render) runbook
8. [docs/ADR/](./docs/ADR) — Architecture Decision Records
9. [docs/tickets/README.md](./docs/tickets/README.md) — Engineering ticket board & dependency graph

---

## Engineering Ticket Board

| Ticket | Title | Owner | Status |
| :--- | :--- | :--- | :--- |
| [TICKET-001](./docs/tickets/TICKET-001-infra-and-schema.md) | Infrastructure, Docker Compose, DB Schema & Seed | Infra / Shared | DONE |
| [TICKET-002](./docs/tickets/TICKET-002-go-auth-and-middleware.md) | Go Service Skeleton, JWT Auth, RBAC & Middleware | `order-inventory-api` | DONE |
| [TICKET-003](./docs/tickets/TICKET-003-go-catalog-and-redis-cache.md) | Warehouses, Products, Stocks & Redis Cache Layer | `order-inventory-api` | DONE |
| [TICKET-004](./docs/tickets/TICKET-004-go-orders-concurrency-and-transfer.md) | High-Concurrency Orders, Idempotency & Stock Transfers | `order-inventory-api` | DONE |
| [TICKET-005](./docs/tickets/TICKET-005-py-fastapi-and-stream-worker.md) | FastAPI Skeleton & Upstash-Safe Redis Streams Worker | `analytics-service` | DONE |
| [TICKET-006](./docs/tickets/TICKET-006-py-forecasting-anomaly-and-reports.md) | Demand Forecasting, Anomaly Detection & CSV/PDF Reports | `analytics-service` | DONE |
| [TICKET-007](./docs/tickets/TICKET-007-openapi-k6-and-ci.md) | OpenAPI Docs, k6 Load Test & GitHub Actions CI | Shared / QA | DONE |
| [TICKET-008](./docs/tickets/TICKET-008-cloud-deploy-and-hardening.md) | Free-Tier Cloud Deploy Blueprint (Neon + Upstash + Render) | Infra / Cloud | DONE |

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
- **Python Analytics Suite (`pytest -v`):** 8/8 tests passing (idempotent alert upsert/auto-resolve, demand forecast, z-score anomaly detection, ReportLab PDF & CSV exports)

---

## Local Quick Start & Demo Credentials

```bash
cp .env.example .env
make up
make migrate
make seed
docker compose up -d --build
```

- **Interactive Swagger UI (Go Order & Inventory API):** `http://localhost:8080/docs` (or custom `$ORDER_API_PORT/docs`)
- **Interactive Swagger UI (Python FastAPI Analytics):** `http://localhost:8000/docs`
- **Cloud Free-Tier Blueprint:** Deploy via [render.yaml](./render.yaml) with **Neon PostgreSQL** + **Upstash Redis** (see [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)).
- **Note:** If host port `8080` is already in use locally, override `ORDER_API_PORT=8081` in `.env`.
- **Demo Admin:** `admin@stockflow.dev` / `admin123456`
- **Demo Staff:** `staff@stockflow.dev` / `staff123456`
