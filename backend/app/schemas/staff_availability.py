from datetime import date, datetime, time
from uuid import UUID

from pydantic import BaseModel, Field


class StaffAvailabilityDayInput(BaseModel):
    day_of_week: int = Field(ge=1, le=7)
    is_available: bool
    preferred_start_time: time | None = None
    preferred_end_time: time | None = None
    is_day_off_requested: bool = False
    note: str | None = None


class StaffAvailabilitySubmitRequest(BaseModel):
    branch_id: UUID
    week_start_date: date
    days: list[StaffAvailabilityDayInput]


class StaffAvailabilityReminderRequest(BaseModel):
    branch_id: UUID
    week_start_date: date
    staff_user_ids: list[UUID] | None = None
    remind_all_pending: bool = False


class StaffAvailabilityReminderResponse(BaseModel):
    sent_count: int
    skipped_count: int
    message: str


class StaffAvailabilityDayRead(BaseModel):
    id: UUID | None = None
    staff_user_id: UUID
    staff_name: str
    branch_id: UUID
    branch_name: str
    week_start_date: date
    day_of_week: int
    is_available: bool
    preferred_start_time: time | None = None
    preferred_end_time: time | None = None
    is_day_off_requested: bool
    note: str | None = None
    submitted_at: datetime | None = None


class StaffAvailabilityWeekRead(BaseModel):
    branch_id: UUID
    branch_name: str
    week_start_date: date
    staff_user_id: UUID
    staff_name: str
    role_label: str | None = None
    availability_conflict_with_published_roster: bool = False
    message: str | None = None
    days: list[StaffAvailabilityDayRead]


class StaffAvailabilityPreviousDayRead(BaseModel):
    day_of_week: str
    available: bool
    start_time: str | None = None
    end_time: str | None = None
    is_day_off_requested: bool = False
    note: str | None = None


class StaffAvailabilityPreviousRead(BaseModel):
    found: bool
    source_week_start_date: date | None = None
    days: list[StaffAvailabilityPreviousDayRead]


class AvailabilityStaffMissingRead(BaseModel):
    staff_user_id: UUID
    staff_name: str
    email: str
    role_label: str | None = None


class BranchAvailabilitySummaryRead(BaseModel):
    branch_id: UUID
    branch_name: str
    week_start_date: date
    staff: list[StaffAvailabilityWeekRead]
    not_submitted_staff: list[AvailabilityStaffMissingRead]
