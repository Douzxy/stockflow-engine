# TICKET-008: Free-Tier Cloud Deploy Blueprint (Neon + Upstash + Render) & Hardening

- **ID:** TICKET-008
- **Service / Area:** Infra / Cloud (`render.yaml`, `docs/`, `README.md`)
- **Priority:** P1
- **Dependencies:** TICKET-007
- **Status:** DONE

---

## Context & Objective

Package the repository for 1-click free-tier cloud deployment on **Render** connected to **Neon PostgreSQL** and **Upstash Redis**, verify TLS database/Redis drivers end-to-end, perform final security & hygiene audit (zero secrets, non-root containers, clean `README.md` with measured benchmark results), and prepare the repository for public showcase.

---

## In Scope
- `render.yaml` Blueprint defining two Docker web services:
  - `stockflow-order-api` (`services/order-inventory-api/Dockerfile`, `healthCheckPath: /healthz`)
  - `stockflow-analytics-api` (`services/analytics-service/Dockerfile`, `healthCheckPath: /healthz`, `STREAM_BLOCK_MS: 15000`)
  - Shared `JWT_SECRET` sync + prompted `DATABASE_URL` & `REDIS_URL` (`sync: false`).
- Verify `order-inventory-api` and `analytics-service` TLS connection handling with `sslmode=require` (Neon) and `rediss://` (Upstash).
- Docker container hardening: non-root user in both Dockerfiles, minimal image footprint, `.dockerignore` files per service.
- Final `README.md` polish: measured `k6` benchmark results, quick-start curl walkthrough (Register/Login -> Adjust/Transfer -> Concurrent Order -> Forecast/Report), and cloud deploy instructions.

## Out of Scope
- Paid Kubernetes/Terraform multi-region clusters or custom domain DNS management.

---

## Technical Implementation Notes
- Validate `render.yaml` schema against Render Blueprint specification (`services`, `type: web`, `runtime: docker`, `dockerfilePath`, `dockerContext`, `plan: free`).
- Confirm neither Dockerfile runs as `root` in final runtime stage (`USER appuser`).
- Verify zero real credentials exist in `git diff`, `.env.example`, or `render.yaml`.

---

## Edge Cases
- TLS connection strings with query params (`?sslmode=require&channel_binding=require`) parse cleanly in both Go `pgxpool` and Python `psycopg`.
- Upstash `rediss://` URL parses cleanly in both Go `go-redis/v9` and Python `redis.asyncio`.
- Render dynamic `$PORT` overrides default `8080`/`8000` inside both containers.

---

## Acceptance Criteria
- [x] `docker compose build` builds hardened non-root images cleanly.
- [x] Running full stack (`docker compose up -d`) + full smoke test + `go test -race` + `pytest` + `k6` all pass after final edits.
- [x] Both services bind dynamically when tested with custom `PORT` env override.
- [x] `render.yaml` and `docs/DEPLOYMENT.md` are complete and verified free of secrets.

---

## Verification Commands

```bash
docker compose build
cd services/order-inventory-api && go test -race ./...
cd ../analytics-service && ruff check . && pytest -v
```
