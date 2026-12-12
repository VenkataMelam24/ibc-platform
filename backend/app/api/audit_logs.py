from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.audit_log import AuditLogFilters, AuditLogListResponse
from app.services.audit_log_service import list_audit_logs


router = APIRouter(prefix="/api/audit-logs", tags=["audit logs"])


@router.get("", response_model=AuditLogListResponse)
def read_audit_logs(
    branch_id: UUID | None = None,
    actor_user_id: UUID | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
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
) -> AuditLogListResponse:
    filters = AuditLogFilters(
        branch_id=branch_id,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )
    return list_audit_logs(db, current_user, filters)
