from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.store_status import (
    BranchCurrentStoreStatusRead,
    StoreStatusActionRequest,
    StoreStatusLogRead,
)
from app.services.store_status_service import (
    list_current_status_for_user_branches,
    list_store_logs,
    mark_store_closed,
    mark_store_open,
)


router = APIRouter(tags=["store-status"])


@router.get(
    "/api/branch-manager/branches",
    response_model=list[BranchCurrentStoreStatusRead],
)
def read_branch_manager_branches(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> list[BranchCurrentStoreStatusRead]:
    return list_current_status_for_user_branches(db, current_user)


@router.post("/api/store-status/open", response_model=BranchCurrentStoreStatusRead)
def open_store(
    payload: StoreStatusActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> BranchCurrentStoreStatusRead:
    return mark_store_open(db, payload.branch_id, payload.notes, current_user)


@router.post("/api/store-status/close", response_model=BranchCurrentStoreStatusRead)
def close_store(
    payload: StoreStatusActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> BranchCurrentStoreStatusRead:
    return mark_store_closed(
        db,
        branch_id=payload.branch_id,
        notes=payload.notes,
        actor_user=current_user,
        reason=payload.reason,
        confirm_early_close=payload.confirm_early_close,
    )


@router.get("/api/store-status/logs", response_model=list[StoreStatusLogRead])
def read_store_status_logs(
    branch_id: UUID,
    date_filter: date | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[StoreStatusLogRead]:
    return list_store_logs(db, branch_id, current_user, date_filter)
