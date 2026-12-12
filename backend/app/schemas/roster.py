from datetime import date, datetime, time
from uuid import UUID

from pydantic import BaseModel, Field


class ShiftConfigRead(BaseModel):
    id: UUID | None = None
    branch_id: UUID
    role_name: str
    day_type: str
    default_start_time: time
    default_end_time: time
    is_active: bool


class ShiftConfigUpdateItem(BaseModel):
    role_name: str
    day_type: str
    default_start_time: time
    default_end_time: time
    is_active: bool = True


class ShiftConfigUpdateRequest(BaseModel):
    items: list[ShiftConfigUpdateItem]


class RosterEntryInput(BaseModel):
    day_of_week: str
    role_name: str
    staff_id: UUID
    shift_start: time
    shift_end: time


class RosterCrossBranchEntryInput(BaseModel):
    requested_staff_id: UUID
    day_of_week: str
    role_name: str
    shift_start: time
    shift_end: time
    reason: str | None = None
    cross_branch_request_id: UUID | None = None


class RosterEntryRead(BaseModel):
    id: UUID
    branch_id: UUID
    week_start: date
    day_of_week: str
    role_name: str
    staff_id: UUID
    staff_name: str
    shift_start: time
    shift_end: time
    hours: float
    status: str
    cross_branch_request_id: UUID | None = None
    cross_branch_status: str | None = None
    cross_branch_home_branch_id: UUID | None = None
    cross_branch_home_branch_name: str | None = None
    cross_branch_staff_decision: str | None = None
    cross_branch_home_manager_decision: str | None = None


class RosterWeekRead(BaseModel):
    branch_id: UUID
    week_start: date
    status: str
    entries: list[RosterEntryRead]
    shift_config: list[ShiftConfigRead]
    has_update_draft: bool = False
    update_draft_entries: list[RosterEntryRead] = []


class StaffRosterEntryRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    branch_code: str
    day_of_week: str
    date: date
    role_name: str
    shift_start: str
    shift_end: str
    hours: float


class StaffRosterWeekRead(BaseModel):
    week_start: date
    week_end: date
    status: str
    entries: list[StaffRosterEntryRead]
    total_hours: float
    days_working: int


class RosterAttendanceSummaryRead(BaseModel):
    total_scheduled: int
    signed_in: int
    on_time: int
    late: int
    absent: int
    upcoming: int
    signed_out: int
    signed_in_no_roster: int


class RosterAttendanceItemRead(BaseModel):
    staff_id: UUID
    staff_name: str
    email: str
    profile_image_url: str | None = None
    home_branch_id: UUID | None = None
    home_branch_name: str | None = None
    is_cross_branch: bool = False
    trained_area: str | None = None
    role_name: str | None = None
    scheduled_start: str | None = None
    scheduled_end: str | None = None
    shift_start_datetime: datetime | None = None
    shift_end_datetime: datetime | None = None
    sign_in_time: datetime | None = None
    sign_out_time: datetime | None = None
    sign_in_method: str | None = None
    attendance_status: str
    late_by_minutes: int | None = None
    hours_worked_today: float
    hours_worked_this_week: float


class RosterAttendanceResponseRead(BaseModel):
    branch_id: UUID
    date: date
    roster_connected: bool
    attendance_connected: bool
    summary: RosterAttendanceSummaryRead
    items: list[RosterAttendanceItemRead]


class RosterSaveDraftRequest(BaseModel):
    week_start: date
    entries: list[RosterEntryInput]
    cross_branch_entries: list[RosterCrossBranchEntryInput] = []


class RosterPublishRequest(BaseModel):
    week_start: date
    confirm_warnings: bool = False


class RosterPublishedUpdateRequest(BaseModel):
    week_start: date
    entries: list[RosterEntryInput] | None = None
    cross_branch_entries: list[RosterCrossBranchEntryInput] = []
    confirm_warnings: bool = False
    change_reason: str | None = None
    use_update_draft: bool = False


class RosterSaveUpdateDraftRequest(BaseModel):
    week_start: date
    entries: list[RosterEntryInput]
    cross_branch_entries: list[RosterCrossBranchEntryInput] = []
    change_reason: str | None = None


class RosterValidationIssue(BaseModel):
    level: str
    code: str
    message: str


class RosterPublishResponse(BaseModel):
    status: str
    entries: list[RosterEntryRead]
    validation_issues: list[RosterValidationIssue]
    notifications_sent: int | None = None


class RosterShiftSnapshotRead(BaseModel):
    staff_id: UUID
    staff_name: str
    day_of_week: str
    role_name: str
    shift_start: time
    shift_end: time


class RosterPublishedChangeRead(BaseModel):
    type: str
    staff_id: UUID
    staff_name: str
    day_of_week: str
    role_name: str
    old_shift: RosterShiftSnapshotRead | None = None
    new_shift: RosterShiftSnapshotRead | None = None


class RosterPublishedUpdateResponse(BaseModel):
    status: str
    entries: list[RosterEntryRead]
    validation_issues: list[RosterValidationIssue]
    changes: list[RosterPublishedChangeRead]
    notifications_sent: int | None = None


class RosterSaveUpdateDraftResponse(BaseModel):
    status: str
    entries: list[RosterEntryRead]
    validation_issues: list[RosterValidationIssue]


class RosterDeleteResponse(BaseModel):
    status: str
    message: str
    deleted_entries: int
    cancelled_cover_requests: int
    notifications_sent: int = 0


class RosterBookingRead(BaseModel):
    entry_id: UUID
    branch_id: UUID
    branch_name: str
    branch_code: str
    status: str
    day_of_week: str
    role_name: str
    shift_start: time
    shift_end: time


