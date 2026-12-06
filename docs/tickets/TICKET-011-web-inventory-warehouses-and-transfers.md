# TICKET-011: Inventory Catalog, Redis Cache Inspector, Warehouses & Transfers

- **ID:** TICKET-011
- **Service / Area:** Frontend (`apps/web/`)
- **Priority:** P0 (Blocker)
- **Dependencies:** TICKET-010
- **Status:** DONE

---

## Context & Objective

Build `/inventory` and `/warehouses` so operators can inspect multi-warehouse SKU availability in real time, observe live Redis cache behavior (`X-Cache: HIT | MISS`), and allow `admin` users to create/edit products, adjust stock levels with immutable audit notes, create warehouses, and execute atomic inter-warehouse transfers.

---

## In Scope
- `/inventory` page:
  - Dense `@tanstack/react-table` listing products (`SKU`, `Name`, `Category`, IDR `Unit Price`, `Status`) with debounced `search`, `category`, and `page`/`limit` controls backed by `GET /api/v1/products`.
  - Live `X-Cache: HIT | MISS` indicator badge in the table toolbar displaying the actual response header from Go (`order-inventory-api`).
  - Product Detail drawer/sheet (`GET /api/v1/products/{id}`) showing per-warehouse stock rows (`warehouse_code`, `quantity`, `min_threshold`) with Amber/Rose warning indicators when `quantity <= min_threshold`.
  - Admin-only Create Product (`POST /api/v1/products`), Edit Product (`PATCH /api/v1/products/{id}`), and Stock Adjustment modal (`POST /api/v1/stocks/adjust` with positive/negative `delta`, optional `min_threshold`, required `note`).
- `/warehouses` page:
  - Active warehouse grid (`GET /api/v1/warehouses`) with code, name, city, and status.
  - Admin-only Create Warehouse dialog (`POST /api/v1/warehouses`).
  - Admin-only Inter-Warehouse Stock Transfer panel (`POST /api/v1/transfers`) with client validation rejecting `from_warehouse_id === to_warehouse_id` and `quantity <= 0`.

## Out of Scope
- Order checkout & idempotency testing (`TICKET-012`).

---

## Technical Implementation Notes
- Any successful `POST /api/v1/products`, `PATCH /api/v1/products/{id}`, `POST /api/v1/stocks/adjust`, `POST /api/v1/transfers`, or `POST /api/v1/warehouses` MUST invalidate affected TanStack Query keys (`['products']`, `['product', id]`, `['warehouses']`, `['alerts']`, `['forecast']`) so UI and Redis cache state stay synchronized.
- Format IDR prices consistently via `Intl.NumberFormat('id-ID')` inside `JetBrains Mono` (`tabular-nums`).

---

## Edge Cases
- Negative stock adjustment exceeding current balance returns `409 INSUFFICIENT_STOCK`; error toast/banner displays `error.message`, `available`/`requested` details, and `request_id` without closing the user's form input.
- `staff` user cannot see Admin write buttons and sees a clean read-only view.

---

## Acceptance Criteria
- [x] First catalog fetch shows `X-Cache: MISS`; immediate repeat fetch shows `X-Cache: HIT`; creating/updating a product or adjusting stock reverts next fetch to `MISS` then `HIT`.
- [x] Admin can adjust stock and execute a warehouse transfer and see updated quantities across both warehouses immediately.
- [x] `staff` role sees read-only inventory & warehouse views with zero admin mutation controls rendered.
- [x] Component tests cover transfer validation (`source !== destination`) and `INSUFFICIENT_STOCK` error rendering.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
