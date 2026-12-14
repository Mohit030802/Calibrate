"""Schemas for webhook responses."""

from pydantic import BaseModel


class WebhookAck(BaseModel):
    status: str  # "accepted" | "duplicate" | "ignored"
    delivery_id: str
    event: str
