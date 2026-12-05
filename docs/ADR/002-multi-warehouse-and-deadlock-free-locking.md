# ADR-002: Multi-Warehouse Domain, Deadlock-Free Locking & Idempotency

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Single-warehouse inventory schemas fail quickly in real retail, distributor ERP, and e-commerce companies where stock is split across regional hubs (e.g., Jakarta, Bandung, Surabaya). Additionally, multi-warehouse operations introduce two classic concurrency bugs:
1. Overselling when two orders race for the same `warehouse_stocks` row.
2. Cyclic PostgreSQL deadlocks when two concurrent multi-item orders or opposing transfers (`WH-A -> WH-B` and `WH-B -> WH-A`) lock rows in opposite orders.

## Decision

1. Model inventory per `(warehouse_id, product_id)` in `warehouse_stocks` with `CHECK (quantity >= 0)`.
2. Enforce pessimistic row-level locking (`SELECT ... FOR UPDATE`) inside explicit SQL transactions.
3. Require deterministic ascending lock ordering by `(warehouse_id ASC, product_id ASC)` before locking rows in `order` and `transfer` transactions.
4. Require `Idempotency-Key` on `POST /api/v1/orders`, backed by Redis (`sf:idem:*`, 24h TTL) and a partial unique constraint in PostgreSQL.

## Consequences

- **Positive:** Mathematically eliminates cyclic deadlocks and guarantees zero overselling under parallel load without complex Saga rollbacks.
- **Negative:** Under extreme contention on a single hot SKU at a single warehouse, concurrent transactions serialize briefly at the row lock, which is expected and far safer than eventual negative stock.
