from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.operations_overview import TodaysOperationsOverviewRead
from app.services.operations_overview_service import get_todays_operations_overview


router = APIRouter(prefix="/api/operations", tags=["operations"])


@router.get("/today", response_model=TodaysOperationsOverviewRead)
def read_todays_operations(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> TodaysOperationsOverviewRead:
    return get_todays_operations_overview(db, current_user)
