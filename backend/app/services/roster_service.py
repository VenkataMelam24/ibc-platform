from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.roster import RosterCoverRequest, RosterEntry, ShiftConfig
from app.models.staff_availability import StaffAvailability
from app.models.staff_profile import StaffProfile
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.datetime_utils import local_today
from app.schemas.roster import (
    RosterCoverRequestCreate,
    RosterCoverRequestRead,
    RosterCoverRequestRespond,
    RosterCoverRequestListRead,
    RosterAvailabilityRead,
    RosterBookingRead,
    RosterCrossBranchCandidatesRead,
    RosterCrossBranchEntryInput,
    RosterCrossBranchRequestCreate,
    RosterCrossBranchRequestCreateResponse,
    RosterDeleteResponse,
    RosterEntryInput,
    RosterEntryRead,
    RosterPublishedChangeRead,
    RosterPublishedUpdateRequest,
    RosterPublishedUpdateResponse,
    RosterPublishResponse,
    RosterReplaceRequest,
    RosterReplacementCandidateRead,
    RosterReplacementCandidatesRead,
    RosterReplacementEntryRead,
    RosterSaveUpdateDraftRequest,
    RosterSaveUpdateDraftResponse,
    RosterStaffRead,
    RosterShiftSnapshotRead,
    StaffRosterEntryRead,
    StaffRosterWeekRead,
    RosterValidationIssue,
    RosterWeekRead,
    ShiftConfigRead,
    ShiftConfigUpdateItem,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_assigned_operations_manager_user_ids,
)


ROSTER_ROLES = [
    "Kitchen Chef",
    "Kitchen Helper",
    "Front of House",
    "Runner",
]
DAY_TYPES = {"WEEKDAY", "WEEKEND"}
DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
MANDATORY_ROLES = [
    "Kitchen Chef",
    "Kitchen Helper",
    "Front of House",
]
DEFAULT_SHIFT_CONFIG = {
    "Kitchen Chef": ("15:00", "22:00", True),
    "Kitchen Helper": ("15:00", "22:00", True),
    "Front of House": ("16:00", "22:00", True),
    "Runner": ("17:00", "22:00", False),
}
ACTIVE_COVER_REQUEST_STATUSES = {
    "PENDING",
    "STAFF_APPROVED",
    "HOME_MANAGER_APPROVED",
}
ROSTER_BOOKING_BLOCKING_STATUSES = {
    "PUBLISHED",
    "DRAFT",
    "UPDATE_DRAFT",
    "CROSS_BRANCH_PENDING",
    "CROSS_BRANCH_CONFIRMED",
}
TRAINED_AREA_LABELS = {
    "KITCHEN_CHEF": "Kitchen Chef",
    "KITCHEN_HELPER": "Kitchen Helper",
    "FRONT_OF_HOUSE": "Front of House",
    "RUNNER": "Runner",
}


def get_shift_config(
    db: Session,
    branch_id: UUID,
    actor_user: User,
) -> list[ShiftConfigRead]:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    saved = _saved_shift_configs(db, branch_id)
    if not saved:
        return _default_shift_config_reads(branch_id)
    return _merged_shift_config_reads(branch_id, saved)


def save_shift_config(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    items: list[ShiftConfigUpdateItem],
) -> list[ShiftConfigRead]:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _get_branch_or_404(db, branch_id)
    if not items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one shift config item is required",
        )

    existing_by_key = {
        (row.role_name, row.day_type): row for row in _saved_shift_configs(db, branch_id)
        if _is_roster_role(row.role_name)
    }
    for item in items:
        if not _is_roster_role(item.role_name):
            continue
        _validate_day_type(item.day_type)
        _validate_time_range(item.default_start_time, item.default_end_time)
        row = existing_by_key.get((item.role_name, item.day_type))
        if row is None:
            row = ShiftConfig(
                branch_id=branch_id,
                role_name=item.role_name,
                day_type=item.day_type,
            )
            db.add(row)
        row.default_start_time = item.default_start_time
        row.default_end_time = item.default_end_time
        row.is_active = item.is_active
        row.updated_by = actor_user.id

    db.commit()
    return get_shift_config(db, branch_id, actor_user)


def get_roster_week(
    db: Session,
    branch_id: UUID,
    week_start: date,
    actor_user: User,
) -> RosterWeekRead:
    _validate_week_start(week_start)
    _ensure_can_read_roster(db, actor_user, branch_id)
    published_entries = _visible_roster_entries(
        _week_entries(db, branch_id, week_start, status_filter="PUBLISHED"),
    )
    update_draft_entries: list[RosterEntry] = []
    if actor_user.role == UserRole.BRANCH_MANAGER and published_entries:
        update_draft_entries = _visible_roster_entries(
            _week_entries(db, branch_id, week_start, status_filter="UPDATE_DRAFT"),
        )
        entries = published_entries
    elif published_entries:
        entries = published_entries
    else:
        entries = _visible_roster_entries(
            _week_entries(
                db,
                branch_id,
                week_start,
                status_filter=[
                    "DRAFT",
                    "CROSS_BRANCH_PENDING",
                    "CROSS_BRANCH_CONFIRMED",
                ],
            ),
        )
    return RosterWeekRead(
        branch_id=branch_id,
        week_start=week_start,
        status=_week_status(entries),
        entries=_entry_reads_with_cover_requests(db, branch_id, week_start, entries),
        shift_config=get_shift_config_for_read(db, branch_id),
        has_update_draft=bool(update_draft_entries),
        update_draft_entries=_entry_reads_with_cover_requests(
            db,
            branch_id,
            week_start,
            update_draft_entries,
        ),
    )


def get_staff_published_roster(
    db: Session,
    actor_user: User,
    week_start: date | None = None,
) -> StaffRosterWeekRead:
    if actor_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff can view their own roster",
        )
    requested_week_start = week_start or _current_week_start()
    _validate_week_start(requested_week_start)

    entries = list(
        db.scalars(
            select(RosterEntry)
            .where(
                RosterEntry.staff_id == actor_user.id,
                RosterEntry.week_start == requested_week_start,
                RosterEntry.status == "PUBLISHED",
            )
            .options(joinedload(RosterEntry.branch))
        ).all(),
    )
    entries = sorted(
        entries,
        key=lambda row: (
            DAYS.index(row.day_of_week) if row.day_of_week in DAYS else 99,
            row.shift_start,
            row.role_name,
        ),
    )

    total_hours = sum(float(entry.hours) for entry in entries)
    return StaffRosterWeekRead(
        week_start=requested_week_start,
        week_end=requested_week_start + timedelta(days=6),
        status="PUBLISHED" if entries else "NOT_PUBLISHED",
        entries=[
            _staff_roster_entry_read(entry, requested_week_start) for entry in entries
        ],
        total_hours=total_hours,
        days_working=len({entry.day_of_week for entry in entries}),
    )


def save_draft_roster(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
    entries: list[RosterEntryInput],
    cross_branch_entries: list[RosterCrossBranchEntryInput] | None = None,
) -> RosterWeekRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    _get_branch_or_404(db, branch_id)

    if _has_published_entries(db, branch_id, week_start):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Published roster cannot be edited in Phase 1.",
        )

    allowed_people = _allowed_roster_people_by_id(db, branch_id)
    normalized_cross_branch_entries = cross_branch_entries or []
    for entry in entries:
        _validate_entry_input(entry)
        if entry.staff_id not in allowed_people:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Roster staff must be active users assigned to this branch",
            )
    _validate_cross_branch_entry_inputs(
        db,
        branch_id,
        week_start,
        normalized_cross_branch_entries,
    )
    cross_branch_issues = _cross_branch_booking_issues(
        _build_unsaved_roster_entries(
            branch_id,
            actor_user.id,
            week_start,
            entries,
            allowed_people,
        )
        + _build_unsaved_cross_branch_entries(
            branch_id,
            actor_user.id,
            week_start,
            normalized_cross_branch_entries,
        ),
        _availability_map(db, branch_id, week_start),
    )
    if cross_branch_issues:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=cross_branch_issues[0].message,
        )

    _sync_cross_branch_entries(
        db,
        branch_id,
        actor_user,
        week_start,
        normalized_cross_branch_entries,
    )
    db.execute(
        delete(RosterEntry).where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == week_start,
            RosterEntry.status == "DRAFT",
        ),
    )
    for entry in entries:
        db.add(
            RosterEntry(
                branch_id=branch_id,
                week_start=week_start,
                day_of_week=entry.day_of_week,
                role_name=entry.role_name,
                staff_id=entry.staff_id,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
                hours=_calculate_hours(entry.shift_start, entry.shift_end),
                status="DRAFT",
                created_by=actor_user.id,
                updated_by=actor_user.id,
            ),
        )

    _write_audit_log(
        db,
        actor_user,
        "roster.draft_saved",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": week_start.isoformat(),
            "entry_count": len(entries),
        },
    )
    db.commit()
    return get_roster_week(db, branch_id, week_start, actor_user)


def publish_roster(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
    confirm_warnings: bool = False,
) -> RosterPublishResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    draft_entries = _visible_roster_entries(
        _week_entries(
            db,
            branch_id,
            week_start,
            status_filter=["DRAFT", "CROSS_BRANCH_CONFIRMED"],
        ),
    )
    pending_entries = _visible_roster_entries(
        _week_entries(db, branch_id, week_start, status_filter="CROSS_BRANCH_PENDING"),
    )
    if not draft_entries and not pending_entries:
        return RosterPublishResponse(
            status="DRAFT",
            entries=[],
            validation_issues=[
                RosterValidationIssue(
                    level="ERROR",
                    code="NO_DRAFT_ROSTER",
                    message="Save a draft roster before publishing.",
                ),
            ],
            notifications_sent=0,
        )

    shift_config = get_shift_config_for_read(db, branch_id)
    availability = _availability_map(db, branch_id, week_start)
    issues = _validate_publish(db, branch_id, draft_entries, shift_config, availability)
    if pending_entries:
        issues.append(
            RosterValidationIssue(
                level="ERROR",
                code="PENDING_CROSS_BRANCH_REQUESTS",
                message="Resolve pending cross-branch requests before publishing.",
            ),
        )
    has_errors = any(issue.level == "ERROR" for issue in issues)
    has_warnings = any(issue.level == "WARNING" for issue in issues)
    if has_errors or (has_warnings and not confirm_warnings):
        return RosterPublishResponse(
            status="DRAFT",
            entries=_entry_reads_with_cover_requests(
                db,
                branch_id,
                week_start,
                draft_entries + pending_entries,
            ),
            validation_issues=issues,
            notifications_sent=0,
        )

    published_at = datetime.now(UTC)
    for entry in draft_entries:
        entry.status = "PUBLISHED"
        entry.published_at = published_at
        entry.published_by = actor_user.id
        entry.updated_by = actor_user.id

    notifications_sent = _notify_roster_staff(db, branch_id, week_start, draft_entries)
    _write_audit_log(
        db,
        actor_user,
        "roster.published",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": week_start.isoformat(),
            "entry_count": len(draft_entries),
            "notifications_sent": notifications_sent,
        },
    )
    db.commit()
    published_entries = _visible_roster_entries(_week_entries(db, branch_id, week_start))
    return RosterPublishResponse(
        status="PUBLISHED",
        entries=_entry_reads_with_cover_requests(
            db,
            branch_id,
            week_start,
            published_entries,
        ),
        validation_issues=issues,
        notifications_sent=notifications_sent,
    )


def save_published_update_draft(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    payload: RosterSaveUpdateDraftRequest,
) -> RosterSaveUpdateDraftResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(payload.week_start)
    _get_branch_or_404(db, branch_id)

    published_entries = _visible_roster_entries(
        _week_entries(db, branch_id, payload.week_start, status_filter="PUBLISHED"),
    )
    if not published_entries:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Published roster does not exist for this week.",
        )

    allowed_people = _allowed_roster_people_by_id(db, branch_id)
    for entry in payload.entries:
        _validate_entry_input(entry)
        if entry.staff_id not in allowed_people:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Roster staff must be active users assigned to this branch",
            )
    draft_entries = _build_unsaved_roster_entries(
        branch_id,
        actor_user.id,
        payload.week_start,
        payload.entries,
        allowed_people,
    )
    issues = _validate_publish(
        db,
        branch_id,
        draft_entries,
        get_shift_config_for_read(db, branch_id),
        _availability_map(db, branch_id, payload.week_start),
    )
    if any(issue.level == "ERROR" for issue in issues):
        existing_update_draft = _visible_roster_entries(
            _week_entries(db, branch_id, payload.week_start, status_filter="UPDATE_DRAFT"),
        )
        return RosterSaveUpdateDraftResponse(
            status="UPDATE_DRAFT",
            entries=[_entry_read(row) for row in existing_update_draft],
            validation_issues=issues,
        )

    db.execute(
        delete(RosterEntry).where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == payload.week_start,
            RosterEntry.status == "UPDATE_DRAFT",
        ),
    )
    for entry in draft_entries:
        entry.status = "UPDATE_DRAFT"
        entry.updated_by = actor_user.id
        db.add(entry)

    _write_audit_log(
        db,
        actor_user,
        "roster.published_update_draft_saved",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": payload.week_start.isoformat(),
            "entry_count": len(draft_entries),
            "reason": payload.change_reason,
        },
    )
    db.commit()
    update_draft_entries = _visible_roster_entries(
        _week_entries(db, branch_id, payload.week_start, status_filter="UPDATE_DRAFT"),
    )
    return RosterSaveUpdateDraftResponse(
        status="UPDATE_DRAFT",
        entries=[_entry_read(row) for row in update_draft_entries],
        validation_issues=issues,
    )


