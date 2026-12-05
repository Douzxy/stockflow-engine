import pytest

from analytics.services.anomalies import find_zscore_anomalies
from tests.conftest import sign_test_token


def test_anomaly_unit_zero_stddev_and_spike():
    # Constant daily series -> stddev == 0 -> zero false positives
    flat = [
        {
            "warehouse_id": "wh-1",
            "warehouse_code": "WH-JKT",
            "product_id": "p-1",
            "sku": "SKU-FLAT",
            "product_name": "Flat Item",
            "mutation_date": f"2026-12-0{i}",
            "daily_outflow": 5,
        }
        for i in range(1, 6)
    ]
    assert find_zscore_anomalies(flat, z_threshold=2.0) == []

    # 6 normal days + 1 huge spike -> flags only the spike day
    spiked = [
        {
            "warehouse_id": "wh-1",
            "warehouse_code": "WH-JKT",
            "product_id": "p-2",
            "sku": "SKU-SPIKE",
            "product_name": "Spiked Item",
            "mutation_date": f"2026-12-0{i}",
            "daily_outflow": 2,
        }
        for i in range(1, 7)
    ] + [
        {
            "warehouse_id": "wh-1",
            "warehouse_code": "WH-JKT",
            "product_id": "p-2",
            "sku": "SKU-SPIKE",
            "product_name": "Spiked Item",
            "mutation_date": "2026-12-07",
            "daily_outflow": 30,
        }
    ]
    detected = find_zscore_anomalies(spiked, z_threshold=2.0)
    assert len(detected) == 1
    assert detected[0]["date"] == "2026-12-07"
    assert detected[0]["z_score"] >= 2.0


@pytest.mark.asyncio
async def test_anomalies_endpoint_detects_seeded_spike(client):
    tok = sign_test_token(
        "10000000-0000-0000-0000-000000000002", "staff@stockflow.dev", "staff"
    )
    res = await client.get(
        "/api/v1/analytics/anomalies?lookback_days=30&z_threshold=2.0",
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert res.status_code == 200
    items = res.json()["data"]
    assert any(
        a["sku"] == "SKU-KEY-003"
        and a["warehouse_code"] == "WH-JKT"
        and a["daily_outflow"] >= 25
        for a in items
    )
