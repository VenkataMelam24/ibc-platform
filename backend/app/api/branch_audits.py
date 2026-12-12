from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.branch_audit import BranchAuditScoreLabel, BranchAuditStatus
from app.models.user import User, UserRole
from app.schemas.branch_audit import (
    BranchAuditCreateRequest,
    BranchAuditDetailRead,
    BranchAuditListResponse,
    BranchAuditStatusUpdateRequest,
)
from app.services.branch_audit_service import (
    create_branch_audit,
    get_branch_audit_detail,
    list_branch_audits,
    update_branch_audit_status,
)


router = APIRouter(prefix="/api/branch-audits", tags=["branch audits"])


@router.post("", response_model=BranchAuditDetailRead, status_code=201)
def submit_branch_audit(
    payload: BranchAuditCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.OPERATIONS_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> BranchAuditDetailRead:
    return create_branch_audit(db, payload, current_user)


@router.get("", response_model=BranchAuditListResponse)
def read_branch_audits(
    branch_id: UUID | None = None,
    status_filter: BranchAuditStatus | None = Query(None, alias="status"),
    score_label: BranchAuditScoreLabel | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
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
) -> BranchAuditListResponse:
    return list_branch_audits(
        db=db,
        actor_user=current_user,
        branch_id=branch_id,
        audit_status=status_filter,
        score_label=score_label,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@router.get("/{audit_id}", response_model=BranchAuditDetailRead)
def read_branch_audit_detail(
    audit_id: UUID,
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
) -> BranchAuditDetailRead:
    return get_branch_audit_detail(db, audit_id, current_user)


@router.patch("/{audit_id}/status", response_model=BranchAuditDetailRead)
def review_branch_audit(
    audit_id: UUID,
    payload: BranchAuditStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchAuditDetailRead:
    return update_branch_audit_status(db, audit_id, payload, current_user)
