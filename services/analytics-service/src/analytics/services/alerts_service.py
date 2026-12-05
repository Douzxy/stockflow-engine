import logging

from psycopg.errors import ForeignKeyViolation
from psycopg_pool import AsyncConnectionPool

from analytics.schemas.alerts import StockEventPayload

logger = logging.getLogger("analytics.alerts")


async def process_stock_event(pool: AsyncConnectionPool, event: StockEventPayload) -> int:
    """
    Evaluate all mutated items in an event atomically:
    - balance_after <= min_threshold -> upsert single open alert per (warehouse_id, product_id)
    - balance_after > min_threshold -> resolve any active open alert
    Returns number of processed items.
    """
    if not event.items:
        return 0

    async with pool.connection() as conn:
        async with conn.transaction():
            async with conn.cursor() as cur:
                for item in event.items:
                    wh_id = str(item.warehouse_id)
                    prod_id = str(item.product_id)

                    if item.balance_after <= item.min_threshold:
                        try:
                            async with conn.transaction():
                                await cur.execute(
                                    """
                                    INSERT INTO low_stock_alerts (
                                        warehouse_id, product_id, current_quantity, min_threshold,
                                        status, last_event_id
                                    )
                                    VALUES (%s, %s, %s, %s, 'open', %s)
                                    ON CONFLICT (warehouse_id, product_id) WHERE status = 'open'
                                    DO UPDATE SET
                                        current_quantity = EXCLUDED.current_quantity,
                                        min_threshold = EXCLUDED.min_threshold,
                                        last_event_id = EXCLUDED.last_event_id
                                    """,
                                    (
                                        wh_id,
                                        prod_id,
                                        item.balance_after,
                                        item.min_threshold,
                                        event.event_id,
                                    ),
                                )
                        except ForeignKeyViolation:
                            logger.warning(
                                "Ignoring stale stock event %s for missing warehouse=%s product=%s",
                                event.event_id,
                                wh_id,
                                prod_id,
                            )
                    else:
                        await cur.execute(
                            """
                            UPDATE low_stock_alerts
                            SET status = 'resolved',
                                current_quantity = %s,
                                last_event_id = %s,
                                resolved_at = now()
                            WHERE warehouse_id = %s AND product_id = %s AND status = 'open'
                            """,
                            (item.balance_after, event.event_id, wh_id, prod_id),
                        )
    return len(event.items)


async def list_alerts(
    pool: AsyncConnectionPool,
    status: str | None = None,
    warehouse_id: str | None = None,
) -> list[dict]:
    conditions: list[str] = []
    params: list[str] = []

    if status:
        conditions.append("a.status = %s")
        params.append(status)
    if warehouse_id:
        conditions.append("a.warehouse_id = %s")
        params.append(warehouse_id)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    sql = f"""
        SELECT
            a.id::text,
            a.warehouse_id::text,
            w.code AS warehouse_code,
            a.product_id::text,
            p.sku,
            p.name AS product_name,
            a.current_quantity,
            a.min_threshold,
            a.status,
            a.last_event_id,
            a.triggered_at,
            a.resolved_at
        FROM low_stock_alerts a
        JOIN warehouses w ON w.id = a.warehouse_id
        JOIN products p ON p.id = a.product_id
        {where_sql}
        ORDER BY a.triggered_at DESC
    """
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, tuple(params))
            return list(await cur.fetchall())


async def resolve_alert(pool: AsyncConnectionPool, alert_id: str) -> dict | None:
    sql = """
        UPDATE low_stock_alerts a
        SET status = 'resolved', resolved_at = COALESCE(resolved_at, now())
        FROM warehouses w, products p
        WHERE a.id = %s
          AND w.id = a.warehouse_id
          AND p.id = a.product_id
        RETURNING
            a.id::text,
            a.warehouse_id::text,
            w.code AS warehouse_code,
            a.product_id::text,
            p.sku,
            p.name AS product_name,
            a.current_quantity,
            a.min_threshold,
            a.status,
            a.last_event_id,
            a.triggered_at,
            a.resolved_at
    """
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, (alert_id,))
            return await cur.fetchone()
