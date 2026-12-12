from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.branch import (
    BranchCreate,
    BranchDetailRead,
    BranchListItem,
    BranchOpeningHourUpdate,
    BranchStatusUpdate,
    BranchUpdate,
)
from app.services.branch_service import (
    create_branch,
    get_branch_detail,
    list_branches,
    set_branch_active_status,
    update_branch,
    update_opening_hours,
)


router = APIRouter(
    prefix="/api/branches",
    tags=["branches"],
)


@router.get("", response_model=list[BranchListItem])
def read_branches(
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> list[BranchListItem]:
    return list_branches(db)


@router.post("", response_model=BranchDetailRead, status_code=201)
def create_branch_route(
    payload: BranchCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchDetailRead:
    return create_branch(db, payload, current_user)


@router.get("/{branch_id}", response_model=BranchDetailRead)
def read_branch_detail(
    branch_id: UUID,
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchDetailRead:
    return get_branch_detail(db, branch_id)


@router.patch("/{branch_id}", response_model=BranchDetailRead)
def update_branch_route(
    branch_id: UUID,
    payload: BranchUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchDetailRead:
    return update_branch(db, branch_id, payload, current_user)


@router.patch("/{branch_id}/opening-hours", response_model=BranchDetailRead)
def update_branch_opening_hours_route(
    branch_id: UUID,
    payload: list[BranchOpeningHourUpdate],
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchDetailRead:
    return update_opening_hours(db, branch_id, payload, current_user)


@router.patch("/{branch_id}/status", response_model=BranchDetailRead)
def update_branch_status_route(
    branch_id: UUID,
    payload: BranchStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchDetailRead:
    return set_branch_active_status(db, branch_id, payload.is_active, current_user)
