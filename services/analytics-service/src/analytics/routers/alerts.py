import logging
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from analytics.auth import AuthenticatedUser, get_current_user, require_admin
from analytics.envelope import APIError, success_response
from analytics.services.alerts_service import list_alerts, resolve_alert
from analytics.worker import drain_stream_once

logger = logging.getLogger("analytics.alerts")

router = APIRouter(prefix="/api/v1/alerts", tags=["Low-Stock Alerts"])


@router.get("")
async def get_alerts(
    request: Request,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    status: Literal["open", "resolved"] | None = Query(default=None),
    warehouse_id: UUID | None = Query(default=None),
) -> dict:
    if not request.app.state.settings.stream_worker_enabled:
        try:
            await drain_stream_once(request.app.state.pool, request.app.state.redis)
        except Exception as exc:
            logger.warning("On-demand stream drain failed: %s", exc)
    alerts = await list_alerts(
        request.app.state.pool,
        status=status,
        warehouse_id=str(warehouse_id) if warehouse_id else None,
    )
    return success_response(alerts)


@router.patch("/{alert_id}/resolve")
async def resolve_low_stock_alert(
    request: Request,
    alert_id: UUID,
    _: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    updated = await resolve_alert(request.app.state.pool, str(alert_id))
    if not updated:
        raise APIError(404, "NOT_FOUND", "Low-stock alert not found")
    return success_response(updated)
