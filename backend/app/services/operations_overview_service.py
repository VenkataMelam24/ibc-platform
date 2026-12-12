from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.branch_audit import BranchAuditReport
from app.models.branch import Branch, BranchOpeningHour
from app.models.staff_availability import StaffAvailability
from app.models.store_status import StoreStatusAction, StoreStatusLog
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.config import settings
from app.schemas.operations_overview import (
    PendingInviteRead,
    TodaysOperationsBranchRead,
    TodaysOperationsOverviewRead,
    TodaysOperationsSummary,
)


DEFAULT_BRANCH_TIMEZONE = settings.APP_TIMEZONE
DEFAULT_TZ = ZoneInfo(DEFAULT_BRANCH_TIMEZONE)
OPENING_GRACE_MINUTES = 15
ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
ASSIGNED_BRANCH_ROLES = {
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
    UserRole.STAKEHOLDER,
}


def get_todays_operations_overview(
    db: Session,
    actor_user: User,
) -> TodaysOperationsOverviewRead:
    if actor_user.role == UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff cannot access Today's Operations",
        )

    now_default = datetime.now(DEFAULT_TZ)
    today = now_default.date()
    availability_week_start = _monday_for(today) + timedelta(days=7)

    branches = _branches_for_user(db, actor_user)
    branch_ids = [branch.id for branch in branches]
    logs_by_branch = {
        branch.id: _logs_for_branch_today(db, branch)
        for branch in branches
    }
    active_staff_counts = _active_staff_counts(db, branch_ids)
    latest_audits = _latest_audits_by_branch(db, branch_ids)
    availability_submission_counts = _availability_submission_counts(
        db,
        branch_ids,
        availability_week_start,
    )

    branch_reads = [
        _branch_overview(
            branch=branch,
            today_logs=logs_by_branch.get(branch.id, []),
            active_staff_count=active_staff_counts.get(branch.id, 0),
            submitted_staff_count=availability_submission_counts.get(branch.id, 0),
            latest_audit=latest_audits.get(branch.id),
        )
        for branch in branches
    ]

    pending_invites = _pending_invites(db) if actor_user.role in ADMIN_ROLES else None
    summary = TodaysOperationsSummary(
        total_branches=len(branch_reads),
        open_now=sum(1 for branch in branch_reads if branch.current_status == "OPEN"),
        not_opened_today=sum(
            1 for branch in branch_reads if branch.current_status == "NOT_OPENED_TODAY"
        ),
        closed_today=sum(
            1 for branch in branch_reads if branch.current_status == "CLOSED"
        ),
        opened_late=sum(1 for branch in branch_reads if branch.is_opened_late),
        missing_availability=sum(
            1
            for branch in branch_reads
            if branch.availability_status in {"MISSING", "PARTIAL"}
        ),
        missing_roster=0,
        incidents_today=0,
        pending_user_invites=len(pending_invites or []),
        pending_inventory_requests=0,
    )

    return TodaysOperationsOverviewRead(
        date=today.isoformat(),
        timezone=DEFAULT_BRANCH_TIMEZONE,
        summary=summary,
        branches=branch_reads,
        pending_invites=pending_invites,
    )


def _branches_for_user(db: Session, actor_user: User) -> list[Branch]:
    query = (
        select(Branch)
        .options(selectinload(Branch.opening_hours))
        .order_by(Branch.name.asc())
    )
    if actor_user.role in ADMIN_ROLES:
        return list(db.scalars(query).all())
    if actor_user.role in ASSIGNED_BRANCH_ROLES:
        return list(
            db.scalars(
                query.join(UserBranchAssignment).where(
                    UserBranchAssignment.user_id == actor_user.id,
                ),
            ).all(),
        )
    return []


def _logs_by_branch(
    db: Session,
    branch_ids: list,
    start: datetime,
    end: datetime,
) -> dict:
    if not branch_ids:
        return {}
    logs = db.scalars(
        select(StoreStatusLog)
        .where(
            StoreStatusLog.branch_id.in_(branch_ids),
            StoreStatusLog.action_time >= start,
            StoreStatusLog.action_time < end,
        )
        .options(joinedload(StoreStatusLog.performed_by_user))
        .order_by(StoreStatusLog.action_time.asc()),
    ).all()
    grouped = {}
    for log in logs:
        grouped.setdefault(log.branch_id, []).append(log)
    return grouped


