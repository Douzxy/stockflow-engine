# `order-inventory-api` Guardrails (Go Service)

This file supplements the root [AGENTS.md](../../AGENTS.md) for all work inside `services/order-inventory-api`.

---

## 1. Module & Directory Layout

Use standard Go Clean Architecture boundaries (never skip service layer directly from handlers to SQL):

```text
services/order-inventory-api/
├── AGENTS.md
├── Dockerfile
├── go.mod                          # module github.com/douzxy/stockflow-engine/services/order-inventory-api
├── go.sum
├── cmd/
│   └── api/
│       └── main.go                 # composition root, HTTP server, graceful shutdown
└── internal/
    ├── config/                     # env parsing (PORT, DATABASE_URL, REDIS_URL, JWT_SECRET, CORS_ORIGINS)
    ├── database/                   # pgxpool init (TLS/Neon friendly) + readiness check
    ├── redis/                      # go-redis client (supports redis:// & rediss://) + cache/rl/idem helpers
    ├── model/                      # domain structs & JSON DTOs matching docs/API_CONTRACT.md
    ├── repository/                 # explicit SQL queries via pgx/v5 (no ORM)
    ├── service/                    # business logic, ACID Tx orchestration, cache invalidation, event publishing
    ├── handler/                    # HTTP handlers, request validation, response envelope rendering
    ├── middleware/                 # RequestID, structured slog logging, CORS, JWT Auth, RBAC, RateLimiter
    └── events/                     # Redis Streams publisher (sf:events:stock)
```

---

## 2. Locked Libraries & Standards

- **Go Version:** `go 1.24` (runs cleanly on Go 1.24+ / 1.27).
- **HTTP Router:** `github.com/go-chi/chi/v5` + `github.com/go-chi/cors`.
- **PostgreSQL Driver:** `github.com/jackc/pgx/v5/pgxpool` (pure parameterized SQL `$1, $2`, never string-interpolated SQL).
- **Redis Client:** `github.com/redis/go-redis/v9` initialized via `redis.ParseURL(cfg.RedisURL)` so both local `redis://` and Upstash `rediss://` TLS URLs work seamlessly.
- **Auth & Hashing:** `github.com/golang-jwt/v5` + `golang.org/x/crypto/bcrypt`.
- **Logging:** Standard library `log/slog` JSON logger to `stdout`. Every request log MUST include `request_id`, `method`, `path`, `status`, and `duration_ms`.
- **Testing:** Standard `testing` + `github.com/stretchr/testify`.

---

## 3. Concurrency, Locking & Redis Invariants

1. **Pgx Transaction Handling:**
   - Always `defer tx.Rollback(ctx)` immediately after `pool.Begin(ctx)`.
   - Multi-row stock locks MUST sort requested `(warehouse_id, product_id)` pairs lexicographically BEFORE querying and execute `SELECT id, warehouse_id, product_id, quantity, reserved_threshold FROM warehouse_stocks WHERE ... ORDER BY warehouse_id ASC, product_id ASC FOR UPDATE`.
2. **Idempotency (`POST /api/v1/orders`):**
   - Require `Idempotency-Key` header (`400 Bad Request` if missing).
   - Compute SHA-256 hash of canonical request body; store state in Redis under `sf:idem:<user_id>:<key>` with `TTL = 24h`:
     - If in-flight (`status: processing`): return `409 Conflict` (`IDEMPOTENCY_IN_FLIGHT`).
     - If completed with same request hash: replay cached status code + JSON response body immediately.
     - If completed with DIFFERENT request hash: return `422 Unprocessable Entity` (`IDEMPOTENCY_CONFLICT`).
     - If DB transaction fails: delete the `sf:idem:*` processing lock so the client can safely retry.
3. **Cache Invalidation:**
   - Catalog cache keys (`sf:cache:products:*`, `sf:cache:product:<id>`) MUST be deleted or version-bumped whenever a product or stock mutates.
4. **Best-Effort Stream Publishing:**
   - Publish to Redis Stream `sf:events:stock` (`XADD` with `MaxLen: 10000, Approx: true`) AFTER the PostgreSQL transaction commits. If `XADD` fails temporarily, log an error with `event_id` rather than rolling back a committed order.
5. **Cloud Binding:**
   - Read `PORT` env var (default `8080`) and bind `0.0.0.0:<PORT>`. Implement both `/healthz` (liveness) and `/readyz` (verifies `pgxpool.Ping` and `redis.Ping`).

---

## 4. Verification Commands

Run inside `services/order-inventory-api`:

```bash
go vet ./...
go build ./...
go test -race -v ./...
```
