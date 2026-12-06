import asyncio
import json
import logging
import socket

import redis.asyncio as aioredis
from psycopg_pool import AsyncConnectionPool
from pydantic import ValidationError
from redis.exceptions import ResponseError

from analytics.schemas.alerts import StockEventPayload
from analytics.services.alerts_service import process_stock_event

STREAM_KEY = "sf:events:stock"
CONSUMER_GROUP = "analytics-workers"

logger = logging.getLogger("analytics.worker")


async def ensure_consumer_group(redis_client: aioredis.Redis) -> None:
    try:
        await redis_client.xgroup_create(
            name=STREAM_KEY,
            groupname=CONSUMER_GROUP,
            id="0",
            mkstream=True,
        )
    except ResponseError as exc:
        if "BUSYGROUP" not in str(exc):
            raise


async def handle_stream_message(
    pool: AsyncConnectionPool,
    redis_client: aioredis.Redis,
    message_id: str,
    fields: dict[str, str],
) -> None:
    raw_payload = fields.get("payload")
    if not raw_payload:
        logger.warning("Skipping stream entry %s without payload field", message_id)
        await redis_client.xack(STREAM_KEY, CONSUMER_GROUP, message_id)
        return

    try:
        parsed = StockEventPayload.model_validate(json.loads(raw_payload))
    except (json.JSONDecodeError, ValidationError) as exc:
        logger.warning("Dropping malformed stream entry %s: %s", message_id, exc)
        await redis_client.xack(STREAM_KEY, CONSUMER_GROUP, message_id)
        return

    await process_stock_event(pool, parsed)
    await redis_client.xack(STREAM_KEY, CONSUMER_GROUP, message_id)


async def drain_stream_once(
    pool: AsyncConnectionPool,
    redis_client: aioredis.Redis,
    count: int = 50,
) -> int:
    """Non-blocking single-pass stream drain for serverless runtimes."""
    await ensure_consumer_group(redis_client)
    consumer_name = f"serverless-{socket.gethostname()}"
    processed = 0

    for stream_cursor in ("0", ">"):
        entries = await redis_client.xreadgroup(
            groupname=CONSUMER_GROUP,
            consumername=consumer_name,
            streams={STREAM_KEY: stream_cursor},
            count=count,
        )
        if not entries:
            continue
        for _stream_name, messages in entries:
            for msg_id, fields in messages:
                await handle_stream_message(pool, redis_client, msg_id, fields)
                processed += 1

    return processed


async def run_stream_worker(
    pool: AsyncConnectionPool,
    redis_client: aioredis.Redis,
    block_ms: int,
    stop_event: asyncio.Event,
    state_holder: dict[str, bool],
) -> None:
    """
    Quota-safe blocking consumer loop for sf:events:stock.
    Uses XREADGROUP BLOCK <block_ms> and exponential backoff on errors to protect Upstash quotas.
    """
    consumer_name = f"worker-{socket.gethostname()}"
    backoff = 1.0

    while not stop_event.is_set():
        try:
            await ensure_consumer_group(redis_client)
            state_holder["worker_running"] = True

            # Drain pending entries reclaimed on restart first, then block on new entries.
            for stream_cursor in ("0", ">"):
                if stop_event.is_set():
                    break
                read_block = 0 if stream_cursor == "0" else block_ms
                entries = await redis_client.xreadgroup(
                    groupname=CONSUMER_GROUP,
                    consumername=consumer_name,
                    streams={STREAM_KEY: stream_cursor},
                    count=10,
                    block=read_block,
                )
                if not entries:
                    backoff = 1.0
                    continue
                for _stream_name, messages in entries:
                    for msg_id, fields in messages:
                        await handle_stream_message(pool, redis_client, msg_id, fields)
                    backoff = 1.0
                    # If we had pending items under "0", loop again before blocking on ">".
                    if stream_cursor == "0" and len(messages) > 0:
                        break
        except asyncio.CancelledError:
            break
        except Exception as exc:
            state_holder["worker_running"] = False
            logger.warning("Stream worker error (backing off %.1fs): %s", backoff, exc)
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=backoff)
            except TimeoutError:
                pass
            backoff = min(backoff * 2.0, 30.0)

    state_holder["worker_running"] = False
