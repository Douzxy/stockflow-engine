# TICKET-007: OpenAPI Docs, k6 Concurrency Load Test & GitHub Actions CI

- **ID:** TICKET-007
- **Service / Area:** Shared / QA (`order-inventory-api`, `loadtests/`, `.github/workflows/`)
- **Priority:** P1
- **Dependencies:** TICKET-004, TICKET-006
- **Status:** DONE

---

## Context & Objective

Deliver interactive API documentation on the Go service, a reproducible `k6` concurrency & latency verification script, and an automated GitHub Actions CI pipeline running `go vet`, `go test -race`, `ruff`, `pytest`, and Docker image builds cleanly.

---

## In Scope
- Go interactive API docs matching [docs/API_CONTRACT.md](../API_CONTRACT.md):
  - `GET /openapi.yaml` serving the complete OpenAPI 3.0 spec embedded via `//go:embed`.
  - `GET /docs` serving Swagger UI pointed at `/openapi.yaml`.
- `loadtests/checkout_concurrency.js`:
  - `k6` script that seeds/sets target SKU stock (via admin token), fires `50` parallel VU checkout requests for qty `1` against stock `10`, and asserts **exact 10 HTTP 201 responses, exact 40 HTTP 409 (`INSUFFICIENT_STOCK`) responses, zero 5xx errors**, plus cached `GET /api/v1/products` p95 latency threshold.
- `.github/workflows/ci.yml`:
  - PostgreSQL 16 + Redis 7 service containers.
  - Applies `migrations/001_initial_schema.sql` & `002_seed_demo.sql`.
  - Runs Go `go vet ./...` + `go test -race ./...`.
  - Runs Python `ruff check .` + `pytest -v`.
  - Builds Docker images for both services.

## Out of Scope
- Live CD deployment pipelines (`TICKET-008` configures Blueprint deployment).

---

## Technical Implementation Notes
- Since `k6` is not preinstalled globally on the host OS, document and verify running it cleanly via Docker: `docker run --rm --network host -v $(pwd)/loadtests:/scripts grafana/k6 run /scripts/checkout_concurrency.js`.
- Keep Swagger UI self-contained (standard CDN HTML pointing at `/openapi.yaml`, no broken relative asset paths).

---

## Edge Cases
- `openapi.yaml` must document security scheme (`BearerAuth`), `Idempotency-Key` header on `POST /api/v1/orders`, and exact error envelopes.
- `k6` concurrency script must use unique `Idempotency-Key` per virtual user request during the race test AND run a dedicated idempotency replay check.

---

## Acceptance Criteria
- [x] `GET http://localhost:8080/docs` loads Swagger UI and renders all Go endpoints cleanly.
- [x] `GET http://localhost:8000/docs` loads FastAPI Swagger UI cleanly.
- [x] Running `k6` against local Docker Compose confirms **0 overselling** (10 succeeded / 40 failed / final stock 0) and **0 server errors (5xx)**.
- [x] `.github/workflows/ci.yml` syntax is valid and passes all local equivalents (`go vet`, `go test -race`, `ruff`, `pytest`).

---

## Verification Commands

```bash
docker compose up -d --build
curl -fsS http://localhost:8080/openapi.yaml | head -n 20
docker run --rm --network host -v "$(pwd)/loadtests:/scripts" grafana/k6 run /scripts/checkout_concurrency.js
```
