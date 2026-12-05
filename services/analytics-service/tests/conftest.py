import os
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest_asyncio

from analytics.config import Settings
from analytics.main import create_app

TEST_JWT_SECRET = os.getenv(
    "JWT_SECRET", "stockflow-test-jwt-secret-min-32-chars"
)


def make_test_settings(worker_enabled: bool = False) -> Settings:
    return Settings(
        PORT=8000,
        DATABASE_URL=os.getenv(
            "DATABASE_URL",
            "postgres://stockflow:stockflow@localhost:5432/stockflow?sslmode=disable",
        ),
        REDIS_URL=os.getenv("REDIS_URL", "redis://localhost:6379/0"),
        JWT_SECRET=TEST_JWT_SECRET,
        STREAM_WORKER_ENABLED=worker_enabled,
        STREAM_BLOCK_MS=500,
        CORS_ORIGINS="*",
    )


def sign_test_token(user_id: str, email: str, role: str) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=2)).timestamp()),
    }
    return jwt.encode(payload, TEST_JWT_SECRET, algorithm="HS256")


@pytest_asyncio.fixture
async def app_instance():
    app = create_app(make_test_settings(worker_enabled=False))
    async with app.router.lifespan_context(app):
        yield app


@pytest_asyncio.fixture
async def client(app_instance):
    transport = httpx.ASGITransport(app=app_instance)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as ac:
        yield ac
