from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
import secrets
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.services.email_service import send_invite_email
from app.core.security import hash_password
from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.branch_manager_assignment_history import BranchManagerAssignmentHistory
from app.models.mcp_access_token import McpAccessToken
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.services.mcp_token_service import CLAUDE, claude_role_allowed, mcp_allowed
from app.schemas.user import (
    UserBranchAssignmentInput,
    UserAssignedBranchRead,
    UserCreateInvite,
    UserDetailRead,
    UserInviteResponse,
    UserInviteVerifyResponse,
    UserListItem,
    UserSetPasswordRequest,
    UserMcpAccessUpdate,
    UserStatusUpdate,
    UserRoleAssignmentRequest,
    UserUpdate,
)


INVITE_EXPIRY_HOURS = 24
OTP_MAX_FAILED_ATTEMPTS = 5
IBC_ADMIN_MANAGEABLE_ROLES = {
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
    UserRole.STAKEHOLDER,
    UserRole.STAFF,
}


def list_users(db: Session) -> list[UserListItem]:
    users = db.scalars(
        select(User)
        .options(
            selectinload(User.branch_assignments).selectinload(
                UserBranchAssignment.branch,
            ),
        )
        .order_by(User.created_at.desc()),
    ).all()
    return [_to_user_list_item(user) for user in users]


def get_user_detail(db: Session, user_id: UUID) -> UserDetailRead:
    return _to_user_detail(_get_user_or_404(db, user_id))


def invite_user(
    db: Session,
    payload: UserCreateInvite,
    actor_user: User,
    record_direct_hire: bool = True,
) -> UserInviteResponse:
    _ensure_actor_can_create_role(actor_user, payload.role)
    _ensure_email_available(db, payload.email)
    _validate_assignments(payload.role, payload.branch_assignments)

    invite_otp = _generate_otp()
    invite_token = secrets.token_urlsafe(32)
    invite_expires_at = datetime.now(UTC) + timedelta(hours=INVITE_EXPIRY_HOURS)

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        hashed_password=None,
        role=payload.role,
        status=UserStatus.INVITED,
        is_active=False,
        invite_token=invite_token,
        invite_otp=invite_otp,
        invite_expires_at=invite_expires_at,
        otp_failed_attempts=0,
        invited_by_user_id=actor_user.id,
    )
    db.add(user)
    db.flush()

    _replace_branch_assignments(db, user, payload.branch_assignments)
    if (
        record_direct_hire
        and user.role == UserRole.STAFF
        and actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
    ):
        from app.services.hire_request_service import record_direct_staff_hire

        for branch_id in dict.fromkeys(
            assignment.branch_id for assignment in payload.branch_assignments
        ):
            record_direct_staff_hire(db, user, branch_id, actor_user)

    _write_audit_log(
        db,
        actor_user,
        "user.invited",
        user,
        {
            "role": user.role.value,
            "branch_ids": [
                str(assignment.branch_id)
                for assignment in payload.branch_assignments
            ],
        },
    )
    db.commit()
    return _invite_response(_get_user_or_404(db, user.id), invite_otp, actor_user)


def update_user(
    db: Session,
    user_id: UUID,
    payload: UserUpdate,
    actor_user: User,
) -> UserDetailRead:
    user = _get_user_or_404(db, user_id)
    _ensure_actor_can_manage_user(actor_user, user)

    update_data = payload.model_dump(exclude_unset=True, exclude={"branch_assignments"})
    new_role = update_data.get("role")
    if new_role is not None:
        _ensure_role_update_allowed(actor_user, user, new_role)

    for field, value in update_data.items():
        setattr(user, field, value)

    effective_role = new_role or user.role
    if payload.branch_assignments is not None:
        _validate_assignments(effective_role, payload.branch_assignments)
        _replace_branch_assignments(db, user, payload.branch_assignments)
        _write_audit_log(
            db,
            actor_user,
            "user.branch_assignment_changed",
            user,
            {
                "assignment_count": len(payload.branch_assignments),
                "branch_ids": [
                    str(assignment.branch_id)
                    for assignment in payload.branch_assignments
                ],
            },
        )

    _write_audit_log(
        db,
        actor_user,
        "user.updated",
        user,
        {"updated_fields": sorted(update_data.keys())},
    )
    db.commit()
    return get_user_detail(db, user.id)


