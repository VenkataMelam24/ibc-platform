import secrets
from datetime import date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.roster import RosterEntry
from app.models.staff_attendance import StaffAttendanceLog, StaffManualSigninRequest
from app.core.config import settings
from app.core.datetime_utils import get_app_timezone, now_local, to_local
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.staff_attendance import (
    AttendanceQRManualRequestResponse,
    AttendanceQRScanRequest,
    AttendanceQRScanResponse,
    BranchAttendanceQRRead,
    BranchManagerManualSigninListResponse,
    AttendanceQRManualRequestCreate,
    ManualSigninRequestCreate,
    ManualSigninRequestRead,
    ManualSigninReviewRequest,
    MyAttendanceStatusRead,
    StaffPerformanceSummary,
    StaffSigninStatusRead,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
)


APP_TIMEZONE = get_app_timezone()
PENDING_STATUS = "PENDING"
APPROVED_STATUS = "APPROVED"
REJECTED_STATUS = "REJECTED"
DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
QR_TOKEN_BYTES = 32


def get_staff_primary_or_assigned_branch(
    db: Session,
    staff_user: User,
    branch_id: UUID | None = None,
) -> Branch:
    if staff_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff users can use staff attendance",
        )
    assignments = list(
        db.scalars(
            select(UserBranchAssignment)
            .where(UserBranchAssignment.user_id == staff_user.id)
            .options(joinedload(UserBranchAssignment.branch))
            .order_by(UserBranchAssignment.is_primary.desc()),
        ).all(),
    )
    if not assignments:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No branch assigned. Please contact Branch Manager.",
        )
    if branch_id is not None:
        for assignment in assignments:
            if assignment.branch_id == branch_id:
                return assignment.branch
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branches",
        )
    primary_assignment = next(
        (assignment for assignment in assignments if assignment.is_primary),
        None,
    )
    if primary_assignment is not None:
        return primary_assignment.branch
    if len(assignments) == 1:
        return assignments[0].branch
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Multiple branches assigned. Please select a branch.",
    )


def get_staff_signin_status(db: Session, actor_user: User) -> StaffSigninStatusRead:
    if actor_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff users can view sign-in status",
        )
    start, end = _today_bounds()
    active_log = db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == actor_user.id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
            StaffAttendanceLog.sign_out_time.is_(None),
        )
        .options(joinedload(StaffAttendanceLog.branch))
        .order_by(StaffAttendanceLog.sign_in_time.desc()),
    )
    pending_request = db.scalar(
        select(StaffManualSigninRequest)
        .where(
            StaffManualSigninRequest.staff_user_id == actor_user.id,
            StaffManualSigninRequest.requested_at >= start,
            StaffManualSigninRequest.requested_at <= end,
            StaffManualSigninRequest.status == PENDING_STATUS,
        )
        .options(joinedload(StaffManualSigninRequest.branch))
        .order_by(StaffManualSigninRequest.requested_at.desc()),
    )
    branch = active_log.branch if active_log else pending_request.branch if pending_request else None
    return StaffSigninStatusRead(
        signed_in=active_log is not None,
        sign_in_time=active_log.sign_in_time if active_log else None,
        sign_in_method=active_log.sign_in_method if active_log else None,
        pending_manual_request=pending_request is not None,
        pending_request_id=pending_request.id if pending_request else None,
        branch_id=branch.id if branch else None,
        branch_name=branch.name if branch else None,
    )


def get_my_attendance_status(db: Session, actor_user: User) -> MyAttendanceStatusRead:
    if actor_user.role not in {UserRole.STAFF, UserRole.BRANCH_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff and Branch Managers can view attendance status.",
        )
    if actor_user.status != UserStatus.ACTIVE or not actor_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive users cannot view attendance status.",
        )

    now = now_local()
    today = now.date()
    start, end = _today_bounds()
    roster_entries = _published_roster_entries_for_user_today(
        db,
        actor_user.id,
        today,
    )
    active_log = _active_attendance_log(db, actor_user.id, start, end)
    if roster_entries:
        if active_log and active_log.roster_entry_id:
            selected_entry = active_log.roster_entry
        else:
            selected_entry = _best_open_or_completed_roster_entry(
                db,
                actor_user.id,
                roster_entries,
                start,
                end,
                now,
            )
        branch = selected_entry.branch or _get_branch_or_404(db, selected_entry.branch_id)
        log = _attendance_log_for_entry_today(
            db,
            actor_user.id,
            selected_entry.id,
            start,
            end,
        )
        if log is None:
            log = _attendance_log_for_single_entry_branch_fallback(
                db,
                actor_user.id,
                roster_entries,
                selected_entry,
                start,
                end,
            )
        if log and log.sign_out_time:
            return _my_attendance_status_read(
                selected_entry,
                branch,
                log,
                "SIGNED_OUT",
                False,
                "You have completed today's shift attendance.",
            )
        if log and log.sign_in_time:
            return _my_attendance_status_read(
                selected_entry,
                branch,
                log,
                "SIGNED_IN",
                True,
                "You are signed in. Scan the branch QR again to sign out.",
            )
        return _my_attendance_status_read(
            selected_entry,
            branch,
            None,
            "NOT_SIGNED_IN",
            True,
            "Scan the branch QR code to sign in.",
        )

    if active_log is not None:
        branch = active_log.branch or _get_branch_or_404(db, active_log.branch_id)
        return MyAttendanceStatusRead(
            scheduled_today=False,
            branch_id=branch.id,
            branch_name=branch.name,
            roster_entry_id=active_log.roster_entry_id,
            shift_role=active_log.roster_entry.role_name if active_log.roster_entry else None,
            shift_start=(
                _format_time(active_log.roster_entry.shift_start)
                if active_log.roster_entry
                else None
            ),
            shift_end=(
                _format_time(active_log.roster_entry.shift_end)
                if active_log.roster_entry
                else None
            ),
            attendance_status="SIGNED_IN",
            sign_in_time=active_log.sign_in_time,
            sign_out_time=active_log.sign_out_time,
            sign_in_method=active_log.sign_in_method,
            sign_out_method=active_log.sign_out_method,
            can_scan_qr=True,
            message="You are signed in. Scan the branch QR again to sign out.",
        )

    return MyAttendanceStatusRead(
        scheduled_today=False,
        attendance_status="NOT_SCHEDULED",
        can_scan_qr=False,
        message="You are not scheduled for a shift today.",
    )


