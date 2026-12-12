from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.branch_manager_staff import (
    BranchManagerStaffListResponse,
    BranchManagerStaffProfileUpdateRequest,
    BranchManagerStaffRead,
)
from app.services.branch_manager_staff_service import (
    list_branch_manager_staff,
    update_branch_manager_staff_profile,
)


router = APIRouter(prefix="/api/branch-manager", tags=["branch manager staff"])


@router.get("/staff", response_model=BranchManagerStaffListResponse)
def read_branch_manager_staff(
    branch_id: UUID = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchManagerStaffListResponse:
    return list_branch_manager_staff(db, current_user, branch_id)


@router.patch("/staff/{staff_id}/profile", response_model=BranchManagerStaffRead)
def update_branch_manager_staff_profile_endpoint(
    staff_id: UUID,
    payload: BranchManagerStaffProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchManagerStaffRead:
    return update_branch_manager_staff_profile(db, current_user, staff_id, payload)
