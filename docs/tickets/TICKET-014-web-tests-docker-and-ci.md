# TICKET-014: Web E2E Tests, Multi-Stage Dockerfile, Compose Integration & CI

- **ID:** TICKET-014
- **Service / Area:** Frontend / Infra / CI (`apps/web/`, `docker-compose.yml`, `.github/workflows/`)
- **Priority:** P1
- **Dependencies:** TICKET-012, TICKET-013
- **Status:** TODO

---

## Context & Objective

Harden `apps/web/` for reproducible local containerized execution and CI verification: add critical-path Playwright E2E coverage, a production multi-stage Node/Next.js `Dockerfile`, optional `web` service wiring in `docker-compose.yml`, GitHub Actions CI job (`lint`, `typecheck`, `test`, `build`), and update root documentation.

---

## In Scope
- Playwright E2E test suite (`apps/web/e2e/`) covering critical user flows against running Go + Python backends:
  1. Login as `admin` -> inspect `/inventory` (`X-Cache` visible) -> verify RBAC vs `staff`.
  2. Checkout order on `/orders` + click **"Replay Same Request & Key"** -> verify single order & idempotent response.
  3. Navigate to `/analytics` and `/alerts` -> verify live forecast & CSV/PDF download response `200`.
- `apps/web/Dockerfile` (multi-stage build with `output: "standalone"` in `next.config.ts`, non-root user).
- Add `web` service to `docker-compose.yml` (port `${WEB_PORT:-3000}:3000`, depending cleanly on `order-inventory-api` and `analytics-service`).
- Update `.github/workflows/ci.yml` to run `apps/web` `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm run test`, and `npm run build` on every push/PR.
- Update root `README.md` with quickstart instructions for the Next.js console (`localhost:3000`).

## Out of Scope
- Deploying frontend to a paid cloud host (Vercel/Render deploy instructions only if optional).

---

## Technical Implementation Notes
- Remember `NEXT_PUBLIC_*` browser URLs in Next.js are resolved in the user's browser, so Docker Compose defaults must keep `http://localhost:8081` (or `${ORDER_API_PORT:-8081}`) / `http://localhost:8000` reachable from the host browser rather than internal container hostnames.
- Ensure all Playwright tests clean up or generate unique SKUs/idempotency keys so repeat runs are idempotent.

---

## Edge Cases
- Docker build must pass cleanly without requiring live backend APIs at build time (`npm run build` must succeed with default env placeholders).
- CI workflow must cache npm dependencies properly (`actions/setup-node` `cache: 'npm'`).

---

## Acceptance Criteria
- [ ] `docker compose up --build` starts `postgres`, `redis`, `order-inventory-api`, `analytics-service`, and `web` cleanly.
- [ ] All Vitest unit/component tests and Playwright E2E tests pass against live local services.
- [ ] GitHub Actions CI workflow includes Go, Python, and Web (`lint`, `typecheck`, `test`, `build`) jobs passing cleanly.
- [ ] Root `README.md` accurately documents the web console ports, demo login, and local startup commands.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
npx playwright test
docker compose up --build -d
```
