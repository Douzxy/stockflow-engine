# TICKET-010: Authentication, RBAC Context, App Shell & Command Center (`/`)

- **ID:** TICKET-010
- **Service / Area:** Frontend (`apps/web/`)
- **Priority:** P0 (Blocker)
- **Dependencies:** TICKET-009
- **Status:** TODO

---

## Context & Objective

Implement user authentication (`/login`, `/register`), persistent JWT session management hydrated via `GET /api/v1/auth/me`, RBAC UI helpers (`admin` vs `staff`), responsive operational App Shell navigation, and the Command Center overview page (`/`) displaying real-time Go & Python `/readyz` health status and live operational KPIs.

---

## In Scope
- `src/contexts/auth-context.tsx` (or React Query + token storage helper) supporting login, register, logout, and automatic `401 UNAUTHORIZED` session reset.
- `/login` page with `react-hook-form` + `zod` validation plus quick-fill buttons for the seeded demo accounts (`admin@stockflow.dev` / `staff@stockflow.dev`) clearly labeled as local dev shortcuts.
- `/register` page calling `POST /api/v1/auth/register` (`staff` role).
- Persistent operational App Shell (`src/components/layout/app-shell.tsx`): desktop sidebar (`lg+`) + mobile drawer, active route highlight, logged-in user badge (`role: admin | staff`), dark/light mode toggle, and live readiness pill (`Go API` & `Python Analytics`).
- `/` Command Center page aggregating live queries: `/readyz` (Go & Python), `GET /api/v1/warehouses`, `GET /api/v1/products`, `GET /api/v1/alerts?status=open`, `GET /api/v1/analytics/forecast`, and quick CSV/PDF export buttons.

## Out of Scope
- Product/stock CRUD forms, order checkout, and dedicated analytics charts (handled in `TICKET-011`..`TICKET-013`).

---

## Technical Implementation Notes
- Strictly follow [docs/FRONTEND_DESIGN.md](../FRONTEND_DESIGN.md): `1px` crisp card borders, `tabular-nums` on KPI counts, skeleton loading cards, and zero fabricated metrics.
- Never show Admin-only quick actions to `staff` users; verify `/api/v1/auth/me` before rendering protected dashboard routes.

---

## Edge Cases
- Expired or tampered JWT on startup returns `401`; app cleanly clears token and routes to `/login` without an infinite redirect loop.
- If `analytics-service` is down while `order-inventory-api` is healthy, the Command Center degrades gracefully: Python health badge shows `Unavailable` while inventory/warehouse metrics still render.

---

## Acceptance Criteria
- [ ] Logging in as seeded `admin` and `staff` navigates to `/` and shows accurate role badges.
- [ ] Registering a new user creates a `staff` account (`201`) and transitions smoothly to login/session.
- [ ] Command Center displays live `/readyz` status for both backend services and real KPI counts from API responses.
- [ ] Component unit tests cover `/login` validation, `401` handling, and role-based UI visibility.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