class RosterAvailabilityRead(BaseModel):
    staff_id: UUID
    staff_name: str
    day_of_week: str
    available: bool
    start_time: time | None = None
    end_time: time | None = None
    note: str | None = None
    submitted: bool
    bookings: list[RosterBookingRead] = []


class RosterStaffRead(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None = None
    trained_areas: list[str] = Field(default_factory=list)
    trained_area: str | None = None
    employment_type: str | None = None
    role_label: str | None = None


class RosterReplacementEntryRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    week_start: date
    day_of_week: str
    role_name: str
    current_staff_id: UUID
    current_staff_name: str
    shift_start: time
    shift_end: time


class RosterReplacementCandidateRead(BaseModel):
    staff_id: UUID
    staff_name: str
    email: str
    role_label: str
    branch_id: UUID | None = None
    branch_name: str | None = None
    home_branch_id: UUID | None = None
    home_branch_name: str | None = None
    trained_areas: list[str] = Field(default_factory=list)
    trained_area: str | None = None
    employment_type: str | None = None
    availability_start: time
    availability_end: time
    already_scheduled: bool = False
    conflict_reason: str | None = None
    requires_request: bool = False


class RosterReplacementCandidatesRead(BaseModel):
    entry: RosterReplacementEntryRead
    same_branch_candidates: list[RosterReplacementCandidateRead]
    other_branch_candidates: list[RosterReplacementCandidateRead]


class RosterCrossBranchCandidatesRead(BaseModel):
    candidates: list[RosterReplacementCandidateRead]


class RosterCrossBranchRequestCreate(BaseModel):
    requested_staff_id: UUID
    week_start: date
    day_of_week: str
    role_name: str
    shift_start: time
    shift_end: time
    reason: str | None = None


class RosterReplaceRequest(BaseModel):
    replacement_staff_id: UUID
    reason: str | None = None


class RosterCoverRequestCreate(BaseModel):
    requested_staff_id: UUID
    reason: str | None = None


class RosterCoverRequestRespond(BaseModel):
    decision: str
    note: str | None = None


class RosterCoverRequestRead(BaseModel):
    id: UUID
    source_branch_id: UUID
    source_branch_name: str
    target_branch_id: UUID
    target_branch_name: str
    roster_entry_id: UUID
    requested_staff_id: UUID
    requested_staff_name: str
    requested_staff_role_label: str | None = None
    requested_staff_is_home_manager: bool = False
    original_staff_id: UUID
    original_staff_name: str
    role_name: str
    week_start: date
    day_of_week: str
    shift_start: time
    shift_end: time
    reason: str | None = None
    requested_by_id: UUID
    requested_by_name: str
    status: str
    staff_decision: str | None = None
    staff_decision_at: datetime | None = None
    staff_decision_note: str | None = None
    home_manager_decision: str | None = None
    home_manager_decision_by: UUID | None = None
    home_manager_decision_by_name: str | None = None
    home_manager_decision_at: datetime | None = None
    home_manager_decision_note: str | None = None
    ops_decision: str | None = None
    ops_decision_by: UUID | None = None
    ops_decision_by_name: str | None = None
    ops_decision_at: datetime | None = None
    ops_decision_note: str | None = None
    applied_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RosterCrossBranchRequestCreateResponse(BaseModel):
    cover_request: RosterCoverRequestRead
    pending_roster_entry: RosterEntryRead


class RosterCoverRequestListRead(BaseModel):
    items: list[RosterCoverRequestRead]


class OpsRosterBranchRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    city: str
    timezone: str
    week_start: date
    roster_status: str


class OpsRosterBranchInfoRead(BaseModel):
    id: UUID
    name: str
    branch_code: str
    city: str
    timezone: str


class OpsRosterShiftConfigRead(BaseModel):
    role_name: str
    role_label: str
    day_type: str
    start_time: str
    end_time: str
    is_active: bool


class OpsRosterEntryRead(BaseModel):
    entry_id: UUID
    day_of_week: str
    date: date
    role_name: str
    role_label: str
    staff_id: UUID
    staff_name: str
    staff_initials: str
    profile_image_url: str | None = None
    shift_start: str
    shift_end: str
    hours: float
    is_cross_branch: bool = False
    home_branch_name: str | None = None
    status: str
    changed_from_previous: bool = False


class OpsRosterSummaryRead(BaseModel):
    staff_id: UUID
    staff_name: str
    staff_initials: str
    profile_image_url: str | None = None
    hours_by_day: dict[str, float]
    total_hours: float
    is_cross_branch: bool = False
    home_branch_name: str | None = None


class OpsRosterChangeRead(BaseModel):
    type: str
    day_of_week: str
    role_name: str
    role_label: str
    previous_staff_name: str | None = None
    new_staff_name: str | None = None
    previous_time: str | None = None
    new_time: str | None = None


class OpsRosterDetailRead(BaseModel):
    branch: OpsRosterBranchInfoRead
    week_start: date
    week_end: date
    roster_status: str
    shift_config: list[OpsRosterShiftConfigRead] = Field(default_factory=list)
    weekday_roster: list[OpsRosterEntryRead] = Field(default_factory=list)
    weekend_roster: list[OpsRosterEntryRead] = Field(default_factory=list)
    summary: list[OpsRosterSummaryRead] = Field(default_factory=list)
    has_changes_from_previous: bool = False
    changed_entries: list[UUID] = Field(default_factory=list)
    changes: list[OpsRosterChangeRead] = Field(default_factory=list)
