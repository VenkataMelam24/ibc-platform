from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class WorkwearRequestCreate(BaseModel):
    item_type: str = Field(min_length=1, max_length=100)
    size: str | None = Field(default=None, max_length=50)
    notes: str | None = None


class WorkwearRequestRead(BaseModel):
    id: UUID
    staff_user_id: UUID
    staff_name: str
    branch_id: UUID | None = None
    branch_name: str | None = None
    item_type: str
    size: str | None = None
    notes: str | None = None
    status: str
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    review_note: str | None = None
    fulfilled_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class WorkwearRequestListResponse(BaseModel):
    items: list[WorkwearRequestRead]
    total: int
    limit: int
    offset: int


class WorkwearReviewRequest(BaseModel):
    decision: str
    note: str | None = None
