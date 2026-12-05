# TICKET-003: Warehouses, Products, Stocks & Redis Cache Layer

- **ID:** TICKET-003
- **Service / Area:** `services/order-inventory-api`
- **Priority:** P0
- **Dependencies:** TICKET-002
- **Status:** TODO

---

## Context & Objective

Implement multi-warehouse master data management (`warehouses`, `products`, `warehouse_stocks`), read-through Redis caching with automatic invalidation on writes, and audited administrative stock adjustment (`POST /api/v1/stocks/adjust`) emitting `stock.mutated` events to Redis Streams.

---

## In Scope
- Endpoints matching [docs/API_CONTRACT.md](../API_CONTRACT.md):
  - `GET /api/v1/warehouses` (paginated)
  - `POST /api/v1/warehouses` (`admin` only)
  - `GET /api/v1/products` (`?search=&category=&page=&limit=`, Redis cached, sets `X-Cache: HIT|MISS`)
  - `POST /api/v1/products` (`admin` only, busts cache)
  - `GET /api/v1/products/{id}` (returns product + stock across all active warehouses, Redis cached)
  - `PATCH /api/v1/products/{id}` (`admin` only, busts cache)
  - `POST /api/v1/stocks/adjust` (`admin` only, transactional update on `warehouse_stocks` + `stock_mutations` + cache invalidation + `XADD sf:events:stock`)

## Out of Scope
- Multi-item order checkout and inter-warehouse transfers (`TICKET-004`).

---

## Technical Implementation Notes
- Cache versioning: store `sf:cache:products:version` in Redis; increment it (`INCR`) on every `POST/PATCH /products` or stock adjustment so stale paginated search pages never need `KEYS *` scanning (safe on Upstash and large keyspaces).
- Product detail key `sf:cache:product:{id}` should be explicitly `DEL`eted on product or stock changes.
- In `POST /api/v1/stocks/adjust`, upsert `warehouse_stocks` cleanly or lock row with `FOR UPDATE`, verify `quantity + delta >= 0` (`409 INSUFFICIENT_STOCK` if negative), insert `stock_mutations` (`adjustment_in` or `adjustment_out`), commit, invalidate cache, and publish `stock.mutated`.

---

## Edge Cases
- Negative adjustment greater than available warehouse stock returns `409 INSUFFICIENT_STOCK` and leaves balance unchanged.
- Duplicate `warehouse.code` or `product.sku` returns `409 DUPLICATE_CONFLICT`.
- Concurrent `GET /api/v1/products` after `PATCH` never returns stale price/stock (`X-Cache: MISS` after write).

---

## Acceptance Criteria
- [ ] All warehouse, product, and stock adjustment endpoints strictly match [docs/API_CONTRACT.md](../API_CONTRACT.md).
- [ ] Second identical `GET /api/v1/products` returns `X-Cache: HIT`; subsequent `PATCH` or stock adjustment returns `X-Cache: MISS` on next read.
- [ ] `POST /api/v1/stocks/adjust` writes an immutable `stock_mutations` ledger row and publishes valid `stock.mutated` JSON to `sf:events:stock`.
- [ ] Integration tests verify cache hit/miss, invalidation, negative stock guard, and RBAC.

---

## Verification Commands

```bash
cd services/order-inventory-api
go vet ./...
go test -race -v ./...
```
