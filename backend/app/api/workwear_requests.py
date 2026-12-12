from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.workwear_request import (
    WorkwearRequestListResponse,
    WorkwearRequestRead,
    WorkwearReviewRequest,
)
from app.services.workwear_request_service import (
    list_branch_workwear_requests,
    review_workwear_request,
)


router = APIRouter(
    prefix="/api/branch-manager/workwear-requests",
    tags=["workwear requests"],
)


@router.get("", response_model=WorkwearRequestListResponse)
def read_branch_workwear_requests(
    branch_id: UUID | None = None,
    status: str | None = None,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WorkwearRequestListResponse:
    return list_branch_workwear_requests(
        db,
        current_user,
        branch_id=branch_id,
        status_filter=status,
        limit=limit,
        offset=offset,
    )


@router.patch("/{request_id}/review", response_model=WorkwearRequestRead)
def review_branch_workwear_request(
    request_id: UUID,
    payload: WorkwearReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WorkwearRequestRead:
    return review_workwear_request(db, request_id, current_user, payload)
