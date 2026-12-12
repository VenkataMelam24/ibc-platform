from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.models.workwear_request import WorkwearRequest
from app.schemas.workwear_request import (
    WorkwearRequestCreate,
    WorkwearRequestListResponse,
    WorkwearRequestRead,
    WorkwearReviewRequest,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
)


PENDING_STATUS = "PENDING"
APPROVED_STATUS = "APPROVED"
REJECTED_STATUS = "REJECTED"


def create_staff_workwear_request(
    db: Session,
    actor_user: User,
    payload: WorkwearRequestCreate,
) -> WorkwearRequestRead:
    if actor_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff users can submit workwear requests",
        )

    branch = _primary_or_first_branch(db, actor_user.id)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No branch assigned. Please contact Branch Manager.",
        )

    workwear_request = WorkwearRequest(
        staff_user_id=actor_user.id,
        branch_id=branch.id,
        item_type=payload.item_type.strip(),
        size=_normalize_optional(payload.size),
        notes=_normalize_optional(payload.notes),
        status=PENDING_STATUS,
    )
    db.add(workwear_request)
    db.flush()

    _notify_branch_managers(db, workwear_request, actor_user, branch)
    _write_audit_log(
        db,
        actor_user,
        workwear_request,
        {
            "staff_user_id": str(actor_user.id),
            "staff_name": actor_user.full_name,
            "branch_id": str(branch.id),
            "item_type": workwear_request.item_type,
            "size": workwear_request.size,
        },
    )
    db.commit()
    return _to_read(_get_workwear_request_or_404(db, workwear_request.id))


def list_my_workwear_requests(
    db: Session,
    actor_user: User,
    limit: int = 50,
    offset: int = 0,
) -> WorkwearRequestListResponse:
    if actor_user.role != UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff users can view their workwear requests",
        )

    total = (
        db.scalar(
            select(func.count(WorkwearRequest.id)).where(
                WorkwearRequest.staff_user_id == actor_user.id,
            ),
        )
        or 0
    )
    requests = list(
        db.scalars(
            _base_query()
            .where(WorkwearRequest.staff_user_id == actor_user.id)
            .order_by(WorkwearRequest.created_at.desc())
            .limit(limit)
            .offset(offset),
        ).all(),
    )
    return WorkwearRequestListResponse(
        items=[_to_read(item) for item in requests],
        total=total,
        limit=limit,
        offset=offset,
    )


def list_branch_workwear_requests(
    db: Session,
    actor_user: User,
    branch_id: UUID | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> WorkwearRequestListResponse:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can view branch workwear requests",
        )

    assigned_branch_ids = _assigned_branch_ids(db, actor_user.id)
    if not assigned_branch_ids:
        return WorkwearRequestListResponse(items=[], total=0, limit=limit, offset=offset)

    if branch_id is not None:
        if branch_id not in set(assigned_branch_ids):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can access only assigned branches",
            )
        visible_branch_ids = [branch_id]
    else:
        visible_branch_ids = assigned_branch_ids

    conditions = [WorkwearRequest.branch_id.in_(visible_branch_ids)]
    if status_filter:
        conditions.append(WorkwearRequest.status == status_filter.upper())

    total = db.scalar(select(func.count(WorkwearRequest.id)).where(*conditions)) or 0
    requests = list(
        db.scalars(
            _base_query()
            .where(*conditions)
            .order_by(WorkwearRequest.created_at.desc())
            .limit(limit)
            .offset(offset),
        ).all(),
    )
    return WorkwearRequestListResponse(
        items=[_to_read(item) for item in requests],
        total=total,
        limit=limit,
        offset=offset,
    )


def review_workwear_request(
    db: Session,
    request_id: UUID,
    actor_user: User,
    payload: WorkwearReviewRequest,
) -> WorkwearRequestRead:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can review workwear requests",
        )

    workwear_request = _get_workwear_request_or_404(db, request_id)
    if workwear_request.branch_id is None or workwear_request.branch_id not in set(
        _assigned_branch_ids(db, actor_user.id),
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can review only assigned branch requests",
        )
    if workwear_request.status != PENDING_STATUS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending workwear requests can be reviewed",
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

    workwear_request.status = decision
    workwear_request.reviewed_by_user_id = actor_user.id
    workwear_request.reviewed_at = datetime.now(UTC)
    workwear_request.review_note = note or None

    _notify_staff_decision(db, workwear_request, decision, note)
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action="workwear.request_reviewed",
            entity_type="workwear_request",
            entity_id=str(workwear_request.id),
            metadata_json={
                "request_id": str(workwear_request.id),
                "staff_user_id": str(workwear_request.staff_user_id),
                "branch_id": (
                    str(workwear_request.branch_id)
                    if workwear_request.branch_id
                    else None
                ),
                "decision": decision,
                "reviewed_by_user_id": str(actor_user.id),
            },
        ),
    )
    db.commit()
    return _to_read(_get_workwear_request_or_404(db, request_id))