def get_branch_attendance_qr(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchAttendanceQRRead:
    branch = _get_branch_or_404(db, branch_id)
    _ensure_qr_management_access(db, actor_user, branch.id)
    changed = _ensure_branch_qr_token(branch)
    if changed:
        db.commit()
        db.refresh(branch)
    return _branch_qr_read(branch)


def regenerate_branch_attendance_qr(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchAttendanceQRRead:
    branch = _get_branch_or_404(db, branch_id)
    _ensure_qr_management_access(db, actor_user, branch.id)
    now = now_local()
    branch.attendance_qr_token = _new_qr_token()
    branch.attendance_qr_enabled = True
    branch.attendance_qr_generated_at = branch.attendance_qr_generated_at or now
    branch.attendance_qr_rotated_at = now
    _write_attendance_audit_log(
        db,
        actor_user,
        "staff_attendance.branch_qr_regenerated",
        branch.id,
        {"branch_id": str(branch.id)},
    )
    db.commit()
    db.refresh(branch)
    return _branch_qr_read(branch)


def scan_attendance_qr(
    db: Session,
    actor_user: User,
    payload: AttendanceQRScanRequest,
) -> AttendanceQRScanResponse:
    if actor_user.role not in {UserRole.STAFF, UserRole.BRANCH_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only scheduled staff and Branch Managers can use attendance QR.",
        )
    if actor_user.status != UserStatus.ACTIVE or not actor_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive users cannot use attendance QR.",
        )
    action = payload.action.lower()
    if action not in {"auto", "sign_in", "sign_out"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="action must be auto, sign_in, or sign_out",
        )

    branch = _branch_by_qr_token(db, payload.token)
    if branch is None or not branch.attendance_qr_enabled:
        return AttendanceQRScanResponse(
            status="invalid_qr",
            message="This attendance QR code is invalid or disabled.",
        )

    now = now_local()
    today = now.date()
    roster_entries = _published_roster_entries_for_user_branch_today(
        db,
        actor_user.id,
        branch.id,
        today,
    )
    if not roster_entries:
        other_branch_entry = _published_roster_entry_for_user_today(db, actor_user.id, today)
        if other_branch_entry is not None and other_branch_entry.branch_id != branch.id:
            scheduled_branch = other_branch_entry.branch or _get_branch_or_404(db, other_branch_entry.branch_id)
            return AttendanceQRScanResponse(
                status="wrong_branch",
                message="You are scheduled at another branch today. Please scan the correct branch QR.",
                branch_id=branch.id,
                branch_name=branch.name,
                scheduled_branch_id=scheduled_branch.id,
                scheduled_branch_name=scheduled_branch.name,
                roster_entry_id=other_branch_entry.id,
                role_name=other_branch_entry.role_name,
                scheduled_start=_format_time(other_branch_entry.shift_start),
                scheduled_end=_format_time(other_branch_entry.shift_end),
                attendance_status="WRONG_BRANCH",
                manual_request_allowed=True,
            )
        return AttendanceQRScanResponse(
            status="not_scheduled",
            message="You are not scheduled for this branch today.",
            branch_id=branch.id,
            branch_name=branch.name,
            attendance_status="NOT_SCHEDULED",
            manual_request_allowed=True,
        )

    start, end = _today_bounds()
    open_log = _active_attendance_log_for_branch(db, actor_user.id, branch.id, start, end)
    if open_log is not None:
        if action == "sign_in":
            return _scan_response_for_log(
                "already_signed_in",
                "You are already signed in for this branch.",
                branch,
                open_log,
            )
        roster_entry = open_log.roster_entry
        if roster_entry is not None and _is_early_sign_out(now, roster_entry):
            if not payload.confirm_early_sign_out:
                return _early_confirmation_response(
                    "early_sign_out_confirmation_required",
                    f"You are signing out early. Your shift ends at {_format_time(roster_entry.shift_end)}. Do you want to continue?",
                    "early_sign_out",
                    branch,
                    roster_entry,
                    open_log,
                )
            open_log.early_sign_out = True
            open_log.early_sign_out_confirmed_at = now
        open_log.sign_out_time = now
        open_log.sign_out_method = "QR"
        _write_attendance_audit_log(
            db,
            actor_user,
            "staff_attendance.qr_sign_out",
            branch.id,
            {
                "attendance_log_id": str(open_log.id),
                "branch_id": str(branch.id),
                "roster_entry_id": str(open_log.roster_entry_id) if open_log.roster_entry_id else None,
            },
        )
        db.commit()
        db.refresh(open_log)
        return _scan_response_for_log(
            "signed_out",
            "Signed out successfully.",
            branch,
            open_log,
        )

    other_open_log = _active_attendance_log(db, actor_user.id, start, end)
    if other_open_log is not None:
        other_branch_name = other_open_log.branch.name if other_open_log.branch else "another branch"
        return AttendanceQRScanResponse(
            status="already_signed_in_elsewhere",
            message=f"You are already signed in at {other_branch_name}. Please sign out there first.",
            branch_id=branch.id,
            branch_name=branch.name,
            attendance_status="SIGNED_IN",
        )

    if action == "sign_out":
        return AttendanceQRScanResponse(
            status="not_signed_in",
            message="You are not signed in for this branch yet.",
            branch_id=branch.id,
            branch_name=branch.name,
            attendance_status="NOT_SIGNED_IN",
        )

    completed_entry_ids = set(
        db.scalars(
            select(StaffAttendanceLog.roster_entry_id).where(
                StaffAttendanceLog.staff_user_id == actor_user.id,
                StaffAttendanceLog.branch_id == branch.id,
                StaffAttendanceLog.sign_in_time >= start,
                StaffAttendanceLog.sign_in_time <= end,
                StaffAttendanceLog.sign_out_time.is_not(None),
                StaffAttendanceLog.roster_entry_id.is_not(None),
            ),
        ).all(),
    )
    available_entries = [
        entry for entry in roster_entries if entry.id not in completed_entry_ids
    ]
    if not available_entries:
        completed_log = _latest_completed_attendance_log_for_branch_today(
            db,
            actor_user.id,
            branch.id,
            start,
            end,
        )
        if completed_log is not None:
            return _scan_response_for_log(
                "already_completed",
                "You have already completed attendance for this shift.",
                branch,
                completed_log,
            )
        return AttendanceQRScanResponse(
            status="already_completed",
            message="You have already completed attendance for this shift.",
            branch_id=branch.id,
            branch_name=branch.name,
            attendance_status="SIGNED_OUT",
        )

    entry = _best_roster_entry_for_scan(available_entries, now)
    is_early_sign_in = _is_early_sign_in(now, entry)
    if is_early_sign_in and not payload.confirm_early_sign_in:
        return _early_confirmation_response(
            "early_sign_in_confirmation_required",
            f"You are early for your shift. Your shift starts at {_format_time(entry.shift_start)}. Do you want to sign in now?",
            "early_sign_in",
            branch,
            entry,
        )
    attendance_log = StaffAttendanceLog(
        staff_user_id=actor_user.id,
        branch_id=branch.id,
        roster_entry_id=entry.id,
        sign_in_time=now,
        sign_in_method="QR",
        early_sign_in=is_early_sign_in,
        early_sign_in_confirmed_at=now if is_early_sign_in else None,
        notes=_normalize_optional(payload.note),
    )
    db.add(attendance_log)
    db.flush()
    _write_attendance_audit_log(
        db,
        actor_user,
        "staff_attendance.qr_sign_in",
        branch.id,
        {
            "attendance_log_id": str(attendance_log.id),
            "branch_id": str(branch.id),
            "roster_entry_id": str(entry.id),
        },
    )
    db.commit()
    db.refresh(attendance_log)
    return _scan_response_for_log(
        "signed_in",
        "Signed in successfully.",
        branch,
        attendance_log,
        entry,
    )


def create_qr_manual_attendance_request(
    db: Session,
    actor_user: User,
    payload: AttendanceQRManualRequestCreate,
) -> AttendanceQRManualRequestResponse:
    if actor_user.role not in {UserRole.STAFF, UserRole.BRANCH_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff and Branch Managers can request manual attendance approval.",
        )
    branch = _branch_by_qr_token(db, payload.token)
    if branch is None or not branch.attendance_qr_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance QR code is invalid or disabled.",
        )
    start, end = _today_bounds()
    if _active_attendance_log(db, actor_user.id, start, end) is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are already signed in today.",
        )
    existing_pending = db.scalar(
        select(StaffManualSigninRequest.id).where(
            StaffManualSigninRequest.staff_user_id == actor_user.id,
            StaffManualSigninRequest.branch_id == branch.id,
            StaffManualSigninRequest.requested_at >= start,
            StaffManualSigninRequest.requested_at <= end,
            StaffManualSigninRequest.status == PENDING_STATUS,
        ),
    )
    if existing_pending is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pending manual attendance request already exists for today.",
        )

    now = now_local()
    requested_at = payload.requested_at or now
    roster_entry = _published_roster_entry_for_user_branch_nearest(
        db,
        actor_user.id,
        branch.id,
        requested_at,
    )
    request = StaffManualSigninRequest(
        staff_user_id=actor_user.id,
        branch_id=branch.id,
        roster_entry_id=roster_entry.id if roster_entry else None,
        requested_at=requested_at,
        request_type="SIGN_IN",
        note=_normalize_optional(payload.note),
        status=PENDING_STATUS,
    )
    db.add(request)
    db.flush()
    _notify_branch_managers(db, request, actor_user, branch)
    _write_audit_log(
        db,
        actor_user,
        "staff_attendance.manual_signin_requested",
        request,
        {
            "staff_user_id": str(actor_user.id),
            "branch_id": str(branch.id),
            "request_id": str(request.id),
            "source": "QR_SCAN_EXCEPTION",
            "warning": (
                None
                if roster_entry is not None
                else "No published shift found for today."
            ),
        },
    )
    db.commit()
    return AttendanceQRManualRequestResponse(
        message="Manual attendance request sent for manager approval.",
        request=_to_read(_get_request_or_404(db, request.id)),
    )


