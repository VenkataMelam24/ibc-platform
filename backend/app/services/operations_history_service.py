import calendar
from collections import defaultdict
from datetime import date as date_type
from datetime import datetime, time, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.datetime_utils import (
    get_app_timezone,
    now_utc,
    start_of_local_day,
    to_local,
    to_utc,
    week_start_monday_local,
)
from app.models.branch import Branch
from app.models.inventory import InventoryOrder, InventoryReceivingSession
from app.models.operations_history import DailyOperationsNote
from app.models.roster import RosterEntry
from app.models.staff_attendance import StaffAttendanceLog
from app.models.store_status import StoreStatusAction, StoreStatusLog
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.operations_history import (
    OperationsHistoryAttendanceRow,
    OperationsHistoryAttendanceSummary,
    OperationsHistoryBranchRead,
    OperationsHistoryCalendarDay,
    OperationsHistoryCalendarResponse,
    OperationsHistoryDayResponse,
    OperationsHistoryInventoryDeliveryRow,
    OperationsHistoryInventoryOrderRow,
    OperationsHistoryNoteRead,
    OperationsHistoryRosterVsActualRow,
    OperationsHistorySalesSummary,
    OperationsHistoryStoreSummary,
)


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
ASSIGNED_BRANCH_ROLES = {
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
    UserRole.STAKEHOLDER,
}
FULL_DETAIL_ROLES = {
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
}
DAY_NAMES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
ATTENDANCE_GRACE_MINUTES = 10
OPENING_GRACE_MINUTES = 15


def get_available_branches(
    db: Session,
    current_user: User,
) -> list[OperationsHistoryBranchRead]:
    _ensure_operations_history_role(current_user)

    if current_user.role in ADMIN_ROLES:
        branches = db.scalars(
            select(Branch)
            .where(Branch.is_active.is_(True))
            .order_by(Branch.name.asc()),
        ).all()
    else:
        branches = db.scalars(
            select(Branch)
            .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
            .where(
                UserBranchAssignment.user_id == current_user.id,
                Branch.is_active.is_(True),
            )
            .order_by(Branch.name.asc()),
        ).all()

    return [_branch_read(branch) for branch in branches]


def assert_branch_access(db: Session, current_user: User, branch_id: UUID) -> Branch:
    _ensure_operations_history_role(current_user)

    branch = db.scalar(
        select(Branch)
        .where(Branch.id == branch_id, Branch.is_active.is_(True))
        .options(selectinload(Branch.opening_hours)),
    )
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )

    if current_user.role in ADMIN_ROLES:
        return branch

    if current_user.role in ASSIGNED_BRANCH_ROLES:
        assignment_exists = db.scalar(
            select(UserBranchAssignment.id).where(
                UserBranchAssignment.user_id == current_user.id,
                UserBranchAssignment.branch_id == branch.id,
            ),
        )
        if assignment_exists:
            return branch

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this branch",
    )


def get_calendar_summary(
    db: Session,
    current_user: User,
    branch_id: UUID,
    year: int,
    month: int,
) -> OperationsHistoryCalendarResponse:
    if year < 2000 or year > 2100 or month < 1 or month > 12:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid year or month",
        )

    branch = assert_branch_access(db, current_user, branch_id)
    _, days_in_month = calendar.monthrange(year, month)
    notes_by_date = _notes_by_date(db, branch.id, date_type(year, month, 1), date_type(year, month, days_in_month))

    days: list[OperationsHistoryCalendarDay] = []
    for day_number in range(1, days_in_month + 1):
        target_date = date_type(year, month, day_number)
        store = _store_summary_for_day(db, branch.id, target_date)
        attendance = _attendance_for_day(db, branch.id, target_date)
        incidents_count = 0
        status_value = _derive_day_status(
            branch=branch,
            target_date=target_date,
            store=store,
            attendance=attendance["summary"],
            incidents_count=incidents_count,
            has_high_severity_incident=False,
        )

        scheduled = attendance["summary"].scheduled
        scheduled_attended = scheduled - attendance["summary"].absent
        days.append(
            OperationsHistoryCalendarDay(
                date=target_date.isoformat(),
                status=status_value,
                store_opened=store.opened,
                open_time=store.open_time,
                close_time=store.close_time,
                total_sales=None,
                staff_scheduled=scheduled,
                staff_attended=max(scheduled_attended, 0),
                incidents_count=incidents_count,
                has_note=(
                    target_date in notes_by_date
                    and current_user.role != UserRole.STAKEHOLDER
                ),
            ),
        )

    return OperationsHistoryCalendarResponse(
        branch=_branch_read(branch),
        year=year,
        month=month,
        days=days,
    )


