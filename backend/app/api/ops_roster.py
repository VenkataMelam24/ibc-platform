from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.roster import OpsRosterBranchRead, OpsRosterDetailRead
from app.services.ops_roster_service import (
    get_ops_roster_detail,
    list_ops_roster_branches,
)


router = APIRouter(prefix="/api/ops/roster", tags=["operations roster"])


@router.get("/branches", response_model=list[OpsRosterBranchRead])
def read_ops_roster_branches(
    week_start: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> list[OpsRosterBranchRead]:
    return list_ops_roster_branches(db, current_user, week_start)


@router.get("/{branch_id}", response_model=OpsRosterDetailRead)
def read_ops_roster_detail(
    branch_id: UUID,
    week_start: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> OpsRosterDetailRead:
    return get_ops_roster_detail(db, current_user, branch_id, week_start)