def create_manual_signin_request(
    db: Session,
    actor_user: User,
    payload: ManualSigninRequestCreate,
) -> ManualSigninRequestRead:
    branch = get_staff_primary_or_assigned_branch(db, actor_user, payload.branch_id)
    start, end = _today_bounds()
    if _active_attendance_log(db, actor_user.id, start, end) is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are already signed in today.",
        )
    existing_pending = db.scalar(
        select(StaffManualSigninRequest.id).where(
            StaffManualSigninRequest.staff_user_id == actor_user.id,
            StaffManualSigninRequest.branch_id == branch.id,
            StaffManualSigninRequest.requested_at >= start,
            StaffManualSigninRequest.requested_at <= end,
            StaffManualSigninRequest.status == PENDING_STATUS,
        ),
    )
    if existing_pending is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pending manual sign-in request already exists for today.",
        )

    request = StaffManualSigninRequest(
        staff_user_id=actor_user.id,
        branch_id=branch.id,
        requested_at=now_local(),
        note=_normalize_optional(payload.note),
        status=PENDING_STATUS,
    )
    db.add(request)
    db.flush()
    _notify_branch_managers(db, request, actor_user, branch)
    _write_audit_log(
        db,
        actor_user,
        "staff_attendance.manual_signin_requested",
        request,
        {
            "staff_user_id": str(actor_user.id),
            "branch_id": str(branch.id),
            "request_id": str(request.id),
            "warning": (
                None
                if _has_published_shift_today(db, actor_user.id, branch.id)
                else "No published shift found for today."
            ),
        },
    )
    db.commit()
    return _to_read(_get_request_or_404(db, request.id))