def get_day_detail(
    db: Session,
    current_user: User,
    branch_id: UUID,
    date_value: str,
) -> OperationsHistoryDayResponse:
    branch = assert_branch_access(db, current_user, branch_id)
    target_date = _parse_date(date_value)
    store = _store_summary_for_day(db, branch.id, target_date)
    attendance = _attendance_for_day(db, branch.id, target_date)
    incidents_count = 0
    status_value = _derive_day_status(
        branch=branch,
        target_date=target_date,
        store=store,
        attendance=attendance["summary"],
        incidents_count=incidents_count,
        has_high_severity_incident=False,
    )

    is_stakeholder = current_user.role == UserRole.STAKEHOLDER
    inventory_orders = [] if is_stakeholder else _inventory_orders_for_day(db, branch.id, target_date)
    inventory_deliveries = [] if is_stakeholder else _inventory_deliveries_for_day(db, branch.id, target_date)
    note = None if is_stakeholder else _note_for_day(db, branch.id, target_date)

    return OperationsHistoryDayResponse(
        branch=_branch_read(branch),
        date=target_date.isoformat(),
        status=status_value,
        store=store,
        attendance_summary=attendance["summary"],
        attendance=[] if is_stakeholder else attendance["rows"],
        sales=OperationsHistorySalesSummary(),
        inventory_orders=inventory_orders,
        inventory_deliveries=inventory_deliveries,
        incidents=[],
        roster_vs_actual=[] if is_stakeholder else attendance["roster_vs_actual"],
        note=note,
    )


def upsert_daily_note(
    db: Session,
    current_user: User,
    branch_id: UUID,
    date_value: str,
    note_text: str,
) -> OperationsHistoryNoteRead:
    if current_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only branch managers can save daily operations notes",
        )

    branch = assert_branch_access(db, current_user, branch_id)
    target_date = _parse_date(date_value)
    cleaned_note = note_text.strip()
    if not cleaned_note:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Note cannot be empty",
        )
    if len(cleaned_note) > 5000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Note cannot exceed 5000 characters",
        )

    note = db.scalar(
        select(DailyOperationsNote).where(
            DailyOperationsNote.branch_id == branch.id,
            DailyOperationsNote.date == target_date,
        ),
    )
    if note is None:
        note = DailyOperationsNote(
            branch_id=branch.id,
            date=target_date,
            note=cleaned_note,
            created_by_id=current_user.id,
            updated_by_id=current_user.id,
        )
        db.add(note)
    else:
        note.note = cleaned_note
        note.updated_by_id = current_user.id
        note.updated_at = now_utc()

    db.commit()
    db.refresh(note)
    return _note_read(note, current_user.full_name)


def _ensure_operations_history_role(current_user: User) -> None:
    if current_user.role == UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff users cannot access operations history",
        )
    if current_user.role not in ADMIN_ROLES | ASSIGNED_BRANCH_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access operations history",
        )


def _branch_read(branch: Branch) -> OperationsHistoryBranchRead:
    return OperationsHistoryBranchRead(
        id=branch.id,
        name=branch.name,
        code=branch.code,
    )


def _parse_date(value: str) -> date_type:
    try:
        return date_type.fromisoformat(value)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date",
        ) from None


def _day_bounds_utc(target_date: date_type) -> tuple[datetime, datetime]:
    local_start = start_of_local_day(target_date)
    local_end = local_start + timedelta(days=1)
    return to_utc(local_start), to_utc(local_end)


def _time_from_datetime(value: datetime | None) -> str | None:
    if value is None:
        return None
    return to_local(value).strftime("%H:%M")


def _datetime_display(value: datetime | None) -> str | None:
    if value is None:
        return None
    return to_local(value).strftime("%Y-%m-%d %H:%M")


