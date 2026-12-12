from collections import defaultdict
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.audit_log import AuditLog
from app.models.branch import Branch, BranchOpeningHour
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.branch import (
    BranchAssignedUserRead,
    BranchCreate,
    BranchDetailRead,
    BranchListItem,
    BranchOpeningHourCreate,
    BranchOpeningHourRead,
    BranchOpeningHourUpdate,
    BranchUpdate,
)


BRANCH_FIELDS = {
    "name",
    "code",
    "address",
    "city",
    "country",
    "timezone",
    "phone",
    "email",
    "google_maps_url",
    "opening_date",
    "monthly_rent",
    "monthly_fixed_cost_estimate",
    "branch_type",
    "internal_notes",
}


def list_branches(db: Session) -> list[BranchListItem]:
    branches = db.scalars(select(Branch).order_by(Branch.name.asc())).all()
    return [BranchListItem.model_validate(branch) for branch in branches]


def get_branch_detail(db: Session, branch_id: UUID) -> BranchDetailRead:
    branch = _get_branch_or_404(db, branch_id)
    return _to_detail_schema(branch)


def create_branch(
    db: Session,
    payload: BranchCreate,
    actor_user: User,
) -> BranchDetailRead:
    _ensure_code_available(db, payload.code)
    _validate_timezone(payload.timezone)

    branch_data = payload.model_dump(exclude={"opening_hours"})
    branch = Branch(**branch_data)
    db.add(branch)
    db.flush()

    _replace_opening_hours(db, branch, payload.opening_hours)
    _write_audit_log(
        db,
        actor_user,
        "branch.created",
        branch,
        {"code": branch.code, "name": branch.name},
    )
    db.commit()
    return get_branch_detail(db, branch.id)


def update_branch(
    db: Session,
    branch_id: UUID,
    payload: BranchUpdate,
    actor_user: User,
) -> BranchDetailRead:
    branch = _get_branch_or_404(db, branch_id)
    update_data = payload.model_dump(exclude_unset=True, exclude={"opening_hours"})

    if "code" in update_data and update_data["code"] != branch.code:
        _ensure_code_available(db, update_data["code"], branch_id)
    if "timezone" in update_data:
        _validate_timezone(update_data["timezone"])

    for field, value in update_data.items():
        if field in BRANCH_FIELDS:
            setattr(branch, field, value)

    if payload.opening_hours is not None:
        _replace_opening_hours(db, branch, payload.opening_hours)
        _write_audit_log(
            db,
            actor_user,
            "branch.opening_hours_updated",
            branch,
            {"source": "branch_update"},
        )

    _write_audit_log(
        db,
        actor_user,
        "branch.updated",
        branch,
        {"updated_fields": sorted(update_data.keys())},
    )
    db.commit()
    return get_branch_detail(db, branch.id)


def update_opening_hours(
    db: Session,
    branch_id: UUID,
    opening_hours: list[BranchOpeningHourUpdate],
    actor_user: User,
) -> BranchDetailRead:
    branch = _get_branch_or_404(db, branch_id)
    _replace_opening_hours(db, branch, opening_hours)
    _write_audit_log(
        db,
        actor_user,
        "branch.opening_hours_updated",
        branch,
        {"updated_days": sorted(hour.day_of_week for hour in opening_hours)},
    )
    db.commit()
    return get_branch_detail(db, branch.id)


def set_branch_active_status(
    db: Session,
    branch_id: UUID,
    is_active: bool,
    actor_user: User,
) -> BranchDetailRead:
    branch = _get_branch_or_404(db, branch_id)
    branch.is_active = is_active
    _write_audit_log(
        db,
        actor_user,
        "branch.activated" if is_active else "branch.deactivated",
        branch,
        {"is_active": is_active},
    )
    db.commit()
    return get_branch_detail(db, branch.id)


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.scalar(
        select(Branch)
        .where(Branch.id == branch_id)
        .options(
            selectinload(Branch.opening_hours),
            selectinload(Branch.user_assignments).selectinload(
                UserBranchAssignment.user,
            ),
        ),
    )
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _ensure_code_available(
    db: Session,
    code: str,
    current_branch_id: UUID | None = None,
) -> None:
    branch = db.scalar(select(Branch).where(Branch.code == code))
    if branch is not None and branch.id != current_branch_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A branch with this code already exists",
        )