def list_branch_manual_signin_requests(
    db: Session,
    actor_user: User,
    status_filter: str | None = PENDING_STATUS,
    branch_id: UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> BranchManagerManualSigninListResponse:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can view manual sign-in requests",
        )
    assigned_branch_ids = _assigned_branch_ids(db, actor_user.id)
    if branch_id is not None:
        if branch_id not in set(assigned_branch_ids):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can access only assigned branches",
            )
        visible_branch_ids = [branch_id]
    else:
        visible_branch_ids = assigned_branch_ids
    if not visible_branch_ids:
        return BranchManagerManualSigninListResponse(items=[], total=0, limit=limit, offset=offset)

    conditions = [StaffManualSigninRequest.branch_id.in_(visible_branch_ids)]
    if status_filter and status_filter.upper() != "ALL":
        conditions.append(StaffManualSigninRequest.status == status_filter.upper())
    total = db.scalar(select(func.count(StaffManualSigninRequest.id)).where(*conditions)) or 0
    rows = list(
        db.scalars(
            _request_query()
            .where(*conditions)
            .order_by(StaffManualSigninRequest.requested_at.desc())
            .limit(limit)
            .offset(offset),
        ).all(),
    )
    return BranchManagerManualSigninListResponse(
        items=[_to_read(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def review_manual_signin_request(
    db: Session,
    request_id: UUID,
    actor_user: User,
    payload: ManualSigninReviewRequest,
) -> ManualSigninRequestRead:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can review manual sign-in requests",
        )
    request = _get_request_or_404(db, request_id)
    if request.branch_id not in set(_assigned_branch_ids(db, actor_user.id)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can review only assigned branch requests",
        )
    if request.status != PENDING_STATUS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending manual sign-in requests can be reviewed",
        )
    decision = payload.decision.upper()
    note = payload.note.strip() if payload.note else ""
    if decision not in {APPROVED_STATUS, REJECTED_STATUS}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decision must be APPROVED or REJECTED",
        )
    if decision == REJECTED_STATUS and not note:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Rejection reason is required",
        )

    request.status = decision
    request.reviewed_by_user_id = actor_user.id
    request.reviewed_at = now_local()
    request.review_note = note or None

    if decision == APPROVED_STATUS:
        attendance_log = StaffAttendanceLog(
            staff_user_id=request.staff_user_id,
            branch_id=request.branch_id,
            roster_entry_id=request.roster_entry_id,
            sign_in_time=request.requested_at,
            sign_in_method="MANUAL",
            approved_by_user_id=actor_user.id,
            manual_request_id=request.id,
            notes=note or None,
        )
        db.add(attendance_log)
        db.flush()
        request.created_attendance_id = attendance_log.id

    _notify_staff_decision(db, request, decision, note)
    _write_audit_log(
        db,
        actor_user,
        "staff_attendance.manual_signin_reviewed",
        request,
        {
            "request_id": str(request.id),
            "staff_user_id": str(request.staff_user_id),
            "branch_id": str(request.branch_id),
            "decision": decision,
            "reviewed_by_user_id": str(actor_user.id),
        },
    )
    db.commit()
    return _to_read(_get_request_or_404(db, request_id))


