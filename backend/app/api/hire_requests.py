from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.hire_request import (
    CreateAccountResponse,
    HireRequestCreate,
    HireRequestFilters,
    HireRequestListResponse,
    HireRequestRead,
    OpsDecisionRequest,
)
from app.services.hire_request_service import (
    create_hire_request,
    create_staff_account_from_hire_request,
    list_hire_requests,
    ops_decision,
)


router = APIRouter(prefix="/api/hire-requests", tags=["hire-requests"])


@router.post(
    "",
    response_model=HireRequestRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_hire_request(
    payload: HireRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> HireRequestRead:
    return create_hire_request(db, payload, current_user)


@router.get("", response_model=HireRequestListResponse)
def read_hire_requests(
    status_filter: str | None = Query(default=None, alias="status"),
    source: str | None = None,
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> HireRequestListResponse:
    return list_hire_requests(
        db,
        current_user,
        HireRequestFilters(
            status=status_filter,
            source=source,
            branch_id=branch_id,
            date_from=date_from,
            date_to=date_to,
            limit=limit,
            offset=offset,
        ),
    )


@router.patch("/{hire_request_id}/ops-decision", response_model=HireRequestRead)
def review_hire_request(
    hire_request_id: UUID,
    payload: OpsDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.OPERATIONS_MANAGER)),
) -> HireRequestRead:
    return ops_decision(db, hire_request_id, payload, current_user)


@router.post(
    "/{hire_request_id}/create-account",
    response_model=CreateAccountResponse,
)
def create_staff_account(
    hire_request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> CreateAccountResponse:
    return create_staff_account_from_hire_request(db, hire_request_id, current_user)
