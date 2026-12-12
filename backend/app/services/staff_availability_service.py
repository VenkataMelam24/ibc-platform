from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.notification import Notification
from app.models.roster import RosterEntry
from app.models.staff_availability import StaffAvailability
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.datetime_utils import local_today
from app.schemas.branch import BranchListItem
from app.schemas.staff_availability import (
    AvailabilityStaffMissingRead,
    BranchAvailabilitySummaryRead,
    StaffAvailabilityReminderRequest,
    StaffAvailabilityReminderResponse,
    StaffAvailabilityDayInput,
    StaffAvailabilityDayRead,
    StaffAvailabilityPreviousDayRead,
    StaffAvailabilityPreviousRead,
    StaffAvailabilitySubmitRequest,
    StaffAvailabilityWeekRead,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_staff_availability_recipients,
)


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
BRANCH_AVAILABILITY_VIEW_ROLES = {
    UserRole.BRANCH_MANAGER,
    UserRole.OPERATIONS_MANAGER,
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
}
DAY_CODES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
AVAILABILITY_SUBMIT_ROLES = {UserRole.STAFF, UserRole.BRANCH_MANAGER}


def get_current_week_start(today: date) -> date:
    return today - timedelta(days=today.weekday())


def get_next_roster_week_start(today: date) -> date:
    return get_current_week_start(today) + timedelta(days=7)


def get_staff_assigned_branches(db: Session, staff_user: User) -> list[BranchListItem]:
    if staff_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff users can access staff branches",
        )

    branches = db.scalars(
        select(Branch)
        .join(UserBranchAssignment)
        .where(UserBranchAssignment.user_id == staff_user.id)
        .order_by(Branch.name.asc()),
    ).all()
    return [BranchListItem.model_validate(branch) for branch in branches]


def submit_staff_availability(
    db: Session,
    payload: StaffAvailabilitySubmitRequest,
    actor_user: User,
) -> StaffAvailabilityWeekRead:
    if actor_user.role not in AVAILABILITY_SUBMIT_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Staff and Branch Managers can submit availability",
        )
    _validate_week_start(payload.week_start_date)
    _ensure_submission_window_open(payload.week_start_date)
    _ensure_assigned_to_branch(db, actor_user, payload.branch_id)
    _validate_days(payload.days)

    branch = _get_branch_or_404(db, payload.branch_id)
    existing_by_day = {
        row.day_of_week: row
        for row in db.scalars(
            select(StaffAvailability).where(
                StaffAvailability.staff_user_id == actor_user.id,
                StaffAvailability.branch_id == payload.branch_id,
                StaffAvailability.week_start_date == payload.week_start_date,
            ),
        ).all()
    }
    is_first_submission = not existing_by_day
    submitted_at = datetime.now(UTC)

    for day in sorted(payload.days, key=lambda item: item.day_of_week):
        row = existing_by_day.get(day.day_of_week)
        if row is None:
            row = StaffAvailability(
                staff_user_id=actor_user.id,
                branch_id=payload.branch_id,
                week_start_date=payload.week_start_date,
                day_of_week=day.day_of_week,
            )
            db.add(row)

        normalized = _normalize_day(day)
        row.is_available = normalized.is_available
        row.preferred_start_time = normalized.preferred_start_time
        row.preferred_end_time = normalized.preferred_end_time
        row.is_day_off_requested = normalized.is_day_off_requested
        row.note = normalized.note
        row.submitted_at = submitted_at

    roster_conflicts = _published_roster_availability_conflicts(
        db,
        payload.branch_id,
        payload.week_start_date,
        actor_user,
        payload.days,
    )
    if roster_conflicts:
        _notify_roster_availability_conflict(
            db,
            branch,
            actor_user,
            payload.week_start_date,
            roster_conflicts,
        )
        _write_audit_log(
            db,
            actor_user,
            "availability.updated_after_roster_published",
            payload.branch_id,
            {
                "staff_id": str(actor_user.id),
                "branch_id": str(payload.branch_id),
                "week_start": payload.week_start_date.isoformat(),
                "conflict_count": len(roster_conflicts),
            },
        )

    _write_audit_log(
        db,
        actor_user,
        "staff.availability_submitted",
        payload.branch_id,
        {
            "branch_id": str(payload.branch_id),
            "week_start_date": payload.week_start_date.isoformat(),
            "branch_name": branch.name,
        },
    )
    _create_staff_availability_notification(
        db,
        branch,
        actor_user,
        payload.week_start_date,
        is_first_submission,
    )
    db.commit()
    response = get_my_availability(db, payload.branch_id, payload.week_start_date, actor_user)
    if roster_conflicts:
        response.availability_conflict_with_published_roster = True
        response.message = (
            "Your availability was updated. Branch Manager has been notified "
            "because this conflicts with the published roster."
        )
    return response


