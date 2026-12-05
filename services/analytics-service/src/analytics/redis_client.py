import redis.asyncio as aioredis


def create_redis_client(redis_url: str) -> aioredis.Redis:
    """Create an async Redis client supporting redis:// and Upstash rediss:// TLS URLs."""
    return aioredis.from_url(
        redis_url,
        decode_responses=True,
        socket_connect_timeout=5,
        socket_timeout=10,
    )


async def ping_redis(client: aioredis.Redis) -> bool:
    try:
        return bool(await client.ping())
    except Exception:
        return False