def _active_attendance_log(
    db: Session,
    staff_user_id: UUID,
    start: datetime,
    end: datetime,
) -> StaffAttendanceLog | None:
    return db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == staff_user_id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
            StaffAttendanceLog.sign_out_time.is_(None),
        )
        .options(joinedload(StaffAttendanceLog.branch), joinedload(StaffAttendanceLog.roster_entry)),
    )


def _active_attendance_log_for_branch(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
    start: datetime,
    end: datetime,
) -> StaffAttendanceLog | None:
    return db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == staff_user_id,
            StaffAttendanceLog.branch_id == branch_id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
            StaffAttendanceLog.sign_out_time.is_(None),
        )
        .options(joinedload(StaffAttendanceLog.branch), joinedload(StaffAttendanceLog.roster_entry))
        .order_by(StaffAttendanceLog.sign_in_time.desc()),
    )


def _attendance_log_for_entry_today(
    db: Session,
    staff_user_id: UUID,
    roster_entry_id: UUID,
    start: datetime,
    end: datetime,
) -> StaffAttendanceLog | None:
    return db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == staff_user_id,
            StaffAttendanceLog.roster_entry_id == roster_entry_id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
        )
        .options(
            joinedload(StaffAttendanceLog.branch),
            joinedload(StaffAttendanceLog.roster_entry).joinedload(RosterEntry.branch),
        )
        .order_by(StaffAttendanceLog.sign_in_time.desc()),
    )


def _attendance_log_for_single_entry_branch_fallback(
    db: Session,
    staff_user_id: UUID,
    entries: list[RosterEntry],
    selected_entry: RosterEntry,
    start: datetime,
    end: datetime,
) -> StaffAttendanceLog | None:
    if len(entries) != 1:
        return None
    return db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == staff_user_id,
            StaffAttendanceLog.branch_id == selected_entry.branch_id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
        )
        .options(
            joinedload(StaffAttendanceLog.branch),
            joinedload(StaffAttendanceLog.roster_entry).joinedload(RosterEntry.branch),
        )
        .order_by(StaffAttendanceLog.sign_in_time.desc()),
    )


def _latest_completed_attendance_log_for_branch_today(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
    start: datetime,
    end: datetime,
) -> StaffAttendanceLog | None:
    return db.scalar(
        select(StaffAttendanceLog)
        .where(
            StaffAttendanceLog.staff_user_id == staff_user_id,
            StaffAttendanceLog.branch_id == branch_id,
            StaffAttendanceLog.sign_in_time >= start,
            StaffAttendanceLog.sign_in_time <= end,
            StaffAttendanceLog.sign_out_time.is_not(None),
        )
        .options(
            joinedload(StaffAttendanceLog.branch),
            joinedload(StaffAttendanceLog.roster_entry).joinedload(RosterEntry.branch),
        )
        .order_by(StaffAttendanceLog.sign_out_time.desc()),
    )


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found")
    return branch


def _ensure_qr_management_access(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        return
    if actor_user.role == UserRole.BRANCH_MANAGER:
        if branch_id in set(_assigned_branch_ids(db, actor_user.id)):
            return
    if actor_user.role == UserRole.OPERATIONS_MANAGER:
        if branch_id in set(_assigned_branch_ids(db, actor_user.id)):
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to manage this branch attendance QR.",
    )


def _ensure_branch_qr_token(branch: Branch) -> bool:
    if branch.attendance_qr_token:
        return False
    branch.attendance_qr_token = _new_qr_token()
    branch.attendance_qr_enabled = True
    branch.attendance_qr_generated_at = now_local()
    return True


def _new_qr_token() -> str:
    return secrets.token_urlsafe(QR_TOKEN_BYTES)


def _branch_qr_read(branch: Branch) -> BranchAttendanceQRRead:
    token = branch.attendance_qr_token or ""
    return BranchAttendanceQRRead(
        branch_id=branch.id,
        branch_name=branch.name,
        qr_token=token,
        scan_url=f"{settings.FRONTEND_BASE_URL.rstrip('/')}/attendance/scan/{token}",
        generated_at=branch.attendance_qr_generated_at,
        rotated_at=branch.attendance_qr_rotated_at,
        enabled=branch.attendance_qr_enabled,
    )


def _branch_by_qr_token(db: Session, token: str) -> Branch | None:
    normalized = token.strip()
    if not normalized:
        return None
    return db.scalar(
        select(Branch).where(
            Branch.attendance_qr_token == normalized,
            Branch.is_active.is_(True),
        ),
    )


