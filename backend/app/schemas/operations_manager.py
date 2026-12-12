from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel


class OperationsManagerBranchRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    city: str
    address: str | None
    branch_timezone: str
    current_status: str
    opened_today_at: datetime | None
    closed_today_at: datetime | None
    last_action: str | None
    last_action_by: str | None
    scheduled_open_time: str | None
    scheduled_close_time: str | None
    alerts: list[str]


class OperationsManagerBranchAllStaffItem(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None
    role: str
    profile_image_url: str | None = None
    trained_area: str | None
    employment_type: str | None
    status: str
    joined_date: date | None
    avatar_initials: str


class OperationsManagerBranchAllStaffResponse(BaseModel):
    items: list[OperationsManagerBranchAllStaffItem]
    total: int
    active_count: int
    inactive_count: int


class OperationsManagerBranchCurrentStaffItem(BaseModel):
    id: UUID
    full_name: str
    email: str
    profile_image_url: str | None = None
    role: str | None
    trained_area: str | None
    scheduled_start: str | None
    scheduled_end: str | None
    shift_start_datetime: datetime | None = None
    shift_end_datetime: datetime | None = None
    sign_in_time: datetime | None
    sign_out_time: datetime | None
    sign_in_method: str | None = None
    attendance_status: str
    late_by_minutes: int | None = None
    hours_worked_today: float
    hours_worked_this_week: float


class OperationsManagerBranchCurrentStaffSummary(BaseModel):
    total_scheduled: int
    signed_in: int
    on_time: int
    late: int
    absent: int
    upcoming: int
    signed_out: int
    signed_in_no_roster: int


class OperationsManagerBranchCurrentStaffResponse(BaseModel):
    items: list[OperationsManagerBranchCurrentStaffItem]
    summary: OperationsManagerBranchCurrentStaffSummary
    roster_connected: bool
    attendance_connected: bool
