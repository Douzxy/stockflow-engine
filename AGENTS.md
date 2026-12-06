# Root AI Engineering Constitution (`AGENTS.md`)

This document governs every engineer and AI coding agent working in `stockflow-engine`. Read and obey these rules strictly before writing, editing, or reviewing code.

---

## 1. Mandatory Reading Order

Before implementing any task or ticket, read in exact sequence:

1. `AGENTS.md` (this file)
2. Service-specific `AGENTS.md`:
   - `services/order-inventory-api/AGENTS.md` (for Go changes)
   - `services/analytics-service/AGENTS.md` (for Python FastAPI changes)
   - `apps/web/AGENTS.md` (for Next.js TypeScript frontend changes)
3. [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Schema, locking rules, Redis keyspace, and cloud topology
4. [docs/API_CONTRACT.md](./docs/API_CONTRACT.md) — Canonical endpoints, envelopes, status codes, and Stream event JSON
5. [docs/FRONTEND_DESIGN.md](./docs/FRONTEND_DESIGN.md) — Frontend design system, route map, RBAC UI rules, and Zod data contracts
6. The active ticket under `docs/tickets/TICKET-*.md`

---

## 2. Anti-Hallucination & Contract Discipline

- **Single Source of Truth:** Never invent REST paths, query parameters, JSON response envelopes, Redis key prefixes, database columns, or Stream event schemas that do not exist in [docs/API_CONTRACT.md](./docs/API_CONTRACT.md) or [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). If a contract change is genuinely required, update the doc/ADR first and explicitly state why.
- **Ticket Scope Boundary:** Work on ONE ticket at a time. Complete all Acceptance Criteria and edge cases for the active ticket before moving on. Do not silently jump ahead or skip verification commands.
- **No Unapproved Dependencies:** Only use libraries locked in the root `README.md` and service `AGENTS.md` files. Never add heavy ORMs or brokers (no GORM, no SQLAlchemy ORM models that bypass explicit SQL clarity, no Kafka/RabbitMQ).
- **No Guesswork on Paths or Symbols:** Never reference files, packages, or environment variables you have not directly verified on disk.

---

## 3. Monorepo Boundaries & Ownership

```text
stockflow-engine/
├── AGENTS.md
├── README.md
├── docker-compose.yml              # Shared local infra (Postgres 16, Redis 7, Go API, Python API)
├── render.yaml                     # Cloud Blueprint for Render + Neon + Upstash
├── migrations/                     # Canonical SQL migrations (shared DB, owned by Go/Infra)
├── loadtests/                      # k6 concurrency & latency scripts
├── docs/                           # PRD, ARCHITECTURE, API_CONTRACT, FRONTEND_DESIGN, DEPLOYMENT, ADRs, Tickets
├── apps/
│   └── web/                        # Next.js 15 TypeScript operational console (reads Go + Python APIs)
└── services/
    ├── order-inventory-api/        # Go service: owns writes to core transactional tables
    └── analytics-service/          # Python FastAPI: owns reads + writes to low_stock_alerts
```

- **Database Write Ownership:**
  - `order-inventory-api` (Go) owns all writes to `users`, `warehouses`, `products`, `warehouse_stocks`, `orders`, `order_items`, `stock_transfers`, and `stock_mutations`.
  - `analytics-service` (Python) reads transactional tables read-only and owns writes to `low_stock_alerts` (plus Redis consumer checkpointing).
- **No Cross-Service Source Imports:** Services communicate ONLY via shared PostgreSQL tables and Redis Streams (`sf:events:stock`).

---

## 4. Critical Engineering Invariants (Never Violate)

1. **Zero Negative Stock:** `warehouse_stocks.quantity >= 0` is enforced BOTH in application logic (`SELECT ... FOR UPDATE` inside an ACID transaction) AND in PostgreSQL via `CHECK (quantity >= 0)`.
2. **Deadlock-Free Lock Ordering:** Any transaction locking multiple rows in `warehouse_stocks` (multi-item order or inter-warehouse stock transfer) MUST acquire row locks sorted deterministically by `(warehouse_id ASC, product_id ASC)` using `ORDER BY warehouse_id ASC, product_id ASC FOR UPDATE`.
3. **Strict Idempotency:** `POST /api/v1/orders` MUST enforce the `Idempotency-Key` header via Redis (`sf:idem:*`) so network retries never double-deduct stock or create duplicate orders.
4. **Upstash Free-Tier Command Discipline:** Redis is budgeted for both local Docker and Upstash Free Tier (500K commands/month). NEVER write tight `while True` polling loops (`BLOCK=0` rapid retry or 10ms sleeps). Streams consumers MUST block (`BLOCK 5000`) and back off cleanly on errors.
5. **No Secrets in Git:** Never commit real `DATABASE_URL`, `REDIS_URL`, or `JWT_SECRET` values. Only commit `.env.example` with safe placeholders.

---

## 5. Git & Commit Convention

Use Conventional Commits:
- `docs:` documentation, ADRs, tickets, `AGENTS.md`
- `feat:` new feature / ticket implementation
- `fix:` bug fix or concurrency hardening
- `test:` unit, integration, or `k6` load tests
- `chore:` Docker, CI, linting, dependency updates

Example: `feat(order-inventory-api): implement deadlock-free order checkout (TICKET-004)`

---

## 6. Definition of Done (Every Ticket)

A ticket is NOT done until ALL of the following are verified by running commands and observing real output:

1. All Acceptance Criteria in the ticket markdown are satisfied.
2. Code builds cleanly without warnings.
3. Static analysis passes:
   - Go: `go vet ./...`
   - Python: `ruff check .`
   - Web (`apps/web`): `npm run lint` & `npx tsc --noEmit`
4. Automated tests pass:
   - Go (against real PostgreSQL & Redis): `go test -race ./...`
   - Python (against real PostgreSQL & Redis): `pytest -v`
   - Web (`apps/web`): `npm run test` & `npm run build`
5. Ticket status in `docs/tickets/README.md` and the ticket file is updated from `TODO` to `DONE`.
