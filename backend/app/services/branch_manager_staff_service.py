from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.staff_profile import StaffProfile
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.branch_manager_staff import (
    BranchManagerStaffListResponse,
    BranchManagerStaffProfileUpdateRequest,
    BranchManagerStaffRead,
    StaffTrainedArea,
)


ROSTER_PLANNING_ROLES = {UserRole.STAFF, UserRole.BRANCH_MANAGER}

TRAINED_AREA_LABELS = {
    StaffTrainedArea.KITCHEN_CHEF.value: "Kitchen Chef",
    StaffTrainedArea.KITCHEN_HELPER.value: "Kitchen Helper",
    StaffTrainedArea.FRONT_OF_HOUSE.value: "Front of House",
    StaffTrainedArea.RUNNER.value: "Runner",
}
EMPLOYMENT_TYPE_LABELS = {
    "FULL_TIME": "Full Time",
    "PART_TIME": "Part Time",
    "STUDENT": "Student",
    "MINI_JOB": "Mini Job",
}


def list_branch_manager_staff(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchManagerStaffListResponse:
    _ensure_branch_manager_assigned(db, actor_user, branch_id)

    rows = db.execute(
        select(User, Branch, StaffProfile)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            UserBranchAssignment.branch_id == branch_id,
            User.role.in_(ROSTER_PLANNING_ROLES),
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        )
        .order_by(User.role.asc(), User.full_name.asc()),
    ).all()

    return BranchManagerStaffListResponse(
        items=[_to_staff_read(user, branch, profile) for user, branch, profile in rows],
    )


def update_branch_manager_staff_profile(
    db: Session,
    actor_user: User,
    staff_id: UUID,
    payload: BranchManagerStaffProfileUpdateRequest,
) -> BranchManagerStaffRead:
    staff_user = db.get(User, staff_id)
    if (
        staff_user is None
        or staff_user.role not in ROSTER_PLANNING_ROLES
        or staff_user.status != UserStatus.ACTIVE
        or not staff_user.is_active
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staff member not found in your assigned branch",
        )

    branch = _shared_assigned_branch(db, actor_user, staff_user)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can edit only staff assigned to your branch",
        )

    profile = _get_or_create_profile(db, staff_user.id)
    old_trained_areas = _normalized_trained_areas(profile)
    old_employment_type = profile.employment_type
    old_phone = staff_user.phone

    if payload.trained_areas is not None:
        trained_areas = [item.value for item in payload.trained_areas]
        profile.trained_areas = trained_areas
        profile.trained_area = _trained_area_display(trained_areas)
    if payload.employment_type is not None:
        profile.employment_type = payload.employment_type.value
    if payload.phone is not None:
        staff_user.phone = _normalize_optional(payload.phone)

    _write_audit_log(
        db,
        actor_user,
        staff_user,
        old_trained_areas,
        _normalized_trained_areas(profile),
        old_employment_type,
        profile.employment_type,
        old_phone,
        staff_user.phone,
    )
    db.commit()
    db.refresh(staff_user)
    db.refresh(profile)
    return _to_staff_read(staff_user, branch, profile)


def _ensure_branch_manager_assigned(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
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


def _shared_assigned_branch(
    db: Session,
    actor_user: User,
    staff_user: User,
) -> Branch | None:
    return db.scalar(
        select(Branch)
        .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
        .where(
            UserBranchAssignment.user_id == staff_user.id,
            UserBranchAssignment.branch_id.in_(
                select(UserBranchAssignment.branch_id).where(
                    UserBranchAssignment.user_id == actor_user.id,
                ),
            ),
        )
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    )


def _get_or_create_profile(db: Session, staff_id: UUID) -> StaffProfile:
    profile = db.scalar(select(StaffProfile).where(StaffProfile.user_id == staff_id))
    if profile is None:
        profile = StaffProfile(user_id=staff_id, trained_areas=[])
        db.add(profile)
        db.flush()
    return profile


def _to_staff_read(
    user: User,
    branch: Branch,
    profile: StaffProfile | None,
) -> BranchManagerStaffRead:
    trained_areas = _normalized_trained_areas(profile)
    return BranchManagerStaffRead(
        id=user.id,
        name=user.full_name,
        email=user.email,
        phone=user.phone,
        profile_image_url=user.profile_image_url,
        role=user.role,
        branch_id=branch.id,
        branch_name=branch.name,
        trained_areas=trained_areas,
        trained_area=_trained_area_display(trained_areas),
        employment_type=_normalized_employment_type(profile),
        is_active=user.is_active and user.status == UserStatus.ACTIVE,
    )


def _normalized_trained_areas(profile: StaffProfile | None) -> list[str]:
    if profile is None:
        return []
    if isinstance(profile.trained_areas, list):
        return [
            str(item)
            for item in profile.trained_areas
            if str(item) in TRAINED_AREA_LABELS
        ]
    if profile.trained_area:
        legacy_value = profile.trained_area
        if legacy_value in TRAINED_AREA_LABELS:
            return [legacy_value]
        for code, label in TRAINED_AREA_LABELS.items():
            if legacy_value == label:
                return [code]
    return []


def _trained_area_display(values: list[str]) -> str | None:
    labels = [TRAINED_AREA_LABELS[value] for value in values if value in TRAINED_AREA_LABELS]
    return ", ".join(labels) if labels else None


def _normalized_employment_type(profile: StaffProfile | None) -> str | None:
    if profile is None or not profile.employment_type:
        return None
    if profile.employment_type in EMPLOYMENT_TYPE_LABELS:
        return profile.employment_type
    for value, label in EMPLOYMENT_TYPE_LABELS.items():
        if profile.employment_type == label:
            return value
    return None


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


def _write_audit_log(
    db: Session,
    actor_user: User,
    staff_user: User,
    old_trained_areas: list[str],
    new_trained_areas: list[str],
    old_employment_type: str | None,
    new_employment_type: str | None,
    old_phone: str | None,
    new_phone: str | None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action="staff_profile.updated",
            entity_type="staff_profile",
            entity_id=str(staff_user.id),
            metadata_json={
                "staff_id": str(staff_user.id),
                "staff_name": staff_user.full_name,
                "updated_by": str(actor_user.id),
                "old_trained_areas": old_trained_areas,
                "new_trained_areas": new_trained_areas,
                "old_employment_type": old_employment_type,
                "new_employment_type": new_employment_type,
                "old_phone": old_phone,
                "new_phone": new_phone,
            },
        ),
    )
