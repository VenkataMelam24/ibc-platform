from collections import defaultdict
from datetime import date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.branch import Branch
from app.models.roster import RosterEntry
from app.models.staff_attendance import StaffAttendanceLog
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.datetime_utils import get_app_timezone, now_local, to_local
from app.schemas.roster import (
    RosterAttendanceItemRead,
    RosterAttendanceResponseRead,
    RosterAttendanceSummaryRead,
)


APP_TIMEZONE = get_app_timezone()
DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
LATE_THRESHOLD_MINUTES = 10


def get_branch_roster_attendance_for_date(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    target_date: date | None = None,
) -> RosterAttendanceResponseRead:
    _ensure_branch_roster_attendance_access(db, actor_user, branch_id)
    now = now_local()
    selected_date = target_date or now.date()
    week_start = selected_date - timedelta(days=selected_date.weekday())
    day_of_week = DAYS[selected_date.weekday()]
    day_start, day_end = _day_bounds(selected_date)
    week_start_dt, week_end_dt = _week_bounds(selected_date)

    roster_entries = list(
        db.scalars(
            select(RosterEntry)
            .where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.week_start == week_start,
                RosterEntry.day_of_week == day_of_week,
                RosterEntry.status == "PUBLISHED",
            )
            .options(
                joinedload(RosterEntry.staff).joinedload(User.staff_profile),
            )
            .order_by(RosterEntry.shift_start.asc(), RosterEntry.role_name.asc()),
        ).all(),
    )
    today_logs = list(
        db.scalars(
            select(StaffAttendanceLog)
            .where(
                StaffAttendanceLog.branch_id == branch_id,
                StaffAttendanceLog.sign_in_time >= day_start,
                StaffAttendanceLog.sign_in_time < day_end,
            )
            .options(
                joinedload(StaffAttendanceLog.staff_user).joinedload(User.staff_profile),
            )
            .order_by(StaffAttendanceLog.sign_in_time.asc()),
        ).all(),
    )

    scheduled_staff_ids = {entry.staff_id for entry in roster_entries}
    today_logs_by_staff = _logs_by_staff(today_logs)
    week_hours_by_staff = _week_hours_by_staff(
        db,
        branch_id,
        scheduled_staff_ids | set(today_logs_by_staff.keys()),
        week_start_dt,
        week_end_dt,
        now,
    )

    items: list[RosterAttendanceItemRead] = []
    for entry in roster_entries:
        staff_user = entry.staff
        home_branch = _home_branch_for_staff(db, entry.staff_id, branch_id)
        staff_logs = today_logs_by_staff.get(entry.staff_id, [])
        primary_log = _primary_log(staff_logs)
        shift_start = _shift_datetime(selected_date, entry.shift_start)
        shift_end = _shift_datetime(selected_date, entry.shift_end)
        attendance_status, late_by_minutes = _attendance_status(
            primary_log,
            shift_start,
            now,
        )
        items.append(
            RosterAttendanceItemRead(
                staff_id=entry.staff_id,
                staff_name=staff_user.full_name if staff_user else "Staff",
                email=staff_user.email if staff_user else "",
                profile_image_url=staff_user.profile_image_url if staff_user else None,
                home_branch_id=home_branch.id if home_branch else None,
                home_branch_name=home_branch.name if home_branch else None,
                is_cross_branch=home_branch is not None,
                trained_area=(
                    staff_user.staff_profile.trained_area
                    if staff_user and staff_user.staff_profile
                    else None
                ),
                role_name=entry.role_name,
                scheduled_start=_format_time(entry.shift_start),
                scheduled_end=_format_time(entry.shift_end),
                shift_start_datetime=shift_start,
                shift_end_datetime=shift_end,
                sign_in_time=primary_log.sign_in_time if primary_log else None,
                sign_out_time=primary_log.sign_out_time if primary_log else None,
                sign_in_method=primary_log.sign_in_method if primary_log else None,
                attendance_status=attendance_status,
                late_by_minutes=late_by_minutes,
                hours_worked_today=_hours_for_logs(staff_logs, now),
                hours_worked_this_week=round(
                    week_hours_by_staff.get(entry.staff_id, 0.0),
                    2,
                ),
            ),
        )

    for staff_id, staff_logs in today_logs_by_staff.items():
        if staff_id in scheduled_staff_ids:
            continue
        active_log = next((log for log in reversed(staff_logs) if log.sign_out_time is None), None)
        if active_log is None:
            continue
        staff_user = active_log.staff_user
        home_branch = _home_branch_for_staff(db, staff_id, branch_id)
        items.append(
            RosterAttendanceItemRead(
                staff_id=staff_id,
                staff_name=staff_user.full_name if staff_user else "Staff",
                email=staff_user.email if staff_user else "",
                profile_image_url=staff_user.profile_image_url if staff_user else None,
                home_branch_id=home_branch.id if home_branch else None,
                home_branch_name=home_branch.name if home_branch else None,
                is_cross_branch=home_branch is not None,
                trained_area=(
                    staff_user.staff_profile.trained_area
                    if staff_user and staff_user.staff_profile
                    else None
                ),
                role_name=None,
                scheduled_start=None,
                scheduled_end=None,
                shift_start_datetime=None,
                shift_end_datetime=None,
                sign_in_time=active_log.sign_in_time,
                sign_out_time=active_log.sign_out_time,
                sign_in_method=active_log.sign_in_method,
                attendance_status="SIGNED_IN_NO_ROSTER",
                late_by_minutes=None,
                hours_worked_today=_hours_for_logs(staff_logs, now),
                hours_worked_this_week=round(week_hours_by_staff.get(staff_id, 0.0), 2),
            ),
        )

    summary = _summary(items, scheduled_staff_ids)
    return RosterAttendanceResponseRead(
        branch_id=branch_id,
        date=selected_date,
        roster_connected=bool(roster_entries),
        attendance_connected=True,
        summary=summary,
        items=sorted(items, key=_item_sort_key),
    )