def _published_roster_entries_for_user_branch_today(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
    selected_date: date,
) -> list[RosterEntry]:
    return _published_roster_entries_for_user_branch_on_date(
        db,
        staff_user_id,
        branch_id,
        selected_date,
    )


def _published_roster_entries_for_user_branch_on_date(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
    selected_date: date,
) -> list[RosterEntry]:
    week_start = selected_date - timedelta(days=selected_date.weekday())
    day_of_week = DAYS[selected_date.weekday()]
    return list(
        db.scalars(
            select(RosterEntry)
            .where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.staff_id == staff_user_id,
                RosterEntry.week_start == week_start,
                RosterEntry.day_of_week == day_of_week,
                RosterEntry.status == "PUBLISHED",
            )
            .order_by(RosterEntry.shift_start.asc())
        ).all(),
    )


def _published_roster_entry_for_user_today(
    db: Session,
    staff_user_id: UUID,
    selected_date: date,
) -> RosterEntry | None:
    week_start = selected_date - timedelta(days=selected_date.weekday())
    day_of_week = DAYS[selected_date.weekday()]
    return db.scalar(
        select(RosterEntry)
        .where(
            RosterEntry.staff_id == staff_user_id,
            RosterEntry.week_start == week_start,
            RosterEntry.day_of_week == day_of_week,
            RosterEntry.status == "PUBLISHED",
        )
        .order_by(RosterEntry.shift_start.asc()),
    )


def _published_roster_entries_for_user_today(
    db: Session,
    staff_user_id: UUID,
    selected_date: date,
) -> list[RosterEntry]:
    week_start = selected_date - timedelta(days=selected_date.weekday())
    day_of_week = DAYS[selected_date.weekday()]
    return list(
        db.scalars(
            select(RosterEntry)
            .where(
                RosterEntry.staff_id == staff_user_id,
                RosterEntry.week_start == week_start,
                RosterEntry.day_of_week == day_of_week,
                RosterEntry.status == "PUBLISHED",
            )
            .options(joinedload(RosterEntry.branch))
            .order_by(RosterEntry.shift_start.asc()),
        ).all(),
    )


def _published_roster_entry_for_user_branch_nearest(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
    value: datetime,
) -> RosterEntry | None:
    entries = _published_roster_entries_for_user_branch_on_date(
        db,
        staff_user_id,
        branch_id,
        to_local(value).date(),
    )
    if not entries:
        return None
    return _best_roster_entry_for_scan(entries, to_local(value))


def _best_roster_entry_for_scan(entries: list[RosterEntry], now: datetime) -> RosterEntry:
    def score(entry: RosterEntry) -> tuple[int, float]:
        start = datetime.combine(now.date(), entry.shift_start, APP_TIMEZONE)
        end = datetime.combine(now.date(), entry.shift_end, APP_TIMEZONE)
        if start <= now <= end:
            return (0, abs((now - start).total_seconds()))
        if now < start:
            return (1, (start - now).total_seconds())
        return (2, (now - end).total_seconds())

    return sorted(entries, key=score)[0]


def _best_open_or_completed_roster_entry(
    db: Session,
    staff_user_id: UUID,
    entries: list[RosterEntry],
    start: datetime,
    end: datetime,
    now: datetime,
) -> RosterEntry:
    if len(entries) == 1:
        return entries[0]

    open_entries: list[RosterEntry] = []
    completed_entries: list[tuple[RosterEntry, StaffAttendanceLog]] = []
    for entry in entries:
        log = _attendance_log_for_entry_today(db, staff_user_id, entry.id, start, end)
        if log is None or not log.sign_out_time:
            open_entries.append(entry)
        else:
            completed_entries.append((entry, log))

    if open_entries:
        return _best_roster_entry_for_scan(open_entries, now)
    if completed_entries:
        return sorted(
            completed_entries,
            key=lambda item: item[1].sign_out_time or item[1].sign_in_time or start,
            reverse=True,
        )[0][0]
    return _best_roster_entry_for_scan(entries, now)


def _my_attendance_status_read(
    entry: RosterEntry,
    branch: Branch,
    log: StaffAttendanceLog | None,
    attendance_status: str,
    can_scan_qr: bool,
    message: str,
) -> MyAttendanceStatusRead:
    return MyAttendanceStatusRead(
        scheduled_today=True,
        branch_id=branch.id,
        branch_name=branch.name,
        roster_entry_id=entry.id,
        shift_role=entry.role_name,
        shift_start=_format_time(entry.shift_start),
        shift_end=_format_time(entry.shift_end),
        attendance_status=attendance_status,
        sign_in_time=log.sign_in_time if log else None,
        sign_out_time=log.sign_out_time if log else None,
        sign_in_method=log.sign_in_method if log else None,
        sign_out_method=log.sign_out_method if log else None,
        early_sign_in=log.early_sign_in if log else False,
        early_sign_out=log.early_sign_out if log else False,
        worked_minutes=_worked_minutes(log) if log else None,
        can_scan_qr=can_scan_qr,
        message=message,
    )


def _shift_start_at(now: datetime, entry: RosterEntry) -> datetime:
    return datetime.combine(now.date(), entry.shift_start, APP_TIMEZONE)