def get_my_availability(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
    actor_user: User,
) -> StaffAvailabilityWeekRead:
    if actor_user.role not in AVAILABILITY_SUBMIT_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Staff and Branch Managers can view their own availability",
        )
    _validate_week_start(week_start_date)
    _ensure_assigned_to_branch(db, actor_user, branch_id)
    branch = _get_branch_or_404(db, branch_id)
    rows = db.scalars(
        select(StaffAvailability)
        .where(
            StaffAvailability.staff_user_id == actor_user.id,
            StaffAvailability.branch_id == branch_id,
            StaffAvailability.week_start_date == week_start_date,
        )
        .order_by(StaffAvailability.day_of_week.asc()),
    ).all()
    return _week_read(actor_user, branch, week_start_date, rows)


def get_previous_staff_availability(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
    actor_user: User,
) -> StaffAvailabilityPreviousRead:
    if actor_user.role not in AVAILABILITY_SUBMIT_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Staff and Branch Managers can view their previous availability",
        )
    _validate_week_start(week_start_date)
    _ensure_assigned_to_branch(db, actor_user, branch_id)

    source_week_start_date = db.scalar(
        select(StaffAvailability.week_start_date)
        .where(
            StaffAvailability.staff_user_id == actor_user.id,
            StaffAvailability.branch_id == branch_id,
            StaffAvailability.week_start_date < week_start_date,
            StaffAvailability.submitted_at.is_not(None),
        )
        .order_by(StaffAvailability.week_start_date.desc())
        .limit(1),
    )
    if source_week_start_date is None:
        return StaffAvailabilityPreviousRead(found=False, days=[])

    rows = list(
        db.scalars(
            select(StaffAvailability)
            .where(
                StaffAvailability.staff_user_id == actor_user.id,
                StaffAvailability.branch_id == branch_id,
                StaffAvailability.week_start_date == source_week_start_date,
            )
            .order_by(StaffAvailability.day_of_week.asc()),
        ).all(),
    )
    return StaffAvailabilityPreviousRead(
        found=True,
        source_week_start_date=source_week_start_date,
        days=[_previous_day_read(row) for row in rows],
    )


def get_branch_availability(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
    actor_user: User,
) -> BranchAvailabilitySummaryRead:
    _validate_week_start(week_start_date)
    _ensure_can_view_branch_availability(db, actor_user, branch_id)
    branch = _get_branch_or_404(db, branch_id)

    assigned_staff = _active_availability_users(db, branch_id)
    rows = list(
        db.scalars(
            select(StaffAvailability)
            .where(
                StaffAvailability.branch_id == branch_id,
                StaffAvailability.week_start_date == week_start_date,
            )
            .options(joinedload(StaffAvailability.staff_user))
            .order_by(StaffAvailability.day_of_week.asc()),
        ).all(),
    )
    rows_by_staff: dict[UUID, list[StaffAvailability]] = {}
    for row in rows:
        rows_by_staff.setdefault(row.staff_user_id, []).append(row)

    staff_with_submission_ids = {
        staff_user_id for staff_user_id, staff_rows in rows_by_staff.items() if staff_rows
    }
    staff = [
        _week_read(staff_user, branch, week_start_date, rows_by_staff.get(staff_user.id, []))
        for staff_user in assigned_staff
        if staff_user.id in staff_with_submission_ids
    ]
    not_submitted_staff = [
        AvailabilityStaffMissingRead(
            staff_user_id=staff_user.id,
            staff_name=staff_user.full_name,
            email=staff_user.email,
            role_label=_availability_role_label(staff_user),
        )
        for staff_user in assigned_staff
        if staff_user.id not in staff_with_submission_ids
    ]

    return BranchAvailabilitySummaryRead(
        branch_id=branch.id,
        branch_name=branch.name,
        week_start_date=week_start_date,
        staff=staff,
        not_submitted_staff=not_submitted_staff,
    )


