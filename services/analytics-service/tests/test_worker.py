import json
from uuid import uuid4

import pytest

from analytics.worker import STREAM_KEY, ensure_consumer_group, handle_stream_message
from tests.conftest import sign_test_token

SEEDED_WH_JKT = "20000000-0000-0000-0000-000000000001"
SEEDED_PROD_RTR = "30000000-0000-0000-0000-000000000005"


@pytest.mark.asyncio
async def test_stream_worker_idempotent_alert_upsert_and_auto_resolve(
    app_instance, client
):
    pool = app_instance.state.pool
    redis_client = app_instance.state.redis
    await ensure_consumer_group(redis_client)

    # Clean up alerts for our seeded test SKU before and after test
    async def cleanup():
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "DELETE FROM low_stock_alerts WHERE warehouse_id = %s AND product_id = %s",
                    (SEEDED_WH_JKT, SEEDED_PROD_RTR),
                )

    await cleanup()
    try:
        # 1. Publish low-stock event (balance 3 <= min_threshold 10)
        evt1 = {
            "event_id": str(uuid4()),
            "event_type": "order.created",
            "occurred_at": "2026-12-06T00:00:00Z",
            "reference_id": str(uuid4()),
            "order_number": "ORD-TEST-01",
            "total_amount": 2650000,
            "items": [
                {
                    "warehouse_id": SEEDED_WH_JKT,
                    "product_id": SEEDED_PROD_RTR,
                    "delta": -2,
                    "balance_after": 3,
                    "min_threshold": 10,
                }
            ],
        }
        msg1_id = await redis_client.xadd(STREAM_KEY, {"payload": json.dumps(evt1)})
        await handle_stream_message(
            pool, redis_client, msg1_id, {"payload": json.dumps(evt1)}
        )

        # 2. Re-deliver / duplicate low-stock event -> must update existing open alert, NO duplicate
        evt2 = dict(evt1)
        evt2["event_id"] = str(uuid4())
        evt2["items"] = [
            {
                "warehouse_id": SEEDED_WH_JKT,
                "product_id": SEEDED_PROD_RTR,
                "delta": -1,
                "balance_after": 2,
                "min_threshold": 10,
            }
        ]
        msg2_id = await redis_client.xadd(STREAM_KEY, {"payload": json.dumps(evt2)})
        await handle_stream_message(
            pool, redis_client, msg2_id, {"payload": json.dumps(evt2)}
        )

        staff_tok = sign_test_token(
            "10000000-0000-0000-0000-000000000002", "staff@stockflow.dev", "staff"
        )
        res = await client.get(
            f"/api/v1/alerts?status=open&warehouse_id={SEEDED_WH_JKT}",
            headers={"Authorization": f"Bearer {staff_tok}"},
        )
        assert res.status_code == 200
        open_alerts = [
            a for a in res.json()["data"] if a["product_id"] == SEEDED_PROD_RTR
        ]
        assert len(open_alerts) == 1
        assert open_alerts[0]["current_quantity"] == 2

        # 3. Malformed payload and stale deleted warehouse/product FK do not crash worker
        bad_id = await redis_client.xadd(STREAM_KEY, {"payload": "{not-valid-json"})
        await handle_stream_message(
            pool, redis_client, bad_id, {"payload": "{not-valid-json"}
        )

        stale_evt = {
            "event_id": str(uuid4()),
            "event_type": "stock.mutated",
            "occurred_at": "2026-12-06T00:02:00Z",
            "reference_id": str(uuid4()),
            "items": [
                {
                    "warehouse_id": str(uuid4()),
                    "product_id": str(uuid4()),
                    "delta": -1,
                    "balance_after": 0,
                    "min_threshold": 5,
                }
            ],
        }
        stale_id = await redis_client.xadd(STREAM_KEY, {"payload": json.dumps(stale_evt)})
        await handle_stream_message(
            pool, redis_client, stale_id, {"payload": json.dumps(stale_evt)}
        )

        # 4. Restock above threshold (balance 20 > 10) -> auto-resolves alert
        evt3 = {
            "event_id": str(uuid4()),
            "event_type": "stock.mutated",
            "occurred_at": "2026-12-06T00:05:00Z",
            "reference_id": str(uuid4()),
            "items": [
                {
                    "warehouse_id": SEEDED_WH_JKT,
                    "product_id": SEEDED_PROD_RTR,
                    "delta": 18,
                    "balance_after": 20,
                    "min_threshold": 10,
                }
            ],
        }
        msg3_id = await redis_client.xadd(STREAM_KEY, {"payload": json.dumps(evt3)})
        await handle_stream_message(
            pool, redis_client, msg3_id, {"payload": json.dumps(evt3)}
        )

        res_open = await client.get(
            f"/api/v1/alerts?status=open&warehouse_id={SEEDED_WH_JKT}",
            headers={"Authorization": f"Bearer {staff_tok}"},
        )
        assert all(
            a["product_id"] != SEEDED_PROD_RTR for a in res_open.json()["data"]
        )

        res_resolved = await client.get(
            f"/api/v1/alerts?status=resolved&warehouse_id={SEEDED_WH_JKT}",
            headers={"Authorization": f"Bearer {staff_tok}"},
        )
        resolved = [
            a for a in res_resolved.json()["data"] if a["product_id"] == SEEDED_PROD_RTR
        ]
        assert len(resolved) == 1
        assert resolved[0]["status"] == "resolved"
        assert resolved[0]["resolved_at"] is not None
    finally:
        await cleanup()
