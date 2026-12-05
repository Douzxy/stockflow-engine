from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from analytics.db import ping_postgres
from analytics.redis_client import ping_redis

router = APIRouter(tags=["Health"])


@router.get("/healthz")
async def healthz(request: Request) -> dict[str, object]:
    worker_state = getattr(request.app.state, "worker_state", {"worker_running": False})
    return {
        "status": "ok",
        "worker_running": bool(worker_state.get("worker_running", False)),
    }


@router.get("/readyz")
async def readyz(request: Request) -> JSONResponse:
    pg_ok = await ping_postgres(request.app.state.pool)
    redis_ok = await ping_redis(request.app.state.redis)
    healthy = pg_ok and redis_ok
    return JSONResponse(
        status_code=200 if healthy else 503,
        content={
            "status": "ready" if healthy else "degraded",
            "checks": {
                "postgres": "ok" if pg_ok else "unavailable",
                "redis": "ok" if redis_ok else "unavailable",
            },
        },
    )
