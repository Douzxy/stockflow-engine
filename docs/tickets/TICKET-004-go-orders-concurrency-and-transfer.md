# TICKET-004: High-Concurrency Order Checkout, Idempotency & Stock Transfers

- **ID:** TICKET-004
- **Service / Area:** `services/order-inventory-api`
- **Priority:** P0 (Core Showcase Feature)
- **Dependencies:** TICKET-003
- **Status:** TODO

---

## Context & Objective

Implement the core high-concurrency transactional workflows:
1. Multi-item `POST /api/v1/orders` with Redis `Idempotency-Key` protection, deterministic sorted `SELECT ... FOR UPDATE` row locking, ledger entries, cache invalidation, and `order.created` event emission.
2. `GET /api/v1/orders` and `GET /api/v1/orders/{id}`.
3. Deadlock-free `POST /api/v1/transfers` moving stock between warehouses safely even under opposing simultaneous transfers.

---

## In Scope
- `POST /api/v1/orders` (JWT + required `Idempotency-Key` header)
- `GET /api/v1/orders` (`admin` sees all, `staff` sees own) & `GET /api/v1/orders/{id}`
- `POST /api/v1/transfers` (`admin` only)
- Parallel concurrency test suite in Go (`sync.WaitGroup` + `go test -race`):
  - **50 goroutines race test:** 50 concurrent orders each requesting 1 unit when stock = `5` -> assert **exact 5 succeed (201), 45 fail (409 INSUFFICIENT_STOCK), final DB stock = `0`**.
  - **Idempotency replay test:** repeat `POST /api/v1/orders` with same `Idempotency-Key` and body -> returns cached `201` order without deducting stock twice; different body -> returns `422`.
  - **Opposing concurrent transfer deadlock test:** 20 goroutines transferring `WH-A -> WH-B` and `WH-B -> WH-A` simultaneously -> zero PostgreSQL deadlocks (`40P01`), sum of stock across both warehouses remains constant.

## Out of Scope
- Order cancellation/refund flow (deferred post-v1).

---

## Technical Implementation Notes
- Follow locking and idempotency flows in [docs/ARCHITECTURE.md](../ARCHITECTURE.md) Section 3 verbatim.
- Deduplicate/merge identical `(warehouse_id, product_id)` items inside a single order payload before sorting and locking.
- For transfers: verify `from_warehouse_id != to_warehouse_id` (`400 VALIDATION_ERROR`), ensure target `warehouse_stocks` row exists (`INSERT ... ON CONFLICT DO NOTHING`), sort source & destination pairs by `warehouse_id ASC, product_id ASC` before `SELECT ... FOR UPDATE`.
- Publish `order.created` / `stock.transferred` to `sf:events:stock` after commit.

---

## Edge Cases
- Missing `Idempotency-Key` header -> `400 MISSING_IDEMPOTENCY_KEY`.
- Reusing `Idempotency-Key` with modified items/quantities -> `422 IDEMPOTENCY_CONFLICT`.
- Order referencing inactive product or non-existent warehouse -> `404 NOT_FOUND` or `400 VALIDATION_ERROR`.
- Partial failure on item #2 of a multi-item order rolls back item #1 cleanly and clears Redis `processing` lock.

---

## Acceptance Criteria
- [ ] `POST /api/v1/orders` enforces `Idempotency-Key` (`201`, replay, `409`, `422`).
- [ ] Multi-item order rolls back atomically if any line item lacks stock.
- [ ] `POST /api/v1/transfers` transfers stock between warehouses with balanced `transfer_out` / `transfer_in` entries in `stock_mutations`.
- [ ] 50-goroutine overselling test passes with **exact 5 successes, 45 rejections, final stock 0**.
- [ ] Opposing concurrent transfer test completes with **0 deadlocks** and invariant total stock.

---

## Verification Commands

```bash
cd services/order-inventory-api
go vet ./...
go test -race -v ./...
```