def set_user_status(
    db: Session,
    user_id: UUID,
    payload: UserStatusUpdate,
    actor_user: User,
) -> UserDetailRead:
    user = _get_user_or_404(db, user_id)
    _ensure_actor_can_manage_user(actor_user, user)
    if user.id == actor_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own user status",
        )

    user.status = payload.status
    user.is_active = payload.status == UserStatus.ACTIVE
    action = "user.activated" if payload.status == UserStatus.ACTIVE else "user.deactivated"
    _write_audit_log(
        db,
        actor_user,
        action,
        user,
        {"status": payload.status.value},
    )
    db.commit()
    return get_user_detail(db, user.id)


def set_user_mcp_access(
    db: Session,
    user_id: UUID,
    payload: UserMcpAccessUpdate,
    actor_user: User,
) -> UserDetailRead:
    """Super admin turns Claude/Alexa (MCP) access on or off for one user."""
    if actor_user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only a super admin can change Claude access.")
    user = _get_user_or_404(db, user_id)
    if user.role == UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Super admins always have Claude access.",
        )
    if payload.enabled and not claude_role_allowed(user):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Claude is only for admins and managers. Staff use Alexa.",
        )
    user.mcp_enabled = payload.enabled
    revoked = 0
    if not payload.enabled:
        # Stop at once: this user's Claude tokens no longer work (Alexa stays).
        now = datetime.now(UTC)
        for token in db.scalars(
            select(McpAccessToken).where(
                McpAccessToken.user_id == user.id,
                McpAccessToken.revoked_at.is_(None),
                McpAccessToken.kind == CLAUDE,
            )
        ):
            token.revoked_at = now
            revoked += 1
    _write_audit_log(
        db,
        actor_user,
        "user.mcp_enabled" if payload.enabled else "user.mcp_disabled",
        user,
        {"mcp_enabled": payload.enabled, "tokens_revoked": revoked},
    )
    db.commit()
    return get_user_detail(db, user.id)


def resend_invite(
    db: Session,
    user_id: UUID,
    actor_user: User,
) -> UserInviteResponse:
    user = _get_user_or_404(db, user_id)
    _ensure_actor_can_manage_user(actor_user, user)
    if user.status != UserStatus.INVITED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invite can only be resent for invited users",
        )

    invite_otp = _generate_otp()
    user.invite_otp = invite_otp
    user.otp_failed_attempts = 0
    user.invite_token = secrets.token_urlsafe(32)
    user.invite_expires_at = datetime.now(UTC) + timedelta(hours=INVITE_EXPIRY_HOURS)
    _write_audit_log(db, actor_user, "user.invite_resent", user, {})
    db.commit()
    return _invite_response(_get_user_or_404(db, user.id), invite_otp, actor_user)


def verify_invite_otp(
    db: Session,
    email: str | None,
    otp: str,
    token: str | None = None,
) -> UserInviteVerifyResponse:
    user = _get_invited_user(db, email=email, otp=otp, token=token)
    return UserInviteVerifyResponse(
        password_setup_allowed=True,
        email=user.email,
        full_name=user.full_name,
    )


def set_password_from_invite(
    db: Session,
    payload: UserSetPasswordRequest,
) -> UserDetailRead:
    if payload.password != payload.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password and confirm password do not match",
        )

    user = _get_invited_user(
        db,
        email=payload.email,
        otp=payload.otp,
        token=payload.token,
    )
    user.hashed_password = hash_password(payload.password)
    user.status = UserStatus.ACTIVE
    user.is_active = True
    user.invite_accepted_at = datetime.now(UTC)
    user.invite_token = None
    user.invite_otp = None
    user.invite_expires_at = None
    _write_audit_log(
        db,
        user,
        "user.password_set_from_invite",
        user,
        {"source": "invite"},
    )
    db.commit()
    return get_user_detail(db, user.id)