def discard_published_update_draft(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
) -> RosterWeekRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    db.execute(
        delete(RosterEntry).where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == week_start,
            RosterEntry.status == "UPDATE_DRAFT",
        ),
    )
    _write_audit_log(
        db,
        actor_user,
        "roster.published_update_draft_discarded",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": week_start.isoformat(),
        },
    )
    db.commit()
    return get_roster_week(db, branch_id, week_start, actor_user)


def delete_roster_week(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
    confirm: bool = False,
    reason: str | None = None,
) -> RosterDeleteResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    branch = _get_branch_or_404(db, branch_id)
    entries = _visible_roster_entries(
        _week_entries(
            db,
            branch_id,
            week_start,
            status_filter=[
                "DRAFT",
                "PUBLISHED",
                "UPDATE_DRAFT",
                "CROSS_BRANCH_PENDING",
                "CROSS_BRANCH_CONFIRMED",
                "CROSS_BRANCH_REJECTED",
            ],
        ),
    )
    if not entries:
        return RosterDeleteResponse(
            status="NOT_FOUND",
            message="No roster found for this week.",
            deleted_entries=0,
            cancelled_cover_requests=0,
            notifications_sent=0,
        )
    published_entries = [entry for entry in entries if entry.status == "PUBLISHED"]
    if published_entries and not confirm:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PUBLISHED_ROSTER_DELETE_CONFIRMATION_REQUIRED",
                "message": "This roster is published. Confirm deletion to notify affected staff.",
            },
        )

    notifications_sent = 0
    if published_entries:
        notifications_sent = _notify_roster_cancelled(
            db,
            branch,
            actor_user,
            week_start,
            published_entries,
        )

    cover_requests = list(
        db.scalars(
            select(RosterCoverRequest)
            .where(
                RosterCoverRequest.source_branch_id == branch_id,
                RosterCoverRequest.week_start == week_start,
                RosterCoverRequest.status.in_(
                    list(ACTIVE_COVER_REQUEST_STATUSES | {"APPLIED"}),
                ),
            )
            .options(*_cover_request_load_options()),
        ).all(),
    )
    for request in cover_requests:
        request.status = "CANCELLED"
        _notify_cover_request_cancelled_for_roster_delete(db, request)

    deleted_count = len(entries)
    for entry in entries:
        if entry.status.startswith("CROSS_BRANCH"):
            entry.status = "CROSS_BRANCH_REJECTED"
            entry.updated_by = actor_user.id
    db.execute(
        delete(RosterEntry).where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == week_start,
            RosterEntry.status.in_(
                [
                    "DRAFT",
                    "PUBLISHED",
                    "UPDATE_DRAFT",
                ],
            ),
        ),
    )
    _write_audit_log(
        db,
        actor_user,
        "roster.deleted",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": week_start.isoformat(),
            "deleted_by": str(actor_user.id),
            "had_published_entries": bool(published_entries),
            "affected_staff_count": len({entry.staff_id for entry in published_entries}),
            "cancelled_cover_requests_count": len(cover_requests),
            "reason": reason,
        },
    )
    db.commit()
    return RosterDeleteResponse(
        status="DELETED",
        message="Roster deleted.",
        deleted_entries=deleted_count,
        cancelled_cover_requests=len(cover_requests),
        notifications_sent=notifications_sent,
    )


def update_published_roster(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    payload: RosterPublishedUpdateRequest,
) -> RosterPublishedUpdateResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(payload.week_start)
    _get_branch_or_404(db, branch_id)

    old_entries = _visible_roster_entries(
        _week_entries(db, branch_id, payload.week_start, status_filter="PUBLISHED"),
    )
    if not old_entries:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Published roster does not exist for this week.",
        )

    if payload.use_update_draft:
        new_entries = _visible_roster_entries(
            _week_entries(db, branch_id, payload.week_start, status_filter="UPDATE_DRAFT"),
        )
        if not new_entries:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No unpublished roster changes exist for this week.",
            )
    else:
        if payload.entries is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="entries are required unless use_update_draft is true.",
            )
        allowed_people = _allowed_roster_people_by_id(db, branch_id)
        for entry in payload.entries:
            _validate_entry_input(entry)
            if entry.staff_id not in allowed_people:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Roster staff must be active users assigned to this branch",
                )
        new_entries = _build_unsaved_roster_entries(
            branch_id,
            actor_user.id,
            payload.week_start,
            payload.entries,
            allowed_people,
        )
    shift_config = get_shift_config_for_read(db, branch_id)
    availability = _availability_map(db, branch_id, payload.week_start)
    issues = _validate_publish(db, branch_id, new_entries, shift_config, availability)
    has_errors = any(issue.level == "ERROR" for issue in issues)
    has_warnings = any(issue.level == "WARNING" for issue in issues)
    if has_errors or (has_warnings and not payload.confirm_warnings):
        return RosterPublishedUpdateResponse(
            status="PUBLISHED",
            entries=_entry_reads_with_cover_requests(
                db,
                branch_id,
                payload.week_start,
                old_entries,
            ),
            validation_issues=issues,
            changes=[],
            notifications_sent=0,
        )

    changes = _published_roster_changes(old_entries, new_entries)
    published_at = datetime.now(UTC)
    for entry in old_entries:
        entry.status = "SUPERSEDED"
        entry.updated_by = actor_user.id

    for entry in new_entries:
        entry.status = "PUBLISHED"
        entry.published_at = published_at
        entry.published_by = actor_user.id
        entry.updated_by = actor_user.id
        db.add(entry)
    db.execute(
        delete(RosterEntry).where(
            RosterEntry.branch_id == branch_id,
            RosterEntry.week_start == payload.week_start,
            RosterEntry.status == "UPDATE_DRAFT",
        ),
    )

    notifications_sent = _notify_published_roster_changes(
        db,
        branch_id,
        payload.week_start,
        changes,
    )
    affected_staff_ids = list(
        dict.fromkeys(str(change.staff_id) for change in changes),
    )
    _write_audit_log(
        db,
        actor_user,
        "roster.published_updated",
        branch_id,
        {
            "branch_id": str(branch_id),
            "week_start": payload.week_start.isoformat(),
            "changed_by": str(actor_user.id),
            "changes_count": len(changes),
            "affected_staff_ids": affected_staff_ids,
            "reason": payload.change_reason,
            "notifications_sent": notifications_sent,
        },
    )
    db.commit()
    published_entries = _visible_roster_entries(
        _week_entries(db, branch_id, payload.week_start, status_filter="PUBLISHED"),
    )
    return RosterPublishedUpdateResponse(
        status="PUBLISHED",
        entries=_entry_reads_with_cover_requests(
            db,
            branch_id,
            payload.week_start,
            published_entries,
        ),
        validation_issues=[],
        changes=changes,
        notifications_sent=notifications_sent,
    )


def get_roster_availability(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
) -> list[RosterAvailabilityRead]:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    assigned_staff = _active_roster_people(db, branch_id)
    rows = db.scalars(
        select(StaffAvailability)
        .where(
            StaffAvailability.branch_id == branch_id,
            StaffAvailability.week_start_date == week_start,
        )
        .options(joinedload(StaffAvailability.staff_user)),
    ).all()
    rows_by_staff_day = {(row.staff_user_id, row.day_of_week): row for row in rows}
    submitted_staff_ids = {row.staff_user_id for row in rows if row.submitted_at is not None}
    bookings_by_staff_day = _reserved_bookings_by_staff_day(
        db,
        [staff_user.id for staff_user in assigned_staff],
        week_start,
        exclude_branch_id=branch_id,
    )

    reads: list[RosterAvailabilityRead] = []
    for staff_user in assigned_staff:
        for day_number, day_name in enumerate(DAYS, start=1):
            row = rows_by_staff_day.get((staff_user.id, day_number))
            reads.append(
                RosterAvailabilityRead(
                    staff_id=staff_user.id,
                    staff_name=staff_user.full_name,
                    day_of_week=day_name,
                    available=row.is_available if row else False,
                    start_time=row.preferred_start_time if row else None,
                    end_time=row.preferred_end_time if row else None,
                    note=row.note if row else None,
                    submitted=staff_user.id in submitted_staff_ids,
                    bookings=bookings_by_staff_day.get((staff_user.id, day_name), []),
                ),
            )
    return reads


def get_roster_staff(
    db: Session,
    branch_id: UUID,
    actor_user: User,
) -> list[RosterStaffRead]:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    staff_reads = [
        _staff_read(user, profile, _roster_role_label(user, profile))
        for user, profile in db.execute(
            select(User, StaffProfile)
            .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
            .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
            .where(
                UserBranchAssignment.branch_id == branch_id,
                User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .order_by(User.role.asc(), User.full_name.asc()),
        ).all()
    ]
    return staff_reads


def get_replacement_candidates(
    db: Session,
    branch_id: UUID,
    entry_id: UUID,
    actor_user: User,
) -> RosterReplacementCandidatesRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    entry = _get_published_entry_or_404(db, branch_id, entry_id)
    branch = _get_branch_or_404(db, branch_id)
    return RosterReplacementCandidatesRead(
        entry=_replacement_entry_read(entry, branch),
        same_branch_candidates=_same_branch_replacement_candidates(db, entry, branch),
        other_branch_candidates=_other_branch_replacement_candidates(db, entry, branch_id),
    )


def get_cross_branch_candidates_for_shift(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
    day_of_week: str,
    role_name: str,
    shift_start: time,
    shift_end: time,
) -> RosterCrossBranchCandidatesRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(week_start)
    _get_branch_or_404(db, branch_id)
    _validate_entry_input(
        RosterEntryInput(
            day_of_week=day_of_week,
            role_name=role_name,
            staff_id=actor_user.id,
            shift_start=shift_start,
            shift_end=shift_end,
        ),
    )
    synthetic_entry = RosterEntry(
        branch_id=branch_id,
        week_start=week_start,
        day_of_week=day_of_week,
        role_name=role_name,
        staff_id=actor_user.id,
        shift_start=shift_start,
        shift_end=shift_end,
        hours=_calculate_hours(shift_start, shift_end),
        status="DRAFT",
        created_by=actor_user.id,
        updated_by=actor_user.id,
    )
    synthetic_entry.staff = actor_user
    return RosterCrossBranchCandidatesRead(
        candidates=_other_branch_replacement_candidates(db, synthetic_entry, branch_id),
    )


def create_cross_branch_request(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    payload: RosterCrossBranchRequestCreate,
) -> RosterCrossBranchRequestCreateResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    _validate_week_start(payload.week_start)
    _get_branch_or_404(db, branch_id)
    _validate_entry_input(
        RosterEntryInput(
            day_of_week=payload.day_of_week,
            role_name=payload.role_name,
            staff_id=payload.requested_staff_id,
            shift_start=payload.shift_start,
            shift_end=payload.shift_end,
        ),
    )
    candidate_entry = RosterEntry(
        branch_id=branch_id,
        week_start=payload.week_start,
        day_of_week=payload.day_of_week,
        role_name=payload.role_name,
        staff_id=payload.requested_staff_id,
        shift_start=payload.shift_start,
        shift_end=payload.shift_end,
        hours=_calculate_hours(payload.shift_start, payload.shift_end),
        status="CROSS_BRANCH_PENDING",
        created_by=actor_user.id,
        updated_by=actor_user.id,
    )
    target_branch = _other_branch_candidate_or_error(
        db,
        candidate_entry,
        branch_id,
        payload.requested_staff_id,
    )
    candidate_entry.staff = db.get(User, payload.requested_staff_id)
    db.add(candidate_entry)
    db.flush()

    cover_request = RosterCoverRequest(
        source_branch_id=branch_id,
        target_branch_id=target_branch.id,
        roster_entry_id=candidate_entry.id,
        requested_staff_id=payload.requested_staff_id,
        original_staff_id=payload.requested_staff_id,
        role_name=payload.role_name,
        week_start=payload.week_start,
        day_of_week=payload.day_of_week,
        shift_start=payload.shift_start,
        shift_end=payload.shift_end,
        reason=payload.reason,
        requested_by_id=actor_user.id,
        status="PENDING",
    )
    db.add(cover_request)
    db.flush()
    _write_audit_log(
        db,
        actor_user,
        "roster.cross_branch_request_created",
        branch_id,
        {
            "cover_request_id": str(cover_request.id),
            "entry_id": str(candidate_entry.id),
            "requested_staff_id": str(payload.requested_staff_id),
            "target_branch_id": str(target_branch.id),
        },
    )
    _notify_cover_request_created(db, cover_request)
    db.commit()
    saved_request = _get_cover_request_or_404(db, cover_request.id)
    saved_entry = db.scalar(
        select(RosterEntry)
        .where(RosterEntry.id == candidate_entry.id)
        .options(joinedload(RosterEntry.staff)),
    )
    return RosterCrossBranchRequestCreateResponse(
        cover_request=_cover_request_read(db, saved_request),
        pending_roster_entry=_entry_read(saved_entry, saved_request),
    )


def replace_roster_entry(
    db: Session,
    branch_id: UUID,
    entry_id: UUID,
    actor_user: User,
    payload: RosterReplaceRequest,
) -> RosterEntryRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    entry = _get_published_entry_or_404(db, branch_id, entry_id)
    branch = _get_branch_or_404(db, branch_id)
    old_staff = entry.staff
    replacement = _same_branch_candidate_or_error(
        db,
        entry,
        payload.replacement_staff_id,
    )

    entry.staff_id = replacement.id
    entry.updated_by = actor_user.id
    _write_audit_log(
        db,
        actor_user,
        "roster.entry_replaced",
        branch_id,
        {
            "entry_id": str(entry.id),
            "old_staff_id": str(old_staff.id) if old_staff else None,
            "new_staff_id": str(replacement.id),
            "reason": payload.reason,
            "replaced_by": str(actor_user.id),
            "replaced_at": datetime.now(UTC).isoformat(),
        },
    )
    _notify_shift_removed(db, entry, branch, old_staff)
    _notify_shift_assigned(db, entry, branch, replacement)
    db.commit()
    db.refresh(entry)
    return _entry_read(entry)


def create_cover_request(
    db: Session,
    branch_id: UUID,
    entry_id: UUID,
    actor_user: User,
    payload: RosterCoverRequestCreate,
) -> RosterCoverRequestRead:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)
    entry = _get_cover_request_source_entry_or_404(db, branch_id, entry_id)
    target_branch = _other_branch_candidate_or_error(
        db,
        entry,
        branch_id,
        payload.requested_staff_id,
    )

    existing = db.scalar(
        select(RosterCoverRequest).where(
            RosterCoverRequest.roster_entry_id == entry.id,
            RosterCoverRequest.requested_staff_id == payload.requested_staff_id,
            RosterCoverRequest.status.in_(ACTIVE_COVER_REQUEST_STATUSES),
        ),
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A pending cover request already exists for this staff member.",
        )

    cover_request = RosterCoverRequest(
        source_branch_id=branch_id,
        target_branch_id=target_branch.id,
        roster_entry_id=entry.id,
        requested_staff_id=payload.requested_staff_id,
        original_staff_id=entry.staff_id,
        role_name=entry.role_name,
        week_start=entry.week_start,
        day_of_week=entry.day_of_week,
        shift_start=entry.shift_start,
        shift_end=entry.shift_end,
        reason=payload.reason,
        requested_by_id=actor_user.id,
        status="PENDING",
    )
    db.add(cover_request)
    db.flush()
    _write_audit_log(
        db,
        actor_user,
        "roster.cover_request_created",
        branch_id,
        {
            "cover_request_id": str(cover_request.id),
            "entry_id": str(entry.id),
            "requested_staff_id": str(payload.requested_staff_id),
            "target_branch_id": str(target_branch.id),
        },
    )
    _notify_cover_request_created(db, cover_request)
    db.commit()
    return _cover_request_read(db, _get_cover_request_or_404(db, cover_request.id))


