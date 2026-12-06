# Engineering Ticket Board — StockFlow Engine

Every feature is broken into atomic, sequentially executable engineering tickets. Complete one ticket fully—including all Acceptance Criteria and Verification Commands—before starting the next.

---

## Dependency Graph

```mermaid
flowchart LR
    T1["TICKET-001\nInfra & DB Schema"] --> T2["TICKET-002\nGo Auth & Middleware"]
    T2 --> T3["TICKET-003\nGo Catalog & Redis Cache"]
    T3 --> T4["TICKET-004\nGo Orders & Transfers"]
    T1 --> T5["TICKET-005\nFastAPI & Stream Worker"]
    T4 --> T5
    T5 --> T6["TICKET-006\nForecasting, Anomalies & Reports"]
    T4 --> T7["TICKET-007\nOpenAPI, k6 & CI"]
    T6 --> T7
    T7 --> T8["TICKET-008\nCloud Deploy Blueprint (Neon/Upstash/Render)"]
    T7 --> T9["TICKET-009\nWeb Scaffold, Design System & API Client"]
    T9 --> T10["TICKET-010\nAuth, RBAC Shell & Command Center"]
    T10 --> T11["TICKET-011\nInventory, Cache, Warehouses & Transfers"]
    T11 --> T12["TICKET-012\nOrders, Idempotency Replay & History"]
    T10 --> T13["TICKET-013\nAnalytics, Alerts & CSV/PDF Exports"]
    T12 --> T14["TICKET-014\nWeb E2E Tests, Docker & CI"]
    T13 --> T14
```

---

## Ticket Summary

| ID | Title | Owner | Priority | Dependencies | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| [TICKET-001](./TICKET-001-infra-and-schema.md) | Infrastructure, Docker Compose, DB Schema & Demo Seed | Infra / Shared | P0 | None | DONE |
| [TICKET-002](./TICKET-002-go-auth-and-middleware.md) | Go Service Skeleton, JWT Auth, RBAC & Rate Limit | `order-inventory-api` | P0 | TICKET-001 | DONE |
| [TICKET-003](./TICKET-003-go-catalog-and-redis-cache.md) | Warehouses, Products, Stocks & Redis Cache Layer | `order-inventory-api` | P0 | TICKET-002 | DONE |
| [TICKET-004](./TICKET-004-go-orders-concurrency-and-transfer.md) | Concurrency-Safe Order Checkout, Idempotency & Transfers | `order-inventory-api` | P0 | TICKET-003 | DONE |
| [TICKET-005](./TICKET-005-py-fastapi-and-stream-worker.md) | FastAPI Skeleton & Upstash-Safe Redis Streams Worker | `analytics-service` | P0 | TICKET-001, TICKET-004 | DONE |
| [TICKET-006](./TICKET-006-py-forecasting-anomaly-and-reports.md) | Demand Forecasting, Anomaly Detection & CSV/PDF Reports | `analytics-service` | P1 | TICKET-005 | DONE |
| [TICKET-007](./TICKET-007-openapi-k6-and-ci.md) | OpenAPI Docs, k6 Concurrency Load Test & GitHub Actions CI | Shared / QA | P1 | TICKET-004, TICKET-006 | DONE |
| [TICKET-008](./TICKET-008-cloud-deploy-and-hardening.md) | Cloud Blueprint (Neon + Upstash + Render) & Security Hardening | Infra / Cloud | P1 | TICKET-007 | DONE |
| [TICKET-009](./TICKET-009-web-scaffold-design-system-and-api-client.md) | Next.js 15 Scaffold, Design System Tokens & Typed API Client | `apps/web` | P0 | TICKET-007 | DONE |
| [TICKET-010](./TICKET-010-web-auth-rbac-and-app-shell.md) | Authentication, RBAC Context, App Shell & Command Center (`/`) | `apps/web` | P0 | TICKET-009 | DONE |
| [TICKET-011](./TICKET-011-web-inventory-warehouses-and-transfers.md) | Inventory Catalog, Redis Cache Inspector, Warehouses & Transfers | `apps/web` | P0 | TICKET-010 | DONE |
| [TICKET-012](./TICKET-012-web-orders-idempotency-and-history.md) | Multi-Warehouse Order Checkout, Idempotency Replay & History (`/orders`) | `apps/web` | P0 | TICKET-011 | DONE |
| [TICKET-013](./TICKET-013-web-analytics-alerts-and-reports.md) | Demand Forecast, Anomaly Detection, Low-Stock Alerts & Exports | `apps/web` | P1 | TICKET-010 | DONE |
| [TICKET-014](./TICKET-014-web-tests-docker-and-ci.md) | Web E2E Tests, Multi-Stage Dockerfile, Compose Integration & CI | `apps/web` / Infra | P1 | TICKET-012, TICKET-013 | DONE |
