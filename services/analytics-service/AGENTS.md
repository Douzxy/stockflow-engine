# `analytics-service` Guardrails (Python FastAPI Service)

This file supplements the root [AGENTS.md](../../AGENTS.md) for all work inside `services/analytics-service`.

---

## 1. Directory Layout (`src/analytics`)

```text
services/analytics-service/
├── AGENTS.md
├── Dockerfile
├── pyproject.toml                  # dependencies, pytest, ruff config
└── src/
    └── analytics/
        ├── __init__.py
        ├── main.py                 # FastAPI app, lifespan (PG pool + Redis + stream worker)
        ├── config.py               # Pydantic settings (PORT, DATABASE_URL, REDIS_URL, CORS_ORIGINS)
        ├── db.py                   # psycopg_pool.AsyncConnectionPool (TLS/Neon ready)
        ├── redis_client.py         # redis.asyncio client (supports redis:// & rediss:// TLS)
        ├── worker.py               # Redis Streams consumer group (sf:events:stock -> analytics-workers)
        ├── schemas/                # Pydantic v2 response & event schemas
        ├── services/               # forecasting, anomaly detection, alert persistence, PDF/CSV generation
        └── routers/                # health, alerts, forecast, anomalies, reports
└── tests/
    ├── conftest.py
    ├── test_health.py
    ├── test_worker.py
    ├── test_forecasting.py
    ├── test_anomalies.py
    └── test_reports.py
```

---

## 2. Locked Libraries & Standards

- **Python Version:** 3.12+
- **Web & Validation:** `fastapi`, `uvicorn[standard]`, `pydantic>=2`, `pydantic-settings`.
- **PostgreSQL Driver:** `psycopg[binary,pool]` (async `AsyncConnectionPool`, raw parameterized SQL `%s` — never f-string SQL!).
- **Redis Client:** `redis>=5` (`redis.asyncio.from_url(REDIS_URL, decode_responses=True)` — handles both local `redis://` and Upstash `rediss://` TLS natively).
- **Reports:** Standard `csv` + `reportlab` for deterministic, zero-system-font-dependency PDF export.
- **QA & Testing:** `pytest`, `pytest-asyncio`, `httpx`, `ruff`.

---

## 3. Upstash-Safe Redis Streams Worker Rules

1. **Consumer Group Setup:**
   - Stream: `sf:events:stock`
   - Group: `analytics-workers`
   - Ensure group creation on startup with `XGROUP CREATE sf:events:stock analytics-workers 0 MKSTREAM` (ignore `BUSYGROUP` error cleanly).
2. **Quota & Backoff Discipline:**
   - Use blocking reads: `XREADGROUP ... COUNT 10 BLOCK 5000` (5-second block avoids idle spin and protects Upstash monthly command limits).
   - Can also support `STREAM_WORKER_ENABLED=true|false` env toggle so tests or serverless scaling stay clean.
   - If Redis connection drops, apply exponential backoff (`1s -> 2s -> 5s -> max 30s`) before retrying.
3. **Idempotent Processing & ACK:**
   - Only call `XACK` AFTER processing succeeds and any `low_stock_alerts` write commits to PostgreSQL.
   - Use event deduplication (`event_id` or `(warehouse_id, product_id)` open-alert upsert) so redelivered messages never create duplicate active low-stock alerts.
4. **PostgreSQL Ownership Boundaries:**
   - Read-only queries on `warehouses`, `products`, `warehouse_stocks`, `orders`, `order_items`, `stock_mutations`.
   - Write ONLY to `low_stock_alerts`. Never mutate stock balances or orders from `analytics-service`.
5. **Cloud Binding:**
   - Read `PORT` env var (default `8000`) and bind `0.0.0.0:$PORT`. Expose `/healthz` and `/readyz` (pings PG + Redis) plus `/docs` (Swagger UI).

---

## 4. Verification Commands

Run inside `services/analytics-service`:

```bash
ruff check .
pytest -v
```
