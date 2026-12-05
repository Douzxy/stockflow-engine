import csv
import io

import pytest

from tests.conftest import sign_test_token


@pytest.mark.asyncio
async def test_csv_and_pdf_reports(client):
    tok = sign_test_token(
        "10000000-0000-0000-0000-000000000002", "staff@stockflow.dev", "staff"
    )
    headers = {"Authorization": f"Bearer {tok}"}

    csv_res = await client.get("/api/v1/reports/stock-summary.csv", headers=headers)
    assert csv_res.status_code == 200
    assert csv_res.headers["content-type"].startswith("text/csv")
    reader = list(csv.reader(io.StringIO(csv_res.text)))
    assert reader[0] == [
        "warehouse_code",
        "warehouse_name",
        "sku",
        "product_name",
        "category",
        "quantity",
        "min_threshold",
        "unit_price_idr",
        "stock_value_idr",
        "has_open_alert",
    ]
    assert len(reader) >= 11

    pdf_res = await client.get("/api/v1/reports/stock-summary.pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content.startswith(b"%PDF-")

    # Filtering to empty/unknown warehouse still yields valid empty PDF & header-only CSV
    empty_wh = "99999999-9999-9999-9999-999999999999"
    empty_csv = await client.get(
        f"/api/v1/reports/stock-summary.csv?warehouse_id={empty_wh}", headers=headers
    )
    assert empty_csv.status_code == 200
    assert len(list(csv.reader(io.StringIO(empty_csv.text)))) == 1

    empty_pdf = await client.get(
        f"/api/v1/reports/stock-summary.pdf?warehouse_id={empty_wh}", headers=headers
    )
    assert empty_pdf.status_code == 200
    assert empty_pdf.content.startswith(b"%PDF-")
