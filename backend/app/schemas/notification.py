from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class NotificationRead(BaseModel):
    id: UUID
    branch_id: UUID | None = None
    branch_name: str | None = None
    type: str
    title: str
    message: str
    severity: str
    target_url: str | None = None
    metadata: dict | None = None
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime


class NotificationListResponse(BaseModel):
    unread_count: int
    items: list[NotificationRead]
    limit: int
    offset: int
    total: int | None = None


class UnreadCountResponse(BaseModel):
    unread_count: int


NotificationUnreadCountResponse = UnreadCountResponse


class NotificationMarkReadRequest(BaseModel):
    notification_ids: list[UUID] | None = None
    mark_all: bool = False


class NotificationMarkReadResponse(BaseModel):
    marked_read: int = Field(ge=0)
    unread_count: int = Field(ge=0)
