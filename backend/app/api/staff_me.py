from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.branch import Branch
from app.models.staff_profile import StaffProfile
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.staff_me import (
    StaffBankDetailsUpdateRequest,
    StaffProfileRead,
    StaffProfileUpdateRequest,
)
from app.schemas.workwear_request import (
    WorkwearRequestCreate,
    WorkwearRequestListResponse,
    WorkwearRequestRead,
)
from app.services.workwear_request_service import (
    create_staff_workwear_request,
    list_my_workwear_requests,
)


router = APIRouter(prefix="/api/staff/me", tags=["staff profile"])


@router.get("/profile", response_model=StaffProfileRead)
def read_my_staff_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffProfileRead:
    return _staff_profile_read(db, current_user)


@router.patch("/profile", response_model=StaffProfileRead)
def update_my_staff_profile(
    payload: StaffProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffProfileRead:
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = _normalize_optional(payload.phone)

    profile = _get_or_create_staff_profile(db, current_user)
    if payload.address is not None:
        profile.address = _normalize_optional(payload.address)

    db.commit()
    db.refresh(current_user)
    return _staff_profile_read(db, current_user)


@router.patch("/bank-details", response_model=StaffProfileRead)
def update_my_staff_bank_details(
    payload: StaffBankDetailsUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffProfileRead:
    profile = _get_or_create_staff_profile(db, current_user)
    for field in (
        "bank_name",
        "account_holder_name",
        "account_number",
        "sort_code",
        "iban",
    ):
        value = getattr(payload, field)
        if value is not None:
            setattr(profile, field, _normalize_optional(value))

    db.commit()
    db.refresh(current_user)
    return _staff_profile_read(db, current_user)


@router.get("/workwear", response_model=WorkwearRequestListResponse)
def read_my_workwear_requests(
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> WorkwearRequestListResponse:
    return list_my_workwear_requests(db, current_user, limit, offset)


@router.post("/workwear", response_model=WorkwearRequestRead)
def create_my_workwear_request(
    payload: WorkwearRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> WorkwearRequestRead:
    return create_staff_workwear_request(db, current_user, payload)


def _staff_profile_read(db: Session, staff_user: User) -> StaffProfileRead:
    profile = db.scalar(
        select(StaffProfile).where(StaffProfile.user_id == staff_user.id),
    )
    branch = _primary_or_first_branch(db, staff_user.id)
    return StaffProfileRead(
        id=staff_user.id,
        full_name=staff_user.full_name,
        email=staff_user.email,
        phone=staff_user.phone,
        profile_image_url=staff_user.profile_image_url,
        address=profile.address if profile else None,
        role=staff_user.role,
        status=staff_user.status,
        branch_id=branch.id if branch else None,
        branch_name=branch.name if branch else None,
        branch_code=branch.code if branch else None,
        employment_type=profile.employment_type if profile else None,
        trained_area=profile.trained_area if profile else None,
        bank_name=profile.bank_name if profile else None,
        account_holder_name=profile.account_holder_name if profile else None,
        account_number=profile.account_number if profile else None,
        sort_code=profile.sort_code if profile else None,
        iban=profile.iban if profile else None,
    )


def _get_or_create_staff_profile(db: Session, staff_user: User) -> StaffProfile:
    profile = db.scalar(
        select(StaffProfile).where(StaffProfile.user_id == staff_user.id),
    )
    if profile is None:
        profile = StaffProfile(user_id=staff_user.id)
        db.add(profile)
        db.flush()
    return profile


def _primary_or_first_branch(db: Session, user_id) -> Branch | None:
    return db.scalar(
        select(Branch)
        .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
        .where(UserBranchAssignment.user_id == user_id)
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    )


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None
