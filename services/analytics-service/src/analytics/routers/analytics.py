from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from analytics.auth import AuthenticatedUser, get_current_user
from analytics.envelope import success_response
from analytics.services.anomalies import detect_stock_anomalies
from analytics.services.forecasting import get_demand_forecast

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/forecast")
async def forecast(
    request: Request,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    lookback_days: int = Query(default=30, ge=1, le=365),
    target_days: int = Query(default=14, ge=1, le=90),
    warehouse_id: UUID | None = Query(default=None),
) -> dict:
    items = await get_demand_forecast(
        request.app.state.pool,
        lookback_days=lookback_days,
        target_days=target_days,
        warehouse_id=str(warehouse_id) if warehouse_id else None,
    )
    return success_response(items)


@router.get("/anomalies")
async def anomalies(
    request: Request,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    lookback_days: int = Query(default=30, ge=1, le=365),
    z_threshold: float = Query(default=2.0, ge=1.0, le=5.0),
) -> dict:
    items = await detect_stock_anomalies(
        request.app.state.pool,
        lookback_days=lookback_days,
        z_threshold=z_threshold,
    )
    return success_response(items)