def list_cover_requests(
    db: Session,
    actor_user: User,
) -> RosterCoverRequestListRead:
    query = select(RosterCoverRequest).options(*_cover_request_load_options())
    if actor_user.role == UserRole.STAFF:
        query = query.where(RosterCoverRequest.requested_staff_id == actor_user.id)
    elif actor_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        branch_ids = _assigned_branch_ids(db, actor_user.id)
        if not branch_ids:
            return RosterCoverRequestListRead(items=[])
        query = query.where(
            (RosterCoverRequest.source_branch_id.in_(branch_ids))
            | (RosterCoverRequest.target_branch_id.in_(branch_ids)),
        )
    elif actor_user.role not in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view cover requests.",
        )
    requests = list(
        db.scalars(query.order_by(RosterCoverRequest.created_at.desc())).all(),
    )
    return RosterCoverRequestListRead(
        items=[_cover_request_read(db, request) for request in requests],
    )


def respond_cover_request(
    db: Session,
    request_id: UUID,
    actor_user: User,
    payload: RosterCoverRequestRespond,
) -> RosterCoverRequestRead:
    decision = payload.decision.upper()
    if decision not in {"APPROVED", "REJECTED"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="decision must be APPROVED or REJECTED",
        )
    cover_request = _get_cover_request_or_404(db, request_id)
    if cover_request.status in {"REJECTED", "APPLIED", "CANCELLED"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This cover request is already closed.",
        )

    now = datetime.now(UTC)
    if actor_user.id == cover_request.requested_staff_id and actor_user.role in {
        UserRole.STAFF,
        UserRole.BRANCH_MANAGER,
    }:
        cover_request.staff_decision = decision
        cover_request.staff_decision_at = now
        cover_request.staff_decision_note = payload.note
        if _is_active_branch_manager_assigned(
            db,
            actor_user.id,
            cover_request.target_branch_id,
        ):
            cover_request.home_manager_decision = decision
            cover_request.home_manager_decision_by = actor_user.id
            cover_request.home_manager_decision_at = now
            cover_request.home_manager_decision_note = (
                payload.note
                or "Requested user is also the home Branch Manager; approval counted for both."
            )
    elif actor_user.role == UserRole.BRANCH_MANAGER:
        _ensure_assigned_to_branch(db, actor_user, cover_request.target_branch_id)
        cover_request.home_manager_decision = decision
        cover_request.home_manager_decision_by = actor_user.id
        cover_request.home_manager_decision_at = now
        cover_request.home_manager_decision_note = payload.note
    elif actor_user.role == UserRole.OPERATIONS_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operations Manager approval is not required for cover requests.",
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to respond to cover requests.",
        )

    if decision == "REJECTED":
        cover_request.status = "REJECTED"
        _mark_cross_branch_entry_rejected(db, cover_request)
        _notify_cover_request_rejected(db, cover_request)
    elif _all_cover_request_approvals_complete(cover_request):
        _apply_cover_request(db, cover_request, actor_user)
    else:
        cover_request.status = _pending_cover_request_status(cover_request)
        _notify_cover_request_approved_step(db, cover_request, actor_user)

    _write_audit_log(
        db,
        actor_user,
        "roster.cover_request_responded",
        cover_request.source_branch_id,
        {
            "cover_request_id": str(cover_request.id),
            "decision": decision,
            "status": cover_request.status,
        },
    )
    db.commit()
    return _cover_request_read(db, _get_cover_request_or_404(db, cover_request.id))


def get_shift_config_for_read(db: Session, branch_id: UUID) -> list[ShiftConfigRead]:
    saved = _saved_shift_configs(db, branch_id)
    if not saved:
        return _default_shift_config_reads(branch_id)
    return _merged_shift_config_reads(branch_id, saved)


def _build_unsaved_roster_entries(
    branch_id: UUID,
    actor_user_id: UUID,
    week_start: date,
    entries: list[RosterEntryInput],
    people_by_id: dict[UUID, User],
) -> list[RosterEntry]:
    rows: list[RosterEntry] = []
    for entry in entries:
        row = RosterEntry(
            branch_id=branch_id,
            week_start=week_start,
            day_of_week=entry.day_of_week,
            role_name=entry.role_name,
            staff_id=entry.staff_id,
            shift_start=entry.shift_start,
            shift_end=entry.shift_end,
            hours=_calculate_hours(entry.shift_start, entry.shift_end),
            status="PUBLISHED",
            created_by=actor_user_id,
            updated_by=actor_user_id,
        )
        row.staff = people_by_id[entry.staff_id]
        rows.append(row)
    return rows


def _build_unsaved_cross_branch_entries(
    branch_id: UUID,
    actor_user_id: UUID,
    week_start: date,
    entries: list[RosterCrossBranchEntryInput],
) -> list[RosterEntry]:
    rows: list[RosterEntry] = []
    for entry in entries:
        row = RosterEntry(
            branch_id=branch_id,
            week_start=week_start,
            day_of_week=entry.day_of_week,
            role_name=entry.role_name,
            staff_id=entry.requested_staff_id,
            shift_start=entry.shift_start,
            shift_end=entry.shift_end,
            hours=_calculate_hours(entry.shift_start, entry.shift_end),
            status="CROSS_BRANCH_PENDING",
            created_by=actor_user_id,
            updated_by=actor_user_id,
        )
        rows.append(row)
    return rows


def _validate_cross_branch_entry_inputs(
    db: Session,
    branch_id: UUID,
    week_start: date,
    entries: list[RosterCrossBranchEntryInput],
) -> None:
    seen_signatures: set[tuple[str, str, UUID, time, time]] = set()
    for entry in entries:
        _validate_entry_input(
            RosterEntryInput(
                day_of_week=entry.day_of_week,
                role_name=entry.role_name,
                staff_id=entry.requested_staff_id,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
            ),
        )
        signature = (
            entry.day_of_week,
            entry.role_name,
            entry.requested_staff_id,
            entry.shift_start,
            entry.shift_end,
        )
        if signature in seen_signatures:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate cross-branch assignment in request payload.",
            )
        seen_signatures.add(signature)



def _cross_branch_signature_from_entry(entry: RosterCrossBranchEntryInput) -> tuple[str, str, UUID, time, time]:
    return (
        entry.day_of_week,
        entry.role_name,
        entry.requested_staff_id,
        entry.shift_start,
        entry.shift_end,
    )


def _cross_branch_signature_from_request(request: RosterCoverRequest) -> tuple[str, str, UUID, time, time]:
    return (
        request.day_of_week,
        request.role_name,
        request.requested_staff_id,
        request.shift_start,
        request.shift_end,
    )


def _sync_cross_branch_entries(
    db: Session,
    branch_id: UUID,
    actor_user: User,
    week_start: date,
    entries: list[RosterCrossBranchEntryInput],
) -> None:
    existing_requests = list(
        db.scalars(
            select(RosterCoverRequest)
            .where(
                RosterCoverRequest.source_branch_id == branch_id,
                RosterCoverRequest.week_start == week_start,
                RosterCoverRequest.status.in_(
                    list(ACTIVE_COVER_REQUEST_STATUSES | {"APPLIED"}),
                ),
            )
            .options(*_cover_request_load_options()),
        ).all(),
    )
    request_by_id = {request.id: request for request in existing_requests}
    request_by_signature: dict[tuple[str, str, UUID, time, time], RosterCoverRequest] = {}
    for request in existing_requests:
        request_by_signature[_cross_branch_signature_from_request(request)] = request

    keep_request_ids: set[UUID] = set()
    keep_entry_ids: set[UUID] = set()

    for entry in entries:
        cover_request: RosterCoverRequest | None = None
        if entry.cross_branch_request_id is not None:
            candidate = request_by_id.get(entry.cross_branch_request_id)
            if candidate and candidate.status in ACTIVE_COVER_REQUEST_STATUSES | {"APPLIED"}:
                cover_request = candidate
        if cover_request is None:
            cover_request = request_by_signature.get(_cross_branch_signature_from_entry(entry))

        if cover_request is None:
            synthetic_entry = RosterEntry(
                branch_id=branch_id,
                week_start=week_start,
                day_of_week=entry.day_of_week,
                role_name=entry.role_name,
                staff_id=entry.requested_staff_id,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
                hours=_calculate_hours(entry.shift_start, entry.shift_end),
                status="CROSS_BRANCH_PENDING",
                created_by=actor_user.id,
                updated_by=actor_user.id,
            )
            target_branch = _other_branch_candidate_or_error(
                db,
                synthetic_entry,
                branch_id,
                entry.requested_staff_id,
            )
            db.add(synthetic_entry)
            db.flush()
            cover_request = RosterCoverRequest(
                source_branch_id=branch_id,
                target_branch_id=target_branch.id,
                roster_entry_id=synthetic_entry.id,
                requested_staff_id=entry.requested_staff_id,
                original_staff_id=entry.requested_staff_id,
                role_name=entry.role_name,
                week_start=week_start,
                day_of_week=entry.day_of_week,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
                reason=entry.reason,
                requested_by_id=actor_user.id,
                status="PENDING",
            )
            db.add(cover_request)
            db.flush()
            _write_audit_log(
                db,
                actor_user,
                "roster.cross_branch_request_created",
                branch_id,
                {
                    "cover_request_id": str(cover_request.id),
                    "entry_id": str(synthetic_entry.id),
                    "requested_staff_id": str(entry.requested_staff_id),
                    "target_branch_id": str(target_branch.id),
                    "created_via": "save_draft",
                },
            )
            _notify_cover_request_created(db, cover_request)
            keep_request_ids.add(cover_request.id)
            keep_entry_ids.add(synthetic_entry.id)
            continue

        linked_entry = db.get(RosterEntry, cover_request.roster_entry_id)
        if linked_entry is None:
            linked_entry = RosterEntry(
                branch_id=branch_id,
                week_start=week_start,
                day_of_week=entry.day_of_week,
                role_name=entry.role_name,
                staff_id=entry.requested_staff_id,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
                hours=_calculate_hours(entry.shift_start, entry.shift_end),
                status="CROSS_BRANCH_PENDING",
                created_by=actor_user.id,
                updated_by=actor_user.id,
            )
            db.add(linked_entry)
            db.flush()
            cover_request.roster_entry_id = linked_entry.id
        linked_entry.branch_id = branch_id
        linked_entry.week_start = week_start
        linked_entry.day_of_week = entry.day_of_week
        linked_entry.role_name = entry.role_name
        linked_entry.staff_id = entry.requested_staff_id
        linked_entry.shift_start = entry.shift_start
        linked_entry.shift_end = entry.shift_end
        linked_entry.hours = _calculate_hours(entry.shift_start, entry.shift_end)
        linked_entry.status = (
            "CROSS_BRANCH_CONFIRMED"
            if cover_request.status == "APPLIED"
            else "CROSS_BRANCH_PENDING"
        )
        linked_entry.updated_by = actor_user.id

        cover_request.week_start = week_start
        cover_request.day_of_week = entry.day_of_week
        cover_request.role_name = entry.role_name
        cover_request.requested_staff_id = entry.requested_staff_id
        cover_request.original_staff_id = entry.requested_staff_id
        cover_request.shift_start = entry.shift_start
        cover_request.shift_end = entry.shift_end
        cover_request.reason = entry.reason
        cover_request.requested_by_id = actor_user.id

        keep_request_ids.add(cover_request.id)
        keep_entry_ids.add(linked_entry.id)

    for cover_request in existing_requests:
        if cover_request.id in keep_request_ids:
            continue
        if cover_request.status in ACTIVE_COVER_REQUEST_STATUSES:
            cover_request.status = "CANCELLED"
            _write_audit_log(
                db,
                actor_user,
                "roster.cross_branch_request_cancelled",
                branch_id,
                {
                    "cover_request_id": str(cover_request.id),
                    "week_start": week_start.isoformat(),
                },
            )
        linked_entry = db.get(RosterEntry, cover_request.roster_entry_id)
        if linked_entry and linked_entry.status in {"CROSS_BRANCH_PENDING", "CROSS_BRANCH_CONFIRMED"}:
            linked_entry.status = "CROSS_BRANCH_REJECTED"
            linked_entry.updated_by = actor_user.id

    stale_cross_entries = list(
        db.scalars(
            select(RosterEntry).where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.week_start == week_start,
                RosterEntry.status.in_(["CROSS_BRANCH_PENDING", "CROSS_BRANCH_CONFIRMED"]),
            ),
        ).all(),
    )
    for stale_entry in stale_cross_entries:
        if stale_entry.id in keep_entry_ids:
            continue
        stale_entry.status = "CROSS_BRANCH_REJECTED"
        stale_entry.updated_by = actor_user.id

