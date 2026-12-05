# TICKET-006: Demand Forecasting, Anomaly Detection & CSV/PDF Reports

- **ID:** TICKET-006
- **Service / Area:** `services/analytics-service`
- **Priority:** P1
- **Dependencies:** TICKET-005
- **Status:** DONE

---

## Context & Objective

Deliver the analytical endpoints that justify Python FastAPI in the architecture:
1. Per-warehouse, per-SKU **Demand Forecasting** (*days until stockout* & recommended reorder quantity).
2. **Stock Outflow Anomaly Detection** using rolling mean + standard deviation (`z-score`).
3. Downloadable **CSV & PDF Stock Summary Reports** generated without blocking the event loop.

---

## In Scope
- `GET /api/v1/analytics/forecast` (`?lookback_days=30&target_days=14&warehouse_id=`):
  - Aggregates `ABS(delta)` where `mutation_type IN ('order_out', 'transfer_out')` over `lookback_days`.
  - Computes `avg_daily_outflow = total_outflow / lookback_days`.
  - Computes `days_until_stockout = current_quantity / avg_daily_outflow` (or `null` when `avg_daily_outflow == 0`).
  - Computes `recommended_reorder_qty = max(0, ceil(avg_daily_outflow * target_days - current_quantity))`.
  - Urgency classification: `critical` (`current_quantity == 0` or `days_until_stockout <= 3`), `warning` (`days_until_stockout <= 7` or `current_quantity <= min_threshold`), else `healthy`.
- `GET /api/v1/analytics/anomalies` (`?lookback_days=30&z_threshold=2.0`):
  - Aggregates daily outflows per `(warehouse_id, product_id, date)` and flags days/events exceeding `mean + z_threshold * stddev` (requiring `stddev > 0` and minimum sample days `>= 3`).
- `GET /api/v1/reports/stock-summary.csv`:
  - Returns `text/csv` with `Content-Disposition: attachment; filename="stock-summary.csv"` and UTF-8 headers.
- `GET /api/v1/reports/stock-summary.pdf`:
  - Generates formatted PDF table report via `reportlab` offloaded via `asyncio.to_thread` (`application/pdf`, `Content-Disposition: attachment; filename="stock-summary.pdf"`).

## Out of Scope
- Machine learning training pipelines or external BI dashboards.

---

## Technical Implementation Notes
- Validate query parameters with Pydantic/FastAPI `Query(...)` bounds (`1 <= lookback_days <= 365`, `1 <= target_days <= 90`, `1.0 <= z_threshold <= 5.0`).
- Wrap synchronous ReportLab PDF bytes construction in `asyncio.to_thread(...)` so FastAPI's async event loop stays responsive during concurrent report requests.
- Return canonical error envelope on validation/auth failures matching [docs/API_CONTRACT.md](../API_CONTRACT.md).

---

## Edge Cases
- Product with zero historical outflows returns `avg_daily_outflow: 0`, `days_until_stockout: null`, `recommended_reorder_qty: 0`, and `urgency` based on threshold (`critical` if `0`, `warning` if `<= min_threshold`, else `healthy`) without `ZeroDivisionError`.
- Flat constant daily usage (`stddev == 0`) produces zero false-positive anomalies.
- Empty warehouse filter returns valid empty arrays / header-only CSV & clean 1-page empty-state PDF.

---

## Acceptance Criteria
- [x] Forecast calculations accurately handle zero-demand SKUs, active SKUs, and urgent SKUs (`critical` / `warning` / `healthy`).
- [x] Anomaly detector accurately flags seeded spike day with `mean`, `stddev`, and `z_score` while ignoring constant series (`stddev == 0`).
- [x] CSV report starts with expected columns and parses cleanly.
- [x] PDF report starts with valid `%PDF-` magic header and contains warehouse/SKU totals.
- [x] `ruff check .` and `pytest -v` pass with unit + endpoint tests covering edge cases.

---

## Verification Commands

```bash
cd services/analytics-service
ruff check .
pytest -v
```
