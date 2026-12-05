import math

from psycopg_pool import AsyncConnectionPool


def find_zscore_anomalies(
    daily_points: list[dict],
    z_threshold: float = 2.0,
) -> list[dict]:
    """
    Detect daily outflow spikes per (warehouse_id, product_id) where
    z_score = (day_outflow - mean) / population_stddev >= z_threshold.
    Requires >= 3 observation days and population stddev > 0 to avoid false positives.
    """
    grouped: dict[tuple[str, str], list[dict]] = {}
    for row in daily_points:
        key = (str(row["warehouse_id"]), str(row["product_id"]))
        grouped.setdefault(key, []).append(row)

    anomalies: list[dict] = []
    for points in grouped.values():
        if len(points) < 3:
            continue

        values = [float(p["daily_outflow"]) for p in points]
        mean = sum(values) / len(values)
        variance = sum((v - mean) ** 2 for v in values) / len(values)
        stddev = math.sqrt(variance)
        if stddev <= 0.0:
            continue

        for p in points:
            val = float(p["daily_outflow"])
            z_score = (val - mean) / stddev
            if z_score >= z_threshold:
                anomalies.append(
                    {
                        "warehouse_id": str(p["warehouse_id"]),
                        "warehouse_code": p["warehouse_code"],
                        "product_id": str(p["product_id"]),
                        "sku": p["sku"],
                        "product_name": p["product_name"],
                        "date": str(p["mutation_date"]),
                        "daily_outflow": int(val),
                        "mean": round(mean, 2),
                        "stddev": round(stddev, 2),
                        "z_score": round(z_score, 2),
                    }
                )

    anomalies.sort(key=lambda a: (a["z_score"], a["date"]), reverse=True)
    return anomalies


async def detect_stock_anomalies(
    pool: AsyncConnectionPool,
    lookback_days: int = 30,
    z_threshold: float = 2.0,
) -> list[dict]:
    sql = """
        SELECT
            sm.warehouse_id::text,
            w.code AS warehouse_code,
            sm.product_id::text,
            p.sku,
            p.name AS product_name,
            (sm.created_at AT TIME ZONE 'UTC')::date AS mutation_date,
            SUM(ABS(sm.delta))::integer AS daily_outflow
        FROM stock_mutations sm
        JOIN warehouses w ON w.id = sm.warehouse_id
        JOIN products p ON p.id = sm.product_id
        WHERE sm.mutation_type IN ('order_out', 'transfer_out')
          AND sm.created_at >= now() - make_interval(days => %s)
        GROUP BY
            sm.warehouse_id, w.code,
            sm.product_id, p.sku, p.name,
            (sm.created_at AT TIME ZONE 'UTC')::date
        ORDER BY mutation_date ASC
    """
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, (lookback_days,))
            rows = list(await cur.fetchall())

    return find_zscore_anomalies(rows, z_threshold=z_threshold)