def _published_roster_changes(
    old_entries: list[RosterEntry],
    new_entries: list[RosterEntry],
) -> list[RosterPublishedChangeRead]:
    unmatched_old = list(old_entries)
    unmatched_new = list(new_entries)
    for old_entry in list(unmatched_old):
        match = next(
            (new_entry for new_entry in unmatched_new if _entry_signature(new_entry) == _entry_signature(old_entry)),
            None,
        )
        if match is not None:
            unmatched_old.remove(old_entry)
            unmatched_new.remove(match)

    changes: list[RosterPublishedChangeRead] = []
    for old_entry in list(unmatched_old):
        match = next(
            (
                new_entry
                for new_entry in unmatched_new
                if old_entry.day_of_week == new_entry.day_of_week
                and old_entry.role_name == new_entry.role_name
                and old_entry.shift_start == new_entry.shift_start
                and old_entry.shift_end == new_entry.shift_end
                and old_entry.staff_id != new_entry.staff_id
            ),
            None,
        )
        if match is None:
            continue
        changes.append(_change_read("REPLACED", old_entry, old_entry, match))
        changes.append(_change_read("REPLACED", match, old_entry, match))
        unmatched_old.remove(old_entry)
        unmatched_new.remove(match)

    for old_entry in list(unmatched_old):
        match = next(
            (
                new_entry
                for new_entry in unmatched_new
                if old_entry.day_of_week == new_entry.day_of_week
                and old_entry.role_name == new_entry.role_name
                and old_entry.staff_id == new_entry.staff_id
                and (
                    old_entry.shift_start != new_entry.shift_start
                    or old_entry.shift_end != new_entry.shift_end
                )
            ),
            None,
        )
        if match is None:
            continue
        changes.append(_change_read("UPDATED", match, old_entry, match))
        unmatched_old.remove(old_entry)
        unmatched_new.remove(match)

    for old_entry in list(unmatched_old):
        match = next(
            (
                new_entry
                for new_entry in unmatched_new
                if old_entry.day_of_week == new_entry.day_of_week
                and old_entry.staff_id == new_entry.staff_id
                and old_entry.shift_start == new_entry.shift_start
                and old_entry.shift_end == new_entry.shift_end
                and old_entry.role_name != new_entry.role_name
            ),
            None,
        )
        if match is None:
            continue
        changes.append(_change_read("UPDATED", match, old_entry, match))
        unmatched_old.remove(old_entry)
        unmatched_new.remove(match)

    for old_entry in unmatched_old:
        changes.append(_change_read("REMOVED", old_entry, old_entry, None))
    for new_entry in unmatched_new:
        changes.append(_change_read("ADDED", new_entry, None, new_entry))
    return changes


def _entry_signature(entry: RosterEntry) -> tuple[str, str, UUID, time, time]:
    return (
        entry.day_of_week,
        entry.role_name,
        entry.staff_id,
        entry.shift_start,
        entry.shift_end,
    )


def _change_read(
    change_type: str,
    staff_entry: RosterEntry,
    old_entry: RosterEntry | None,
    new_entry: RosterEntry | None,
) -> RosterPublishedChangeRead:
    reference_entry = new_entry or old_entry or staff_entry
    return RosterPublishedChangeRead(
        type=change_type,
        staff_id=staff_entry.staff_id,
        staff_name=staff_entry.staff.full_name if staff_entry.staff else "Staff",
        day_of_week=reference_entry.day_of_week,
        role_name=reference_entry.role_name,
        old_shift=_shift_snapshot(old_entry) if old_entry else None,
        new_shift=_shift_snapshot(new_entry) if new_entry else None,
    )


def _shift_snapshot(entry: RosterEntry) -> RosterShiftSnapshotRead:
    return RosterShiftSnapshotRead(
        staff_id=entry.staff_id,
        staff_name=entry.staff.full_name if entry.staff else "Staff",
        day_of_week=entry.day_of_week,
        role_name=entry.role_name,
        shift_start=entry.shift_start,
        shift_end=entry.shift_end,
    )


def _get_published_entry_or_404(
    db: Session,
    branch_id: UUID,
    entry_id: UUID,
) -> RosterEntry:
    entry = db.scalar(
        select(RosterEntry)
        .where(
            RosterEntry.id == entry_id,
            RosterEntry.branch_id == branch_id,
        )
        .options(
            joinedload(RosterEntry.staff).joinedload(User.staff_profile),
            joinedload(RosterEntry.branch),
        ),
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster entry not found.",
        )
    if entry.status != "PUBLISHED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only published roster entries can be replaced.",
        )
    return entry


def _get_cover_request_source_entry_or_404(
    db: Session,
    branch_id: UUID,
    entry_id: UUID,
) -> RosterEntry:
    entry = db.scalar(
        select(RosterEntry)
        .where(
            RosterEntry.id == entry_id,
            RosterEntry.branch_id == branch_id,
        )
        .options(
            joinedload(RosterEntry.staff).joinedload(User.staff_profile),
            joinedload(RosterEntry.branch),
        ),
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roster entry not found.",
        )
    if entry.status not in {"DRAFT", "UPDATE_DRAFT", "PUBLISHED"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cover requests can only be created for active roster entries.",
        )
    return entry


def _get_cover_request_linked_entry_or_404(
    db: Session,
    request: RosterCoverRequest,
) -> RosterEntry:
    entry = db.scalar(
        select(RosterEntry)
        .where(
            RosterEntry.id == request.roster_entry_id,
            RosterEntry.branch_id == request.source_branch_id,
        )
        .options(
            joinedload(RosterEntry.staff).joinedload(User.staff_profile),
            joinedload(RosterEntry.branch),
        ),
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Linked roster entry not found.",
        )
    if entry.status not in {
        "CROSS_BRANCH_PENDING",
        "CROSS_BRANCH_CONFIRMED",
        "DRAFT",
        "UPDATE_DRAFT",
        "PUBLISHED",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked roster entry is not active for cover request approval.",
        )
    return entry


def _replacement_entry_read(
    entry: RosterEntry,
    branch: Branch,
) -> RosterReplacementEntryRead:
    return RosterReplacementEntryRead(
        id=entry.id,
        branch_id=entry.branch_id,
        branch_name=branch.name,
        week_start=entry.week_start,
        day_of_week=entry.day_of_week,
        role_name=entry.role_name,
        current_staff_id=entry.staff_id,
        current_staff_name=entry.staff.full_name if entry.staff else "Staff",
        shift_start=entry.shift_start,
        shift_end=entry.shift_end,
    )


def _same_branch_replacement_candidates(
    db: Session,
    entry: RosterEntry,
    branch: Branch,
) -> list[RosterReplacementCandidateRead]:
    rows = db.execute(
        select(User, StaffProfile)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            UserBranchAssignment.branch_id == entry.branch_id,
            User.id != entry.staff_id,
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        )
        .order_by(User.role.asc(), User.full_name.asc()),
    ).all()
    candidates: list[RosterReplacementCandidateRead] = []
    for user, profile in rows:
        availability = _eligible_availability_for_entry(
            db,
            user.id,
            entry.branch_id,
            entry,
        )
        if availability is None:
            continue
        if _is_user_booked_for_entry(db, user.id, entry, exclude_entry_id=entry.id):
            continue
        if _has_overlapping_cover_request(db, user.id, entry):
            continue
        candidates.append(
            _replacement_candidate_read(
                user,
                profile,
                availability,
                branch,
                requires_request=False,
            ),
        )
    return candidates


def _other_branch_replacement_candidates(
    db: Session,
    entry: RosterEntry,
    source_branch_id: UUID,
) -> list[RosterReplacementCandidateRead]:
    rows = db.execute(
        select(User, StaffProfile, Branch, UserBranchAssignment)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            UserBranchAssignment.branch_id != source_branch_id,
            User.id != entry.staff_id,
            Branch.is_active.is_(True),
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        )
        .order_by(User.full_name.asc(), UserBranchAssignment.is_primary.desc()),
    ).all()
    seen: set[UUID] = set()
    candidates: list[RosterReplacementCandidateRead] = []
    for user, profile, branch, _assignment in rows:
        if user.id in seen:
            continue
        if not _profile_supports_roster_role(profile, entry.role_name):
            continue
        availability = _eligible_availability_for_entry(db, user.id, branch.id, entry)
        if availability is None:
            continue
        if _is_user_booked_for_candidate_search(
            db,
            user.id,
            entry,
            source_branch_id,
            exclude_entry_id=entry.id,
        ):
            continue
        if _has_overlapping_cover_request(
            db,
            user.id,
            entry,
            ignore_same_source_slot_branch_id=source_branch_id,
        ):
            continue
        seen.add(user.id)
        candidates.append(
            _replacement_candidate_read(
                user,
                profile,
                availability,
                branch,
                requires_request=True,
            ),
        )
    return candidates


def _same_branch_candidate_or_error(
    db: Session,
    entry: RosterEntry,
    staff_id: UUID,
) -> User:
    result = db.execute(
        select(User, StaffProfile)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            User.id == staff_id,
            UserBranchAssignment.branch_id == entry.branch_id,
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        ),
    ).first()
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Replacement staff must be active and assigned to this branch.",
        )
    user, _profile = result
    if _eligible_availability_for_entry(db, user.id, entry.branch_id, entry) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Replacement staff is not available for the full shift.",
        )
    if _is_user_booked_for_entry(db, user.id, entry, exclude_entry_id=entry.id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Replacement staff already has an overlapping planned shift.",
        )
    if _has_overlapping_cover_request(db, user.id, entry):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Replacement staff already has an overlapping cover request.",
        )
    return user


def _other_branch_candidate_or_error(
    db: Session,
    entry: RosterEntry,
    source_branch_id: UUID,
    staff_id: UUID,
) -> Branch:
    rows = db.execute(
        select(User, Branch, StaffProfile)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            User.id == staff_id,
            UserBranchAssignment.branch_id != source_branch_id,
            Branch.is_active.is_(True),
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        )
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    ).all()
    booking_conflict: dict[str, str | bool | UUID | time | None] | None = None
    for _user, branch, profile in rows:
        if not _profile_supports_roster_role(profile, entry.role_name):
            continue
        if _eligible_availability_for_entry(db, staff_id, branch.id, entry) is None:
            continue
        booking = is_user_booked_for_time(
            db,
            staff_id,
            entry.week_start,
            entry.day_of_week,
            entry.shift_start,
            entry.shift_end,
            exclude_entry_id=entry.id,
        )
        if booking["booked"]:
            booking_conflict = booking
            continue
        if _has_overlapping_cover_request(db, staff_id, entry):
            continue
        return branch
    if booking_conflict is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Requested staff is already planned in "
                f"{booking_conflict['conflict_branch_name']} on {entry.day_of_week} "
                f"{_format_time(booking_conflict['conflict_shift_start'])}-"
                f"{_format_time(booking_conflict['conflict_shift_end'])}."
            ),
        )
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Requested staff must be available from another branch with no overlapping shift.",
    )