def _ensure_branch_roster_attendance_access(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        return
    if actor_user.role not in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view roster attendance",
        )
    assignment = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.branch_id == branch_id,
            UserBranchAssignment.user_id == actor_user.id,
        ),
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branches",
        )


def _home_branch_for_staff(
    db: Session,
    staff_id: UUID,
    roster_branch_id: UUID,
) -> Branch | None:
    same_branch_assignment = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == staff_id,
            UserBranchAssignment.branch_id == roster_branch_id,
        ),
    )
    if same_branch_assignment is not None:
        return None

    return db.scalar(
        select(Branch)
        .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
        .where(UserBranchAssignment.user_id == staff_id)
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc())
        .limit(1),
    )


def _logs_by_staff(
    logs: list[StaffAttendanceLog],
) -> dict[UUID, list[StaffAttendanceLog]]:
    grouped: dict[UUID, list[StaffAttendanceLog]] = defaultdict(list)
    for log in logs:
        grouped[log.staff_user_id].append(log)
    return dict(grouped)


def _primary_log(logs: list[StaffAttendanceLog]) -> StaffAttendanceLog | None:
    active_log = next((log for log in reversed(logs) if log.sign_out_time is None), None)
    if active_log is not None:
        return active_log
    return logs[-1] if logs else None


def _attendance_status(
    log: StaffAttendanceLog | None,
    shift_start: datetime,
    now: datetime,
) -> tuple[str, int | None]:
    threshold = shift_start + timedelta(minutes=LATE_THRESHOLD_MINUTES)
    if log is None:
        if now < shift_start:
            return "UPCOMING", None
        if now > threshold:
            return "ABSENT", None
        return "UPCOMING", None
    sign_in_time = _to_berlin_datetime(log.sign_in_time) if log.sign_in_time else None
    if log.sign_out_time is not None:
        return "SIGNED_OUT", _late_minutes(sign_in_time, threshold)
    late_by_minutes = _late_minutes(sign_in_time, threshold)
    if late_by_minutes is not None and late_by_minutes > 0:
        return "LATE", late_by_minutes
    return "ON_TIME", None