def send_availability_reminders(
    db: Session,
    payload: StaffAvailabilityReminderRequest,
    actor_user: User,
) -> StaffAvailabilityReminderResponse:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can send availability reminders",
        )
    _validate_week_start(payload.week_start_date)
    _ensure_assigned_to_branch(db, actor_user, payload.branch_id)
    branch = _get_branch_or_404(db, payload.branch_id)

    if not payload.remind_all_pending and not payload.staff_user_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select staff to remind or use remind_all_pending",
        )

    pending_staff = _get_pending_staff_for_availability_week(
        db,
        payload.branch_id,
        payload.week_start_date,
    )
    pending_by_id = {staff_user.id: staff_user for staff_user in pending_staff}

    if payload.remind_all_pending:
        target_staff = pending_staff
        requested_count = len(pending_staff)
    else:
        requested_ids = list(dict.fromkeys(payload.staff_user_ids or []))
        target_staff = [
            pending_by_id[staff_user_id]
            for staff_user_id in requested_ids
            if staff_user_id in pending_by_id
        ]
        requested_count = len(requested_ids)

    today = local_today()
    week_end_date = payload.week_start_date + timedelta(days=6)
    sent_count = 0
    skipped_count = max(requested_count - len(target_staff), 0)

    # Automatic reminder scheduler should run Monday-Wednesday at 09:00 and
    # 17:00 Europe/Berlin. It should target the next roster week and notify
    # only staff who have not submitted availability.
    for staff_user in target_staff:
        dedupe_key = (
            f"STAFF_AVAILABILITY_REMINDER:{staff_user.id}:{payload.branch_id}:"
            f"{payload.week_start_date.isoformat()}:{today.isoformat()}:manual"
        )
        existing_notification_id = db.scalar(
            select(Notification.id).where(Notification.dedupe_key == dedupe_key),
        )
        if existing_notification_id is not None:
            skipped_count += 1
            continue

        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.id,
                "type": "STAFF_AVAILABILITY_REMINDER",
                "title": "Availability Reminder",
                "message": (
                    "Please submit your availability for "
                    f"{payload.week_start_date.isoformat()} - "
                    f"{week_end_date.isoformat()}. This is needed to prepare "
                    "next week's roster."
                ),
                "severity": "WARNING",
                "target_url": "/staff/availability",
                "dedupe_key": dedupe_key,
            },
            [staff_user.id],
        )
        sent_count += 1

    _write_audit_log(
        db,
        actor_user,
        "staff.availability_reminder_sent",
        payload.branch_id,
        {
            "branch_id": str(payload.branch_id),
            "branch_name": branch.name,
            "week_start_date": payload.week_start_date.isoformat(),
            "sent_count": sent_count,
            "skipped_count": skipped_count,
            "remind_all_pending": payload.remind_all_pending,
        },
    )
    db.commit()

    return StaffAvailabilityReminderResponse(
        sent_count=sent_count,
        skipped_count=skipped_count,
        message=f"Reminder sent to {sent_count} pending staff member(s).",
    )


def _get_pending_staff_for_availability_week(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
) -> list[User]:
    assigned_staff = _active_availability_users(db, branch_id)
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


def _validate_week_start(week_start_date: date) -> None:
    if week_start_date.weekday() != 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Week start date must be a Monday",
        )


def _ensure_submission_window_open(week_start_date: date) -> None:
    current_week_start = get_current_week_start(local_today())
    if week_start_date < current_week_start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Availability submission is closed for past weeks.",
        )


def _validate_days(days: list[StaffAvailabilityDayInput]) -> None:
    if len(days) != 7:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Availability submission must contain exactly 7 days",
        )
    day_numbers = {day.day_of_week for day in days}
    if day_numbers != set(range(1, 8)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Availability submission must include Monday to Sunday",
        )
    for day in days:
        normalized = _normalize_day(day)
        if normalized.is_available:
            if normalized.preferred_start_time is None or normalized.preferred_end_time is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Available days require preferred start and end times",
                )
            if normalized.preferred_end_time <= normalized.preferred_start_time:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Preferred end time must be after preferred start time",
                )


