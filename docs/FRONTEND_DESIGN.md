# Frontend Architecture & Design System — StockFlow Engine Console (`apps/web`)

This document is the **Single Source of Truth** for the `apps/web` Next.js operational console. All UI, routing, state management, Zod schemas, and component implementations MUST conform strictly to this specification and [docs/API_CONTRACT.md](./API_CONTRACT.md).

---

## 1. Aesthetic Direction: "Precision Operational Console" (Anti-AI-Slop)

StockFlow Console is an internal B2B warehouse, order, and demand analytics tool—**not** a marketing SaaS landing page. Follow a Stripe / Linear / Vercel-inspired operational design language:

### Visual & Layout Rules
- **Light-First Surface Hierarchy (with optional Dark Mode toggle):**
  - Canvas background: `#F8FAFC` (`slate-50`) in light mode / `#09090B` (`zinc-950`) in dark mode.
  - Card / Panel surface: `#FFFFFF` (`white`) / `#18181B` (`zinc-900`) with **crisp `1px` borders** (`#E2E8F0` light / `#27272A` dark) instead of heavy drop shadows.
  - Muted secondary surface (table headers, subtle pills): `#F1F5F9` (`slate-100`) / `#27272A`.
- **Restrained Semantic Color Palette:**
  - Primary Action / Focus: **Indigo** (`#4F46E5` / `indigo-600`)
  - Healthy / Cache `HIT` / Order Confirmed: **Emerald** (`#059669` / `emerald-600`)
  - Warning / Low-Stock / Cache `MISS`: **Amber** (`#D97706` / `amber-600`)
  - Critical / `INSUFFICIENT_STOCK` / Error: **Rose** (`#E11D48` / `rose-600`)
- **Typography:**
  - UI & Copy: `Inter` (`next/font/google`).
  - Technical Identifiers & Numbers: `JetBrains Mono` (`next/font/google`) with `font-variant-numeric: tabular-nums` for SKUs, stock quantities, IDR currency (`Rp 14.500.000`), timestamps, `X-Cache` badges, `X-Request-ID`, and `Idempotency-Key`.
- **Strict Anti-AI-Slop Rules (Forbidden):**
  - NO decorative purple/pink gradients, glowing neon blobs, or glassmorphism cards.
  - NO marketing hero sections, fake testimonials, or unrequested carousel banners inside the dashboard.
  - NO hardcoded mock arrays in production UI components; every KPI, chart, badge, and row MUST come from live Go/Python API responses or explicit empty/error states.
  - NO invented backend endpoints or guessed JSON fields outside [docs/API_CONTRACT.md](./API_CONTRACT.md).

---

## 2. Locked Frontend Tech Stack

| Layer | Choice | Purpose |
| :--- | :--- | :--- |
| Framework | **Next.js 15** (App Router, `src/` directory) | Routing, layout shell, environment config |
| Language | **TypeScript** (`"strict": true`) | End-to-end type safety |
| Styling & UI | **Tailwind CSS** + **shadcn/ui** (Radix UI primitives) + **lucide-react** | Accessible, composable operational primitives |
| Server State | **@tanstack/react-query** v5 | Caching, background refetch, mutation invalidation |
| Data Tables | **@tanstack/react-table** v8 | High-density sortable/paginated inventory & order tables |
| Forms & Runtime Validation | **react-hook-form** + **zod** | Form validation AND runtime parsing of all API responses |
| Charts | **recharts** | Forecast vs current stock & anomaly visualization |
| Testing | **Vitest** + **@testing-library/react** + **@playwright/test** | Unit, component, and critical E2E verification |

---

## 3. Environment & Backend Integration Contract

### 3.1 Environment Variables (`apps/web/.env.example`)
```env
# Local Docker Compose exposes order-inventory-api on 8081 (host) or 8080 (default)
NEXT_PUBLIC_ORDER_API_URL=http://localhost:8081
NEXT_PUBLIC_ANALYTICS_API_URL=http://localhost:8000
```