def _late_minutes(sign_in_time: datetime | None, threshold: datetime) -> int | None:
    if sign_in_time is None or sign_in_time <= threshold:
        return None
    return int((sign_in_time - threshold).total_seconds() // 60)


def _summary(
    items: list[RosterAttendanceItemRead],
    scheduled_staff_ids: set[UUID],
) -> RosterAttendanceSummaryRead:
    active_signed_in_staff = {
        item.staff_id
        for item in items
        if item.sign_in_time is not None and item.sign_out_time is None
    }
    return RosterAttendanceSummaryRead(
        total_scheduled=len(scheduled_staff_ids),
        signed_in=len(active_signed_in_staff),
        on_time=sum(1 for item in items if item.attendance_status == "ON_TIME"),
        late=sum(1 for item in items if item.attendance_status == "LATE"),
        absent=sum(1 for item in items if item.attendance_status == "ABSENT"),
        upcoming=sum(1 for item in items if item.attendance_status == "UPCOMING"),
        signed_out=sum(1 for item in items if item.attendance_status == "SIGNED_OUT"),
        signed_in_no_roster=sum(
            1 for item in items if item.attendance_status == "SIGNED_IN_NO_ROSTER"
        ),
    )


def _week_hours_by_staff(
    db: Session,
    branch_id: UUID,
    staff_user_ids: set[UUID],
    start: datetime,
    end: datetime,
    now: datetime,
) -> dict[UUID, float]:
    if not staff_user_ids:
        return {}
    logs = list(
        db.scalars(
            select(StaffAttendanceLog).where(
                StaffAttendanceLog.branch_id == branch_id,
                StaffAttendanceLog.staff_user_id.in_(staff_user_ids),
                StaffAttendanceLog.sign_in_time >= start,
                StaffAttendanceLog.sign_in_time < end,
            ),
        ).all(),
    )
    totals: dict[UUID, float] = {}
    for log in logs:
        totals[log.staff_user_id] = totals.get(log.staff_user_id, 0.0) + _hours_between(
            log.sign_in_time,
            log.sign_out_time,
            now,
        )
    return totals


def _hours_for_logs(logs: list[StaffAttendanceLog], now: datetime) -> float:
    return round(
        sum(_hours_between(log.sign_in_time, log.sign_out_time, now) for log in logs),
        2,
    )


def _hours_between(
    sign_in_time: datetime | None,
    sign_out_time: datetime | None,
    now: datetime,
) -> float:
    if sign_in_time is None:
        return 0.0
    start_time = _to_berlin_datetime(sign_in_time)
    end_time = _to_berlin_datetime(sign_out_time) if sign_out_time else now
    seconds = max(0.0, (end_time - start_time).total_seconds())
    return round(seconds / 3600, 2)


def _day_bounds(value: date) -> tuple[datetime, datetime]:
    start = datetime.combine(value, time.min, APP_TIMEZONE)
    return start, start + timedelta(days=1)


def _week_bounds(value: date) -> tuple[datetime, datetime]:
    week_start_date = value - timedelta(days=value.weekday())
    start = datetime.combine(week_start_date, time.min, APP_TIMEZONE)
    return start, start + timedelta(days=7)


def _shift_datetime(value: date, shift_time: time) -> datetime:
    return datetime.combine(value, shift_time, APP_TIMEZONE)


def _to_berlin_datetime(value: datetime) -> datetime:
    return to_local(value)


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")


def _item_sort_key(item: RosterAttendanceItemRead) -> tuple[int, str, str]:
    status_order = {
        "ON_TIME": 0,
        "LATE": 1,
        "SIGNED_IN_NO_ROSTER": 2,
        "UPCOMING": 3,
        "ABSENT": 4,
        "SIGNED_OUT": 5,
    }
    return (
        status_order.get(item.attendance_status, 99),
        item.scheduled_start or "99:99",
        item.staff_name,
    )