def _normalize_day(day: StaffAvailabilityDayInput) -> StaffAvailabilityDayInput:
    if day.is_day_off_requested or not day.is_available:
        return StaffAvailabilityDayInput(
            day_of_week=day.day_of_week,
            is_available=False,
            preferred_start_time=None,
            preferred_end_time=None,
            is_day_off_requested=day.is_day_off_requested,
            note=day.note,
        )
    return day


def _published_roster_availability_conflicts(
    db: Session,
    branch_id: UUID,
    week_start_date: date,
    staff_user: User,
    days: list[StaffAvailabilityDayInput],
) -> list[dict[str, str]]:
    published_entries = list(
        db.scalars(
            select(RosterEntry).where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.week_start == week_start_date,
                RosterEntry.staff_id == staff_user.id,
                RosterEntry.status == "PUBLISHED",
            ),
        ).all(),
    )
    if not published_entries:
        return []

    normalized_days = {
        day.day_of_week: _normalize_day(day)
        for day in days
    }
    conflicts: list[dict[str, str]] = []
    for entry in published_entries:
        day_number = _day_code_to_number(entry.day_of_week)
        day = normalized_days.get(day_number)
        if day is None:
            conflicts.append(
                _availability_conflict_detail(entry, "new availability missing"),
            )
            continue
        if not day.is_available:
            conflicts.append(
                _availability_conflict_detail(entry, "new availability Day Off"),
            )
            continue
        if day.preferred_start_time is None or day.preferred_end_time is None:
            conflicts.append(
                _availability_conflict_detail(entry, "new availability incomplete"),
            )
            continue
        if (
            day.preferred_start_time > entry.shift_start
            or day.preferred_end_time < entry.shift_end
        ):
            conflicts.append(
                _availability_conflict_detail(
                    entry,
                    (
                        "new availability "
                        f"{_format_time(day.preferred_start_time)}-"
                        f"{_format_time(day.preferred_end_time)}"
                    ),
                ),
            )
    return conflicts


def _availability_conflict_detail(
    entry: RosterEntry,
    new_availability: str,
) -> dict[str, str]:
    return {
        "day": entry.day_of_week,
        "roster_shift_time": (
            f"{_format_time(entry.shift_start)}-{_format_time(entry.shift_end)}"
        ),
        "new_availability": new_availability,
        "detail": (
            f"{entry.day_of_week}: roster {_format_time(entry.shift_start)}-"
            f"{_format_time(entry.shift_end)}, {new_availability}"
        ),
    }


def _notify_roster_availability_conflict(
    db: Session,
    branch: Branch,
    staff_user: User,
    week_start_date: date,
    conflicts: list[dict[str, str]],
) -> None:
    # Availability changes initiated by a Branch Manager should not notify that
    # same manager; other assigned managers can still be informed.
    recipient_ids = [
        recipient_id
        for recipient_id in get_assigned_branch_manager_user_ids(db, branch.id)
        if recipient_id != staff_user.id
    ]
    if not recipient_ids:
        return
    first_detail = conflicts[0]["detail"] if conflicts else ""
    message = (
        f"{staff_user.full_name} changed availability for week of "
        f"{week_start_date.isoformat()}, and it conflicts with the published roster."
    )
    if first_detail:
        message = f"{message} {first_detail}"

    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "ROSTER_AVAILABILITY_CONFLICT",
            "title": "Availability Changed After Roster Published",
            "message": message,
            "severity": "WARNING",
            "target_url": (
                f"/branch-manager/roster?branchId={branch.id}"
                f"&week_start={week_start_date.isoformat()}"
            ),
            "dedupe_key": (
                "ROSTER_AVAILABILITY_CONFLICT:"
                f"{branch.id}:{week_start_date.isoformat()}:{staff_user.id}"
            ),
        },
        recipient_ids,
    )


def _day_code_to_number(day_code: str) -> int:
    return DAY_CODES.index(day_code) + 1 if day_code in DAY_CODES else 0


