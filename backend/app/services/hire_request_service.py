from datetime import UTC, date, datetime, time
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.hire_request import HireRequest
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.hire_request import (
    CreateAccountResponse,
    HireRequestCreate,
    HireRequestFilters,
    HireRequestListResponse,
    HireRequestRead,
    OpsDecisionRequest,
)
from app.schemas.user import UserBranchAssignmentInput, UserCreateInvite
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_assigned_operations_manager_user_ids,
    get_super_admin_and_ibc_admin_user_ids,
)


PENDING_OPS_APPROVAL = "PENDING_OPS_APPROVAL"
APPROVED_BY_OPS = "APPROVED_BY_OPS"
REJECTED_BY_OPS = "REJECTED_BY_OPS"
ACCOUNT_CREATED = "ACCOUNT_CREATED"
BRANCH_REQUEST_SOURCE = "BRANCH_REQUEST"
DIRECT_SOURCE = "DIRECT"
OPEN_HIRE_STATUSES = {PENDING_OPS_APPROVAL, APPROVED_BY_OPS}
ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}


def create_hire_request(
    db: Session,
    payload: HireRequestCreate,
    actor_user: User,
) -> HireRequestRead:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can submit hire requests",
        )

    branch_id = _resolve_branch_for_branch_manager(db, actor_user, payload.branch_id)
    branch = _get_branch_or_404(db, branch_id)
    candidate_email = payload.candidate_email.lower()
    _ensure_user_email_available(db, candidate_email)
    _ensure_no_open_hire_request(db, candidate_email)

    hire_request = HireRequest(
        branch_id=branch_id,
        branch_manager_id=actor_user.id,
        candidate_name=payload.candidate_name.strip(),
        candidate_email=candidate_email,
        candidate_phone=payload.candidate_phone,
        status=PENDING_OPS_APPROVAL,
    )
    db.add(hire_request)
    db.flush()

    _notify_hire_request_submitted(db, hire_request, branch, actor_user)
    _write_audit_log(
        db,
        actor_user,
        "hire_request.submitted",
        hire_request,
        {
            "branch_id": str(branch_id),
            "candidate_email": candidate_email,
            "candidate_name": hire_request.candidate_name,
        },
    )
    db.commit()
    return _to_read(_get_hire_request_or_404(db, hire_request.id))


def list_hire_requests(
    db: Session,
    actor_user: User,
    filters: HireRequestFilters,
) -> HireRequestListResponse:
    query = _hire_request_base_query()
    count_query = select(func.count(HireRequest.id))
    conditions = _visibility_conditions(db, actor_user)

    if filters.status:
        conditions.append(HireRequest.status == filters.status)
    if filters.source:
        conditions.append(HireRequest.source == filters.source)
    if filters.branch_id:
        conditions.append(HireRequest.branch_id == filters.branch_id)
    if filters.date_from:
        conditions.append(
            HireRequest.created_at >= datetime.combine(filters.date_from, time.min, UTC),
        )
    if filters.date_to:
        conditions.append(
            HireRequest.created_at <= datetime.combine(filters.date_to, time.max, UTC),
        )

    for condition in conditions:
        query = query.where(condition)
        count_query = count_query.where(condition)

    total = db.scalar(count_query) or 0
    hire_requests = db.scalars(
        query.order_by(HireRequest.created_at.desc())
        .limit(filters.limit)
        .offset(filters.offset),
    ).all()
    return HireRequestListResponse(
        items=[_to_read(hire_request) for hire_request in hire_requests],
        total=total,
        limit=filters.limit,
        offset=filters.offset,
    )


def ops_decision(
    db: Session,
    hire_request_id: UUID,
    payload: OpsDecisionRequest,
    actor_user: User,
) -> HireRequestRead:
    if actor_user.role != UserRole.OPERATIONS_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Operations Managers can review hire requests",
        )

    hire_request = _get_hire_request_or_404(db, hire_request_id)
    _ensure_user_assigned_to_branch(db, actor_user, hire_request.branch_id)
    if hire_request.status != PENDING_OPS_APPROVAL:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending hire requests can be reviewed",
        )

    decision = payload.decision.upper()
    note = payload.note.strip() if payload.note else ""
    now = datetime.now(UTC)
    hire_request.ops_manager_id = actor_user.id
    hire_request.ops_reviewed_at = now
    hire_request.ops_decision_note = note or None

    if decision == "APPROVED":
        hire_request.status = APPROVED_BY_OPS
        _notify_hire_request_approved(db, hire_request)
        audit_action = "hire_request.approved"
    elif decision == "REJECTED":
        if not note:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Rejection reason is required",
            )
        hire_request.status = REJECTED_BY_OPS
        _notify_hire_request_rejected(db, hire_request, note)
        audit_action = "hire_request.rejected"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decision must be APPROVED or REJECTED",
        )

    _write_audit_log(
        db,
        actor_user,
        audit_action,
        hire_request,
        {
            "decision": decision,
            "note": note or None,
            "branch_id": str(hire_request.branch_id),
        },
    )
    db.commit()
    return _to_read(_get_hire_request_or_404(db, hire_request_id))


