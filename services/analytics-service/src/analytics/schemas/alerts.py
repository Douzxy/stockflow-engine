from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class StockEventItem(BaseModel):
    warehouse_id: UUID
    product_id: UUID
    delta: int
    balance_after: int
    min_threshold: int


class StockEventPayload(BaseModel):
    event_id: str
    event_type: Literal["stock.mutated", "order.created", "stock.transferred"]
    occurred_at: str
    reference_id: str
    order_number: str | None = None
    total_amount: int | None = None
    items: list[StockEventItem]


class LowStockAlertOut(BaseModel):
    id: str
    warehouse_id: str
    warehouse_code: str | None = None
    product_id: str
    sku: str | None = None
    product_name: str | None = None
    current_quantity: int
    min_threshold: int
    status: str
    last_event_id: str | None = None
    triggered_at: datetime
    resolved_at: datetime | None = None
