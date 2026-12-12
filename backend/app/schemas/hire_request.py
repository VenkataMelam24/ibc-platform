from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class HireRequestCreate(BaseModel):
    branch_id: UUID | None = None
    candidate_name: str = Field(min_length=1)
    candidate_email: EmailStr
    candidate_phone: str | None = None


class HireRequestRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    branch_code: str
    branch_manager_id: UUID | None = None
    branch_manager_name: str | None = None
    source: str = "BRANCH_REQUEST"
    created_by_id: UUID | None = None
    created_by_name: str | None = None
    created_by_role: str | None = None
    candidate_name: str
    candidate_email: EmailStr
    candidate_phone: str | None = None
    status: str
    ops_manager_id: UUID | None = None
    ops_manager_name: str | None = None
    ops_decision_note: str | None = None
    ops_reviewed_at: datetime | None = None
    admin_actioned_by: UUID | None = None
    admin_actioned_by_name: str | None = None
    admin_actioned_at: datetime | None = None
    created_user_id: UUID | None = None
    created_at: datetime
    updated_at: datetime


class HireRequestListResponse(BaseModel):
    items: list[HireRequestRead]
    total: int
    limit: int
    offset: int


class OpsDecisionRequest(BaseModel):
    decision: str
    note: str | None = None


class CreateAccountResponse(BaseModel):
    message: str
    hire_request: HireRequestRead
    invite_link: str | None = None
    otp: str | None = None
    created_user_id: UUID | None = None
    email_sent: bool = False


class HireRequestFilters(BaseModel):
    status: str | None = None
    source: str | None = None
    branch_id: UUID | None = None
    date_from: date | None = None
    date_to: date | None = None
    limit: int = 50
    offset: int = 0
