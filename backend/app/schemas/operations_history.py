from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class OperationsHistoryBranchRead(BaseModel):
    id: UUID
    name: str
    code: str


class OperationsHistoryCalendarDay(BaseModel):
    date: str
    status: str
    store_opened: bool
    open_time: str | None
    close_time: str | None
    total_sales: float | None
    staff_scheduled: int
    staff_attended: int
    incidents_count: int
    has_note: bool


class OperationsHistoryCalendarResponse(BaseModel):
    branch: OperationsHistoryBranchRead
    year: int
    month: int
    days: list[OperationsHistoryCalendarDay]


class OperationsHistoryStoreSummary(BaseModel):
    opened: bool
    open_time: str | None
    close_time: str | None
    opened_by: str | None
    closed_by: str | None
    total_hours: float | None


class OperationsHistoryAttendanceSummary(BaseModel):
    scheduled: int
    attended: int
    on_time: int
    late: int
    absent: int
    unscheduled_attended: int


class OperationsHistoryAttendanceRow(BaseModel):
    staff_id: UUID
    name: str
    profile_image_url: str | None = None
    role: str
    scheduled_start: str | None
    scheduled_end: str | None
    sign_in_time: str | None
    sign_out_time: str | None
    hours_worked: float | None
    status: str


class OperationsHistorySalesSummary(BaseModel):
    total_sales: float | None = None
    online_sales: float | None = None
    dine_in_sales: float | None = None
    previous_week_same_day_sales: float | None = None
    change_percentage: float | None = None
    connected: bool = False


class OperationsHistoryInventoryOrderRow(BaseModel):
    id: UUID
    order_number: str
    status: str
    submitted_at: str | None
    submitted_by: str | None
    total_po_value: float | None
    items_count: int


class OperationsHistoryInventoryDeliveryRow(BaseModel):
    id: UUID
    order_id: UUID
    order_number: str
    status: str
    completed_at: str | None
    completed_by: str | None
    units_received: int | None


class OperationsHistoryIncidentRow(BaseModel):
    id: UUID
    title: str
    severity: str | None
    status: str | None
    reported_at: str | None


class OperationsHistoryRosterVsActualRow(BaseModel):
    staff_name: str
    was_scheduled: bool
    actually_attended: bool


class OperationsHistoryNoteRead(BaseModel):
    id: UUID
    branch_id: UUID
    date: str
    note: str
    updated_at: datetime
    updated_by: str | None


class OperationsHistoryDayResponse(BaseModel):
    branch: OperationsHistoryBranchRead
    date: str
    status: str
    store: OperationsHistoryStoreSummary
    attendance_summary: OperationsHistoryAttendanceSummary
    attendance: list[OperationsHistoryAttendanceRow]
    sales: OperationsHistorySalesSummary
    inventory_orders: list[OperationsHistoryInventoryOrderRow]
    inventory_deliveries: list[OperationsHistoryInventoryDeliveryRow]
    incidents: list[OperationsHistoryIncidentRow]
    roster_vs_actual: list[OperationsHistoryRosterVsActualRow]
    note: OperationsHistoryNoteRead | None


class OperationsHistoryNoteUpsert(BaseModel):
    date: str
    note: str = Field(max_length=5000)