def create_staff_account_from_hire_request(
    db: Session,
    hire_request_id: UUID,
    actor_user: User,
) -> CreateAccountResponse:
    if actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Super Admin or IBC Admin can create staff accounts",
        )

    hire_request = _get_hire_request_or_404(db, hire_request_id)
    if hire_request.status != APPROVED_BY_OPS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only Operations-approved hire requests can create accounts",
        )

    _ensure_user_email_available(db, hire_request.candidate_email)
    from app.services.user_service import invite_user

    invite_response = invite_user(
        db,
        UserCreateInvite(
            full_name=hire_request.candidate_name,
            email=hire_request.candidate_email,
            phone=hire_request.candidate_phone,
            role=UserRole.STAFF,
            branch_assignments=[
                UserBranchAssignmentInput(
                    branch_id=hire_request.branch_id,
                    is_primary=True,
                ),
            ],
        ),
        actor_user,
        record_direct_hire=False,
    )

    hire_request = _get_hire_request_or_404(db, hire_request_id)
    hire_request.status = ACCOUNT_CREATED
    hire_request.admin_actioned_by = actor_user.id
    hire_request.admin_actioned_at = datetime.now(UTC)
    hire_request.created_user_id = invite_response.user.id
    hire_request.generated_invite_link = invite_response.invite_link
    hire_request.generated_otp = invite_response.otp

    _notify_hire_account_created(db, hire_request)
    _write_audit_log(
        db,
        actor_user,
        "hire_request.account_created",
        hire_request,
        {
            "created_user_id": str(invite_response.user.id),
            "branch_id": str(hire_request.branch_id),
            "candidate_email": hire_request.candidate_email,
        },
    )
    db.commit()
    hire_request = _get_hire_request_or_404(db, hire_request_id)
    return CreateAccountResponse(
        message="Staff invite created",
        hire_request=_to_read(hire_request),
        invite_link=invite_response.invite_link,
        otp=invite_response.otp,
        created_user_id=invite_response.user.id,
        email_sent=invite_response.email_sent,
    )


def record_direct_staff_hire(
    db: Session,
    created_user: User,
    branch_id: UUID,
    actor_user: User,
) -> HireRequest | None:
    if created_user.role != UserRole.STAFF:
        return None
    if actor_user.role not in ADMIN_ROLES:
        return None

    existing_request = db.scalar(
        select(HireRequest).where(
            HireRequest.created_user_id == created_user.id,
            HireRequest.branch_id == branch_id,
            HireRequest.source == DIRECT_SOURCE,
        ),
    )
    if existing_request is not None:
        return existing_request

    branch = _get_branch_or_404(db, branch_id)
    now = datetime.now(UTC)
    hire_request = HireRequest(
        branch_id=branch_id,
        branch_manager_id=None,
        candidate_name=created_user.full_name,
        candidate_email=created_user.email.lower(),
        candidate_phone=created_user.phone,
        status=ACCOUNT_CREATED,
        source=DIRECT_SOURCE,
        created_by_id=actor_user.id,
        created_by_role=_role_label(actor_user.role),
        admin_actioned_by=actor_user.id,
        admin_actioned_at=now,
        created_user_id=created_user.id,
    )
    db.add(hire_request)
    db.flush()

    _notify_direct_staff_hire(db, hire_request, branch, created_user, actor_user)
    _write_audit_log(
        db,
        actor_user,
        "hire.staff_direct_created",
        hire_request,
        {
            "branch_id": str(branch_id),
            "branch_name": branch.name,
            "created_user_id": str(created_user.id),
            "staff_name": created_user.full_name,
            "staff_email": created_user.email,
            "admin_user_id": str(actor_user.id),
            "source": DIRECT_SOURCE,
        },
    )
    return hire_request


def _hire_request_base_query():
    return select(HireRequest).options(
        joinedload(HireRequest.branch),
        joinedload(HireRequest.branch_manager),
        joinedload(HireRequest.created_by),
        joinedload(HireRequest.ops_manager),
        joinedload(HireRequest.admin_user),
    )


