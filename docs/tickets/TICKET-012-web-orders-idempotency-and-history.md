# TICKET-012: Multi-Warehouse Order Checkout, Idempotency Replay & History (`/orders`)

- **ID:** TICKET-012
- **Service / Area:** Frontend (`apps/web/`)
- **Priority:** P0 (Blocker)
- **Dependencies:** TICKET-011
- **Status:** TODO

---

## Context & Objective

Build `/orders` enabling both `admin` and `staff` users to create multi-item orders across warehouses (`POST /api/v1/orders`) with transparent `Idempotency-Key` visibility, an interactive duplicate-replay verification control, order listing (`GET /api/v1/orders`), and line-item detail inspection (`GET /api/v1/orders/{id}`).

---

## In Scope
- Multi-item Order Builder form (`warehouse_id`, `product_id`, `quantity` rows via `react-hook-form` `useFieldArray` + live estimated IDR subtotal).
- Visible **Idempotency Control Strip** displaying the active `Idempotency-Key` (`crypto.randomUUID()`), a "Generate New Key" button, and—after an order is submitted—a **"Replay Same Request & Key"** verification button so users can observe Go returning the exact same order without double-deducting inventory.
- Order History table (`GET /api/v1/orders` with pagination; noting backend RBAC where `staff` sees only own orders and `admin` sees all).
- Order Detail drawer (`GET /api/v1/orders/{id}`) listing `order_number`, `status`, `total_amount`, `idempotency_key`, `created_at`, and every line item.

## Out of Scope
- Analytics forecasting, anomaly detection, and CSV/PDF reports (`TICKET-013`).

---

## Technical Implementation Notes
- Strictly adhere to `apps/web/AGENTS.md` Invariant #1: NEVER silently rotate `Idempotency-Key` on network retries of the same pending checkout. Only rotate when the user clicks "New Order / Reset Key" after completion or explicitly asks for a new key.
- Invalidate `['orders']`, `['products']`, `['alerts']`, and `['forecast']` after order confirmation.

---

## Edge Cases
- Reusing an existing `Idempotency-Key` after editing cart items triggers `422 IDEMPOTENCY_CONFLICT`; display clear guidance and a 1-click "Generate Fresh Idempotency Key" recovery button.
- Ordering more units than available triggers `409 INSUFFICIENT_STOCK` showing warehouse + product shortage details and `request_id`.
- Empty cart submission is blocked by Zod validation before hitting the API.

---

## Acceptance Criteria
- [ ] Submitting a multi-item order succeeds (`201`), updates order history, and deducts warehouse stock visible in `/inventory`.
- [ ] Clicking **"Replay Same Request & Key"** immediately after checkout returns the identical `order_number` with zero duplicate orders and zero extra stock deduction.
- [ ] Modifying items while keeping a previously used `Idempotency-Key` surfaces `IDEMPOTENCY_CONFLICT` cleanly with one-click recovery.
- [ ] Unit/component tests verify `Idempotency-Key` header stability across retries and conflict recovery UI.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