def _shift_end_at(now: datetime, entry: RosterEntry) -> datetime:
    start_at = _shift_start_at(now, entry)
    end_at = datetime.combine(now.date(), entry.shift_end, APP_TIMEZONE)
    if end_at <= start_at:
        end_at += timedelta(days=1)
    return end_at


def _is_early_sign_in(now: datetime, entry: RosterEntry) -> bool:
    sign_in_window_start = _shift_start_at(now, entry) - timedelta(
        minutes=settings.ATTENDANCE_SIGN_IN_EARLY_MINUTES,
    )
    return now < sign_in_window_start


def _is_early_sign_out(now: datetime, entry: RosterEntry) -> bool:
    sign_out_window_start = _shift_end_at(now, entry) - timedelta(
        minutes=settings.ATTENDANCE_SIGN_OUT_EARLY_MINUTES,
    )
    return now < sign_out_window_start


def _scan_response_for_log(
    status_value: str,
    message: str,
    branch: Branch,
    log: StaffAttendanceLog,
    entry: RosterEntry | None = None,
) -> AttendanceQRScanResponse:
    roster_entry = entry or log.roster_entry
    return AttendanceQRScanResponse(
        status=status_value,
        message=message,
        branch_id=branch.id,
        branch_name=branch.name,
        roster_entry_id=roster_entry.id if roster_entry else log.roster_entry_id,
        role_name=roster_entry.role_name if roster_entry else None,
        scheduled_start=_format_time(roster_entry.shift_start) if roster_entry else None,
        scheduled_end=_format_time(roster_entry.shift_end) if roster_entry else None,
        sign_in_time=log.sign_in_time,
        sign_out_time=log.sign_out_time,
        attendance_status="SIGNED_OUT" if log.sign_out_time else "SIGNED_IN",
        early_sign_in=log.early_sign_in,
        early_sign_out=log.early_sign_out,
        worked_minutes=_worked_minutes(log),
        manual_request_allowed=False,
    )


def _early_confirmation_response(
    status_value: str,
    message: str,
    confirmation_type: str,
    branch: Branch,
    entry: RosterEntry,
    log: StaffAttendanceLog | None = None,
) -> AttendanceQRScanResponse:
    return AttendanceQRScanResponse(
        status=status_value,
        message=message,
        branch_id=branch.id,
        branch_name=branch.name,
        roster_entry_id=entry.id,
        role_name=entry.role_name,
        scheduled_start=_format_time(entry.shift_start),
        scheduled_end=_format_time(entry.shift_end),
        sign_in_time=log.sign_in_time if log else None,
        sign_out_time=log.sign_out_time if log else None,
        attendance_status="SIGNED_IN" if log else "NOT_SIGNED_IN",
        early_sign_in=log.early_sign_in if log else False,
        early_sign_out=log.early_sign_out if log else False,
        confirmation_required=True,
        confirmation_type=confirmation_type,
        manual_request_allowed=False,
    )


def _request_query():
    return select(StaffManualSigninRequest).options(
        joinedload(StaffManualSigninRequest.staff_user),
        joinedload(StaffManualSigninRequest.branch),
        joinedload(StaffManualSigninRequest.reviewed_by_user),
    )


def _get_request_or_404(db: Session, request_id: UUID) -> StaffManualSigninRequest:
    request = db.scalar(_request_query().where(StaffManualSigninRequest.id == request_id))
    if request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Manual sign-in request not found",
        )
    return request


def _assigned_branch_ids(db: Session, user_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == user_id,
            ),
        ).all(),
    )


def _has_published_shift_today(
    db: Session,
    staff_user_id: UUID,
    branch_id: UUID,
) -> bool:
    today = now_local().date()
    week_start = today - timedelta(days=today.weekday())
    day_of_week = DAYS[today.weekday()]
    return (
        db.scalar(
            select(RosterEntry.id).where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.staff_id == staff_user_id,
                RosterEntry.week_start == week_start,
                RosterEntry.day_of_week == day_of_week,
                RosterEntry.status == "PUBLISHED",
            ),
        )
        is not None
    )


def _notify_branch_managers(
    db: Session,
    request: StaffManualSigninRequest,
    staff_user: User,
    branch: Branch,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, branch.id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "MANUAL_SIGNIN_REQUESTED",
            "title": "Manual Sign In Request",
            "message": f"{staff_user.full_name} requested manual sign in for {branch.name}.",
            "severity": "WARNING",
            "target_url": "/branch-manager/manual-signin-requests",
            "dedupe_key": f"MANUAL_SIGNIN_REQUESTED:{request.id}",
        },
        recipient_ids,
    )


def _notify_staff_decision(
    db: Session,
    request: StaffManualSigninRequest,
    decision: str,
    note: str,
) -> None:
    if decision == APPROVED_STATUS:
        notification_type = "MANUAL_SIGNIN_APPROVED"
        title = "Manual Sign In Approved"
        severity = "SUCCESS"
        message = f"Your manual sign in for {request.branch.name} has been approved."
    else:
        notification_type = "MANUAL_SIGNIN_REJECTED"
        title = "Manual Sign In Rejected"
        severity = "WARNING"
        message = f"Your manual sign in request was rejected. Reason: {note}"

    create_notification_with_recipients(
        db,
        {
            "branch_id": request.branch_id,
            "type": notification_type,
            "title": title,
            "message": message,
            "severity": severity,
            "target_url": "/staff",
            "dedupe_key": f"MANUAL_SIGNIN_DECISION:{request.id}:{decision}",
        },
        [request.staff_user_id],
    )


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    request: StaffManualSigninRequest,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="staff_manual_signin_request",
            entity_id=str(request.id),
            metadata_json=metadata,
        ),
    )