def _store_summary_for_day(
    db: Session,
    branch_id: UUID,
    target_date: date_type,
) -> OperationsHistoryStoreSummary:
    day_start, day_end = _day_bounds_utc(target_date)
    logs = db.scalars(
        select(StoreStatusLog)
        .where(
            StoreStatusLog.branch_id == branch_id,
            StoreStatusLog.action_time >= day_start,
            StoreStatusLog.action_time < day_end,
        )
        .options(joinedload(StoreStatusLog.performed_by_user))
        .order_by(StoreStatusLog.action_time.asc()),
    ).all()

    open_logs = [log for log in logs if log.action == StoreStatusAction.OPENED]
    close_logs = [log for log in logs if log.action == StoreStatusAction.CLOSED]
    open_log = open_logs[0] if open_logs else None
    close_log = close_logs[-1] if close_logs else None
    total_hours = None
    if open_log is not None and close_log is not None and close_log.action_time >= open_log.action_time:
        total_hours = round((close_log.action_time - open_log.action_time).total_seconds() / 3600, 2)

    return OperationsHistoryStoreSummary(
        opened=open_log is not None,
        open_time=_time_from_datetime(open_log.action_time if open_log else None),
        close_time=_time_from_datetime(close_log.action_time if close_log else None),
        opened_by=open_log.performed_by_user.full_name if open_log and open_log.performed_by_user else None,
        closed_by=close_log.performed_by_user.full_name if close_log and close_log.performed_by_user else None,
        total_hours=total_hours,
    )


def _attendance_for_day(
    db: Session,
    branch_id: UUID,
    target_date: date_type,
) -> dict[str, object]:
    day_start, day_end = _day_bounds_utc(target_date)
    day_name = DAY_NAMES[target_date.weekday()]
    week_start = week_start_monday_local(target_date)
    roster_entries = db.scalars(
        select(RosterEntry)
        .where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == week_start,
            RosterEntry.day_of_week == day_name,
            RosterEntry.status == "PUBLISHED",
        )
        .options(joinedload(RosterEntry.staff))
        .order_by(RosterEntry.shift_start.asc()),
    ).all()

    logs = db.scalars(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.branch_id == branch_id,
            StaffAttendanceLog.sign_in_time >= day_start,
            StaffAttendanceLog.sign_in_time < day_end,
        )
        .options(joinedload(StaffAttendanceLog.staff_user), joinedload(StaffAttendanceLog.roster_entry))
        .order_by(StaffAttendanceLog.sign_in_time.asc()),
    ).all()

    logs_by_staff: dict[UUID, list[StaffAttendanceLog]] = defaultdict(list)
    for log in logs:
        logs_by_staff[log.staff_user_id].append(log)

    rows: list[OperationsHistoryAttendanceRow] = []
    roster_vs_actual: list[OperationsHistoryRosterVsActualRow] = []
    on_time_count = 0
    late_count = 0
    absent_count = 0
    scheduled_staff_ids = set()

    for entry in roster_entries:
        scheduled_staff_ids.add(entry.staff_id)
        log = _primary_attendance_log(logs_by_staff.get(entry.staff_id, []))
        if log is None or log.sign_in_time is None:
            row_status = "ABSENT"
            absent_count += 1
            sign_in_time = None
            sign_out_time = None
            hours_worked = None
        else:
            is_on_time = _is_on_time(target_date, entry.shift_start, log.sign_in_time)
            row_status = "ON_TIME" if is_on_time else "LATE"
            if is_on_time:
                on_time_count += 1
            else:
                late_count += 1
            sign_in_time = _time_from_datetime(log.sign_in_time)
            sign_out_time = _time_from_datetime(log.sign_out_time)
            hours_worked = _hours_worked(log, target_date)

        staff_name = entry.staff.full_name if entry.staff else "Unknown staff"
        rows.append(
            OperationsHistoryAttendanceRow(
                staff_id=entry.staff_id,
                name=staff_name,
                profile_image_url=entry.staff.profile_image_url if entry.staff else None,
                role=entry.role_name,
                scheduled_start=entry.shift_start.strftime("%H:%M"),
                scheduled_end=entry.shift_end.strftime("%H:%M"),
                sign_in_time=sign_in_time,
                sign_out_time=sign_out_time,
                hours_worked=hours_worked,
                status=row_status,
            ),
        )
        roster_vs_actual.append(
            OperationsHistoryRosterVsActualRow(
                staff_name=staff_name,
                was_scheduled=True,
                actually_attended=log is not None and log.sign_in_time is not None,
            ),
        )

    unscheduled_logs = [
        log
        for log in logs
        if log.staff_user_id not in scheduled_staff_ids and log.sign_in_time is not None
    ]
    for log in unscheduled_logs:
        staff_name = log.staff_user.full_name if log.staff_user else "Unknown staff"
        rows.append(
            OperationsHistoryAttendanceRow(
                staff_id=log.staff_user_id,
                name=staff_name,
                profile_image_url=(
                    log.staff_user.profile_image_url if log.staff_user else None
                ),
                role=getattr(log.staff_user, "role", "STAFF").value
                if getattr(log.staff_user, "role", None) is not None
                else "STAFF",
                scheduled_start=None,
                scheduled_end=None,
                sign_in_time=_time_from_datetime(log.sign_in_time),
                sign_out_time=_time_from_datetime(log.sign_out_time),
                hours_worked=_hours_worked(log, target_date),
                status="UNSCHEDULED",
            ),
        )
        roster_vs_actual.append(
            OperationsHistoryRosterVsActualRow(
                staff_name=staff_name,
                was_scheduled=False,
                actually_attended=True,
            ),
        )

    summary = OperationsHistoryAttendanceSummary(
        scheduled=len(roster_entries),
        attended=(len(roster_entries) - absent_count) + len(unscheduled_logs),
        on_time=on_time_count,
        late=late_count,
        absent=absent_count,
        unscheduled_attended=len(unscheduled_logs),
    )
    return {"summary": summary, "rows": rows, "roster_vs_actual": roster_vs_actual}


