from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from analytics.auth import AuthenticatedUser, get_current_user
from analytics.services.reports import (
    build_stock_summary_csv,
    build_stock_summary_pdf,
    fetch_stock_summary_rows,
)

router = APIRouter(prefix="/api/v1/reports", tags=["Reports"])


@router.get("/stock-summary.csv")
async def download_stock_summary_csv(
    request: Request,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    warehouse_id: UUID | None = Query(default=None),
) -> Response:
    rows = await fetch_stock_summary_rows(
        request.app.state.pool,
        warehouse_id=str(warehouse_id) if warehouse_id else None,
    )
    csv_body = build_stock_summary_csv(rows)
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="stock-summary.csv"'},
    )


@router.get("/stock-summary.pdf")
async def download_stock_summary_pdf(
    request: Request,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    warehouse_id: UUID | None = Query(default=None),
) -> Response:
    rows = await fetch_stock_summary_rows(
        request.app.state.pool,
        warehouse_id=str(warehouse_id) if warehouse_id else None,
    )
    pdf_bytes = await build_stock_summary_pdf(rows)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="stock-summary.pdf"'},
    )
