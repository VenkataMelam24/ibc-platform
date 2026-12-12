from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel


class ManualSigninRequestCreate(BaseModel):
    branch_id: UUID | None = None
    note: str | None = None


class ManualSigninRequestRead(BaseModel):
    id: UUID
    staff_user_id: UUID
    staff_name: str
    branch_id: UUID
    branch_name: str
    requested_at: datetime
    roster_entry_id: UUID | None = None
    request_type: str = "SIGN_IN"
    note: str | None = None
    status: str
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    review_note: str | None = None
    created_attendance_id: UUID | None = None


class ManualSigninReviewRequest(BaseModel):
    decision: str
    note: str | None = None


class StaffSigninStatusRead(BaseModel):
    signed_in: bool
    sign_in_time: datetime | None = None
    sign_in_method: str | None = None
    pending_manual_request: bool
    pending_request_id: UUID | None = None
    branch_id: UUID | None = None
    branch_name: str | None = None


class MyAttendanceStatusRead(BaseModel):
    scheduled_today: bool
    branch_id: UUID | None = None
    branch_name: str | None = None
    roster_entry_id: UUID | None = None
    shift_role: str | None = None
    shift_start: str | None = None
    shift_end: str | None = None
    attendance_status: str
    sign_in_time: datetime | None = None
    sign_out_time: datetime | None = None
    sign_in_method: str | None = None
    sign_out_method: str | None = None
    early_sign_in: bool = False
    early_sign_out: bool = False
    worked_minutes: int | None = None
    can_scan_qr: bool
    message: str


class BranchManagerManualSigninListResponse(BaseModel):
    items: list[ManualSigninRequestRead]
    total: int
    limit: int
    offset: int


class BranchAttendanceQRRead(BaseModel):
    branch_id: UUID
    branch_name: str
    qr_token: str
    scan_url: str
    generated_at: datetime | None = None
    rotated_at: datetime | None = None
    enabled: bool


class AttendanceQRScanRequest(BaseModel):
    token: str
    action: str = "auto"
    client_time: datetime | None = None
    note: str | None = None
    confirm_early_sign_in: bool = False
    confirm_early_sign_out: bool = False


class AttendanceQRScanResponse(BaseModel):
    status: str
    message: str
    branch_id: UUID | None = None
    branch_name: str | None = None
    scheduled_branch_id: UUID | None = None
    scheduled_branch_name: str | None = None
    roster_entry_id: UUID | None = None
    role_name: str | None = None
    scheduled_start: str | None = None
    scheduled_end: str | None = None
    sign_in_time: datetime | None = None
    sign_out_time: datetime | None = None
    attendance_status: str | None = None
    early_sign_in: bool = False
    early_sign_out: bool = False
    worked_minutes: int | None = None
    confirmation_required: bool = False
    confirmation_type: str | None = None
    manual_request_allowed: bool = False


class AttendanceQRManualRequestCreate(BaseModel):
    token: str
    note: str
    requested_at: datetime | None = None


class AttendanceQRManualRequestResponse(BaseModel):
    message: str
    request: ManualSigninRequestRead


class StaffPerformanceSummary(BaseModel):
    period_start: date
    period_end: date
    shifts_scheduled: int
    shifts_attended: int
    attendance_percentage: float
    scheduled_hours: float
    completed_hours: float
    late_arrivals: int
