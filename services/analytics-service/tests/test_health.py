import pytest

from tests.conftest import sign_test_token


@pytest.mark.asyncio
async def test_health_and_readiness(client):
    res = await client.get("/healthz")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.headers.get("X-Request-ID")

    ready = await client.get("/readyz")
    assert ready.status_code == 200
    body = ready.json()
    assert body["status"] == "ready"
    assert body["checks"]["postgres"] == "ok"
    assert body["checks"]["redis"] == "ok"


@pytest.mark.asyncio
async def test_alerts_auth_and_rbac(client):
    # Unauthenticated request rejected with 401
    unauth = await client.get("/api/v1/alerts")
    assert unauth.status_code == 401
    assert unauth.json()["error"]["code"] == "UNAUTHORIZED"

    staff_tok = sign_test_token(
        "10000000-0000-0000-0000-000000000002", "staff@stockflow.dev", "staff"
    )
    ok_res = await client.get(
        "/api/v1/alerts", headers={"Authorization": f"Bearer {staff_tok}"}
    )
    assert ok_res.status_code == 200

    # Staff cannot resolve alerts (403 FORBIDDEN)
    forbid = await client.patch(
        "/api/v1/alerts/99999999-9999-9999-9999-999999999999/resolve",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert forbid.status_code == 403
    assert forbid.json()["error"]["code"] == "FORBIDDEN"

    # Admin gets 404 for unknown alert ID
    admin_tok = sign_test_token(
        "10000000-0000-0000-0000-000000000001", "admin@stockflow.dev", "admin"
    )
    not_found = await client.patch(
        "/api/v1/alerts/99999999-9999-9999-9999-999999999999/resolve",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert not_found.status_code == 404


def test_cloud_tls_uri_parsing():
    from analytics.config import Settings
    from analytics.db import create_pool
    from analytics.redis_client import create_redis_client

    settings = Settings(
        PORT=10000,
        DATABASE_URL=(
            "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/"
            "neondb?sslmode=require"
        ),
        REDIS_URL="rediss://default:secret@demo.upstash.io:6379",
        JWT_SECRET="render-cloud-jwt-secret-min-32-chars",
        STREAM_BLOCK_MS=15000,
    )
    assert settings.port == 10000
    assert settings.stream_block_ms == 15000
    pool = create_pool(settings.database_url)
    assert pool is not None
    redis_client = create_redis_client(settings.redis_url)
    assert redis_client.connection_pool.connection_class.__name__ == "SSLConnection"

