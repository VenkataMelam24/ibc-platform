import logging
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.datetime_utils import get_app_timezone, now_local
from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.notification import Notification
from app.models.staff_availability import StaffAvailability
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.services.notification_service import create_notification_with_recipients


logger = logging.getLogger(__name__)
APP_TIMEZONE = get_app_timezone()
REMINDER_HOURS = {
    settings.AVAILABILITY_REMINDER_MORNING_HOUR: "morning",
    settings.AVAILABILITY_REMINDER_EVENING_HOUR: "evening",
}
REMINDER_WINDOW_MINUTES = 10


def get_next_roster_week_start(today: date) -> date:
    current_week_start = today - timedelta(days=today.weekday())
    return current_week_start + timedelta(days=7)


def get_week_end(week_start: date) -> date:
    return week_start + timedelta(days=6)


def find_pending_staff_for_branch_week(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
) -> list[User]:
    assigned_staff = list(
        db.scalars(
            select(User)
            .join(UserBranchAssignment)
            .where(
                UserBranchAssignment.branch_id == branch_id,
                User.role == UserRole.STAFF,
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .distinct()
            .order_by(User.full_name.asc()),
        ).all(),
    )
    submitted_staff_ids = set(
        db.scalars(
            select(StaffAvailability.staff_user_id)
            .where(
                StaffAvailability.branch_id == branch_id,
                StaffAvailability.week_start_date == week_start_date,
            )
            .distinct(),
        ).all(),
    )
    return [
        staff_user
        for staff_user in assigned_staff
        if staff_user.id not in submitted_staff_ids
    ]


def send_auto_availability_reminders(
    db: Session,
    now: datetime | None = None,
    force: bool = False,
    reminder_window: str | None = None,
) -> dict[str, str | int | bool]:
    run_at = now or now_local()
    if run_at.tzinfo is None:
        run_at = run_at.replace(tzinfo=APP_TIMEZONE)
    else:
        run_at = run_at.astimezone(APP_TIMEZONE)

    slot = _normalize_reminder_window(reminder_window) if reminder_window else _reminder_slot(run_at, force)
    target_week_start = get_next_roster_week_start(run_at.date())
    target_week_end = get_week_end(target_week_start)
    logger.info(
        "Availability reminder job started target_week_start=%s run_at=%s slot=%s force=%s",
        target_week_start.isoformat(),
        run_at.isoformat(),
        slot,
        force,
    )
    if slot is None:
        logger.info(
            "Availability reminder job skipped outside configured reminder window target_week_start=%s",
            target_week_start.isoformat(),
        )
        return _summary(
            target_week_start,
            target_week_end,
            branches_checked=0,
            active_staff_checked=0,
            missing_availability_count=0,
            notifications_sent=0,
            skipped_already_submitted=0,
            skipped=0,
            should_run=False,
        )

    active_branches = list(
        db.scalars(
            select(Branch)
            .where(Branch.is_active.is_(True))
            .order_by(Branch.name.asc()),
        ).all(),
    )
    notifications_sent = 0
    missing_by_user: dict[UUID, tuple[User, list[Branch]]] = {}
    active_staff_ids: set[UUID] = set()
    skipped = 0

    for branch in active_branches:
        branch_staff = find_active_staff_for_branch(db, branch.id)
        active_staff_ids.update(staff_user.id for staff_user in branch_staff)
        pending_staff = find_pending_staff_for_branch_week(
            db,
            branch.id,
            target_week_start,
        )
        for staff_user in pending_staff:
            missing_by_user.setdefault(staff_user.id, (staff_user, []))[1].append(branch)

    skipped_already_submitted = max(len(active_staff_ids) - len(missing_by_user), 0)
    for staff_user, missing_branches in missing_by_user.values():
        dedupe_key = (
            f"STAFF_AVAILABILITY_AUTO_REMINDER:{staff_user.id}:"
            f"{target_week_start.isoformat()}:{run_at.date().isoformat()}:{slot}"
        )
        if _notification_exists(db, dedupe_key):
            skipped += 1
            continue

        branch_names = ", ".join(branch.name for branch in missing_branches)
        message = "Please submit your availability for next week."
        if branch_names:
            message = (
                f"{message} Week: {target_week_start.isoformat()} - "
                f"{target_week_end.isoformat()}. Branch"
                f"{'es' if len(missing_branches) != 1 else ''}: {branch_names}."
            )
        create_notification_with_recipients(
            db,
            {
                "branch_id": missing_branches[0].id if missing_branches else None,
                "type": "STAFF_AVAILABILITY_REMINDER",
                "title": "Submit next week's availability",
                "message": message,
                "severity": "WARNING",
                "target_url": "/staff/availability",
                "metadata": {
                    "category": "availability_reminder",
                    "target_week_start": target_week_start.isoformat(),
                    "target_week_end": target_week_end.isoformat(),
                    "reminder_window": slot,
                    "missing_branch_ids": [str(branch.id) for branch in missing_branches],
                    "missing_branch_names": [branch.name for branch in missing_branches],
                },
                "dedupe_key": dedupe_key,
            },
            [staff_user.id],
        )
        notifications_sent += 1

    if notifications_sent > 0:
        db.add(
            AuditLog(
                actor_user_id=None,
                action="staff_availability.auto_reminders_sent",
                entity_type="staff_availability",
                entity_id=target_week_start.isoformat(),
                metadata_json={
                    "target_week_start": target_week_start.isoformat(),
                    "target_week_end": target_week_end.isoformat(),
                    "notifications_sent": notifications_sent,
                    "active_staff_checked": len(active_staff_ids),
                    "missing_availability_count": len(missing_by_user),
                    "skipped_already_submitted": skipped_already_submitted,
                    "branches_checked": len(active_branches),
                    "run_at": run_at.isoformat(),
                    "slot": slot,
                },
            ),
        )
    db.commit()
    logger.info(
        (
            "Availability reminder job completed target_week_start=%s "
            "active_staff_checked=%s missing_availability_count=%s "
            "notifications_created=%s skipped_already_submitted=%s skipped_duplicates=%s"
        ),
        target_week_start.isoformat(),
        len(active_staff_ids),
        len(missing_by_user),
        notifications_sent,
        skipped_already_submitted,
        skipped,
    )

    return _summary(
        target_week_start,
        target_week_end,
        branches_checked=len(active_branches),
        active_staff_checked=len(active_staff_ids),
        missing_availability_count=len(missing_by_user),
        notifications_sent=notifications_sent,
        skipped_already_submitted=skipped_already_submitted,
        skipped=skipped,
        should_run=True,
    )


def run_availability_reminders(
    db: Session,
    reminder_window: str,
    now: datetime | None = None,
) -> dict[str, str | int | bool]:
    return send_auto_availability_reminders(
        db,
        now=now,
        reminder_window=reminder_window,
    )


def find_active_staff_for_branch(db: Session, branch_id: UUID) -> list[User]:
    return list(
        db.scalars(
            select(User)
            .join(UserBranchAssignment)
            .where(
                UserBranchAssignment.branch_id == branch_id,
                User.role == UserRole.STAFF,
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .distinct()
            .order_by(User.full_name.asc()),
        ).all(),
    )


def _reminder_slot(now: datetime, force: bool) -> str | None:
    if now.hour in REMINDER_HOURS and now.minute < REMINDER_WINDOW_MINUTES:
        return REMINDER_HOURS[now.hour]
    return _forced_slot(now) if force else None


def _forced_slot(now: datetime) -> str:
    return "morning" if now.hour < 13 else "evening"


def _normalize_reminder_window(value: str | None) -> str:
    normalized = (value or "").strip().lower()
    if normalized not in {"morning", "evening"}:
        raise ValueError("reminder_window must be 'morning' or 'evening'")
    return normalized


def _notification_exists(db: Session, dedupe_key: str) -> bool:
    return (
        db.scalar(select(Notification.id).where(Notification.dedupe_key == dedupe_key))
        is not None
    )


def _summary(
    target_week_start: date,
    target_week_end: date,
    branches_checked: int,
    active_staff_checked: int,
    missing_availability_count: int,
    notifications_sent: int,
    skipped_already_submitted: int,
    skipped: int,
    should_run: bool,
) -> dict[str, str | int | bool]:
    return {
        "target_week_start": target_week_start.isoformat(),
        "target_week_end": target_week_end.isoformat(),
        "branches_checked": branches_checked,
        "active_staff_checked": active_staff_checked,
        "missing_availability_count": missing_availability_count,
        "notifications_sent": notifications_sent,
        "skipped_already_submitted": skipped_already_submitted,
        "skipped": skipped,
        "should_run": should_run,
    }