def _primary_attendance_log(logs: list[StaffAttendanceLog]) -> StaffAttendanceLog | None:
    if not logs:
        return None
    signed_in_logs = [log for log in logs if log.sign_in_time is not None]
    if not signed_in_logs:
        return None
    return signed_in_logs[0]


def _is_on_time(
    target_date: date_type,
    shift_start: time,
    sign_in_time: datetime,
) -> bool:
    local_shift_start = datetime.combine(
        target_date,
        shift_start,
        tzinfo=get_app_timezone(),
    )
    threshold = local_shift_start + timedelta(minutes=ATTENDANCE_GRACE_MINUTES)
    return to_local(sign_in_time) <= threshold


def _hours_worked(log: StaffAttendanceLog, target_date: date_type) -> float | None:
    if log.sign_in_time is None:
        return None
    _, day_end = _day_bounds_utc(target_date)
    end_time = log.sign_out_time or min(now_utc(), day_end)
    if end_time < log.sign_in_time:
        return None
    return round((end_time - log.sign_in_time).total_seconds() / 3600, 2)


def _expected_open_time(branch: Branch, target_date: date_type) -> time | None:
    day_index = target_date.weekday() + 1
    for opening_hour in branch.opening_hours:
        if opening_hour.day_of_week == day_index:
            if opening_hour.is_closed:
                return None
            return opening_hour.opening_time or branch.opening_time
    return branch.opening_time


def _opened_late(
    branch: Branch,
    target_date: date_type,
    open_time: str | None,
) -> bool:
    if open_time is None:
        return False
    expected_time = _expected_open_time(branch, target_date)
    if expected_time is None:
        return False
    actual_hour, actual_minute = [int(part) for part in open_time.split(":", maxsplit=1)]
    actual = datetime.combine(target_date, time(actual_hour, actual_minute), tzinfo=get_app_timezone())
    expected = datetime.combine(target_date, expected_time, tzinfo=get_app_timezone())
    return actual > expected + timedelta(minutes=OPENING_GRACE_MINUTES)


def _derive_day_status(
    branch: Branch,
    target_date: date_type,
    store: OperationsHistoryStoreSummary,
    attendance: OperationsHistoryAttendanceSummary,
    incidents_count: int,
    has_high_severity_incident: bool,
) -> str:
    if not store.opened:
        return "NO_DATA"

    scheduled_attended = max(attendance.scheduled - attendance.absent, 0)
    if has_high_severity_incident:
        return "PROBLEM"
    if attendance.scheduled > 0 and scheduled_attended / attendance.scheduled < 0.5:
        return "PROBLEM"
    if _opened_late(branch, target_date, store.open_time):
        return "WARNING"
    if incidents_count > 0:
        return "WARNING"
    if attendance.scheduled > 0 and scheduled_attended / attendance.scheduled < 0.8:
        return "WARNING"
    return "GOOD"