def _visibility_conditions(db: Session, actor_user: User) -> list:
    if actor_user.role in ADMIN_ROLES:
        return []
    if actor_user.role in {UserRole.OPERATIONS_MANAGER, UserRole.BRANCH_MANAGER}:
        branch_ids = _assigned_branch_ids(db, actor_user)
        if not branch_ids:
            return [HireRequest.id.is_(None)]
        if actor_user.role == UserRole.BRANCH_MANAGER:
            return [
                (HireRequest.branch_id.in_(branch_ids))
                | (HireRequest.branch_manager_id == actor_user.id),
            ]
        return [HireRequest.branch_id.in_(branch_ids)]
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access hire requests",
    )


def _resolve_branch_for_branch_manager(
    db: Session,
    actor_user: User,
    branch_id: UUID | None,
) -> UUID:
    branch_ids = _assigned_branch_ids(db, actor_user)
    if not branch_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No branch assigned yet. Please contact IBC Admin.",
        )
    if branch_id is None:
        if len(branch_ids) == 1:
            return branch_ids[0]
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="branch_id is required when you manage multiple branches",
        )
    if branch_id not in set(branch_ids):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can request staff only for assigned branches",
        )
    return branch_id


def _assigned_branch_ids(db: Session, user: User) -> list[UUID]:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == user.id,
            ),
        ).all(),
    )


def _ensure_user_assigned_to_branch(db: Session, user: User, branch_id: UUID) -> None:
    if branch_id not in set(_assigned_branch_ids(db, user)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branch hire requests",
        )


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _get_hire_request_or_404(db: Session, hire_request_id: UUID) -> HireRequest:
    hire_request = db.scalar(
        _hire_request_base_query().where(HireRequest.id == hire_request_id),
    )
    if hire_request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hire request not found",
        )
    return hire_request


def _ensure_user_email_available(db: Session, email: str) -> None:
    existing_user_id = db.scalar(
        select(User.id).where(func.lower(User.email) == email.lower()),
    )
    if existing_user_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists.",
        )


def _ensure_no_open_hire_request(db: Session, email: str) -> None:
    existing_request_id = db.scalar(
        select(HireRequest.id).where(
            func.lower(HireRequest.candidate_email) == email.lower(),
            HireRequest.status.in_(OPEN_HIRE_STATUSES),
        ),
    )
    if existing_request_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pending hire request already exists for this email.",
        )


def _notify_hire_request_submitted(
    db: Session,
    hire_request: HireRequest,
    branch: Branch,
    branch_manager: User,
) -> None:
    recipient_ids = get_assigned_operations_manager_user_ids(db, branch.id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "HIRE_REQUEST_SUBMITTED",
            "title": "New staff hire request",
            "message": (
                f"{branch_manager.full_name} requested to hire "
                f"{hire_request.candidate_name} for {branch.name}."
            ),
            "severity": "INFO",
            "target_url": "/operations-manager/hire-requests",
            "dedupe_key": f"HIRE_REQUEST_SUBMITTED:{hire_request.id}",
        },
        recipient_ids,
    )


def _notify_hire_request_approved(db: Session, hire_request: HireRequest) -> None:
    admin_ids = get_super_admin_and_ibc_admin_user_ids(db)
    branch_manager_ids = [hire_request.branch_manager_id]
    create_notification_with_recipients(
        db,
        {
            "branch_id": hire_request.branch_id,
            "type": "HIRE_ACCOUNT_CREATION_REQUIRED",
            "title": "Hire request approved",
            "message": (
                f"Hire request for {hire_request.candidate_name} was approved. "
                "Action required: create account."
            ),
            "severity": "WARNING",
            "target_url": "/super-admin/hire-requests",
            "dedupe_key": f"HIRE_REQUEST_APPROVED:{hire_request.id}",
        },
        admin_ids,
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": hire_request.branch_id,
            "type": "HIRE_REQUEST_APPROVED",
            "title": "Hire request approved",
            "message": (
                "Your hire request has been approved. Head Office will create "
                "the account."
            ),
            "severity": "SUCCESS",
            "target_url": "/branch-manager/staff",
            "dedupe_key": f"HIRE_REQUEST_APPROVED_BRANCH:{hire_request.id}",
        },
        branch_manager_ids,
    )


def _notify_hire_request_rejected(
    db: Session,
    hire_request: HireRequest,
    note: str,
) -> None:
    admin_ids = get_super_admin_and_ibc_admin_user_ids(db)
    create_notification_with_recipients(
        db,
        {
            "branch_id": hire_request.branch_id,
            "type": "HIRE_REQUEST_REJECTED",
            "title": "Hire request rejected",
            "message": (
                f"Hire request for {hire_request.candidate_name} was rejected. "
                f"Reason: {note}"
            ),
            "severity": "INFO",
            "target_url": "/super-admin/hire-requests",
            "dedupe_key": f"HIRE_REQUEST_REJECTED:{hire_request.id}",
        },
        admin_ids,
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": hire_request.branch_id,
            "type": "HIRE_REQUEST_REJECTED",
            "title": "Hire request rejected",
            "message": f"Your hire request has been rejected. Reason: {note}",
            "severity": "WARNING",
            "target_url": "/branch-manager/staff",
            "dedupe_key": f"HIRE_REQUEST_REJECTED_BRANCH:{hire_request.id}",
        },
        [hire_request.branch_manager_id],
    )