def _eligible_availability_for_entry(
    db: Session,
    staff_id: UUID,
    branch_id: UUID,
    entry: RosterEntry,
) -> StaffAvailability | None:
    day_number = DAYS.index(entry.day_of_week) + 1 if entry.day_of_week in DAYS else 0
    row = db.scalar(
        select(StaffAvailability).where(
            StaffAvailability.staff_user_id == staff_id,
            StaffAvailability.branch_id == branch_id,
            StaffAvailability.week_start_date == entry.week_start,
            StaffAvailability.day_of_week == day_number,
            StaffAvailability.submitted_at.is_not(None),
        ),
    )
    if row is None or not row.is_available:
        return None
    if row.preferred_start_time is None or row.preferred_end_time is None:
        return None
    if row.preferred_start_time > entry.shift_start or row.preferred_end_time < entry.shift_end:
        return None
    return row


def _has_overlapping_published_shift(
    db: Session,
    staff_id: UUID,
    entry: RosterEntry,
    exclude_entry_id: UUID | None = None,
) -> bool:
    return _is_user_booked_for_entry(db, staff_id, entry, exclude_entry_id)


def _is_user_booked_for_entry(
    db: Session,
    staff_id: UUID,
    entry: RosterEntry,
    exclude_entry_id: UUID | None = None,
    include_drafts: bool = True,
) -> bool:
    return (
        is_user_booked_for_time(
            db,
            staff_id,
            entry.week_start,
            entry.day_of_week,
            entry.shift_start,
            entry.shift_end,
            exclude_entry_id=exclude_entry_id,
            include_drafts=include_drafts,
        )["booked"]
        is True
    )


def is_user_booked_for_time(
    db: Session,
    user_id: UUID,
    week_start: date,
    day_of_week: str,
    shift_start: time,
    shift_end: time,
    exclude_branch_id: UUID | None = None,
    exclude_entry_id: UUID | None = None,
    include_drafts: bool = True,
) -> dict[str, str | bool | UUID | time | None]:
    statuses = ROSTER_BOOKING_BLOCKING_STATUSES if include_drafts else {"PUBLISHED"}
    query = select(RosterEntry).where(
        RosterEntry.staff_id == user_id,
        RosterEntry.week_start == week_start,
        RosterEntry.day_of_week == day_of_week,
        RosterEntry.status.in_(list(statuses)),
        RosterEntry.shift_start < shift_end,
        shift_start < RosterEntry.shift_end,
    ).options(joinedload(RosterEntry.branch))
    if exclude_branch_id is not None:
        query = query.where(RosterEntry.branch_id != exclude_branch_id)
    if exclude_entry_id is not None:
        query = query.where(RosterEntry.id != exclude_entry_id)
    entry = db.scalar(
        query.order_by(RosterEntry.status.asc(), RosterEntry.shift_start.asc()).limit(1),
    )
    if entry is None:
        return {
            "booked": False,
            "conflict_entry_id": None,
            "conflict_branch_id": None,
            "conflict_branch_name": None,
            "conflict_status": None,
            "conflict_role_name": None,
            "conflict_shift_start": None,
            "conflict_shift_end": None,
        }
    return {
        "booked": True,
        "conflict_entry_id": entry.id,
        "conflict_branch_id": entry.branch_id,
        "conflict_branch_name": entry.branch.name if entry.branch else "Branch",
        "conflict_status": entry.status,
        "conflict_role_name": entry.role_name,
        "conflict_shift_start": entry.shift_start,
        "conflict_shift_end": entry.shift_end,
    }


def _has_overlapping_cover_request(
    db: Session,
    staff_id: UUID,
    entry: RosterEntry,
    ignore_same_source_slot_branch_id: UUID | None = None,
) -> bool:
    query = select(RosterCoverRequest.id).where(
        RosterCoverRequest.requested_staff_id == staff_id,
        RosterCoverRequest.week_start == entry.week_start,
        RosterCoverRequest.day_of_week == entry.day_of_week,
        RosterCoverRequest.status.in_(
            list(ACTIVE_COVER_REQUEST_STATUSES | {"APPLIED"}),
        ),
        RosterCoverRequest.shift_start < entry.shift_end,
        entry.shift_start < RosterCoverRequest.shift_end,
    )
    if ignore_same_source_slot_branch_id is not None:
        query = query.where(
            RosterCoverRequest.source_branch_id != ignore_same_source_slot_branch_id,
        )
    return db.scalar(query) is not None


def _is_user_booked_for_candidate_search(
    db: Session,
    user_id: UUID,
    entry: RosterEntry,
    source_branch_id: UUID,
    exclude_entry_id: UUID | None = None,
) -> bool:
    booking = is_user_booked_for_time(
        db,
        user_id,
        entry.week_start,
        entry.day_of_week,
        entry.shift_start,
        entry.shift_end,
        exclude_entry_id=exclude_entry_id,
    )
    if booking["booked"] is not True:
        return False
    if booking["conflict_branch_id"] == source_branch_id:
        return False
    return True


def _normalize_roster_role(value: str | None) -> str:
    if not value:
        return ""
    cleaned = "".join(ch.lower() for ch in value.strip() if ch.isalnum())
    return cleaned


def _profile_supports_roster_role(profile: StaffProfile | None, role_name: str) -> bool:
    if profile is None:
        return False
    requested = _normalize_roster_role(role_name)
    if not requested:
        return False
    candidate_values: list[str] = []
    if isinstance(profile.trained_areas, list):
        candidate_values.extend(str(value) for value in profile.trained_areas if value is not None)
    if profile.trained_area:
        candidate_values.append(str(profile.trained_area))
    if not candidate_values:
        return False
    normalized_candidates = {
        _normalize_roster_role(value)
        for value in candidate_values
        if _normalize_roster_role(value)
    }
    normalized_candidates.update(
        _normalize_roster_role(TRAINED_AREA_LABELS.get(value, ""))
        for value in candidate_values
        if value in TRAINED_AREA_LABELS
    )
    label_to_code = {
        _normalize_roster_role(label): _normalize_roster_role(code)
        for code, label in TRAINED_AREA_LABELS.items()
    }
    if requested in label_to_code:
        normalized_candidates.add(label_to_code[requested])
    return requested in normalized_candidates


def _time_ranges_overlap(
    first_start: time,
    first_end: time,
    second_start: time,
    second_end: time,
) -> bool:
    return first_start < second_end and second_start < first_end


def _replacement_candidate_read(
    user: User,
    profile: StaffProfile | None,
    availability: StaffAvailability,
    branch: Branch,
    requires_request: bool,
) -> RosterReplacementCandidateRead:
    role_label = "Branch Manager" if user.role == UserRole.BRANCH_MANAGER else "Staff"
    trained_areas = _profile_trained_areas(profile)
    trained_area = _profile_trained_area_display(profile)
    if requires_request:
        return RosterReplacementCandidateRead(
            staff_id=user.id,
            staff_name=user.full_name,
            email=user.email,
            role_label=role_label,
            home_branch_id=branch.id,
            home_branch_name=branch.name,
            trained_areas=trained_areas,
            trained_area=trained_area,
            employment_type=profile.employment_type if profile else None,
            availability_start=availability.preferred_start_time,
            availability_end=availability.preferred_end_time,
            requires_request=True,
        )
    return RosterReplacementCandidateRead(
        staff_id=user.id,
        staff_name=user.full_name,
        email=user.email,
        role_label=role_label,
        branch_id=branch.id,
        branch_name=branch.name,
        trained_areas=trained_areas,
        trained_area=trained_area,
        employment_type=profile.employment_type if profile else None,
        availability_start=availability.preferred_start_time,
        availability_end=availability.preferred_end_time,
        already_scheduled=False,
        conflict_reason=None,
        requires_request=False,
    )


def _cover_request_load_options():
    return (
        joinedload(RosterCoverRequest.source_branch),
        joinedload(RosterCoverRequest.target_branch),
        joinedload(RosterCoverRequest.requested_staff),
        joinedload(RosterCoverRequest.original_staff),
        joinedload(RosterCoverRequest.requested_by),
        joinedload(RosterCoverRequest.home_manager_decision_user),
        joinedload(RosterCoverRequest.ops_decision_user),
    )


def _cover_requests_by_entry_id(
    db: Session,
    branch_id: UUID,
    week_start: date,
) -> dict[UUID, RosterCoverRequest]:
    requests = db.scalars(
        select(RosterCoverRequest)
        .where(
            RosterCoverRequest.source_branch_id == branch_id,
            RosterCoverRequest.week_start == week_start,
            RosterCoverRequest.status != "CANCELLED",
        )
        .options(*_cover_request_load_options()),
    ).all()
    return {request.roster_entry_id: request for request in requests}


def _get_cover_request_or_404(db: Session, request_id: UUID) -> RosterCoverRequest:
    cover_request = db.scalar(
        select(RosterCoverRequest)
        .where(RosterCoverRequest.id == request_id)
        .options(*_cover_request_load_options()),
    )
    if cover_request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cover request not found.",
        )
    return cover_request


def _cover_request_read(db: Session, request: RosterCoverRequest) -> RosterCoverRequestRead:
    requested_staff = request.requested_staff
    requested_staff_is_home_manager = _is_active_branch_manager_assigned(
        db,
        request.requested_staff_id,
        request.target_branch_id,
    )
    return RosterCoverRequestRead(
        id=request.id,
        source_branch_id=request.source_branch_id,
        source_branch_name=request.source_branch.name if request.source_branch else "Branch",
        target_branch_id=request.target_branch_id,
        target_branch_name=request.target_branch.name if request.target_branch else "Branch",
        roster_entry_id=request.roster_entry_id,
        requested_staff_id=request.requested_staff_id,
        requested_staff_name=(
            requested_staff.full_name if requested_staff else "Staff"
        ),
        requested_staff_role_label=(
            "Branch Manager"
            if requested_staff and requested_staff.role == UserRole.BRANCH_MANAGER
            else "Staff"
        ),
        requested_staff_is_home_manager=requested_staff_is_home_manager,
        original_staff_id=request.original_staff_id,
        original_staff_name=(
            request.original_staff.full_name if request.original_staff else "Staff"
        ),
        role_name=request.role_name,
        week_start=request.week_start,
        day_of_week=request.day_of_week,
        shift_start=request.shift_start,
        shift_end=request.shift_end,
        reason=request.reason,
        requested_by_id=request.requested_by_id,
        requested_by_name=request.requested_by.full_name if request.requested_by else "Manager",
        status=request.status,
        staff_decision=request.staff_decision,
        staff_decision_at=request.staff_decision_at,
        staff_decision_note=request.staff_decision_note,
        home_manager_decision=request.home_manager_decision,
        home_manager_decision_by=request.home_manager_decision_by,
        home_manager_decision_by_name=(
            request.home_manager_decision_user.full_name
            if request.home_manager_decision_user
            else None
        ),
        home_manager_decision_at=request.home_manager_decision_at,
        home_manager_decision_note=request.home_manager_decision_note,
        ops_decision=request.ops_decision,
        ops_decision_by=request.ops_decision_by,
        ops_decision_by_name=(
            request.ops_decision_user.full_name if request.ops_decision_user else None
        ),
        ops_decision_at=request.ops_decision_at,
        ops_decision_note=request.ops_decision_note,
        applied_at=request.applied_at,
        created_at=request.created_at,
        updated_at=request.updated_at,
    )


def _all_cover_request_approvals_complete(request: RosterCoverRequest) -> bool:
    return (
        request.staff_decision == "APPROVED"
        and request.home_manager_decision == "APPROVED"
    )


def _pending_cover_request_status(request: RosterCoverRequest) -> str:
    return "PENDING"


def _apply_cover_request(
    db: Session,
    request: RosterCoverRequest,
    actor_user: User,
) -> None:
    entry = _get_cover_request_linked_entry_or_404(db, request)
    if _eligible_availability_for_entry(
        db,
        request.requested_staff_id,
        request.target_branch_id,
        entry,
    ) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Requested staff is no longer available for the full shift.",
        )
    if _is_user_booked_for_entry(
        db,
        request.requested_staff_id,
        entry,
        exclude_entry_id=entry.id,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Requested staff now has an overlapping planned shift.",
        )

    source_branch = request.source_branch or _get_branch_or_404(db, request.source_branch_id)
    old_staff = request.original_staff
    new_staff = request.requested_staff
    was_published = entry.status == "PUBLISHED"
    entry.staff_id = request.requested_staff_id
    if entry.status in {"CROSS_BRANCH_PENDING", "DRAFT", "UPDATE_DRAFT"}:
        entry.status = "CROSS_BRANCH_CONFIRMED"
    entry.updated_by = actor_user.id
    request.status = "APPLIED"
    request.applied_at = datetime.now(UTC)
    if was_published:
        _notify_shift_removed(db, entry, source_branch, old_staff)
        _notify_shift_assigned(db, entry, source_branch, new_staff)
    _notify_cover_request_applied(db, request)


