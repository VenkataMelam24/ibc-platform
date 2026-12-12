from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.models.store_status import StoreStatusAction


class StoreStatusActionRequest(BaseModel):
    branch_id: UUID
    notes: str | None = None
    reason: str | None = None
    confirm_early_close: bool = False


class StoreStatusLogRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    branch_timezone: str
    action: StoreStatusAction
    action_time: datetime
    performed_by_user_id: UUID
    performed_by_name: str
    notes: str | None = None


class BranchCurrentStoreStatusRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    code: str
    branch_timezone: str
    current_status: str
    last_action: StoreStatusAction | None = None
    last_action_time: datetime | None = None
    last_action_by: str | None = None
    opened_today_at: datetime | None = None
    closed_today_at: datetime | None = None