def _ensure_can_view_branch_availability(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    if actor_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        _ensure_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view staff availability",
    )


def _active_availability_users(db: Session, branch_id: UUID) -> list[User]:
    return list(
        db.scalars(
            select(User)
            .join(UserBranchAssignment)
            .where(
                UserBranchAssignment.branch_id == branch_id,
                User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .order_by(User.role.asc(), User.full_name.asc()),
        ).all(),
    )


def _availability_role_label(user: User) -> str:
    return "Branch Manager" if user.role == UserRole.BRANCH_MANAGER else "Staff"


def _ensure_assigned_to_branch(db: Session, user: User, branch_id: UUID) -> None:
    assignment_exists = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == user.id,
            UserBranchAssignment.branch_id == branch_id,
        ),
    )
    if assignment_exists is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branches",
        )


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _create_staff_availability_notification(
    db: Session,
    branch: Branch,
    staff_user: User,
    week_start_date: date,
    is_first_submission: bool,
) -> None:
    # Exclude the submitter so Branch Managers do not receive self-notifications
    # when submitting their own availability.
    recipient_ids = [
        recipient_id
        for recipient_id in get_staff_availability_recipients(db, branch.id)
        if recipient_id != staff_user.id
    ]
    if not recipient_ids:
        return

    notification_type = (
        "STAFF_AVAILABILITY_SUBMITTED"
        if is_first_submission
        else "STAFF_AVAILABILITY_UPDATED"
    )
    action_word = "submitted" if is_first_submission else "updated"
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": notification_type,
            "title": f"Staff availability {action_word}",
            "message": (
                f"{staff_user.full_name} {action_word} availability for "
                f"{branch.name} for week starting {week_start_date.isoformat()}."
            ),
            "severity": "INFO",
            "target_url": "/branch-manager",
            "dedupe_key": (
                f"STAFF_AVAILABILITY:{branch.id}:{staff_user.id}:"
                f"{week_start_date.isoformat()}"
            ),
        },
        recipient_ids,
    )


def _week_read(
    staff_user: User,
    branch: Branch,
    week_start_date: date,
    rows: list[StaffAvailability],
) -> StaffAvailabilityWeekRead:
    rows_by_day = {row.day_of_week: row for row in rows}
    return StaffAvailabilityWeekRead(
        branch_id=branch.id,
        branch_name=branch.name,
        week_start_date=week_start_date,
        staff_user_id=staff_user.id,
        staff_name=staff_user.full_name,
        role_label=_availability_role_label(staff_user),
        days=[
            _day_read(staff_user, branch, week_start_date, day, rows_by_day.get(day))
            for day in range(1, 8)
        ],
    )


def _day_read(
    staff_user: User,
    branch: Branch,
    week_start_date: date,
    day_of_week: int,
    row: StaffAvailability | None,
) -> StaffAvailabilityDayRead:
    return StaffAvailabilityDayRead(
        id=row.id if row else None,
        staff_user_id=staff_user.id,
        staff_name=staff_user.full_name,
        branch_id=branch.id,
        branch_name=branch.name,
        week_start_date=week_start_date,
        day_of_week=day_of_week,
        is_available=row.is_available if row else False,
        preferred_start_time=row.preferred_start_time if row else None,
        preferred_end_time=row.preferred_end_time if row else None,
        is_day_off_requested=row.is_day_off_requested if row else False,
        note=row.note if row else None,
        submitted_at=row.submitted_at if row else None,
    )


def _previous_day_read(row: StaffAvailability) -> StaffAvailabilityPreviousDayRead:
    day_index = row.day_of_week - 1
    return StaffAvailabilityPreviousDayRead(
        day_of_week=DAY_CODES[day_index] if 0 <= day_index < len(DAY_CODES) else "MON",
        available=row.is_available,
        start_time=_format_time(row.preferred_start_time),
        end_time=_format_time(row.preferred_end_time),
        is_day_off_requested=row.is_day_off_requested,
        note=row.note,
    )


def _format_time(value: time | None) -> str | None:
    if value is None:
        return None
    return value.strftime("%H:%M")


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    branch_id: UUID,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="staff_availability",
            entity_id=str(branch_id),
            metadata_json=metadata,
        ),
    )