def _mark_cross_branch_entry_rejected(
    db: Session,
    request: RosterCoverRequest,
) -> None:
    entry = db.get(RosterEntry, request.roster_entry_id)
    if entry and entry.status == "CROSS_BRANCH_PENDING":
        entry.status = "CROSS_BRANCH_REJECTED"
        entry.updated_by = request.requested_by_id


def _assigned_branch_ids(db: Session, user_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == user_id,
            ),
        ).all(),
    )


def _is_assigned_to_any_branch(
    db: Session,
    user_id: UUID,
    branch_ids: list[UUID],
) -> bool:
    return (
        db.scalar(
            select(UserBranchAssignment.id).where(
                UserBranchAssignment.user_id == user_id,
                UserBranchAssignment.branch_id.in_(branch_ids),
            ),
        )
        is not None
    )


def _is_active_branch_manager_assigned(
    db: Session,
    user_id: UUID,
    branch_id: UUID,
) -> bool:
    return (
        db.scalar(
            select(User.id)
            .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
            .where(
                User.id == user_id,
                User.role == UserRole.BRANCH_MANAGER,
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
                UserBranchAssignment.branch_id == branch_id,
            ),
        )
        is not None
    )


def _cover_request_recipient_ids(db: Session, request: RosterCoverRequest) -> list[UUID]:
    recipient_ids = [request.requested_staff_id, request.requested_by_id]
    recipient_ids.extend(get_assigned_branch_manager_user_ids(db, request.source_branch_id))
    recipient_ids.extend(get_assigned_branch_manager_user_ids(db, request.target_branch_id))
    return list(dict.fromkeys(recipient_ids))


def _cover_request_ops_recipient_ids(
    db: Session,
    request: RosterCoverRequest,
) -> list[UUID]:
    recipient_ids: list[UUID] = []
    recipient_ids.extend(get_assigned_operations_manager_user_ids(db, request.source_branch_id))
    recipient_ids.extend(get_assigned_operations_manager_user_ids(db, request.target_branch_id))
    return list(dict.fromkeys(recipient_ids))


def _notify_shift_removed(
    db: Session,
    entry: RosterEntry,
    branch: Branch,
    staff_user: User | None,
) -> None:
    if staff_user is None:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "ROSTER_SHIFT_REMOVED",
            "title": "Roster Shift Removed",
            "message": (
                f"Your shift on {entry.day_of_week} "
                f"{_format_time(entry.shift_start)}-{_format_time(entry.shift_end)} "
                f"at {branch.name} has been removed."
            ),
            "severity": "INFO",
            "target_url": _roster_notification_target(staff_user, branch.id, entry.week_start),
            "dedupe_key": (
                f"ROSTER_SHIFT_REMOVED:{entry.id}:{staff_user.id}:"
                f"{datetime.now(UTC).isoformat()}"
            ),
        },
        [staff_user.id],
    )


def _notify_shift_assigned(
    db: Session,
    entry: RosterEntry,
    branch: Branch,
    staff_user: User | None,
) -> None:
    if staff_user is None:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "ROSTER_SHIFT_ASSIGNED",
            "title": "Roster Shift Assigned",
            "message": (
                f"You have been assigned a shift on {entry.day_of_week} "
                f"{_format_time(entry.shift_start)}-{_format_time(entry.shift_end)} "
                f"at {branch.name}."
            ),
            "severity": "INFO",
            "target_url": _roster_notification_target(staff_user, branch.id, entry.week_start),
            "dedupe_key": (
                f"ROSTER_SHIFT_ASSIGNED:{entry.id}:{staff_user.id}:"
                f"{datetime.now(UTC).isoformat()}"
            ),
        },
        [staff_user.id],
    )


def _notify_shift_updated(
    db: Session,
    branch_id: UUID,
    week_start: date,
    change: RosterPublishedChangeRead,
) -> int:
    staff_user = db.get(User, change.staff_id)
    if staff_user is None or change.old_shift is None or change.new_shift is None:
        return 0
    if (
        change.old_shift.shift_start != change.new_shift.shift_start
        or change.old_shift.shift_end != change.new_shift.shift_end
    ):
        message = (
            f"Your {change.day_of_week} shift changed from "
            f"{_format_time(change.old_shift.shift_start)}-"
            f"{_format_time(change.old_shift.shift_end)} to "
            f"{_format_time(change.new_shift.shift_start)}-"
            f"{_format_time(change.new_shift.shift_end)}."
        )
    elif change.old_shift.role_name != change.new_shift.role_name:
        message = (
            f"Your {change.day_of_week} role changed from "
            f"{change.old_shift.role_name} to {change.new_shift.role_name}."
        )
    else:
        message = f"Your {change.day_of_week} roster shift was updated."
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch_id,
            "type": "ROSTER_SHIFT_UPDATED",
            "title": "Roster Updated",
            "message": message,
            "severity": "INFO",
            "target_url": _roster_notification_target(
                staff_user,
                branch_id,
                week_start,
            ),
            "dedupe_key": (
                f"ROSTER_SHIFT_UPDATED:{branch_id}:{change.staff_id}:"
                f"{datetime.now(UTC).isoformat()}"
            ),
        },
        [change.staff_id],
    )
    return 1


def _notify_published_roster_changes(
    db: Session,
    branch_id: UUID,
    week_start: date,
    changes: list[RosterPublishedChangeRead],
) -> int:
    sent = 0
    branch = _get_branch_or_404(db, branch_id)
    for change in changes:
        is_replaced_removed = (
            change.type == "REPLACED"
            and change.old_shift is not None
            and change.staff_id == change.old_shift.staff_id
        )
        is_replaced_assigned = (
            change.type == "REPLACED"
            and change.new_shift is not None
            and change.staff_id == change.new_shift.staff_id
        )
        if (change.type == "REMOVED" or is_replaced_removed) and change.old_shift:
            staff_user = db.get(User, change.staff_id)
            if staff_user is None:
                continue
            create_notification_with_recipients(
                db,
                {
                    "branch_id": branch_id,
                    "type": "ROSTER_SHIFT_REMOVED",
                    "title": "Roster Updated",
                    "message": (
                        f"Your {change.old_shift.day_of_week} "
                        f"{_format_time(change.old_shift.shift_start)}-"
                        f"{_format_time(change.old_shift.shift_end)} "
                        f"{change.old_shift.role_name} shift has been removed."
                    ),
                    "severity": "INFO",
                    "target_url": _roster_notification_target(
                        staff_user,
                        branch_id,
                        week_start,
                    ),
                    "dedupe_key": (
                        f"ROSTER_SHIFT_REMOVED:{branch_id}:{change.staff_id}:"
                        f"{datetime.now(UTC).isoformat()}"
                    ),
                },
                [change.staff_id],
            )
            sent += 1
        elif (change.type == "ADDED" or is_replaced_assigned) and change.new_shift:
            staff_user = db.get(User, change.staff_id)
            if staff_user is None:
                continue
            create_notification_with_recipients(
                db,
                {
                    "branch_id": branch_id,
                    "type": "ROSTER_SHIFT_ASSIGNED",
                    "title": "Roster Updated",
                    "message": (
                        f"You have been assigned {change.new_shift.day_of_week} "
                        f"{_format_time(change.new_shift.shift_start)}-"
                        f"{_format_time(change.new_shift.shift_end)} as "
                        f"{change.new_shift.role_name}."
                    ),
                    "severity": "INFO",
                    "target_url": _roster_notification_target(
                        staff_user,
                        branch_id,
                        week_start,
                    ),
                    "dedupe_key": (
                        f"ROSTER_SHIFT_ASSIGNED:{branch_id}:{change.staff_id}:"
                        f"{datetime.now(UTC).isoformat()}"
                    ),
                },
                [change.staff_id],
            )
            sent += 1
        elif change.type == "UPDATED":
            sent += _notify_shift_updated(db, branch.id, week_start, change)
    return sent


def _notify_cover_request_created(db: Session, request: RosterCoverRequest) -> None:
    requested_staff = db.get(User, request.requested_staff_id)
    requested_user_is_home_manager = _is_active_branch_manager_assigned(
        db,
        request.requested_staff_id,
        request.target_branch_id,
    )
    source_branch = request.source_branch or _get_branch_or_404(db, request.source_branch_id)
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST",
            "title": "Roster Cover Request",
            "message": (
                (
                    f"You have been requested to work at {source_branch.name}. "
                    "Your approval will also confirm home branch approval. "
                )
                if requested_user_is_home_manager
                else ""
            )
            + (
                f"Cover requested for {request.role_name} on {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)}."
            ),
            "severity": "WARNING",
            "target_url": (
                "/branch-manager/cover-requests"
                if requested_staff and requested_staff.role == UserRole.BRANCH_MANAGER
                else "/staff/requests"
            ),
            "dedupe_key": f"ROSTER_COVER_REQUEST:{request.id}:created",
        },
        [request.requested_staff_id],
    )
    if requested_user_is_home_manager:
        return
    home_manager_recipients = get_assigned_branch_manager_user_ids(
        db,
        request.target_branch_id,
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST",
            "title": "Roster Cover Request",
            "message": (
                f"Cover approval needed for {request.role_name} on {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)}."
            ),
            "severity": "WARNING",
            "target_url": "/branch-manager/cover-requests",
            "dedupe_key": f"ROSTER_COVER_REQUEST:{request.id}:managers",
        },
        home_manager_recipients,
    )


def _notify_cover_request_approved_step(
    db: Session,
    request: RosterCoverRequest,
    actor_user: User,
) -> None:
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST_APPROVED",
            "title": "Cover Request Approval Updated",
            "message": (
                f"{actor_user.full_name} approved cover for {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)}."
            ),
            "severity": "INFO",
            "target_url": "/branch-manager/cover-requests",
            "dedupe_key": f"ROSTER_COVER_REQUEST_APPROVED:{request.id}:{actor_user.id}",
        },
        _cover_request_recipient_ids(db, request),
    )


def _notify_cover_request_rejected(db: Session, request: RosterCoverRequest) -> None:
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST_REJECTED",
            "title": "Cover Request Rejected",
            "message": (
                f"Cover request for {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)} "
                "was rejected."
            ),
            "severity": "WARNING",
            "target_url": "/branch-manager/cover-requests",
            "dedupe_key": f"ROSTER_COVER_REQUEST_REJECTED:{request.id}",
        },
        _cover_request_recipient_ids(db, request),
    )


def _notify_cover_request_cancelled_for_roster_delete(
    db: Session,
    request: RosterCoverRequest,
) -> None:
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST_REJECTED",
            "title": "Cover Request Cancelled",
            "message": (
                f"Cross-branch request for {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)} "
                "was cancelled because the roster was deleted."
            ),
            "severity": "WARNING",
            "target_url": "/branch-manager/cover-requests",
            "dedupe_key": f"ROSTER_COVER_REQUEST_CANCELLED:{request.id}",
        },
        _cover_request_recipient_ids(db, request),
    )


def _notify_cover_request_applied(db: Session, request: RosterCoverRequest) -> None:
    source_branch = request.source_branch or _get_branch_or_404(db, request.source_branch_id)
    home_branch = request.target_branch or _get_branch_or_404(db, request.target_branch_id)
    requested_staff_name = (
        request.requested_staff.full_name if request.requested_staff else "Replacement staff"
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST_APPLIED",
            "title": "Cover Request Applied",
            "message": (
                f"{requested_staff_name} from {home_branch.name} will cover "
                f"{source_branch.name} on {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)} "
                "after staff and home Branch Manager approval."
            ),
            "severity": "SUCCESS",
            "target_url": (
                f"/branch-manager/roster?branchId={request.source_branch_id}"
                f"&week_start={request.week_start.isoformat()}"
            ),
            "dedupe_key": f"ROSTER_COVER_REQUEST_APPLIED:{request.id}",
        },
        _cover_request_recipient_ids(db, request),
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": request.source_branch_id,
            "type": "ROSTER_COVER_REQUEST_APPLIED",
            "title": "Cross-Branch Cover Applied",
            "message": (
                f"{requested_staff_name} from {home_branch.name} will cover "
                f"{source_branch.name} on {request.day_of_week} "
                f"{_format_time(request.shift_start)}-{_format_time(request.shift_end)}."
            ),
            "severity": "INFO",
            "target_url": "/operations-manager/cover-requests",
            "dedupe_key": f"ROSTER_COVER_REQUEST_APPLIED:{request.id}:ops",
        },
        _cover_request_ops_recipient_ids(db, request),
    )


def _roster_notification_target(user: User, branch_id: UUID, week_start: date) -> str:
    if user.role == UserRole.BRANCH_MANAGER:
        return f"/branch-manager/roster?branchId={branch_id}&week_start={week_start.isoformat()}"
    return "/staff/roster"