def assign_user_to_branches(
    db: Session,
    user_id: UUID,
    assignments: list[UserBranchAssignmentInput],
    actor_user: User,
) -> UserDetailRead:
    user = _get_user_or_404(db, user_id)
    _ensure_actor_can_manage_user(actor_user, user)
    _validate_assignments(user.role, assignments)
    _replace_branch_assignments(db, user, assignments)
    _write_audit_log(
        db,
        actor_user,
        "user.branch_assignment_changed",
        user,
        {
            "assignment_count": len(assignments),
            "branch_ids": [str(assignment.branch_id) for assignment in assignments],
        },
    )
    db.commit()
    return get_user_detail(db, user.id)


def assign_user_role_and_branches(
    db: Session,
    user_id: UUID,
    payload: UserRoleAssignmentRequest,
    actor_user: User,
) -> UserDetailRead:
    user = _get_user_or_404(db, user_id)
    _ensure_actor_can_manage_user(actor_user, user)
    _ensure_role_update_allowed(actor_user, user, payload.role)

    if actor_user.id == user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own role assignment",
        )
    if not user.is_active or user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active users can be reassigned",
        )

    old_role = user.role
    old_branch_ids = [assignment.branch_id for assignment in user.branch_assignments]
    old_primary_branch_id = next(
        (assignment.branch_id for assignment in user.branch_assignments if assignment.is_primary),
        None,
    )

    unique_branch_ids = list(dict.fromkeys(payload.branch_ids))
    if payload.role in {UserRole.BRANCH_MANAGER, UserRole.STAFF} and not unique_branch_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{payload.role.value} must have at least one assigned branch",
        )

    primary_branch_id = payload.primary_branch_id
    if unique_branch_ids and primary_branch_id is None:
        primary_branch_id = unique_branch_ids[0]
    if primary_branch_id is not None and primary_branch_id not in unique_branch_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Primary branch must be included in branch assignments",
        )

    _validate_target_branches_active(db, unique_branch_ids)

    assignments = [
        UserBranchAssignmentInput(
            branch_id=branch_id,
            ownership_percentage=None,
            is_primary=branch_id == primary_branch_id,
        )
        for branch_id in unique_branch_ids
    ]
    _validate_assignments(payload.role, assignments)

    user.role = payload.role
    _replace_branch_assignments(db, user, assignments)

    effective_from = payload.effective_from or date.today()
    normalized_reason = payload.reason.strip() if payload.reason else None
    _update_branch_manager_assignment_history(
        db,
        user=user,
        actor_user=actor_user,
        new_role=payload.role,
        branch_ids=unique_branch_ids,
        effective_from=effective_from,
        reason=normalized_reason,
    )
    _write_audit_log(
        db,
        actor_user,
        "user.role_assignment_updated",
        user,
        {
            "old_role": old_role.value,
            "new_role": payload.role.value,
            "old_branch_ids": [str(branch_id) for branch_id in old_branch_ids],
            "new_branch_ids": [str(branch_id) for branch_id in unique_branch_ids],
            "old_primary_branch_id": str(old_primary_branch_id) if old_primary_branch_id else None,
            "new_primary_branch_id": str(primary_branch_id) if primary_branch_id else None,
            "effective_from": effective_from.isoformat(),
            "reason": normalized_reason,
        },
    )
    db.commit()
    return get_user_detail(db, user.id)


def _get_user_or_404(db: Session, user_id: UUID) -> User:
    user = db.scalar(
        select(User)
        .where(User.id == user_id)
        .options(
            selectinload(User.branch_assignments).selectinload(
                UserBranchAssignment.branch,
            ),
        ),
    )
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


