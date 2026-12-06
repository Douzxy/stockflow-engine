# TICKET-013: Demand Forecast, Anomaly Detection, Low-Stock Alerts & Exports

- **ID:** TICKET-013
- **Service / Area:** Frontend (`apps/web/`)
- **Priority:** P1
- **Dependencies:** TICKET-010
- **Status:** DONE

---

## Context & Objective

Expose the Python FastAPI `analytics-service` capabilities in the browser via two dedicated operational views: `/analytics` (demand forecasting + Recharts visualization + Z-score anomaly inspection) and `/alerts` (async Redis Streams low-stock alerts management + authenticated CSV/PDF operational report exports).

---

## In Scope
- `/analytics` page:
  - Controls for `lookback_days` (`1..365`, default `30`), `target_days` (`1..90`, default `14`), `warehouse_id`, and `z_threshold` (`1.0..5.0`, default `2.0`).
  - Forecast table (`GET /api/v1/analytics/forecast`) displaying `sku`, `warehouse_code`, `current_quantity`, `avg_daily_outflow`, `days_until_stockout` (handling `null` as `No outflow`), `recommended_reorder_qty`, and urgency badges (`critical` Rose, `warning` Amber, `healthy` Emerald).
  - Recharts bar chart comparing `current_quantity` vs `recommended_reorder_qty` per SKU/warehouse with clean neutral axes and accessible tooltips.
  - Z-score Anomaly table (`GET /api/v1/analytics/anomalies`) showing spike `date`, `daily_outflow`, `mean`, `stddev`, and highlighted `z_score`.
- `/alerts` page:
  - Status tabs (`All`, `Open`, `Resolved`) + `warehouse_id` filter backed by `GET /api/v1/alerts`.
  - Admin-only **Resolve Alert** action (`PATCH /api/v1/alerts/{id}/resolve`) with optimistic/immediate cache invalidation.
  - **Operational Export Center** with authenticated blob download buttons for `GET /api/v1/reports/stock-summary.csv` and `GET /api/v1/reports/stock-summary.pdf` (with optional `warehouse_id` filter and loading states).

## Out of Scope
- End-to-end Playwright suite and Docker/CI integration (`TICKET-014`).

---

## Technical Implementation Notes
- Authenticated report exports MUST use `fetch(..., { headers: { Authorization: ... } })` -> `response.blob()` -> `URL.createObjectURL(blob)` -> anchor download -> `URL.revokeObjectURL(url)`.
- Never fabricate chart points or fake forecast records when `avg_daily_outflow === 0` or `/anomalies` returns `[]`; display clear analytical empty states instead.

---

## Edge Cases
- `days_until_stockout === null` (zero recent outflow) must render `"— (No outflow)"` instead of `NaN` or `null`.
- Export errors (`401`, `500`) must parse JSON error envelope when possible instead of downloading a broken `.pdf`/`.csv` file containing error JSON.

---

## Acceptance Criteria
- [x] Forecast table, Recharts chart, and anomaly table match live responses from `GET /api/v1/analytics/forecast` and `/anomalies`.
- [x] Triggering low stock via an order (`TICKET-012`) appears in `/alerts?status=open` and can be resolved by `admin`.
- [x] Clicking CSV and PDF export buttons downloads valid files using Bearer authentication without exposing JWT in query strings.
- [x] Component tests cover `days_until_stockout: null` rendering, RBAC on Resolve button, and authenticated blob download handling.

---

## Verification Commands

```bash
cd apps/web
npm run lint
npx tsc --noEmit
npm run test
npm run build
```