def _validate_publish(
    db: Session,
    branch_id: UUID,
    entries: list[RosterEntry],
    shift_config: list[ShiftConfigRead],
    availability: dict[tuple[UUID, str], RosterAvailabilityRead],
) -> list[RosterValidationIssue]:
    issues: list[RosterValidationIssue] = []
    entries_by_day_role: dict[tuple[str, str], list[RosterEntry]] = defaultdict(list)
    entries_by_staff: dict[UUID, list[RosterEntry]] = defaultdict(list)
    entries_by_staff_day: dict[tuple[UUID, str], list[RosterEntry]] = defaultdict(list)
    for entry in entries:
        entries_by_day_role[(entry.day_of_week, entry.role_name)].append(entry)
        entries_by_staff[entry.staff_id].append(entry)
        entries_by_staff_day[(entry.staff_id, entry.day_of_week)].append(entry)

    for day in DAYS:
        day_type = _day_type_for_day(day)
        for role in _mandatory_roles_for_day_type(shift_config, day_type):
            if not entries_by_day_role.get((day, role)):
                issues.append(
                    RosterValidationIssue(
                        level="ERROR",
                        code="MISSING_MANDATORY_ROLE",
                        message=f"{day}: {role} must have at least one assignment.",
                    ),
                )

    for staff_id, staff_entries in entries_by_staff.items():
        weekly_hours = sum(float(entry.hours) for entry in staff_entries)
        if weekly_hours > 48:
            issues.append(
                RosterValidationIssue(
                    level="WARNING",
                    code="STAFF_OVER_48_HOURS",
                    message=f"{staff_entries[0].staff.full_name} is scheduled for {weekly_hours:.1f}h.",
                ),
            )

    for (staff_id, day), staff_day_entries in entries_by_staff_day.items():
        if len(staff_day_entries) > 1:
            issues.append(
                RosterValidationIssue(
                    level="WARNING",
                    code="STAFF_MULTIPLE_ROLES_SAME_DAY",
                    message=f"{staff_day_entries[0].staff.full_name} has multiple roles on {day}.",
                ),
            )
        for index, entry in enumerate(staff_day_entries):
            for other_entry in staff_day_entries[index + 1:]:
                if _time_ranges_overlap(
                    entry.shift_start,
                    entry.shift_end,
                    other_entry.shift_start,
                    other_entry.shift_end,
                ):
                    issues.append(
                        RosterValidationIssue(
                            level="ERROR",
                            code="STAFF_OVERLAPPING_SHIFTS",
                            message=(
                                f"{entry.staff.full_name} has overlapping shifts on {day}: "
                                f"{_format_time(entry.shift_start)}-{_format_time(entry.shift_end)} "
                                f"and {_format_time(other_entry.shift_start)}-"
                                f"{_format_time(other_entry.shift_end)}."
                            ),
                        ),
                    )

    for entry in entries:
        availability_row, availability_branch = _availability_for_roster_entry(
            db,
            branch_id,
            entry,
            availability,
        )
        availability_branch_name = availability_branch.name if availability_branch else "assigned branch"
        staff_name = entry.staff.full_name if entry.staff else "Staff"
        if availability_row is None or not availability_row.submitted:
            issues.append(
                RosterValidationIssue(
                    level="ERROR",
                    code="STAFF_AVAILABILITY_NOT_SUBMITTED",
                    message=(
                        f"{staff_name} has not submitted availability for "
                        f"{availability_branch_name} for this week."
                    ),
                ),
            )
        elif not availability_row.available:
            issues.append(
                RosterValidationIssue(
                    level="ERROR",
                    code="STAFF_UNAVAILABLE_ASSIGNED",
                    message=(
                        f"{staff_name} marked {entry.day_of_week} as unavailable "
                        f"in {availability_branch_name}."
                    ),
                ),
            )
        elif availability_row.start_time is None or availability_row.end_time is None:
            issues.append(
                RosterValidationIssue(
                    level="WARNING",
                    code="STAFF_AVAILABILITY_INCOMPLETE",
                    message=(
                        f"{staff_name} availability time is incomplete on "
                        f"{entry.day_of_week} in {availability_branch_name}."
                    ),
                ),
            )
        elif (
            availability_row.start_time > entry.shift_start
            or availability_row.end_time < entry.shift_end
        ):
            issues.append(
                RosterValidationIssue(
                    level="WARNING",
                    code="STAFF_AVAILABILITY_PARTIAL_TIME",
                    message=(
                        f"{staff_name} is available {_format_time(availability_row.start_time)}-"
                        f"{_format_time(availability_row.end_time)} in "
                        f"{availability_branch_name}, "
                        f"but assigned {_format_time(entry.shift_start)}-{_format_time(entry.shift_end)}."
                    ),
                ),
            )
    issues.extend(_cross_branch_booking_issues(entries, availability))

    return issues


def _cross_branch_booking_issues(
    entries: list[RosterEntry],
    availability: dict[tuple[UUID, str], RosterAvailabilityRead],
) -> list[RosterValidationIssue]:
    issues: list[RosterValidationIssue] = []
    for entry in entries:
        availability_row = availability.get((entry.staff_id, entry.day_of_week))
        if availability_row is None:
            continue
        staff_name = entry.staff.full_name if entry.staff else "Staff"
        for booking in availability_row.bookings:
            if _time_ranges_overlap(
                booking.shift_start,
                booking.shift_end,
                entry.shift_start,
                entry.shift_end,
            ):
                issues.append(
                    RosterValidationIssue(
                        level="ERROR",
                        code="STAFF_CROSS_BRANCH_BOOKING_CONFLICT",
                        message=(
                            f"{staff_name} is already planned in "
                            f"{booking.branch_name} {booking.status.lower().replace('_', ' ')} "
                            f"on {entry.day_of_week} "
                            f"{_format_time(booking.shift_start)}-"
                            f"{_format_time(booking.shift_end)}."
                        ),
                    ),
                )
                break
    return issues


def _availability_for_roster_entry(
    db: Session,
    roster_branch_id: UUID,
    entry: RosterEntry,
    availability: dict[tuple[UUID, str], RosterAvailabilityRead],
) -> tuple[RosterAvailabilityRead | None, Branch | None]:
    availability_branch = _availability_branch_for_roster_entry(
        db,
        roster_branch_id,
        entry,
    )
    if availability_branch is None:
        return availability.get((entry.staff_id, entry.day_of_week)), None

    day_number = DAYS.index(entry.day_of_week) + 1 if entry.day_of_week in DAYS else 0
    row = db.scalar(
        select(StaffAvailability).where(
            StaffAvailability.staff_user_id == entry.staff_id,
            StaffAvailability.branch_id == availability_branch.id,
            StaffAvailability.week_start_date == entry.week_start,
            StaffAvailability.day_of_week == day_number,
        ),
    )
    bookings = availability.get((entry.staff_id, entry.day_of_week))
    if row is None:
        return (
            RosterAvailabilityRead(
                staff_id=entry.staff_id,
                staff_name=entry.staff.full_name if entry.staff else "Staff",
                day_of_week=entry.day_of_week,
                available=False,
                start_time=None,
                end_time=None,
                note=None,
                submitted=False,
                bookings=bookings.bookings if bookings else [],
            ),
            availability_branch,
        )
    return (
        RosterAvailabilityRead(
            staff_id=entry.staff_id,
            staff_name=entry.staff.full_name if entry.staff else "Staff",
            day_of_week=entry.day_of_week,
            available=row.is_available,
            start_time=row.preferred_start_time,
            end_time=row.preferred_end_time,
            note=row.note,
            submitted=row.submitted_at is not None,
            bookings=bookings.bookings if bookings else [],
        ),
        availability_branch,
    )


def _availability_branch_for_roster_entry(
    db: Session,
    roster_branch_id: UUID,
    entry: RosterEntry,
) -> Branch | None:
    cover_request = db.scalar(
        select(RosterCoverRequest)
        .where(
            RosterCoverRequest.roster_entry_id == entry.id,
            RosterCoverRequest.status != "CANCELLED",
        )
        .options(joinedload(RosterCoverRequest.target_branch)),
    )
    if cover_request and cover_request.target_branch:
        return cover_request.target_branch

    if _is_user_assigned_to_branch(db, entry.staff_id, roster_branch_id):
        return _get_branch_or_404(db, roster_branch_id)

    assignment = db.execute(
        select(UserBranchAssignment, Branch)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .where(
            UserBranchAssignment.user_id == entry.staff_id,
            Branch.is_active.is_(True),
        )
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    ).first()
    if assignment is None:
        return None
    _user_branch_assignment, branch = assignment
    return branch


def _is_user_assigned_to_branch(
    db: Session,
    user_id: UUID,
    branch_id: UUID,
) -> bool:
    return (
        db.scalar(
            select(UserBranchAssignment.id).where(
                UserBranchAssignment.user_id == user_id,
                UserBranchAssignment.branch_id == branch_id,
            ),
        )
        is not None
    )


def _notify_roster_staff(
    db: Session,
    branch_id: UUID,
    week_start: date,
    entries: list[RosterEntry],
) -> int:
    staff_ids = [
        entry.staff_id
        for entry in entries
        if entry.staff and entry.staff.role == UserRole.STAFF
    ]
    unique_staff_ids = list(dict.fromkeys(staff_ids))
    sent = 0
    for staff_id in unique_staff_ids:
        create_notification_with_recipients(
            db,
            {
                "branch_id": branch_id,
                "type": "ROSTER_PUBLISHED",
                "title": "Roster Published",
                "message": f"Your roster for week of {week_start.isoformat()} has been published.",
                "severity": "INFO",
                "target_url": "/staff/roster",
                "dedupe_key": f"ROSTER_PUBLISHED:{branch_id}:{week_start.isoformat()}:{staff_id}",
            },
            [staff_id],
        )
        sent += 1
    return sent


def _notify_roster_cancelled(
    db: Session,
    branch: Branch,
    actor_user: User,
    week_start: date,
    entries: list[RosterEntry],
) -> int:
    staff_ids = list(dict.fromkeys(entry.staff_id for entry in entries))
    for staff_id in staff_ids:
        staff_user = db.get(User, staff_id)
        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.id,
                "type": "ROSTER_CANCELLED",
                "title": "Roster Cancelled",
                "message": (
                    f"Your roster for week of {week_start.isoformat()} has been "
                    "cancelled. Please contact your Branch Manager."
                ),
                "severity": "WARNING",
                "target_url": (
                    _roster_notification_target(staff_user, branch.id, week_start)
                    if staff_user
                    else "/staff/roster"
                ),
                "dedupe_key": (
                    f"ROSTER_CANCELLED:{branch.id}:{week_start.isoformat()}:{staff_id}"
                ),
            },
            [staff_id],
        )
    ops_ids = get_assigned_operations_manager_user_ids(db, branch.id)
    if ops_ids:
        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.id,
                "type": "ROSTER_CANCELLED",
                "title": "Roster Cancelled",
                "message": (
                    f"Roster for {branch.name} week of {week_start.isoformat()} "
                    f"was cancelled by {actor_user.full_name}."
                ),
                "severity": "WARNING",
                "target_url": f"/operations-manager/cover-requests",
                "dedupe_key": f"ROSTER_CANCELLED:{branch.id}:{week_start.isoformat()}:ops",
            },
            ops_ids,
        )
    return len(staff_ids)


def _availability_map(
    db: Session,
    branch_id: UUID,
    week_start: date,
) -> dict[tuple[UUID, str], RosterAvailabilityRead]:
    return {
        (row.staff_id, row.day_of_week): row
        for row in get_roster_availability_for_validation(db, branch_id, week_start)
    }


def get_roster_availability_for_validation(
    db: Session,
    branch_id: UUID,
    week_start: date,
) -> list[RosterAvailabilityRead]:
    assigned_staff = _active_roster_people(db, branch_id)
    source_rows = db.scalars(
        select(StaffAvailability).where(
            StaffAvailability.branch_id == branch_id,
            StaffAvailability.week_start_date == week_start,
        ),
    ).all()
    cross_rows = db.execute(
        select(StaffAvailability, User)
        .join(User, User.id == StaffAvailability.staff_user_id)
        .join(Branch, Branch.id == StaffAvailability.branch_id)
        .join(
            UserBranchAssignment,
            (UserBranchAssignment.user_id == User.id)
            & (UserBranchAssignment.branch_id == StaffAvailability.branch_id),
        )
        .where(
            StaffAvailability.branch_id != branch_id,
            StaffAvailability.week_start_date == week_start,
            StaffAvailability.submitted_at.is_not(None),
            Branch.is_active.is_(True),
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        ),
    ).all()
    cross_staff_by_id = {user.id: user for _row, user in cross_rows}
    staff_ids = list(
        dict.fromkeys([staff_user.id for staff_user in assigned_staff] + list(cross_staff_by_id)),
    )
    bookings_by_staff_day = _reserved_bookings_by_staff_day(
        db,
        staff_ids,
        week_start,
        exclude_branch_id=branch_id,
    )
    rows_by_staff_day = {
        (row.staff_user_id, row.day_of_week): row for row in source_rows
    }
    submitted_staff_ids = {
        row.staff_user_id for row in source_rows if row.submitted_at is not None
    }
    reads: list[RosterAvailabilityRead] = []
    for staff_user in assigned_staff:
        for day_number, day_name in enumerate(DAYS, start=1):
            row = rows_by_staff_day.get((staff_user.id, day_number))
            reads.append(
                RosterAvailabilityRead(
                    staff_id=staff_user.id,
                    staff_name=staff_user.full_name,
                    day_of_week=day_name,
                    available=row.is_available if row else False,
                    start_time=row.preferred_start_time if row else None,
                    end_time=row.preferred_end_time if row else None,
                    note=row.note if row else None,
                    submitted=staff_user.id in submitted_staff_ids,
                    bookings=bookings_by_staff_day.get((staff_user.id, day_name), []),
                ),
            )
    assigned_staff_ids = {staff_user.id for staff_user in assigned_staff}
    for row, staff_user in cross_rows:
        if staff_user.id in assigned_staff_ids:
            continue
        day_name = DAYS[row.day_of_week - 1] if 1 <= row.day_of_week <= 7 else "MON"
        reads.append(
            RosterAvailabilityRead(
                staff_id=staff_user.id,
                staff_name=staff_user.full_name,
                day_of_week=day_name,
                available=row.is_available,
                start_time=row.preferred_start_time,
                end_time=row.preferred_end_time,
                note=row.note,
                submitted=True,
                bookings=bookings_by_staff_day.get((staff_user.id, day_name), []),
            ),
        )
    return reads


