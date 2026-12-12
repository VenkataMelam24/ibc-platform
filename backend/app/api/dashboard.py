from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.dashboard import SuperAdminDashboardSummary
from app.services.dashboard_service import get_super_admin_summary


router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/super-admin/summary", response_model=SuperAdminDashboardSummary)
def read_super_admin_summary(
    db: Session = Depends(get_db),
    _current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> SuperAdminDashboardSummary:
    return get_super_admin_summary(db)
