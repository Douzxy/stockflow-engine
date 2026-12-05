# ADR-001: Polyglot Architecture — Go Core + Python FastAPI Analytics

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

StockFlow Engine needs both:
1. Low-latency, race-condition-safe transactional writes under high concurrent load (checkouts, stock locks, rate limiting).
2. Analytical aggregations (rolling average daily demand, standard deviation anomaly detection), background worker processing, and PDF/CSV operational reports.

## Decision

Split the backend into two clean microservices inside one monorepo:
- **`order-inventory-api` (Go + Chi + `pgx/v5` + `go-redis/v9`):** Owns auth, catalog CRUD, cache, rate limiting, idempotent order checkout, and inter-warehouse transfers.
- **`analytics-service` (Python 3.12 + FastAPI + `psycopg` + `reportlab`):** Owns async Redis Streams consumption (`low_stock_alerts`), demand forecasting, anomaly detection, and CSV/PDF reporting.

Both share a single PostgreSQL 16 database (with clear write-ownership boundaries) and share the same HS256 `JWT_SECRET` so clients log in once.

## Consequences

- **Positive:** Each language solves the workload it excels at in real-world industry teams; strong portfolio signal showing practical polyglot design without forced duplication.
- **Negative:** Requires two Docker builds and strict contract discipline (`docs/API_CONTRACT.md`) so schemas and JWT claims stay synchronized.