def _base_query():
    return select(WorkwearRequest).options(
        joinedload(WorkwearRequest.staff_user),
        joinedload(WorkwearRequest.branch),
        joinedload(WorkwearRequest.reviewed_by_user),
    )


def _get_workwear_request_or_404(db: Session, request_id: UUID) -> WorkwearRequest:
    request = db.scalar(_base_query().where(WorkwearRequest.id == request_id))
    if request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workwear request not found",
        )
    return request


def _primary_or_first_branch(db: Session, user_id: UUID) -> Branch | None:
    return db.scalar(
        select(Branch)
        .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
        .where(UserBranchAssignment.user_id == user_id)
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    )


def _assigned_branch_ids(db: Session, user_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == user_id,
            ),
        ).all(),
    )


def _notify_branch_managers(
    db: Session,
    workwear_request: WorkwearRequest,
    staff_user: User,
    branch: Branch,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, branch.id)
    if not recipient_ids:
        return
    size_text = f" {workwear_request.size}" if workwear_request.size else ""
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "WORKWEAR_REQUEST_SUBMITTED",
            "title": "New Workwear Request",
            "message": (
                f"{staff_user.full_name} requested "
                f"{workwear_request.item_type}{size_text}."
            ),
            "severity": "INFO",
            "target_url": "/branch-manager/workwear",
            "dedupe_key": f"WORKWEAR_REQUEST_SUBMITTED:{workwear_request.id}",
        },
        recipient_ids,
    )


def _notify_staff_decision(
    db: Session,
    workwear_request: WorkwearRequest,
    decision: str,
    note: str,
) -> None:
    size_text = f" {workwear_request.size}" if workwear_request.size else ""
    if decision == APPROVED_STATUS:
        notification_type = "WORKWEAR_REQUEST_APPROVED"
        title = "Workwear Request Approved"
        severity = "SUCCESS"
        message = (
            f"Your request for {workwear_request.item_type}{size_text} "
            "has been approved."
        )
    else:
        notification_type = "WORKWEAR_REQUEST_REJECTED"
        title = "Workwear Request Rejected"
        severity = "WARNING"
        message = (
            f"Your request for {workwear_request.item_type}{size_text} "
            f"was rejected. Reason: {note}"
        )

    create_notification_with_recipients(
        db,
        {
            "branch_id": workwear_request.branch_id,
            "type": notification_type,
            "title": title,
            "message": message,
            "severity": severity,
            "target_url": "/staff/requests",
            "dedupe_key": f"WORKWEAR_REQUEST_DECISION:{workwear_request.id}:{decision}",
        },
        [workwear_request.staff_user_id],
    )


def _write_audit_log(
    db: Session,
    actor_user: User,
    workwear_request: WorkwearRequest,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action="workwear.request_created",
            entity_type="workwear_request",
            entity_id=str(workwear_request.id),
            metadata_json=metadata,
        ),
    )


def _to_read(workwear_request: WorkwearRequest) -> WorkwearRequestRead:
    return WorkwearRequestRead(
        id=workwear_request.id,
        staff_user_id=workwear_request.staff_user_id,
        staff_name=(
            workwear_request.staff_user.full_name
            if workwear_request.staff_user
            else "Staff"
        ),
        branch_id=workwear_request.branch_id,
        branch_name=workwear_request.branch.name if workwear_request.branch else None,
        item_type=workwear_request.item_type,
        size=workwear_request.size,
        notes=workwear_request.notes,
        status=workwear_request.status,
        reviewed_by_name=(
            workwear_request.reviewed_by_user.full_name
            if workwear_request.reviewed_by_user
            else None
        ),
        reviewed_at=workwear_request.reviewed_at,
        review_note=workwear_request.review_note,
        fulfilled_at=workwear_request.fulfilled_at,
        created_at=workwear_request.created_at,
        updated_at=workwear_request.updated_at,
    )


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None