### 3.2 Shared Headers & CORS Compatibility
Both Go (`order-inventory-api`) and Python (`analytics-service`) already enable CORS with:
- `AllowedHeaders`: `Accept`, `Authorization`, `Content-Type`, `Idempotency-Key`, `X-Request-ID`
- `ExposedHeaders`: `X-Request-ID`, `X-Cache`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`

Frontend API clients MUST:
1. Attach `Authorization: Bearer <token>` on all protected requests.
2. Generate or propagate `X-Request-ID` and read response headers (`X-Cache`, `X-Request-ID`, `X-RateLimit-Remaining`) when available for operational visibility.
3. Validate every API response body against Zod schemas (`src/lib/schemas/`) matching the canonical envelopes:
   - Success: `{ data: T, meta?: { page?, limit?, total?, request_id? } }`
   - Error: `{ error: { code: string, message: string, request_id?: string, details?: unknown } }`
4. Handle `401 UNAUTHORIZED` cleanly by clearing stored session state and redirecting to `/login`.

### 3.3 Exact Data Shapes (Aligned to Go & Python Models)
- **User:** `{ id, email, full_name, role: "admin" | "staff", created_at }`
- **Login (`POST /api/v1/auth/login`):** `{ access_token, token_type: "Bearer", expires_in, user }`
- **Warehouse:** `{ id, code, name, city, is_active, created_at }`
- **Product:** `{ id, sku, name, category, unit_price, is_active, created_at, updated_at }`
- **ProductDetail:** `{ ...Product, stocks: [{ warehouse_id, warehouse_code, warehouse_name, quantity, min_threshold, updated_at }] }`
- **AdjustStockResult:** `{ warehouse_id, product_id, quantity, min_threshold, mutation_id, updated_at }`
- **StockTransfer:** `{ id, from_warehouse_id, to_warehouse_id, product_id, quantity, initiated_by, note?, created_at }`
- **Order:** `{ id, order_number, user_id, status, total_amount, idempotency_key?, created_at, items?: [{ id, order_id, warehouse_id, product_id, quantity, unit_price }] }`
- **LowStockAlert:** `{ id, warehouse_id, warehouse_code?, product_id, sku?, product_name?, current_quantity, min_threshold, status, last_event_id?, triggered_at, resolved_at? }`
- **ForecastItem:** `{ warehouse_id, warehouse_code, warehouse_name, product_id, sku, product_name, current_quantity, min_threshold, total_outflow, avg_daily_outflow, days_until_stockout: number | null, recommended_reorder_qty, urgency: "critical" | "warning" | "healthy" }`
- **AnomalyItem:** `{ warehouse_id, warehouse_code, product_id, sku, product_name, date, daily_outflow, mean, stddev, z_score }`

---

## 4. Information Architecture & 7 Routes

| Route | View Name | Primary Endpoints Used | Access |
| :--- | :--- | :--- | :--- |
| `/login` | Sign In | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | Public (redirects if authenticated) |
| `/register` | Staff Registration | `POST /api/v1/auth/register` | Public |
| `/` | Command Center | Go `/readyz`, Python `/readyz`, `GET /api/v1/warehouses`, `GET /api/v1/products`, `GET /api/v1/alerts?status=open`, `GET /api/v1/analytics/forecast`, CSV/PDF report exports | `admin`, `staff` |
| `/inventory` | Products & Multi-Warehouse Matrix | `GET /api/v1/products`, `GET /api/v1/products/{id}`, `POST /api/v1/products`, `PATCH /api/v1/products/{id}`, `POST /api/v1/stocks/adjust` | View: both · Write: `admin` |
| `/warehouses` | Warehouses & Atomic Transfers | `GET /api/v1/warehouses`, `POST /api/v1/warehouses`, `GET /api/v1/products`, `POST /api/v1/transfers` | View: both · Write: `admin` |
| `/orders` | Order Checkout & History | `POST /api/v1/orders` (with `Idempotency-Key`), `GET /api/v1/orders`, `GET /api/v1/orders/{id}`, `GET /api/v1/warehouses`, `GET /api/v1/products` | `admin`, `staff` (staff sees own orders) |
| `/analytics` | Demand Forecast & Anomalies | `GET /api/v1/analytics/forecast`, `GET /api/v1/analytics/anomalies`, `GET /api/v1/warehouses` | `admin`, `staff` |
| `/alerts` | Low-Stock Alerts & Export Center | `GET /api/v1/alerts`, `PATCH /api/v1/alerts/{id}/resolve`, `GET /api/v1/reports/stock-summary.csv`, `GET /api/v1/reports/stock-summary.pdf`, `GET /api/v1/warehouses` | View/Export: both · Resolve: `admin` |

### Key Operational Showcase Features (Why This Console Exists)
1. **Live Service Readiness (`/readyz`):** Top bar or Command Center header displays real Go API & Python API health status.
2. **Visible Redis Cache Proof (`/inventory`):** Displays the live `X-Cache: HIT` or `X-Cache: MISS` response header from `GET /api/v1/products` and refreshes immediately after Admin mutations.
3. **Interactive Idempotency Proof (`/orders`):** Displays the generated UUID `Idempotency-Key` before submitting an order AND provides a **"Replay Last Order Request"** button that intentionally re-sends the exact same payload and `Idempotency-Key` so operators can verify the same `order_number` is returned without double-deducting stock (and shows `IDEMPOTENCY_CONFLICT` `422` if payload is altered with the same key).
4. **Authenticated Blob Downloads (`/alerts` & `/`):** Downloads `.csv` and `.pdf` reports via `fetch` with `Authorization: Bearer <token>` and creates a temporary object URL (`URL.createObjectURL`) rather than unauthenticated browser `<a href>` links.
5. **Quick Demo Switcher on `/login`:** Pre-fill convenience buttons for the seeded demo credentials documented in [migrations/002_seed_demo.sql](../migrations/002_seed_demo.sql):
   - Admin: `admin@stockflow.dev` / `admin123456`
   - Staff: `staff@stockflow.dev` / `staff123456`

---

## 5. RBAC Enforcement Matrix

| Capability | `admin` | `staff` |
| :--- | :---: | :---: |
| View Command Center, Warehouses, Products, Product Detail | Yes | Yes |
| Create/Update Warehouse or Product | Yes | Hidden (`403` if forced) |
| Adjust Stock (`POST /api/v1/stocks/adjust`) | Yes | Hidden (`403` if forced) |
| Execute Inter-Warehouse Transfer (`POST /api/v1/transfers`) | Yes | Hidden (`403` if forced) |
| Create Order (`POST /api/v1/orders`) | Yes | Yes |
| List Orders (`GET /api/v1/orders`) | All orders | Own orders (backend-enforced) |
| View Forecast, Anomalies, Alerts, Export CSV/PDF | Yes | Yes |
| Resolve Low-Stock Alert (`PATCH /api/v1/alerts/{id}/resolve`) | Yes | Hidden (`403` if forced) |

---

## 6. UX States & Canonical Error Handling

- **Loading States:** Use layout-matched Tailwind skeleton placeholders (no full-screen blocking spinners after initial shell load).
- **Empty States:** Concise operational explanation + single relevant CTA (e.g., *"No open low-stock alerts. All warehouses are above threshold."*).
- **Error Toast / Alert Banner Mapping:**
  - `INSUFFICIENT_STOCK` (`409`): Show SKU/warehouse availability details from `error.details` (`available` vs `requested`).
  - `IDEMPOTENCY_IN_FLIGHT` (`409`): Prompt user to wait briefly and avoid duplicate submission.
  - `IDEMPOTENCY_CONFLICT` (`422`): Explain that an existing `Idempotency-Key` was reused with modified items; offer "Generate Fresh Idempotency Key".
  - `FORBIDDEN` (`403`): Show clear role restriction message (`Admin role required`).
  - `RATE_LIMITED` (`429`): Surface `Retry-After` seconds.
  - Always include `request_id` in subtle monospace text inside error banners/toasts for traceability.
