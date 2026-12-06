# TICKET-009: Next.js 15 Scaffold, Design System Tokens & Typed API Client

- **ID:** TICKET-009
- **Service / Area:** Frontend (`apps/web/`)
- **Priority:** P0 (Blocker)
- **Dependencies:** TICKET-007
- **Status:** DONE

---

## Context & Objective

Initialize `apps/web/` with Next.js 15 (App Router, TypeScript `strict: true`), Tailwind CSS, `shadcn/ui` primitives, `Inter` + `JetBrains Mono` typography, `@tanstack/react-query` v5, and runtime-validated API clients + Zod schemas matching [docs/API_CONTRACT.md](../API_CONTRACT.md) and [docs/FRONTEND_DESIGN.md](../FRONTEND_DESIGN.md).

---

## In Scope
- `apps/web/` project scaffold (`package.json`, `tsconfig.json`, `next.config.ts`, `.env.example`).
- Precision Operational Console theme tokens in CSS/Tailwind (`#F8FAFC`/`#09090B` canvas, `1px` crisp borders, semantic Emerald/Amber/Rose/Indigo palette, `Inter` + `JetBrains Mono` with `tabular-nums`).
- Core `shadcn/ui` primitives (`button`, `card`, `badge`, `input`, `label`, `table`, `dialog`, `sheet`, `select`, `tabs`, `skeleton`, `sonner` toast).
- `src/lib/schemas/`: Zod schemas for canonical envelopes (`SuccessEnvelope`, `ErrorEnvelope`), auth, warehouses, products, stock adjust, transfers, orders, alerts, forecast, and anomalies.
- `src/lib/api/`: typed `orderApiClient` (`NEXT_PUBLIC_ORDER_API_URL`) and `analyticsApiClient` (`NEXT_PUBLIC_ANALYTICS_API_URL`) with Bearer token injection, `X-Request-ID`, response header extraction (`X-Cache`, `X-Request-ID`, `X-RateLimit-Remaining`, `Retry-After`), and structured `ApiRequestError` class.
- `QueryClientProvider` + theme provider in `src/app/providers.tsx`.
- Unit tests (`vitest`) verifying Zod envelope parsing and `ApiRequestError` handling.

## Out of Scope
- Feature pages and authentication guards (handled in `TICKET-010`..`TICKET-013`).

---

## Technical Implementation Notes
- Do not call `fetch` directly inside React components; every request must pass through `src/lib/api/`.
- Validate every JSON payload via `schema.safeParse(...)`; throw a descriptive validation error on schema mismatch instead of using `any`.
- Provide an `apps/web/.env.example` defaulting to `NEXT_PUBLIC_ORDER_API_URL=http://localhost:8081` and `NEXT_PUBLIC_ANALYTICS_API_URL=http://localhost:8000`.

---

## Edge Cases
- Non-JSON error responses (e.g., `502` gateway text or network failure) must still normalize into `ApiRequestError` without crashing the UI.
- `429 RATE_LIMITED` must preserve `Retry-After` seconds on the normalized error object.

---

## Acceptance Criteria
- [x] `apps/web` builds cleanly with `"strict": true` (`npx tsc --noEmit`).
- [x] `npm run lint` passes with zero warnings/errors.
- [x] `src/lib/api/` correctly parses `{ data, meta }`, `{ error }`, and extracts `X-Cache` & `X-Request-ID` headers in Vitest unit tests.
- [x] Zero hardcoded mock data or unrequested marketing components exist.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