def _notify_hire_account_created(db: Session, hire_request: HireRequest) -> None:
    if hire_request.branch_manager_id is None:
        return
    recipient_ids = [hire_request.branch_manager_id]
    create_notification_with_recipients(
        db,
        {
            "branch_id": hire_request.branch_id,
            "type": "HIRE_ACCOUNT_CREATED",
            "title": "Staff account invite created",
            "message": (
                f"{hire_request.candidate_name} has been added to your branch. "
                "They will receive an invite shortly."
            ),
            "severity": "SUCCESS",
            "target_url": "/branch-manager/staff",
            "dedupe_key": f"HIRE_ACCOUNT_CREATED:{hire_request.id}",
        },
        list(dict.fromkeys(recipient_ids)),
    )


def _notify_direct_staff_hire(
    db: Session,
    hire_request: HireRequest,
    branch: Branch,
    created_user: User,
    actor_user: User,
) -> None:
    ops_manager_ids = get_assigned_operations_manager_user_ids(db, branch.id)
    if ops_manager_ids:
        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.id,
                "type": "STAFF_ACCOUNT_CREATED_DIRECTLY",
                "title": "New Staff Added",
                "message": (
                    f"{created_user.full_name} has been directly added to "
                    f"{branch.name} by {actor_user.full_name}."
                ),
                "severity": "SUCCESS",
                "target_url": "/operations-manager/hire-requests",
                "dedupe_key": (
                    f"STAFF_ACCOUNT_CREATED_DIRECTLY:{created_user.id}:"
                    f"{branch.id}:OPS"
                ),
            },
            ops_manager_ids,
        )

    branch_manager_ids = get_assigned_branch_manager_user_ids(db, branch.id)
    if branch_manager_ids:
        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.id,
                "type": "STAFF_ACCOUNT_CREATED_DIRECTLY",
                "title": "New Team Member",
                "message": (
                    f"{created_user.full_name} has been added to your branch by "
                    f"{actor_user.full_name}. They will receive a welcome email "
                    "shortly."
                ),
                "severity": "SUCCESS",
                "target_url": "/branch-manager/staff/all",
                "dedupe_key": (
                    f"STAFF_ACCOUNT_CREATED_DIRECTLY:{created_user.id}:"
                    f"{branch.id}:BRANCH_MANAGER"
                ),
            },
            branch_manager_ids,
        )


def _role_label(role: UserRole) -> str:
    if role == UserRole.SUPER_ADMIN:
        return "Super Admin"
    if role == UserRole.IBC_ADMIN:
        return "IBC Admin"
    return role.value.replace("_", " ").title()


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    hire_request: HireRequest,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="hire_request",
            entity_id=str(hire_request.id),
            metadata_json=metadata,
        ),
    )


def _to_read(hire_request: HireRequest) -> HireRequestRead:
    return HireRequestRead(
        id=hire_request.id,
        branch_id=hire_request.branch_id,
        branch_name=hire_request.branch.name if hire_request.branch else "Unknown branch",
        branch_code=hire_request.branch.code if hire_request.branch else "",
        branch_manager_id=hire_request.branch_manager_id,
        branch_manager_name=(
            hire_request.branch_manager.full_name
            if hire_request.branch_manager
            else None
        ),
        source=hire_request.source,
        created_by_id=hire_request.created_by_id,
        created_by_name=(
            hire_request.created_by.full_name if hire_request.created_by else None
        ),
        created_by_role=hire_request.created_by_role,
        candidate_name=hire_request.candidate_name,
        candidate_email=hire_request.candidate_email,
        candidate_phone=hire_request.candidate_phone,
        status=hire_request.status,
        ops_manager_id=hire_request.ops_manager_id,
        ops_manager_name=(
            hire_request.ops_manager.full_name if hire_request.ops_manager else None
        ),
        ops_decision_note=hire_request.ops_decision_note,
        ops_reviewed_at=hire_request.ops_reviewed_at,
        admin_actioned_by=hire_request.admin_actioned_by,
        admin_actioned_by_name=(
            hire_request.admin_user.full_name if hire_request.admin_user else None
        ),
        admin_actioned_at=hire_request.admin_actioned_at,
        created_user_id=hire_request.created_user_id,
        created_at=hire_request.created_at,
        updated_at=hire_request.updated_at,
    )
