from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.audit_log import AuditLog
from app.models.branch import Branch, BranchOpeningHour
from app.models.store_status import StoreStatusAction, StoreStatusLog
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.config import settings
from app.schemas.store_status import BranchCurrentStoreStatusRead, StoreStatusLogRead
from app.services.inventory_service import sync_inventory_scan_reminder_notifications
from app.services.notification_service import (
    create_notification_with_recipients,
    get_store_operation_recipients,
)


DEFAULT_BRANCH_TIMEZONE = settings.APP_TIMEZONE
DEFAULT_TZ = ZoneInfo(DEFAULT_BRANCH_TIMEZONE)
OPENING_GRACE_MINUTES = 15
EARLY_CLOSE_GRACE_MINUTES = 15
ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
ASSIGNED_BRANCH_VIEW_ROLES = {
    UserRole.BRANCH_MANAGER,
    UserRole.OPERATIONS_MANAGER,
    UserRole.STAKEHOLDER,
}
STORE_STATUS_MUTATION_ROLES = {
    UserRole.BRANCH_MANAGER,
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
}


def get_user_assigned_branches(db: Session, user: User) -> list[Branch]:
    if user.role in ADMIN_ROLES:
        return list(db.scalars(select(Branch).order_by(Branch.name.asc())).all())

    if user.role in ASSIGNED_BRANCH_VIEW_ROLES:
        return list(
            db.scalars(
                select(Branch)
                .join(UserBranchAssignment)
                .where(UserBranchAssignment.user_id == user.id)
                .order_by(Branch.name.asc()),
            ).all(),
        )

    return []


def get_current_store_status(
    db: Session,
    branch_id: UUID,
) -> BranchCurrentStoreStatusRead:
    branch = _get_branch_or_404(db, branch_id)
    today_start, tomorrow_start = _branch_day_bounds(branch)
    logs = _logs_for_branch_between(db, branch_id, today_start, tomorrow_start)
    last_log = logs[0] if logs else None
    opened_today_at = next(
        (log.action_time for log in logs if log.action == StoreStatusAction.OPENED),
        None,
    )
    closed_today_at = next(
        (log.action_time for log in logs if log.action == StoreStatusAction.CLOSED),
        None,
    )

    if last_log is None:
        current_status = "NOT_OPENED_TODAY"
    elif last_log.action == StoreStatusAction.OPENED:
        current_status = "OPEN"
    else:
        current_status = "CLOSED"

    return BranchCurrentStoreStatusRead(
        branch_id=branch.id,
        branch_name=branch.name,
        branch_code=branch.code,
        code=branch.code,
        branch_timezone=_branch_timezone_name(branch),
        current_status=current_status,
        last_action=last_log.action if last_log else None,
        last_action_time=last_log.action_time if last_log else None,
        last_action_by=last_log.performed_by_user.full_name if last_log else None,
        opened_today_at=opened_today_at,
        closed_today_at=closed_today_at,
    )


def list_current_status_for_user_branches(
    db: Session,
    user: User,
) -> list[BranchCurrentStoreStatusRead]:
    return [
        get_current_store_status(db, branch.id)
        for branch in get_user_assigned_branches(db, user)
    ]


def mark_store_open(
    db: Session,
    branch_id: UUID,
    notes: str | None,
    actor_user: User,
) -> BranchCurrentStoreStatusRead:
    _ensure_can_modify_store_status(db, actor_user, branch_id)
    branch = _get_branch_or_404(db, branch_id)
    current_status = get_current_store_status(db, branch_id)
    if current_status.current_status == "OPEN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Store is already open.",
        )

    action_time = datetime.now(UTC)
    log = StoreStatusLog(
        branch_id=branch_id,
        action=StoreStatusAction.OPENED,
        action_time=action_time,
        performed_by_user_id=actor_user.id,
        notes=notes,
    )
    db.add(log)
    db.flush()
    _create_store_open_notification(db, branch, log, actor_user)
    sync_inventory_scan_reminder_notifications(
        db,
        actor_user,
        branch_ids=[branch_id],
        commit=False,
    )
    _write_audit_log(
        db,
        actor_user,
        "store.opened",
        branch_id,
        {"notes": notes, "action_time": action_time.isoformat()},
    )
    db.commit()
    return get_current_store_status(db, branch_id)


