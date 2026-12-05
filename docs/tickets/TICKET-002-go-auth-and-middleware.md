# TICKET-002: Go Service Skeleton, JWT Auth, RBAC & Middleware

- **ID:** TICKET-002
- **Service / Area:** `services/order-inventory-api`
- **Priority:** P0
- **Dependencies:** TICKET-001
- **Status:** DONE

---

## Context & Objective

Bootstrap the Go service (`order-inventory-api`) following `services/order-inventory-api/AGENTS.md` Clean Architecture boundaries, implement PostgreSQL (`pgxpool`) and Redis (`go-redis/v9`) initialization, structured `log/slog` middleware, JWT HS256 authentication, RBAC (`admin` vs `staff`), and Redis fixed-window rate limiting.

---

## In Scope
- `services/order-inventory-api/go.mod` + `Dockerfile` (multi-stage non-root build, listens on `$PORT` / `8080`).
- `internal/config`: parse `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `CORS_ORIGINS`.
- `internal/database` & `internal/redis`: support both local URLs and cloud TLS (`sslmode=require`, `rediss://`).
- Endpoints matching [docs/API_CONTRACT.md](../API_CONTRACT.md):
  - `GET /healthz`
  - `GET /readyz`
  - `POST /api/v1/auth/register` (always assigns `staff` role)
  - `POST /api/v1/auth/login`
  - `GET /api/v1/auth/me`
- Middleware: `RequestID` (`X-Request-ID`), structured JSON request logging (`slog`), CORS, `AuthRequired`, `RequireRole("admin")`, Redis Rate Limiter (`sf:rl:*` -> `429 RATE_LIMITED`).

## Out of Scope
- Catalog, inventory, order checkout, or transfers (`TICKET-003` & `TICKET-004`).

---

## Technical Implementation Notes
- Never trust client-supplied `role` in `POST /api/v1/auth/register`; hardcode `"staff"` in service layer.
- Hash passwords with `bcrypt.GenerateFromPassword(..., bcrypt.DefaultCost)`.
- Every error must use the canonical `{ "error": { "code", "message", "request_id", "details" } }` envelope.
- Graceful shutdown on `SIGINT`/`SIGTERM` closing HTTP server, `pgxpool`, and Redis client cleanly.

---

## Edge Cases
- Registering with duplicate email returns `409 DUPLICATE_CONFLICT`.
- Missing, expired, or tampered JWT returns `401 UNAUTHORIZED`.
- `staff` user calling an `admin`-only test route returns `403 FORBIDDEN`.
- Exceeding rate limit window returns `429 RATE_LIMITED` with `Retry-After` header.

---

## Acceptance Criteria
- [x] `GET /healthz` returns `200` and `GET /readyz` returns `200` when Postgres + Redis are up (`503` if down).
- [x] Register -> Login -> `/auth/me` flow works end-to-end with real Postgres.
- [x] RBAC middleware blocks `staff` tokens from `admin` routes (`403`).
- [x] Rate limiter middleware returns `429` once threshold is exceeded.
- [x] Integration tests cover register duplicate, invalid password, expired JWT, RBAC, and rate limiting.

---

## Verification Commands

```bash
cd services/order-inventory-api
go vet ./...
go build ./...
go test -race -v ./...
```