def _get_invited_user(
    db: Session,
    email: str | None,
    otp: str,
    token: str | None,
) -> User:
    if email is None and token is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email or invite token is required",
        )

    conditions = [User.invite_otp == otp, User.status == UserStatus.INVITED]
    if token is not None:
        conditions.append(User.invite_token == token)
    if email is not None:
        conditions.append(User.email == email)

    user = db.scalar(select(User).where(*conditions))
    if user is None:
        _count_wrong_invite_code(db, email, token)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid invite verification details",
        )
    if user.invite_expires_at is None or user.invite_expires_at < datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invite has expired",
        )
    return user


def _ensure_email_available(db: Session, email: str) -> None:
    existing_user = db.scalar(select(User).where(User.email == email))
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )


def _ensure_actor_can_create_role(actor_user: User, role: UserRole) -> None:
    if role == UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SUPER_ADMIN users cannot be invited from User Management",
        )
    if actor_user.role == UserRole.SUPER_ADMIN:
        return
    if actor_user.role == UserRole.IBC_ADMIN and role in IBC_ADMIN_MANAGEABLE_ROLES:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to create this user role",
    )


def _ensure_actor_can_manage_user(actor_user: User, target_user: User) -> None:
    if actor_user.role == UserRole.SUPER_ADMIN:
        return
    if (
        actor_user.role == UserRole.IBC_ADMIN
        and target_user.role in IBC_ADMIN_MANAGEABLE_ROLES
    ):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to manage this user",
    )


def _ensure_role_update_allowed(
    actor_user: User,
    target_user: User,
    new_role: UserRole,
) -> None:
    if target_user.role == UserRole.SUPER_ADMIN and new_role != UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SUPER_ADMIN role cannot be changed from User Management",
        )
    if new_role == UserRole.SUPER_ADMIN and target_user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Users cannot be promoted to SUPER_ADMIN from User Management",
        )
    if actor_user.role == UserRole.SUPER_ADMIN:
        return
    if new_role in IBC_ADMIN_MANAGEABLE_ROLES:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to assign this role",
    )


def _validate_assignments(
    role: UserRole,
    assignments: list[UserBranchAssignmentInput],
) -> None:
    seen_branch_ids: set[UUID] = set()
    for assignment in assignments:
        if assignment.branch_id in seen_branch_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate branch assignment is not allowed",
            )
        seen_branch_ids.add(assignment.branch_id)

        if role != UserRole.STAKEHOLDER and assignment.ownership_percentage is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ownership percentage is only allowed for stakeholders",
            )
        if role == UserRole.STAKEHOLDER and assignment.ownership_percentage is not None:
            if assignment.ownership_percentage < Decimal("0") or assignment.ownership_percentage > Decimal("100"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Ownership percentage must be between 0 and 100",
                )


def _replace_branch_assignments(
    db: Session,
    user: User,
    assignments: list[UserBranchAssignmentInput],
) -> None:
    branch_ids = [assignment.branch_id for assignment in assignments]
    if branch_ids:
        existing_branch_ids = set(
            db.scalars(select(Branch.id).where(Branch.id.in_(branch_ids))).all(),
        )
        missing_branch_ids = set(branch_ids) - existing_branch_ids
        if missing_branch_ids:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="One or more selected branches do not exist",
            )

    user.branch_assignments.clear()
    db.flush()

    for assignment in assignments:
        user.branch_assignments.append(
            UserBranchAssignment(
                user_id=user.id,
                branch_id=assignment.branch_id,
                ownership_percentage=(
                    assignment.ownership_percentage
                    if user.role == UserRole.STAKEHOLDER
                    else None
                ),
                is_primary=assignment.is_primary,
            ),
        )


def _validate_target_branches_active(db: Session, branch_ids: list[UUID]) -> None:
    if not branch_ids:
        return
    branches = db.scalars(
        select(Branch).where(Branch.id.in_(branch_ids)),
    ).all()
    found_ids = {branch.id for branch in branches}
    missing_ids = set(branch_ids) - found_ids
    if missing_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more selected branches do not exist",
        )
    inactive_ids = [str(branch.id) for branch in branches if not branch.is_active]
    if inactive_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive branches cannot be assigned",
        )


