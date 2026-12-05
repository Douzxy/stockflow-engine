# TICKET-005: FastAPI Skeleton & Upstash-Safe Redis Streams Worker

- **ID:** TICKET-005
- **Service / Area:** `services/analytics-service`
- **Priority:** P0
- **Dependencies:** TICKET-001, TICKET-004
- **Status:** DONE

---

## Context & Objective

Bootstrap `analytics-service` (Python 3.12 + FastAPI) matching `services/analytics-service/AGENTS.md`, integrate HS256 JWT verification compatible with tokens issued by `order-inventory-api`, build `/healthz`, `/readyz`, `/api/v1/alerts`, `/api/v1/alerts/{id}/resolve`, and run the Upstash-safe async Redis Streams worker (`sf:events:stock` -> `analytics-workers`).

---

## In Scope
- `services/analytics-service/pyproject.toml` + `Dockerfile` (non-root Python 3.12-slim image, binds `$PORT` / `8000`).
- `config.py`, `db.py` (`psycopg_pool.AsyncConnectionPool`), `redis_client.py` (`redis.asyncio`, TLS `rediss://` ready).
- JWT verification dependency reading `JWT_SECRET` + `RequireAdmin` dependency for `PATCH /api/v1/alerts/{id}/resolve`.
- Background worker (`worker.py`) started via FastAPI `lifespan`:
  - Ensures consumer group `analytics-workers` on `sf:events:stock`.
  - Reads with `XREADGROUP ... COUNT 10 BLOCK <STREAM_BLOCK_MS>` (default `5000`).
  - Processes `stock.mutated`, `order.created`, and `stock.transferred` items:
    - If `balance_after <= min_threshold`: upsert open alert in `low_stock_alerts` (`ON CONFLICT (warehouse_id, product_id) WHERE status = 'open' DO UPDATE ...`).
    - If `balance_after > min_threshold`: resolve any existing open alert for `(warehouse_id, product_id)` (`status = 'resolved', resolved_at = now()`).
  - Calls `XACK` only after DB transaction commits.
- Endpoints:
  - `GET /healthz`, `GET /readyz`, `GET /docs`
  - `GET /api/v1/alerts` (`?status=open|resolved&warehouse_id=`)
  - `PATCH /api/v1/alerts/{id}/resolve` (`admin` only)

## Out of Scope
- Demand forecasting, anomaly detection, and CSV/PDF reports (`TICKET-006`).

---

## Technical Implementation Notes
- Respect `STREAM_WORKER_ENABLED` env flag so unit tests can toggle background task cleanly while testing event handler functions directly AND via integration test.
- Exponential retry backoff on transient Redis stream failures (`1s -> 2s -> 5s -> 30s max`) so Upstash free-tier quotas are never burned by tight retry loops.
- Use `PyJWT` (or `python-jose` / explicit HMAC verification—lock `PyJWT>=2.8` in `pyproject.toml`) to verify HS256 JWTs signed by Go.

---

## Edge Cases
- Redelivering the exact same Stream event twice does NOT create a second open alert in `low_stock_alerts`.
- Restocking above `min_threshold` automatically transitions an existing `open` alert to `resolved`.
- Malformed JSON payload in a stream entry is logged with context and dead-lettered/acknowledged safely without crashing the worker loop.

---

## Acceptance Criteria
- [x] `GET /healthz` and `GET /readyz` return `200` with live Postgres + Redis.
- [x] Publishing a low-stock `order.created` event from Go triggers an `open` row in `low_stock_alerts` visible via `GET /api/v1/alerts`.
- [x] Restocking via `POST /api/v1/stocks/adjust` automatically resolves the alert.
- [x] Reprocessing an identical event creates zero duplicate alerts.
- [x] `ruff check .` and `pytest -v` pass cleanly.

---

## Verification Commands

```bash
cd services/analytics-service
ruff check .
pytest -v
```
