from pathlib import Path
from uuid import UUID
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_roles
from app.core.config import settings
from app.models.branch import Branch
from app.models.staff_profile import StaffProfile
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.user import (
    MyProfileBranchRead,
    MyProfileRead,
    MyProfileUpdate,
    UserRoleAssignmentRequest,
    UserCreateInvite,
    UserDetailRead,
    UserInviteResponse,
    UserInviteVerifyRequest,
    UserInviteVerifyResponse,
    UserListItem,
    UserRead,
    UserSetPasswordRequest,
    UserMcpAccessUpdate,
    UserStatusUpdate,
    UserUpdate,
)
from app.services.user_service import (
    get_user_detail,
    invite_user,
    list_users,
    resend_invite,
    assign_user_role_and_branches,
    set_password_from_invite,
    set_user_mcp_access,
    set_user_status,
    update_user,
    verify_invite_otp,
)


router = APIRouter(prefix="/api/users", tags=["users"])
PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024
PROFILE_IMAGE_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}


@router.post("/invite/verify", response_model=UserInviteVerifyResponse)
def verify_invite(
    payload: UserInviteVerifyRequest,
    db: Session = Depends(get_db),
) -> UserInviteVerifyResponse:
    return verify_invite_otp(db, payload.email, payload.otp, payload.token)


@router.post("/invite/set-password", response_model=UserDetailRead)
def set_invite_password(
    payload: UserSetPasswordRequest,
    db: Session = Depends(get_db),
) -> UserDetailRead:
    return set_password_from_invite(db, payload)


@router.get("", response_model=list[UserListItem])
def read_users(
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> list[UserListItem]:
    return list_users(db)


@router.get("/me/profile", response_model=MyProfileRead)
def read_my_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileRead:
    return _build_my_profile_read(db, current_user)


@router.patch("/me/profile", response_model=MyProfileRead)
def update_my_profile(
    payload: MyProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileRead:
    if payload.full_name is not None:
        full_name = payload.full_name.strip()
        if not full_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name cannot be empty.",
            )
        current_user.full_name = full_name
    if payload.phone is not None:
        current_user.phone = _normalize_optional(payload.phone)
    if payload.address is not None:
        staff_profile = _get_or_create_staff_profile(db, current_user.id)
        staff_profile.address = _normalize_optional(payload.address)
    db.commit()
    db.refresh(current_user)
    return _build_my_profile_read(db, current_user)


@router.post("/me/profile-image", response_model=UserRead)
async def upload_my_profile_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserRead:
    content = await file.read()
    _validate_profile_image_upload(content, file.content_type)
    extension = _detected_profile_image_extension(content)
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only JPG, PNG, and WEBP profile images are supported.",
        )
    _delete_profile_image_file(current_user.profile_image_url)
    upload_dir = settings.UPLOADS_DIR / "profile-images"
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_filename = f"{current_user.id.hex}_{uuid4().hex}{extension}"
    target_path = upload_dir / safe_filename
    target_path.write_bytes(content)
    current_user.profile_image_url = f"/uploads/profile-images/{safe_filename}"
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.delete("/me/profile-image", response_model=UserRead)
def delete_my_profile_image(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserRead:
    _delete_profile_image_file(current_user.profile_image_url)
    current_user.profile_image_url = None
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.post("/invite", response_model=UserInviteResponse, status_code=201)
def invite_user_route(
    payload: UserCreateInvite,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserInviteResponse:
    return invite_user(db, payload, current_user)


@router.get("/{user_id}", response_model=UserDetailRead)
def read_user_detail(
    user_id: UUID,
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserDetailRead:
    return get_user_detail(db, user_id)


@router.patch("/{user_id}", response_model=UserDetailRead)
def update_user_route(
    user_id: UUID,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserDetailRead:
    return update_user(db, user_id, payload, current_user)


@router.patch("/{user_id}/status", response_model=UserDetailRead)
def update_user_status_route(
    user_id: UUID,
    payload: UserStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserDetailRead:
    return set_user_status(db, user_id, payload, current_user)


@router.patch("/{user_id}/mcp-access", response_model=UserDetailRead)
def update_user_mcp_access_route(
    user_id: UUID,
    payload: UserMcpAccessUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> UserDetailRead:
    """Turn Claude/Alexa (MCP) access on or off for a user. Super admin only."""
    return set_user_mcp_access(db, user_id, payload, current_user)


@router.post("/{user_id}/resend-invite", response_model=UserInviteResponse)
def resend_user_invite_route(
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserInviteResponse:
    return resend_invite(db, user_id, current_user)


@router.patch("/{user_id}/role-assignment", response_model=UserDetailRead)
def update_user_role_assignment(
    user_id: UUID,
    payload: UserRoleAssignmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> UserDetailRead:
    return assign_user_role_and_branches(db, user_id, payload, current_user)


def _validate_profile_image_upload(content: bytes, content_type: str | None) -> None:
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile image file is empty.",
        )
    if len(content) > PROFILE_IMAGE_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Profile image file must be 2 MB or smaller.",
        )
    if content_type not in PROFILE_IMAGE_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only JPG, PNG, and WEBP profile images are supported.",
        )


def _detected_profile_image_extension(content: bytes) -> str | None:
    if content.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return ".webp"
    return None


def _delete_profile_image_file(image_url: str | None) -> None:
    if not image_url or not image_url.startswith("/uploads/profile-images/"):
        return
    filename = Path(image_url).name
    target_path = settings.UPLOADS_DIR / "profile-images" / filename
    try:
        target_path.unlink(missing_ok=True)
    except OSError:
        return


def _build_my_profile_read(db: Session, current_user: User) -> MyProfileRead:
    staff_profile = db.scalar(
        select(StaffProfile).where(StaffProfile.user_id == current_user.id),
    )
    assignment_rows = db.execute(
        select(UserBranchAssignment, Branch)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .where(UserBranchAssignment.user_id == current_user.id)
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    ).all()
    assigned_branches = [
        MyProfileBranchRead(
            branch_id=assignment.branch_id,
            branch_name=branch.name,
            branch_code=branch.code,
            is_primary=assignment.is_primary,
        )
        for assignment, branch in assignment_rows
    ]
    primary_branch = next((branch for branch in assigned_branches if branch.is_primary), None)
    if primary_branch is None and assigned_branches:
        primary_branch = assigned_branches[0]

    return MyProfileRead(
        id=current_user.id,
        full_name=current_user.full_name,
        email=current_user.email,
        phone=current_user.phone,
        role=current_user.role,
        status=current_user.status,
        is_active=current_user.is_active,
        profile_image_url=current_user.profile_image_url,
        address=staff_profile.address if staff_profile else None,
        employment_type=staff_profile.employment_type if staff_profile else None,
        trained_area=staff_profile.trained_area if staff_profile else None,
        trained_areas=list(staff_profile.trained_areas or []) if staff_profile else [],
        branch_id=primary_branch.branch_id if primary_branch else None,
        branch_name=primary_branch.branch_name if primary_branch else None,
        branch_code=primary_branch.branch_code if primary_branch else None,
        assigned_branches=assigned_branches,
        last_login_at=current_user.last_login_at,
        joined_at=current_user.created_at,
    )


def _get_or_create_staff_profile(db: Session, user_id: UUID) -> StaffProfile:
    staff_profile = db.scalar(
        select(StaffProfile).where(StaffProfile.user_id == user_id),
    )
    if staff_profile is None:
        staff_profile = StaffProfile(user_id=user_id)
        db.add(staff_profile)
        db.flush()
    return staff_profile


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None