def _update_branch_manager_assignment_history(
    db: Session,
    user: User,
    actor_user: User,
    new_role: UserRole,
    branch_ids: list[UUID],
    effective_from: date,
    reason: str | None,
) -> None:
    now = datetime.now(UTC)
    active_entries = db.scalars(
        select(BranchManagerAssignmentHistory)
        .where(
            BranchManagerAssignmentHistory.is_active.is_(True),
        ),
    ).all()

    for entry in active_entries:
        should_close = False
        if new_role == UserRole.BRANCH_MANAGER:
            if entry.user_id == user.id:
                should_close = True
            elif entry.branch_id in branch_ids:
                should_close = True
        else:
            if entry.user_id == user.id:
                should_close = True

        if should_close:
            entry.is_active = False
            entry.end_date = effective_from
            entry.ended_by_user_id = actor_user.id
            entry.ended_at = now

    if new_role != UserRole.BRANCH_MANAGER:
        return

    for branch_id in branch_ids:
        db.add(
            BranchManagerAssignmentHistory(
                branch_id=branch_id,
                user_id=user.id,
                role_type="PRIMARY_MANAGER",
                start_date=effective_from,
                is_active=True,
                assigned_by_user_id=actor_user.id,
                assigned_at=now,
                reason=reason,
            ),
        )


def _to_user_list_item(user: User) -> UserListItem:
    return UserListItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        profile_image_url=user.profile_image_url,
        role=user.role,
        status=user.status,
        is_active=user.is_active,
        mcp_access=mcp_allowed(user),
        assigned_branches=_assignment_reads(user),
    )


def _to_user_detail(user: User) -> UserDetailRead:
    base = _to_user_list_item(user)
    return UserDetailRead(
        **base.model_dump(),
        invited_by_user_id=user.invited_by_user_id,
        invite_expires_at=user.invite_expires_at,
        invite_accepted_at=user.invite_accepted_at,
        last_login_at=user.last_login_at,
    )


def _assignment_reads(user: User) -> list[UserAssignedBranchRead]:
    assignments = []
    for assignment in user.branch_assignments:
        if assignment.branch is None:
            continue
        assignments.append(
            UserAssignedBranchRead(
                branch_id=assignment.branch_id,
                branch_name=assignment.branch.name,
                branch_code=assignment.branch.code,
                ownership_percentage=assignment.ownership_percentage,
                is_primary=assignment.is_primary,
            ),
        )
    return assignments


def _invite_response(user: User, otp: str, actor_user: User) -> UserInviteResponse:
    """Email the invite to the new user. The link and code are returned to the admin only when
    the email could not be sent, so they can pass them on themselves."""
    invite_link = f"{settings.FRONTEND_BASE_URL}/accept-invite?token={user.invite_token}"
    email_sent = send_invite_email(
        to=user.email,
        full_name=user.full_name,
        role_label=user.role.value.replace("_", " ").title().replace("Ibc", "IBC"),
        invited_by=actor_user.full_name,
        link=invite_link,
        otp=otp,
        hours=INVITE_EXPIRY_HOURS,
    )
    return UserInviteResponse(
        user=_to_user_detail(user),
        invite_link=None if email_sent else invite_link,
        otp=None if email_sent else otp,
        invite_expires_at=user.invite_expires_at,
        email_sent=email_sent,
    )


def _count_wrong_invite_code(db: Session, email: str | None, token: str | None) -> None:
    """After OTP_MAX_FAILED_ATTEMPTS wrong codes the invite code is cancelled; an admin resends it."""
    conditions = [User.status == UserStatus.INVITED, User.invite_otp.is_not(None)]
    if token is not None:
        conditions.append(User.invite_token == token)
    if email is not None:
        conditions.append(User.email == email)
    user = db.scalar(select(User).where(*conditions))
    if user is None:
        return
    user.otp_failed_attempts = (user.otp_failed_attempts or 0) + 1
    if user.otp_failed_attempts >= OTP_MAX_FAILED_ATTEMPTS:
        user.invite_otp = None
    db.commit()


def _generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    target_user: User,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="user",
            entity_id=str(target_user.id),
            metadata_json=metadata,
        ),
    )
