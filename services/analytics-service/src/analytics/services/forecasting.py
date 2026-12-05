import math

from psycopg_pool import AsyncConnectionPool


def compute_forecast_metrics(
    current_quantity: int,
    min_threshold: int,
    total_outflow: int,
    lookback_days: int,
    target_days: int,
) -> dict:
    avg_daily = round(total_outflow / lookback_days, 2) if lookback_days > 0 else 0.0
    if avg_daily > 0:
        days_until = round(current_quantity / avg_daily, 1)
        reorder_qty = max(0, math.ceil(avg_daily * target_days - current_quantity))
    else:
        days_until = None
        reorder_qty = 0

    if current_quantity == 0 or (days_until is not None and days_until <= 3):
        urgency = "critical"
    elif current_quantity <= min_threshold or (days_until is not None and days_until <= 7):
        urgency = "warning"
    else:
        urgency = "healthy"

    return {
        "avg_daily_outflow": avg_daily,
        "days_until_stockout": days_until,
        "recommended_reorder_qty": reorder_qty,
        "urgency": urgency,
    }


async def get_demand_forecast(
    pool: AsyncConnectionPool,
    lookback_days: int = 30,
    target_days: int = 14,
    warehouse_id: str | None = None,
) -> list[dict]:
    wh_filter = "AND ws.warehouse_id = %s" if warehouse_id else ""
    params: list[object] = [lookback_days]
    if warehouse_id:
        params.append(warehouse_id)

    sql = f"""
        SELECT
            ws.warehouse_id::text,
            w.code AS warehouse_code,
            w.name AS warehouse_name,
            ws.product_id::text,
            p.sku,
            p.name AS product_name,
            ws.quantity AS current_quantity,
            ws.min_threshold,
            COALESCE(outflows.total_outflow, 0)::integer AS total_outflow
        FROM warehouse_stocks ws
        JOIN warehouses w ON w.id = ws.warehouse_id AND w.is_active = true
        JOIN products p ON p.id = ws.product_id AND p.is_active = true
        LEFT JOIN (
            SELECT
                warehouse_id,
                product_id,
                SUM(ABS(delta)) AS total_outflow
            FROM stock_mutations
            WHERE mutation_type IN ('order_out', 'transfer_out')
              AND created_at >= now() - make_interval(days => %s)
            GROUP BY warehouse_id, product_id
        ) outflows
          ON outflows.warehouse_id = ws.warehouse_id
         AND outflows.product_id = ws.product_id
        WHERE 1=1 {wh_filter}
        ORDER BY w.code ASC, p.sku ASC
    """

    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, tuple(params))
            rows = await cur.fetchall()

    results: list[dict] = []
    for row in rows:
        metrics = compute_forecast_metrics(
            current_quantity=int(row["current_quantity"]),
            min_threshold=int(row["min_threshold"]),
            total_outflow=int(row["total_outflow"]),
            lookback_days=lookback_days,
            target_days=target_days,
        )
        results.append({**row, **metrics})
    return results