def mark_store_closed(
    db: Session,
    branch_id: UUID,
    notes: str | None,
    actor_user: User,
    reason: str | None = None,
    confirm_early_close: bool = False,
) -> BranchCurrentStoreStatusRead:
    _ensure_can_modify_store_status(db, actor_user, branch_id)
    branch = _get_branch_or_404(db, branch_id)
    current_status = get_current_store_status(db, branch_id)
    if current_status.current_status != "OPEN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Store is not currently open.",
        )

    action_time = datetime.now(UTC)
    early_close = _is_early_close(branch, action_time)
    normalized_reason = reason.strip() if reason else ""
    if early_close and not confirm_early_close:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "EARLY_CLOSE_CONFIRMATION_REQUIRED",
                "message": (
                    "You are trying to close before the scheduled closing time. "
                    "Confirmation and reason are required."
                ),
            },
        )
    if early_close and not normalized_reason:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "EARLY_CLOSE_REASON_REQUIRED",
                "message": "Reason is required for early closure.",
            },
        )

    log_notes = notes
    if early_close:
        reason_note = f"Early closure reason: {normalized_reason}"
        normalized_notes = notes.strip() if notes else ""
        if not normalized_notes or normalized_notes == normalized_reason:
            log_notes = reason_note
        else:
            log_notes = f"{reason_note}\n{normalized_notes}"

    sync_inventory_scan_reminder_notifications(
        db,
        actor_user,
        branch_ids=[branch_id],
        force_closing=True,
        commit=False,
    )
    log = StoreStatusLog(
        branch_id=branch_id,
        action=StoreStatusAction.CLOSED,
        action_time=action_time,
        performed_by_user_id=actor_user.id,
        notes=log_notes,
    )
    db.add(log)
    db.flush()
    _create_store_close_notification(db, branch, log, actor_user, early_close, normalized_reason)
    _write_audit_log(
        db,
        actor_user,
        "store.closed_early" if early_close else "store.closed",
        branch_id,
        {
            "notes": log_notes,
            "reason": normalized_reason if early_close else None,
            "is_early_close": early_close,
            "action_time": action_time.isoformat(),
        },
    )
    db.commit()
    return get_current_store_status(db, branch_id)


def list_store_logs(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    target_date: date | None = None,
) -> list[StoreStatusLogRead]:
    _ensure_can_view_store_logs(db, actor_user, branch_id)
    if target_date is None:
        branch = _get_branch_or_404(db, branch_id)
        start, end = _branch_day_bounds(branch)
    else:
        branch = _get_branch_or_404(db, branch_id)
        start, end = _branch_day_bounds(branch, target_date)

    logs = _logs_for_branch_between(db, branch_id, start, end, ascending=True)
    return [_to_log_read(log) for log in logs]


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.scalar(
        select(Branch)
        .where(Branch.id == branch_id)
        .options(selectinload(Branch.opening_hours)),
    )
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _create_store_open_notification(
    db: Session,
    branch: Branch,
    log: StoreStatusLog,
    actor_user: User,
) -> None:
    scheduled_open_datetime = _scheduled_datetime(branch, log.action_time, "open")
    opened_at_local = _to_branch_datetime(log.action_time, branch)
    opened_time = opened_at_local.strftime("%H:%M")
    event_date = opened_at_local.date().isoformat()

    is_late = False
    late_by_minutes = 0
    if scheduled_open_datetime is not None:
        grace_dt = scheduled_open_datetime + timedelta(minutes=OPENING_GRACE_MINUTES)
        if opened_at_local > grace_dt:
            is_late = True
            late_by_minutes = int((opened_at_local - grace_dt).total_seconds() // 60)

    if is_late:
        notification_type = "STORE_OPENED_LATE"
        severity = "WARNING"
        title = f"{branch.name} opened late"
        message = (
            f"{branch.name} was opened by {actor_user.full_name} at {opened_time}, "
            f"opened late by {_format_duration(late_by_minutes)}."
        )
    else:
        notification_type = "STORE_OPENED"
        severity = "SUCCESS"
        title = f"{branch.name} opened"
        message = f"{branch.name} was opened by {actor_user.full_name} at {opened_time}."

    recipient_ids = get_store_operation_recipients(db, branch.id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": notification_type,
            "title": title,
            "message": message,
            "severity": severity,
            "target_url": "/super-admin/operations/today",
            "dedupe_key": f"{notification_type}:{branch.id}:{event_date}:{log.id}",
        },
        recipient_ids,
    )