def _active_staff_counts(db: Session, branch_ids: list) -> dict:
    if not branch_ids:
        return {}
    rows = db.execute(
        select(UserBranchAssignment.branch_id, func.count(User.id))
        .join(User, User.id == UserBranchAssignment.user_id)
        .where(
            UserBranchAssignment.branch_id.in_(branch_ids),
            User.role == UserRole.STAFF,
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        )
        .group_by(UserBranchAssignment.branch_id),
    ).all()
    return {branch_id: count for branch_id, count in rows}


def _availability_submission_counts(
    db: Session,
    branch_ids: list,
    week_start_date: date,
) -> dict:
    if not branch_ids:
        return {}
    rows = db.execute(
        select(StaffAvailability.branch_id, StaffAvailability.staff_user_id)
        .where(
            StaffAvailability.branch_id.in_(branch_ids),
            StaffAvailability.week_start_date == week_start_date,
        )
        .group_by(StaffAvailability.branch_id, StaffAvailability.staff_user_id)
        .having(func.count(StaffAvailability.id) >= 7),
    ).all()
    counts = {}
    for branch_id, _staff_user_id in rows:
        counts[branch_id] = counts.get(branch_id, 0) + 1
    return counts


def _latest_audits_by_branch(
    db: Session,
    branch_ids: list,
) -> dict:
    if not branch_ids:
        return {}

    audits = db.scalars(
        select(BranchAuditReport)
        .where(BranchAuditReport.branch_id.in_(branch_ids))
        .order_by(
            BranchAuditReport.branch_id.asc(),
            BranchAuditReport.audit_date.desc(),
            BranchAuditReport.audit_time.desc(),
            BranchAuditReport.created_at.desc(),
        ),
    ).all()
    latest = {}
    for audit in audits:
        latest.setdefault(audit.branch_id, audit)
    return latest


def _branch_overview(
    branch: Branch,
    today_logs: list[StoreStatusLog],
    active_staff_count: int,
    submitted_staff_count: int,
    latest_audit: BranchAuditReport | None,
) -> TodaysOperationsBranchRead:
    last_log = today_logs[-1] if today_logs else None
    opened_logs = [log for log in today_logs if log.action == StoreStatusAction.OPENED]
    closed_logs = [log for log in today_logs if log.action == StoreStatusAction.CLOSED]
    first_opened_at = opened_logs[0].action_time if opened_logs else None
    last_closed_at = closed_logs[-1].action_time if closed_logs else None

    if last_log is None:
        current_status = "NOT_OPENED_TODAY"
    elif last_log.action == StoreStatusAction.OPENED:
        current_status = "OPEN"
    else:
        current_status = "CLOSED"

    branch_tz = _branch_timezone(branch)
    now_local = datetime.now(branch_tz)
    day_of_week = now_local.date().weekday() + 1
    is_scheduled_closed, scheduled_open_time, scheduled_close_time = _schedule_for_day(
        branch,
        day_of_week,
    )

    is_opened_late = False
    late_by_minutes = None
    alerts = []

    if scheduled_open_time is not None and first_opened_at is not None:
        scheduled_open_dt = datetime.combine(
            now_local.date(),
            scheduled_open_time,
            tzinfo=branch_tz,
        )
        opened_at_local = _to_branch_datetime(first_opened_at, branch)
        total_difference_minutes = int(
            (opened_at_local - scheduled_open_dt).total_seconds() // 60,
        )
        adjusted_late_minutes = total_difference_minutes - OPENING_GRACE_MINUTES
        if adjusted_late_minutes > 0:
            is_opened_late = True
            late_by_minutes = adjusted_late_minutes
            alerts.append(f"Opened late by {_format_late_duration(late_by_minutes)}")
    elif scheduled_open_time is not None and first_opened_at is None:
        scheduled_open_dt = datetime.combine(
            now_local.date(),
            scheduled_open_time,
            tzinfo=branch_tz,
        )
        scheduled_open_grace_dt = scheduled_open_dt + timedelta(
            minutes=OPENING_GRACE_MINUTES,
        )
        if now_local > scheduled_open_grace_dt:
            alerts.append("Not opened after scheduled opening time")

    availability_status = _availability_status(active_staff_count, submitted_staff_count)

    return TodaysOperationsBranchRead(
        branch_id=branch.id,
        branch_name=branch.name,
        branch_code=branch.code,
        city=branch.city,
        branch_timezone=_branch_timezone_name(branch),
        scheduled_open_time=_format_time(scheduled_open_time),
        scheduled_close_time=_format_time(scheduled_close_time),
        current_status=current_status,
        opened_today_at=first_opened_at,
        closed_today_at=last_closed_at,
        last_action=last_log.action.value if last_log else None,
        last_action_by=last_log.performed_by_user.full_name if last_log else None,
        is_opened_late=is_opened_late,
        late_by_minutes=late_by_minutes,
        availability_status=availability_status,
        roster_status="NOT_BUILT_YET",
        incidents_today=0,
        pending_inventory_requests=0,
        alerts=alerts,
        last_audit_date=latest_audit.audit_date if latest_audit else None,
        last_audit_score_percentage=(
            latest_audit.score_percentage if latest_audit else None
        ),
        last_audit_score_label=latest_audit.score_label.value if latest_audit else None,
        days_since_last_audit=(
            (now_local.date() - latest_audit.audit_date).days
            if latest_audit
            else None
        ),
    )


