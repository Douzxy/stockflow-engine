# TICKET-001: Infrastructure, Docker Compose, DB Schema & Demo Seed

- **ID:** TICKET-001
- **Service / Area:** Infra / Shared (`migrations/`, `docker-compose.yml`, `.env.example`)
- **Priority:** P0 (Blocker)
- **Dependencies:** None
- **Status:** DONE

---

## Context & Objective

Establish the reproducible local infrastructure (`PostgreSQL 16` + `Redis 7`), shared `.env.example`, numbered SQL migrations implementing the exact ERD in [docs/ARCHITECTURE.md](../ARCHITECTURE.md), and idempotent demo seed data (admin user, staff user, 2 warehouses, sample products, initial stock, and 14 days of synthetic mutation history for analytics).

---

## In Scope
- `.env.example` documenting all required local & cloud env variables.
- `docker-compose.yml` running `postgres:16-alpine`, `redis:7-alpine`, and placeholder/service targets for `order-inventory-api` and `analytics-service` with healthchecks and persistent volumes.
- `migrations/001_initial_schema.sql`: all 9 tables, constraints (`CHECK (quantity >= 0)`, unique constraints, partial unique open-alert index), and indexes.
- `migrations/002_seed_demo.sql`: idempotent (`ON CONFLICT DO NOTHING`) realistic Indonesian multi-warehouse seed data (Jakarta & Surabaya hubs, SKUs, admin + staff accounts, and 14-day historical mutations for forecasting/anomaly demos).
- `Makefile` (or root helper script) for `up`, `down`, `migrate`, `seed`, `test`.

## Out of Scope
- Go or Python application business logic (handled in `TICKET-002` and `TICKET-005`).

---

## Technical Implementation Notes
- Ensure `migrations/001_initial_schema.sql` runs cleanly on BOTH local Docker Postgres and **Neon PostgreSQL 16/18** without superuser-only extensions (`uuid-ossp` or `pgcrypto` `gen_random_uuid()` works cleanly on Neon).
- Hash demo user passwords in `002_seed_demo.sql` using valid `bcrypt` hashes (`$2a$10$...`) and document demo credentials clearly in `README.md`.
- Attach healthchecks to `postgres` (`pg_isready`) and `redis` (`redis-cli ping`) in `docker-compose.yml`.

---

## Edge Cases
- Running migrations twice must NOT fail or duplicate demo warehouses, products, or alerts.
- `001_initial_schema.sql` must reject negative stock insertion at the DB level (`CHECK (quantity >= 0)`).

---

## Acceptance Criteria
- [x] `docker compose up -d postgres redis` starts healthy PostgreSQL 16 and Redis 7 containers.
- [x] Running `001_initial_schema.sql` creates all 9 tables and indexes without errors or warnings.
- [x] Running `002_seed_demo.sql` twice succeeds idempotently with seeded warehouses, products, stocks, users, and historical mutations.
- [x] Attempting `INSERT INTO warehouse_stocks ... VALUES (..., -1)` fails with PostgreSQL check violation (`23514`).

---

## Verification Commands

```bash
docker compose up -d postgres redis
docker compose ps
docker compose exec -T postgres psql -U stockflow -d stockflow -c "\dt"
docker compose exec -T postgres psql -U stockflow -d stockflow -c "SELECT count(*) FROM warehouse_stocks;"
```
