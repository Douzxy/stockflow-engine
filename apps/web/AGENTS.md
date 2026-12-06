# Frontend AI Engineering Rules (`apps/web/AGENTS.md`)

Read this file alongside the root [AGENTS.md](../../AGENTS.md) before writing, editing, or reviewing any code inside `apps/web/`.

---

## 1. Mandatory Reading Order

1. Root [AGENTS.md](../../AGENTS.md)
2. [docs/FRONTEND_DESIGN.md](../../docs/FRONTEND_DESIGN.md) — Aesthetic rules, locked libraries, routes, RBAC matrix, and error mapping
3. [docs/API_CONTRACT.md](../../docs/API_CONTRACT.md) — Exact REST endpoints, headers, and response/error envelopes
4. Active frontend ticket in `docs/tickets/TICKET-009.md` .. `TICKET-014.md`

---

## 2. Anti-Hallucination & Boundary Rules

- **Zero Invented APIs:** Never call any endpoint, query parameter, or JSON property not explicitly defined in [docs/API_CONTRACT.md](../../docs/API_CONTRACT.md) and [docs/FRONTEND_DESIGN.md](../../docs/FRONTEND_DESIGN.md).
- **No Raw `fetch` in UI Components:** All HTTP calls MUST go through typed client helpers in `src/lib/api/` (`orderApiClient`, `analyticsApiClient`) and React Query hooks in `src/hooks/`.
- **Strict Runtime Validation:** Every API response MUST be parsed via Zod schemas in `src/lib/schemas/`. Never use `any` or unsafe `as` casts on unvalidated network JSON.
- **No Hardcoded Fake Data:** Never invent fake products, KPI metrics, charts, or alert rows inside React components. Empty states must render cleanly when the API returns `[]`.
- **No Unapproved Dependencies:** Stick to the locked stack in [docs/FRONTEND_DESIGN.md](../../docs/FRONTEND_DESIGN.md) (`Next.js 15`, `Tailwind`, `shadcn/ui`, `lucide-react`, `@tanstack/react-query`, `@tanstack/react-table`, `react-hook-form`, `zod`, `recharts`, `vitest`, `@testing-library/react`, `@playwright/test`). Do not introduce Redux, Zustand, Axios, or UI kits like MUI/Chakra unless explicitly approved via ADR/ticket.

---

## 3. Anti-AI-Slop & UI Discipline

- Enforce the **"Precision Operational Console"** system from [docs/FRONTEND_DESIGN.md](../../docs/FRONTEND_DESIGN.md):
  - Crisp `1px` borders, high-clarity dense tables, `Inter` + `JetBrains Mono` (`tabular-nums` for SKUs, prices, quantities, IDs).
  - No neon blobs, purple marketing gradients, or unrequested landing-page banners.
  - Responsive layout: persistent left sidebar on desktop (`lg+`), collapsible drawer on mobile (`< lg`).

---

## 4. Critical Frontend Invariants

1. **Idempotency Header on Checkout:** `POST /api/v1/orders` MUST always send a non-empty `Idempotency-Key` header (`crypto.randomUUID()` per fresh checkout form session). Regenerate the key only after an order succeeds or when the user explicitly requests a new key (never silently regenerate on retry of the exact same failed/in-flight submission).
2. **RBAC UI Parity (Defense in Depth):** Hide or disable Admin-only mutation triggers (`Create Warehouse`, `Create/Edit Product`, `Adjust Stock`, `Transfer Stock`, `Resolve Alert`) when `user.role !== "admin"`, while still handling `403 FORBIDDEN` gracefully from the API.
3. **Authenticated File Downloads:** Export endpoints (`stock-summary.csv` and `stock-summary.pdf`) require `Authorization: Bearer <token>`. Always fetch as `Blob` via the authenticated client and trigger download via `URL.createObjectURL` + cleanup (`revokeObjectURL`).
4. **No Server-Only Secrets in `NEXT_PUBLIC_*`:** Only API base URLs belong in `NEXT_PUBLIC_*` variables.

---

## 5. Working Modes (Learning vs Assisted)

- **Mode Belajar (Guided Learning):** When the user asks to learn step-by-step, scaffold only types/interfaces or `// TODO` stubs so the user implements logic, forms, or hooks directly, then review against these rules.
- **Mode Cepat (Ticket Execution):** Complete one `TICKET-009`..`TICKET-014` at a time and verify every Acceptance Criterion before moving on.

---

## 6. Frontend Definition of Done

A frontend ticket is NOT done until ALL of the following pass inside `apps/web/`:

1. `npm run lint` passes with 0 errors.
2. `npx tsc --noEmit` passes cleanly under `"strict": true`.
3. `npm run test` (Vitest + React Testing Library) passes.
4. `npm run build` completes with zero errors.
5. Ticket status in `docs/tickets/README.md` and the active ticket file is updated from `TODO` to `DONE`.