def _reserved_bookings_by_staff_day(
    db: Session,
    staff_ids: list[UUID],
    week_start: date,
    exclude_branch_id: UUID | None = None,
) -> dict[tuple[UUID, str], list[RosterBookingRead]]:
    if not staff_ids:
        return {}
    query = (
        select(RosterEntry)
        .where(
            RosterEntry.staff_id.in_(staff_ids),
            RosterEntry.week_start == week_start,
            RosterEntry.status.in_(list(ROSTER_BOOKING_BLOCKING_STATUSES)),
        )
        .options(joinedload(RosterEntry.branch))
    )
    if exclude_branch_id is not None:
        query = query.where(RosterEntry.branch_id != exclude_branch_id)
    bookings: dict[tuple[UUID, str], list[RosterBookingRead]] = defaultdict(list)
    for entry in db.scalars(query).all():
        bookings[(entry.staff_id, entry.day_of_week)].append(
            RosterBookingRead(
                entry_id=entry.id,
                branch_id=entry.branch_id,
                branch_name=entry.branch.name if entry.branch else "Branch",
                branch_code=entry.branch.code if entry.branch else "",
                status=entry.status,
                day_of_week=entry.day_of_week,
                role_name=entry.role_name,
                shift_start=entry.shift_start,
                shift_end=entry.shift_end,
            ),
        )
    return bookings


def _mandatory_roles_for_day_type(
    shift_config: list[ShiftConfigRead],
    day_type: str,
) -> list[str]:
    active_config = {
        item.role_name: item
        for item in shift_config
        if item.day_type == day_type and item.is_active
    }
    roles = list(MANDATORY_ROLES)
    runner = active_config.get("Runner")
    if runner and runner.is_active:
        roles.append("Runner")
    return roles


def _week_entries(
    db: Session,
    branch_id: UUID,
    week_start: date,
    status_filter: str | list[str] | None = None,
) -> list[RosterEntry]:
    query = (
        select(RosterEntry)
        .where(RosterEntry.branch_id == branch_id, RosterEntry.week_start == week_start)
        .options(joinedload(RosterEntry.staff))
        .order_by(RosterEntry.day_of_week.asc(), RosterEntry.role_name.asc())
    )
    if status_filter is not None:
        if isinstance(status_filter, list):
            query = query.where(RosterEntry.status.in_(status_filter))
        else:
            query = query.where(RosterEntry.status == status_filter)
    else:
        query = query.where(RosterEntry.status != "SUPERSEDED")
    return list(db.scalars(query).all())


def _week_status(entries: list[RosterEntry]) -> str:
    if not entries:
        return "NOT_STARTED"
    if all(entry.status == "PUBLISHED" for entry in entries):
        return "PUBLISHED"
    return "DRAFT"


def _has_published_entries(db: Session, branch_id: UUID, week_start: date) -> bool:
    return (
        db.scalar(
            select(RosterEntry.id).where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.week_start == week_start,
                RosterEntry.status == "PUBLISHED",
            ),
        )
        is not None
    )


def _saved_shift_configs(db: Session, branch_id: UUID) -> list[ShiftConfig]:
    return list(
        db.scalars(
            select(ShiftConfig).where(ShiftConfig.branch_id == branch_id),
        ).all(),
    )


def _sort_shift_configs(rows: list[ShiftConfig]) -> list[ShiftConfig]:
    role_order = {role: index for index, role in enumerate(ROSTER_ROLES)}
    day_order = {"WEEKDAY": 0, "WEEKEND": 1}
    return sorted(
        rows,
        key=lambda row: (
            day_order.get(row.day_type, 99),
            role_order.get(row.role_name, 99),
        ),
    )


def _default_shift_config_reads(branch_id: UUID) -> list[ShiftConfigRead]:
    reads: list[ShiftConfigRead] = []
    for day_type in ("WEEKDAY", "WEEKEND"):
        for role_name in ROSTER_ROLES:
            start, end, is_active = DEFAULT_SHIFT_CONFIG[role_name]
            reads.append(
                ShiftConfigRead(
                    id=None,
                    branch_id=branch_id,
                    role_name=role_name,
                    day_type=day_type,
                    default_start_time=_parse_time(start),
                    default_end_time=_parse_time(end),
                    is_active=is_active,
                ),
            )
    return reads


def _merged_shift_config_reads(
    branch_id: UUID,
    saved_rows: list[ShiftConfig],
) -> list[ShiftConfigRead]:
    saved_by_key = {
        (row.role_name, row.day_type): row
        for row in saved_rows
        if _is_roster_role(row.role_name) and row.day_type in DAY_TYPES
    }
    reads: list[ShiftConfigRead] = []
    for default_config in _default_shift_config_reads(branch_id):
        saved = saved_by_key.get((default_config.role_name, default_config.day_type))
        reads.append(_shift_config_read(saved) if saved else default_config)
    return reads


def _shift_config_read(row: ShiftConfig) -> ShiftConfigRead:
    return ShiftConfigRead(
        id=row.id,
        branch_id=row.branch_id,
        role_name=row.role_name,
        day_type=row.day_type,
        default_start_time=row.default_start_time,
        default_end_time=row.default_end_time,
        is_active=row.is_active,
    )


def _entry_read(
    row: RosterEntry,
    cover_request: RosterCoverRequest | None = None,
) -> RosterEntryRead:
    return RosterEntryRead(
        id=row.id,
        branch_id=row.branch_id,
        week_start=row.week_start,
        day_of_week=row.day_of_week,
        role_name=row.role_name,
        staff_id=row.staff_id,
        staff_name=row.staff.full_name if row.staff else "Staff",
        shift_start=row.shift_start,
        shift_end=row.shift_end,
        hours=float(row.hours),
        status=row.status,
        cross_branch_request_id=cover_request.id if cover_request else None,
        cross_branch_status=cover_request.status if cover_request else None,
        cross_branch_home_branch_id=(
            cover_request.target_branch_id if cover_request else None
        ),
        cross_branch_home_branch_name=(
            cover_request.target_branch.name
            if cover_request and cover_request.target_branch
            else None
        ),
        cross_branch_staff_decision=(
            cover_request.staff_decision if cover_request else None
        ),
        cross_branch_home_manager_decision=(
            cover_request.home_manager_decision if cover_request else None
        ),
    )


def _entry_reads_with_cover_requests(
    db: Session,
    branch_id: UUID,
    week_start: date,
    entries: list[RosterEntry],
) -> list[RosterEntryRead]:
    cover_requests_by_entry = _cover_requests_by_entry_id(db, branch_id, week_start)
    return [_entry_read(row, cover_requests_by_entry.get(row.id)) for row in entries]


def _staff_roster_entry_read(
    row: RosterEntry,
    week_start: date,
) -> StaffRosterEntryRead:
    day_offset = DAYS.index(row.day_of_week) if row.day_of_week in DAYS else 0
    return StaffRosterEntryRead(
        id=row.id,
        branch_id=row.branch_id,
        branch_name=row.branch.name if row.branch else "Assigned branch",
        branch_code=row.branch.code if row.branch else "",
        day_of_week=row.day_of_week,
        date=week_start + timedelta(days=day_offset),
        role_name=row.role_name,
        shift_start=_format_time(row.shift_start),
        shift_end=_format_time(row.shift_end),
        hours=float(row.hours),
    )


def _staff_read(
    user: User,
    profile: StaffProfile | None,
    role_label: str | None,
) -> RosterStaffRead:
    return RosterStaffRead(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        trained_areas=_profile_trained_areas(profile),
        trained_area=_profile_trained_area_display(profile),
        employment_type=profile.employment_type if profile else None,
        role_label=role_label,
    )


def _active_branch_staff(db: Session, branch_id: UUID) -> list[User]:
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
            .order_by(User.full_name.asc()),
        ).all(),
    )


def _active_roster_people(db: Session, branch_id: UUID) -> list[User]:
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


def _roster_role_label(user: User, profile: StaffProfile | None) -> str:
    if user.role == UserRole.BRANCH_MANAGER:
        return "Branch Manager"
    return _profile_trained_area_display(profile) or "Staff"


def _profile_trained_areas(profile: StaffProfile | None) -> list[str]:
    if profile is None:
        return []
    if isinstance(profile.trained_areas, list):
        return [
            str(value)
            for value in profile.trained_areas
            if str(value) in TRAINED_AREA_LABELS
        ]
    if profile.trained_area:
        if profile.trained_area in TRAINED_AREA_LABELS:
            return [profile.trained_area]
        for value, label in TRAINED_AREA_LABELS.items():
            if profile.trained_area == label:
                return [value]
    return []


def _profile_trained_area_display(profile: StaffProfile | None) -> str | None:
    labels = [
        TRAINED_AREA_LABELS[value]
        for value in _profile_trained_areas(profile)
        if value in TRAINED_AREA_LABELS
    ]
    return ", ".join(labels) if labels else None


def _allowed_staff_by_id(db: Session, branch_id: UUID) -> dict[UUID, User]:
    return {user.id: user for user in _active_branch_staff(db, branch_id)}


def _allowed_roster_people_by_id(db: Session, branch_id: UUID) -> dict[UUID, User]:
    allowed = _allowed_staff_by_id(db, branch_id)
    allowed.update(_assigned_branch_managers_by_id(db, branch_id))
    return allowed


def _assigned_branch_managers_by_id(db: Session, branch_id: UUID) -> dict[UUID, User]:
    managers = db.scalars(
        select(User)
        .join(UserBranchAssignment)
        .where(
            UserBranchAssignment.branch_id == branch_id,
            User.role == UserRole.BRANCH_MANAGER,
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        ),
    ).all()
    return {user.id: user for user in managers}


def _validate_entry_input(entry: RosterEntryInput) -> None:
    _validate_role(entry.role_name)
    if entry.day_of_week not in DAYS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="day_of_week must be MON, TUE, WED, THU, FRI, SAT, or SUN",
        )
    _validate_time_range(entry.shift_start, entry.shift_end)


def _validate_role(role_name: str) -> None:
    if not _is_roster_role(role_name):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported roster role: {role_name}",
        )


def _is_roster_role(role_name: str) -> bool:
    return role_name in ROSTER_ROLES


def _visible_roster_entries(entries: list[RosterEntry]) -> list[RosterEntry]:
    return [entry for entry in entries if _is_roster_role(entry.role_name)]


def _validate_day_type(day_type: str) -> None:
    if day_type not in DAY_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="day_type must be WEEKDAY or WEEKEND",
        )


def _validate_time_range(start_time: time, end_time: time) -> None:
    if end_time <= start_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Shift end time must be after shift start time",
        )


def _validate_week_start(week_start: date) -> None:
    if week_start.weekday() != 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Week start date must be a Monday",
        )


def _current_week_start() -> date:
    today = local_today()
    return today - timedelta(days=today.weekday())


def _calculate_hours(start_time: time, end_time: time) -> Decimal:
    start_minutes = start_time.hour * 60 + start_time.minute
    end_minutes = end_time.hour * 60 + end_time.minute
    return Decimal(end_minutes - start_minutes) / Decimal(60)


def _day_type_for_day(day: str) -> str:
    return "WEEKEND" if day in {"SAT", "SUN"} else "WEEKDAY"


def _parse_time(value: str) -> time:
    hour, minute = value.split(":")
    return time(hour=int(hour), minute=int(minute))


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")


def _ensure_branch_manager_assigned(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can manage rosters",
        )
    _ensure_assigned_to_branch(db, actor_user, branch_id)


def _ensure_can_read_roster(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        return
    if actor_user.role in {
        UserRole.BRANCH_MANAGER,
        UserRole.OPERATIONS_MANAGER,
        UserRole.STAKEHOLDER,
    }:
        _ensure_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view this roster",
    )


def _ensure_assigned_to_branch(db: Session, actor_user: User, branch_id: UUID) -> None:
    exists = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == actor_user.id,
            UserBranchAssignment.branch_id == branch_id,
        ),
    )
    if exists is None:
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
            entity_type="roster",
            entity_id=str(branch_id),
            metadata_json=metadata,
        ),
    )
