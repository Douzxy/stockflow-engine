import pytest

from analytics.services.forecasting import compute_forecast_metrics
from tests.conftest import sign_test_token


def test_forecast_unit_edge_cases():
    # Zero outflow -> days_until_stockout is None, reorder is 0
    healthy_idle = compute_forecast_metrics(
        current_quantity=20,
        min_threshold=5,
        total_outflow=0,
        lookback_days=30,
        target_days=14,
    )
    assert healthy_idle["avg_daily_outflow"] == 0.0
    assert healthy_idle["days_until_stockout"] is None
    assert healthy_idle["recommended_reorder_qty"] == 0
    assert healthy_idle["urgency"] == "healthy"

    # Zero current quantity -> critical
    out_of_stock = compute_forecast_metrics(
        current_quantity=0,
        min_threshold=5,
        total_outflow=0,
        lookback_days=30,
        target_days=14,
    )
    assert out_of_stock["urgency"] == "critical"

    # Active demand -> exact reorder math (avg = 3/day, target 14d = 42, cur=10 -> reorder=32)
    active = compute_forecast_metrics(
        current_quantity=10,
        min_threshold=5,
        total_outflow=90,
        lookback_days=30,
        target_days=14,
    )
    assert active["avg_daily_outflow"] == 3.0
    assert active["days_until_stockout"] == 3.3
    assert active["recommended_reorder_qty"] == 32
    assert active["urgency"] == "warning"


@pytest.mark.asyncio
async def test_forecast_endpoint_with_seeded_data(client):
    tok = sign_test_token(
        "10000000-0000-0000-0000-000000000002", "staff@stockflow.dev", "staff"
    )
    res = await client.get(
        "/api/v1/analytics/forecast?lookback_days=30&target_days=14",
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert res.status_code == 200
    items = res.json()["data"]
    assert len(items) >= 10

    key_jkt = next(
        x
        for x in items
        if x["sku"] == "SKU-KEY-003" and x["warehouse_code"] == "WH-JKT"
    )
    assert key_jkt["total_outflow"] >= 40
    assert key_jkt["recommended_reorder_qty"] > 0
    assert key_jkt["urgency"] in {"critical", "warning"}

    rtr_jkt = next(
        x
        for x in items
        if x["sku"] == "SKU-RTR-005" and x["warehouse_code"] == "WH-JKT"
    )
    assert rtr_jkt["days_until_stockout"] is None
    assert rtr_jkt["urgency"] == "healthy"