def _notes_by_date(
    db: Session,
    branch_id: UUID,
    start_date: date_type,
    end_date: date_type,
) -> dict[date_type, DailyOperationsNote]:
    notes = db.scalars(
        select(DailyOperationsNote).where(
            DailyOperationsNote.branch_id == branch_id,
            DailyOperationsNote.date >= start_date,
            DailyOperationsNote.date <= end_date,
        ),
    ).all()
    return {note.date: note for note in notes}


def _note_for_day(
    db: Session,
    branch_id: UUID,
    target_date: date_type,
) -> OperationsHistoryNoteRead | None:
    note = db.scalar(
        select(DailyOperationsNote)
        .where(
            DailyOperationsNote.branch_id == branch_id,
            DailyOperationsNote.date == target_date,
        )
        .options(joinedload(DailyOperationsNote.updated_by)),
    )
    if note is None:
        return None
    return _note_read(note)


def _note_read(
    note: DailyOperationsNote,
    updated_by_name: str | None = None,
) -> OperationsHistoryNoteRead:
    return OperationsHistoryNoteRead(
        id=note.id,
        branch_id=note.branch_id,
        date=note.date.isoformat(),
        note=note.note,
        updated_at=to_local(note.updated_at),
        updated_by=updated_by_name
        or (note.updated_by.full_name if note.updated_by else None),
    )


def _inventory_orders_for_day(
    db: Session,
    branch_id: UUID,
    target_date: date_type,
) -> list[OperationsHistoryInventoryOrderRow]:
    day_start, day_end = _day_bounds_utc(target_date)
    orders = db.scalars(
        select(InventoryOrder)
        .where(
            InventoryOrder.branch_id == branch_id,
            or_(
                and_(
                    InventoryOrder.submitted_at >= day_start,
                    InventoryOrder.submitted_at < day_end,
                ),
                and_(
                    InventoryOrder.packed_at >= day_start,
                    InventoryOrder.packed_at < day_end,
                ),
                and_(
                    InventoryOrder.dispatched_at >= day_start,
                    InventoryOrder.dispatched_at < day_end,
                ),
            ),
        )
        .options(joinedload(InventoryOrder.submitted_by), selectinload(InventoryOrder.items))
        .order_by(InventoryOrder.submitted_at.desc()),
    ).all()

    return [
        OperationsHistoryInventoryOrderRow(
            id=order.id,
            order_number=order.order_number,
            status=order.status,
            submitted_at=_datetime_display(order.submitted_at),
            submitted_by=order.submitted_by.full_name if order.submitted_by else None,
            total_po_value=_decimal_to_float(order.total_po_value),
            items_count=len(order.items),
        )
        for order in orders
    ]


def _inventory_deliveries_for_day(
    db: Session,
    branch_id: UUID,
    target_date: date_type,
) -> list[OperationsHistoryInventoryDeliveryRow]:
    day_start, day_end = _day_bounds_utc(target_date)
    sessions = db.scalars(
        select(InventoryReceivingSession)
        .where(
            InventoryReceivingSession.branch_id == branch_id,
            or_(
                and_(
                    InventoryReceivingSession.started_at >= day_start,
                    InventoryReceivingSession.started_at < day_end,
                ),
                and_(
                    InventoryReceivingSession.completed_at >= day_start,
                    InventoryReceivingSession.completed_at < day_end,
                ),
            ),
        )
        .options(
            joinedload(InventoryReceivingSession.order),
            joinedload(InventoryReceivingSession.completed_by),
            selectinload(InventoryReceivingSession.received_units),
        )
        .order_by(InventoryReceivingSession.started_at.desc()),
    ).all()

    return [
        OperationsHistoryInventoryDeliveryRow(
            id=session.id,
            order_id=session.order_id,
            order_number=session.order.order_number if session.order else "",
            status=session.status,
            completed_at=_datetime_display(session.completed_at or session.started_at),
            completed_by=session.completed_by.full_name if session.completed_by else None,
            units_received=len(session.received_units),
        )
        for session in sessions
    ]


def _decimal_to_float(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)
