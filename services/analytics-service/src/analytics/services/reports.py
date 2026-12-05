import asyncio
import csv
import io
from datetime import UTC, datetime

from psycopg_pool import AsyncConnectionPool
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


async def fetch_stock_summary_rows(
    pool: AsyncConnectionPool,
    warehouse_id: str | None = None,
) -> list[dict]:
    wh_filter = "AND ws.warehouse_id = %s" if warehouse_id else ""
    params = (warehouse_id,) if warehouse_id else ()
    sql = f"""
        SELECT
            w.code AS warehouse_code,
            w.name AS warehouse_name,
            p.sku,
            p.name AS product_name,
            p.category,
            ws.quantity,
            ws.min_threshold,
            p.unit_price,
            (ws.quantity::bigint * p.unit_price)::bigint AS stock_value,
            EXISTS(
                SELECT 1 FROM low_stock_alerts a
                WHERE a.warehouse_id = ws.warehouse_id
                  AND a.product_id = ws.product_id
                  AND a.status = 'open'
            ) AS has_open_alert
        FROM warehouse_stocks ws
        JOIN warehouses w ON w.id = ws.warehouse_id AND w.is_active = true
        JOIN products p ON p.id = ws.product_id AND p.is_active = true
        WHERE 1=1 {wh_filter}
        ORDER BY w.code ASC, p.sku ASC
    """
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, params)
            return list(await cur.fetchall())


def build_stock_summary_csv(rows: list[dict]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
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
    )
    for row in rows:
        writer.writerow(
            [
                row["warehouse_code"],
                row["warehouse_name"],
                row["sku"],
                row["product_name"],
                row["category"],
                row["quantity"],
                row["min_threshold"],
                row["unit_price"],
                row["stock_value"],
                "yes" if row["has_open_alert"] else "no",
            ]
        )
    return buf.getvalue()


def _build_pdf_sync(rows: list[dict]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=28,
        rightMargin=28,
        topMargin=28,
        bottomMargin=28,
    )
    styles = getSampleStyleSheet()
    elements = [
        Paragraph("StockFlow Engine — Multi-Warehouse Stock Summary", styles["Title"]),
        Paragraph(
            f"Generated at {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')}",
            styles["Normal"],
        ),
        Spacer(1, 14),
    ]

    if not rows:
        elements.append(
            Paragraph("No matching warehouse inventory records found.", styles["Normal"])
        )
    else:
        total_units = sum(int(r["quantity"]) for r in rows)
        total_value = sum(int(r["stock_value"]) for r in rows)
        table_data: list[list[str]] = [
            [
                "Warehouse",
                "SKU",
                "Product",
                "Category",
                "Qty",
                "Min",
                "Unit Price (IDR)",
                "Total Value (IDR)",
                "Alert",
            ]
        ]
        for r in rows:
            table_data.append(
                [
                    str(r["warehouse_code"]),
                    str(r["sku"]),
                    str(r["product_name"])[:34],
                    str(r["category"]),
                    str(r["quantity"]),
                    str(r["min_threshold"]),
                    f"{int(r['unit_price']):,}",
                    f"{int(r['stock_value']):,}",
                    "OPEN" if r["has_open_alert"] else "OK",
                ]
            )
        table_data.append(
            [
                "TOTAL",
                "",
                f"{len(rows)} SKU-Warehouse rows",
                "",
                f"{total_units:,}",
                "",
                "",
                f"{total_value:,}",
                "",
            ]
        )

        table = Table(table_data, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f766e")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f1f5f9")),
                    ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                    ("ALIGN", (4, 1), (7, -1), "RIGHT"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(table)

    doc.build(elements)
    return buf.getvalue()


async def build_stock_summary_pdf(rows: list[dict]) -> bytes:
    return await asyncio.to_thread(_build_pdf_sync, rows)
