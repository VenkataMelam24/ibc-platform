from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class TodaysOperationsSummary(BaseModel):
    total_branches: int
    open_now: int
    not_opened_today: int
    closed_today: int
    opened_late: int
    missing_availability: int
    missing_roster: int
    incidents_today: int
    pending_user_invites: int
    pending_inventory_requests: int


class TodaysOperationsBranchRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    city: str
    branch_timezone: str
    scheduled_open_time: str | None
    scheduled_close_time: str | None
    current_status: str
    opened_today_at: datetime | None
    closed_today_at: datetime | None
    last_action: str | None
    last_action_by: str | None
    is_opened_late: bool
    late_by_minutes: int | None
    availability_status: str
    roster_status: str
    incidents_today: int
    pending_inventory_requests: int
    alerts: list[str]
    last_audit_date: date | None = None
    last_audit_score_percentage: Decimal | None = None
    last_audit_score_label: str | None = None
    days_since_last_audit: int | None = None


class PendingInviteRead(BaseModel):
    user_id: UUID
    full_name: str
    email: str
    role: str
    invite_expires_at: datetime | None


class TodaysOperationsOverviewRead(BaseModel):
    date: str
    timezone: str
    summary: TodaysOperationsSummary
    branches: list[TodaysOperationsBranchRead]
    pending_invites: list[PendingInviteRead] | None = None