def _to_read(request: StaffManualSigninRequest) -> ManualSigninRequestRead:
    return ManualSigninRequestRead(
        id=request.id,
        staff_user_id=request.staff_user_id,
        staff_name=request.staff_user.full_name if request.staff_user else "Staff",
        branch_id=request.branch_id,
        branch_name=request.branch.name if request.branch else "Branch",
        requested_at=request.requested_at,
        roster_entry_id=request.roster_entry_id,
        request_type=request.request_type,
        note=request.note,
        status=request.status,
        reviewed_by_name=(
            request.reviewed_by_user.full_name if request.reviewed_by_user else None
        ),
        reviewed_at=request.reviewed_at,
        review_note=request.review_note,
        created_attendance_id=request.created_attendance_id,
    )


def _today_bounds() -> tuple[datetime, datetime]:
    today = now_local().date()
    start = datetime.combine(today, time.min, APP_TIMEZONE)
    end = datetime.combine(today, time.max, APP_TIMEZONE)
    return start, end


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")


def _worked_minutes(log: StaffAttendanceLog | None) -> int | None:
    if log is None or not log.sign_in_time or not log.sign_out_time:
        return None
    return max(0, int((log.sign_out_time - log.sign_in_time).total_seconds() // 60))


def _write_attendance_audit_log(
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
            entity_type="staff_attendance",
            entity_id=str(branch_id),
            metadata_json=metadata,
        ),
    )


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


LATE_THRESHOLD_MINUTES = 10
_DAY_CODES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]


def get_staff_performance_summary(
    db: Session,
    actor_user: User,
) -> StaffPerformanceSummary:
    today = now_local().date()

    # Financial year starts 1 April
    fy_year = today.year if today.month >= 4 else today.year - 1
    period_start = date(fy_year, 4, 1)
    period_end = today

    tz = get_app_timezone()

    # All PUBLISHED roster entries for this staff up to today
    entries = db.scalars(
        select(RosterEntry)
        .where(
            RosterEntry.staff_id == actor_user.id,
            RosterEntry.status == "PUBLISHED",
            RosterEntry.week_start >= period_start,
            RosterEntry.week_start <= period_end,
        )
    ).all()

    # Filter to entries whose actual shift date is in the past (i.e. shift has happened)
    past_entries: list[RosterEntry] = []
    for entry in entries:
        shift_date = _entry_date(entry)
        if shift_date <= period_end:
            past_entries.append(entry)

    entry_ids = [e.id for e in past_entries]
    shifts_scheduled = len(past_entries)

    # Attendance logs linked to these entries
    logs: list[StaffAttendanceLog] = []
    if entry_ids:
        logs = db.scalars(
            select(StaffAttendanceLog)
            .where(
                StaffAttendanceLog.staff_user_id == actor_user.id,
                StaffAttendanceLog.roster_entry_id.in_(entry_ids),
                StaffAttendanceLog.sign_in_time.is_not(None),
            )
        ).all()

    logs_by_entry: dict = {}
    for log in logs:
        eid = log.roster_entry_id
        if eid and eid not in logs_by_entry:
            logs_by_entry[eid] = log

    shifts_attended = len(logs_by_entry)
    attendance_percentage = (
        round(shifts_attended / shifts_scheduled * 100, 1) if shifts_scheduled else 0.0
    )

    scheduled_hours = sum(float(e.hours) for e in past_entries)

    completed_hours = 0.0
    late_arrivals = 0
    for entry in past_entries:
        log = logs_by_entry.get(entry.id)
        if log is None:
            continue
        if log.sign_in_time and log.sign_out_time:
            completed_hours += max(
                0.0,
                (log.sign_out_time - log.sign_in_time).total_seconds() / 3600,
            )
        if log.sign_in_time:
            shift_date = _entry_date(entry)
            shift_start_dt = datetime(
                shift_date.year, shift_date.month, shift_date.day,
                entry.shift_start.hour, entry.shift_start.minute,
                tzinfo=tz,
            )
            threshold = shift_start_dt + timedelta(minutes=LATE_THRESHOLD_MINUTES)
            sign_in_local = log.sign_in_time.astimezone(tz)
            if sign_in_local > threshold:
                late_arrivals += 1

    return StaffPerformanceSummary(
        period_start=period_start,
        period_end=period_end,
        shifts_scheduled=shifts_scheduled,
        shifts_attended=shifts_attended,
        attendance_percentage=attendance_percentage,
        scheduled_hours=round(scheduled_hours, 1),
        completed_hours=round(completed_hours, 1),
        late_arrivals=late_arrivals,
    )


def _entry_date(entry: RosterEntry) -> date:
    day_index = _DAY_CODES.index(entry.day_of_week) if entry.day_of_week in _DAY_CODES else 0
    return entry.week_start + timedelta(days=day_index)
