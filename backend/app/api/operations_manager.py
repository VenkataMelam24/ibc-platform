from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.operations_manager import (
    OperationsManagerBranchAllStaffResponse,
    OperationsManagerBranchCurrentStaffResponse,
    OperationsManagerBranchRead,
)
from app.services.operations_manager_service import (
    get_operations_manager_branch_all_staff,
    get_operations_manager_branch_current_staff,
    list_operations_manager_branches,
)


router = APIRouter(prefix="/api/operations-manager", tags=["operations manager"])


@router.get("/branches", response_model=list[OperationsManagerBranchRead])
def read_operations_manager_branches(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> list[OperationsManagerBranchRead]:
    return list_operations_manager_branches(db, current_user)


@router.get(
    "/branches/{branch_id}/staff/all",
    response_model=OperationsManagerBranchAllStaffResponse,
)
def read_operations_manager_branch_all_staff(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.OPERATIONS_MANAGER)),
) -> OperationsManagerBranchAllStaffResponse:
    return get_operations_manager_branch_all_staff(db, current_user, branch_id)


@router.get(
    "/branches/{branch_id}/staff/current",
    response_model=OperationsManagerBranchCurrentStaffResponse,
)
def read_operations_manager_branch_current_staff(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.OPERATIONS_MANAGER)),
) -> OperationsManagerBranchCurrentStaffResponse:
    return get_operations_manager_branch_current_staff(db, current_user, branch_id)
