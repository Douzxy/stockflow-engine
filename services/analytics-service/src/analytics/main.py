import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from analytics.config import Settings, get_settings
from analytics.db import create_pool
from analytics.envelope import (
    APIError,
    RequestIDMiddleware,
    api_error_handler,
    http_exception_handler,
    validation_exception_handler,
)
from analytics.redis_client import create_redis_client
from analytics.routers import alerts, analytics, health, reports
from analytics.worker import run_stream_worker


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = cfg
        app.state.pool = create_pool(cfg.database_url)
        await app.state.pool.open()
        app.state.redis = create_redis_client(cfg.redis_url)
        app.state.worker_state = {"worker_running": False}

        stop_event = asyncio.Event()
        worker_task: asyncio.Task | None = None
        if cfg.stream_worker_enabled:
            worker_task = asyncio.create_task(
                run_stream_worker(
                    pool=app.state.pool,
                    redis_client=app.state.redis,
                    block_ms=cfg.stream_block_ms,
                    stop_event=stop_event,
                    state_holder=app.state.worker_state,
                )
            )
        try:
            yield
        finally:
            stop_event.set()
            if worker_task is not None:
                worker_task.cancel()
                try:
                    await worker_task
                except asyncio.CancelledError:
                    pass
            await app.state.redis.aclose()
            await app.state.pool.close()

    app = FastAPI(
        title="StockFlow Analytics Service",
        version="0.1.0",
        description=(
            "Async Redis Streams worker, demand forecasting, "
            "anomaly detection, and CSV/PDF reporting."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(RequestIDMiddleware)
    cors_origins = cfg.cors_origin_list()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=cors_origins != ["*"],
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition", "X-Request-ID"],
    )

    app.add_exception_handler(APIError, api_error_handler)
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)

    app.include_router(health.router)
    app.include_router(alerts.router)
    app.include_router(analytics.router)
    app.include_router(reports.router)

    return app


app = create_app()