def _replace_opening_hours(
    db: Session,
    branch: Branch,
    opening_hours: list[BranchOpeningHourCreate | BranchOpeningHourUpdate] | None,
) -> None:
    hours_by_day = {
        hour.day_of_week: hour
        for hour in (opening_hours or _default_opening_hours())
    }

    for day in range(1, 8):
        hours_by_day.setdefault(day, BranchOpeningHourCreate(day_of_week=day))

    existing_by_day = {hour.day_of_week: hour for hour in branch.opening_hours}
    for day in range(1, 8):
        payload = hours_by_day[day]
        opening_hour = existing_by_day.get(day)
        if opening_hour is None:
            opening_hour = BranchOpeningHour(branch_id=branch.id, day_of_week=day)
            db.add(opening_hour)

        opening_hour.is_closed = payload.is_closed
        opening_hour.opening_time = None if payload.is_closed else payload.opening_time
        opening_hour.closing_time = None if payload.is_closed else payload.closing_time


def _default_opening_hours() -> list[BranchOpeningHourCreate]:
    return [BranchOpeningHourCreate(day_of_week=day) for day in range(1, 8)]


def _to_detail_schema(branch: Branch) -> BranchDetailRead:
    assigned_users: dict[str, list[BranchAssignedUserRead]] = defaultdict(list)
    for assignment in branch.user_assignments:
        if assignment.user is None:
            continue
        user = assignment.user
        assigned_users[user.role.value].append(
            BranchAssignedUserRead(
                id=user.id,
                full_name=user.full_name,
                email=user.email,
                phone=user.phone,
                status=user.status,
                role=user.role,
                ownership_percentage=assignment.ownership_percentage,
            ),
        )

    for role_users in assigned_users.values():
        role_users.sort(key=lambda item: item.full_name.lower())

    branch_managers = assigned_users.get(UserRole.BRANCH_MANAGER.value, [])
    operations_managers = assigned_users.get(UserRole.OPERATIONS_MANAGER.value, [])
    stakeholders = assigned_users.get(UserRole.STAKEHOLDER.value, [])
    staff = assigned_users.get(UserRole.STAFF.value, [])

    return BranchDetailRead(
        id=branch.id,
        name=branch.name,
        code=branch.code,
        city=branch.city,
        timezone=branch.timezone,
        is_active=branch.is_active,
        address=branch.address,
        country=branch.country,
        phone=branch.phone,
        email=branch.email,
        google_maps_url=branch.google_maps_url,
        opening_date=branch.opening_date,
        monthly_rent=branch.monthly_rent,
        monthly_fixed_cost_estimate=branch.monthly_fixed_cost_estimate,
        branch_type=branch.branch_type,
        internal_notes=branch.internal_notes,
        opening_hours=[
            BranchOpeningHourRead.model_validate(hour)
            for hour in sorted(branch.opening_hours, key=lambda item: item.day_of_week)
        ],
        assigned_users=dict(assigned_users),
        branch_managers=branch_managers,
        operations_managers=operations_managers,
        stakeholders=stakeholders,
        staff=staff,
        staff_count=len(staff),
    )


def _validate_timezone(value: str | None) -> None:
    if not value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Branch timezone is required",
        )
    try:
        ZoneInfo(value)
    except ZoneInfoNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Branch timezone must be a valid IANA timezone name",
        ) from exc


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    branch: Branch,
    metadata: dict,
) -> None:
    metadata_with_branch = {
        **metadata,
        "branch_id": str(branch.id),
        "branch_name": branch.name,
    }
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="branch",
            entity_id=str(branch.id),
            metadata_json=metadata_with_branch,
        ),
    )
