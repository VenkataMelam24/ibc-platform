from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.branch import BranchListItem
from app.schemas.staff_availability import (
    BranchAvailabilitySummaryRead,
    StaffAvailabilityPreviousRead,
    StaffAvailabilityReminderRequest,
    StaffAvailabilityReminderResponse,
    StaffAvailabilitySubmitRequest,
    StaffAvailabilityWeekRead,
)
from app.services.staff_availability_service import (
    get_branch_availability,
    get_my_availability,
    get_previous_staff_availability,
    get_staff_assigned_branches,
    send_availability_reminders,
    submit_staff_availability,
)


router = APIRouter(tags=["staff-availability"])


@router.get("/api/staff/branches", response_model=list[BranchListItem])
def read_staff_branches(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> list[BranchListItem]:
    return get_staff_assigned_branches(db, current_user)


@router.get("/api/staff/availability", response_model=StaffAvailabilityWeekRead)
def read_my_availability(
    branch_id: UUID,
    week_start_date: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> StaffAvailabilityWeekRead:
    return get_my_availability(db, branch_id, week_start_date, current_user)


@router.get("/api/staff/availability/previous", response_model=StaffAvailabilityPreviousRead)
def read_previous_availability(
    branch_id: UUID,
    week_start_date: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> StaffAvailabilityPreviousRead:
    return get_previous_staff_availability(db, branch_id, week_start_date, current_user)


@router.post("/api/staff/availability", response_model=StaffAvailabilityWeekRead)
def submit_my_availability(
    payload: StaffAvailabilitySubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> StaffAvailabilityWeekRead:
    return submit_staff_availability(db, payload, current_user)


@router.get(
    "/api/branch-manager/availability",
    response_model=BranchAvailabilitySummaryRead,
)
def read_branch_availability(
    branch_id: UUID,
    week_start_date: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> BranchAvailabilitySummaryRead:
    return get_branch_availability(db, branch_id, week_start_date, current_user)


@router.post(
    "/api/branch-manager/availability/remind",
    response_model=StaffAvailabilityReminderResponse,
)
def remind_pending_staff_availability(
    payload: StaffAvailabilityReminderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> StaffAvailabilityReminderResponse:
    return send_availability_reminders(db, payload, current_user)