def _create_store_close_notification(
    db: Session,
    branch: Branch,
    log: StoreStatusLog,
    actor_user: User,
    early_close: bool,
    reason: str,
) -> None:
    closed_at_local = _to_branch_datetime(log.action_time, branch)
    closed_time = closed_at_local.strftime("%H:%M")
    event_date = closed_at_local.date().isoformat()

    if early_close:
        notification_type = "STORE_CLOSED_EARLY"
        severity = "WARNING"
        title = f"{branch.name} closed early"
        message = (
            f"{branch.name} was closed early by {actor_user.full_name} at "
            f"{closed_time}. Reason: {reason}"
        )
    else:
        notification_type = "STORE_CLOSED"
        severity = "INFO"
        title = f"{branch.name} closed"
        message = f"{branch.name} was closed by {actor_user.full_name} at {closed_time}."

    recipient_ids = get_store_operation_recipients(db, branch.id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": notification_type,
            "title": title,
            "message": message,
            "severity": severity,
            "target_url": "/super-admin/operations/today",
            "dedupe_key": f"{notification_type}:{branch.id}:{event_date}:{log.id}",
        },
        recipient_ids,
    )


def _is_early_close(branch: Branch, action_time: datetime) -> bool:
    scheduled_close_datetime = _scheduled_datetime(branch, action_time, "close")
    if scheduled_close_datetime is None:
        return False
    closed_at_local = _to_branch_datetime(action_time, branch)
    return closed_at_local < scheduled_close_datetime - timedelta(
        minutes=EARLY_CLOSE_GRACE_MINUTES,
    )


def _scheduled_datetime(
    branch: Branch,
    action_time: datetime,
    kind: str,
) -> datetime | None:
    action_at_local = _to_branch_datetime(action_time, branch)
    day_of_week = action_at_local.date().weekday() + 1
    _is_closed, scheduled_open_time, scheduled_close_time = _schedule_for_day(
        branch,
        day_of_week,
    )
    scheduled_time = scheduled_open_time if kind == "open" else scheduled_close_time
    if scheduled_time is None:
        return None
    return datetime.combine(action_at_local.date(), scheduled_time, tzinfo=_branch_timezone(branch))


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


def _format_duration(minutes: int) -> str:
    if minutes < 60:
        return f"{minutes} minutes"
    hours, remaining_minutes = divmod(minutes, 60)
    return f"{hours}h {remaining_minutes}m"


def _ensure_can_modify_store_status(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role not in STORE_STATUS_MUTATION_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to update store status",
        )
    if actor_user.role in ADMIN_ROLES:
        _get_branch_or_404(db, branch_id)
        return
    _ensure_assigned_to_branch(db, actor_user, branch_id)


def _ensure_can_view_store_logs(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in ADMIN_ROLES:
        _get_branch_or_404(db, branch_id)
        return
    if actor_user.role in ASSIGNED_BRANCH_VIEW_ROLES:
        _ensure_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view store status logs",
    )


def _ensure_assigned_to_branch(db: Session, actor_user: User, branch_id: UUID) -> None:
    assignment_exists = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == actor_user.id,
            UserBranchAssignment.branch_id == branch_id,
        ),
    )
    if assignment_exists is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branches",
        )


def _logs_for_branch_between(
    db: Session,
    branch_id: UUID,
    start: datetime,
    end: datetime,
    ascending: bool = False,
) -> list[StoreStatusLog]:
    order_by = StoreStatusLog.action_time.asc() if ascending else StoreStatusLog.action_time.desc()
    return list(
        db.scalars(
            select(StoreStatusLog)
            .where(
                StoreStatusLog.branch_id == branch_id,
                StoreStatusLog.action_time >= start,
                StoreStatusLog.action_time < end,
            )
            .options(
                joinedload(StoreStatusLog.branch),
                joinedload(StoreStatusLog.performed_by_user),
            )
            .order_by(order_by),
        ).all(),
    )


def _branch_day_bounds(
    branch: Branch,
    target_date: date | None = None,
) -> tuple[datetime, datetime]:
    branch_today = target_date or datetime.now(_branch_timezone(branch)).date()
    start = datetime.combine(branch_today, time.min, tzinfo=_branch_timezone(branch))
    end = start + timedelta(days=1)
    return start.astimezone(UTC), end.astimezone(UTC)


def _to_log_read(log: StoreStatusLog) -> StoreStatusLogRead:
    return StoreStatusLogRead(
        id=log.id,
        branch_id=log.branch_id,
        branch_name=log.branch.name,
        branch_timezone=_branch_timezone_name(log.branch),
        action=log.action,
        action_time=log.action_time,
        performed_by_user_id=log.performed_by_user_id,
        performed_by_name=log.performed_by_user.full_name,
        notes=log.notes,
    )


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    branch_id: UUID,
    metadata: dict,
) -> None:
    branch = db.get(Branch, branch_id)
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="store_status",
            entity_id=str(branch_id),
            metadata_json={
                **metadata,
                "branch_id": str(branch_id),
                "branch_name": branch.name if branch else None,
            },
        ),
    )