def _opening_hour_for_day(
    branch: Branch,
    day_of_week: int,
) -> BranchOpeningHour | None:
    return next(
        (hour for hour in branch.opening_hours if hour.day_of_week == day_of_week),
        None,
    )


def _schedule_for_day(
    branch: Branch,
    day_of_week: int,
) -> tuple[bool, time | None, time | None]:
    opening_hour = _opening_hour_for_day(branch, day_of_week)
    if opening_hour is None:
        return False, branch.opening_time, branch.closing_time
    if opening_hour.is_closed:
        return True, None, None
    return False, opening_hour.opening_time, opening_hour.closing_time


def _to_branch_datetime(value: datetime, branch: Branch) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=UTC).astimezone(_branch_timezone(branch))
    return value.astimezone(_branch_timezone(branch))


def _branch_timezone_name(branch: Branch | None) -> str:
    value = getattr(branch, "timezone", None) or DEFAULT_BRANCH_TIMEZONE
    try:
        ZoneInfo(value)
    except ZoneInfoNotFoundError:
        return DEFAULT_BRANCH_TIMEZONE
    return value


def _branch_timezone(branch: Branch | None) -> ZoneInfo:
    return ZoneInfo(_branch_timezone_name(branch)) if branch else DEFAULT_TZ


def _availability_status(active_staff_count: int, submitted_staff_count: int) -> str:
    if active_staff_count == 0:
        return "NO_STAFF"
    if submitted_staff_count == 0:
        return "MISSING"
    if submitted_staff_count >= active_staff_count:
        return "COMPLETE"
    return "PARTIAL"


def _pending_invites(db: Session) -> list[PendingInviteRead]:
    users = db.scalars(
        select(User)
        .where(User.status == UserStatus.INVITED)
        .order_by(User.invite_expires_at.asc().nullslast(), User.full_name.asc()),
    ).all()
    return [
        PendingInviteRead(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            role=user.role.value,
            invite_expires_at=user.invite_expires_at,
        )
        for user in users
    ]


def _monday_for(target_date: date) -> date:
    return target_date - timedelta(days=target_date.weekday())


def _branch_day_bounds(branch: Branch, target_date: date) -> tuple[datetime, datetime]:
    start = datetime.combine(target_date, time.min, tzinfo=_branch_timezone(branch))
    end = start + timedelta(days=1)
    return start.astimezone(UTC), end.astimezone(UTC)


def _logs_for_branch_today(db: Session, branch: Branch) -> list[StoreStatusLog]:
    today = datetime.now(_branch_timezone(branch)).date()
    start, end = _branch_day_bounds(branch, today)
    return list(
        db.scalars(
            select(StoreStatusLog)
            .where(
                StoreStatusLog.branch_id == branch.id,
                StoreStatusLog.action_time >= start,
                StoreStatusLog.action_time < end,
            )
            .options(joinedload(StoreStatusLog.performed_by_user))
            .order_by(StoreStatusLog.action_time.asc()),
        ).all(),
    )


def _format_time(value: time | None) -> str | None:
    return value.strftime("%H:%M") if value else None


def _format_late_duration(minutes: int) -> str:
    if minutes < 60:
        return f"{minutes} minutes"
    hours, remaining_minutes = divmod(minutes, 60)
    return f"{hours}h {remaining_minutes}m"
