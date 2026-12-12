from datetime import date, time
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.roster import (
    RosterCoverRequestCreate,
    RosterCoverRequestListRead,
    RosterCoverRequestRead,
    RosterCoverRequestRespond,
    RosterCrossBranchCandidatesRead,
    RosterCrossBranchRequestCreate,
    RosterCrossBranchRequestCreateResponse,
    RosterDeleteResponse,
    RosterAvailabilityRead,
    RosterPublishedUpdateRequest,
    RosterPublishedUpdateResponse,
    RosterPublishRequest,
    RosterPublishResponse,
    RosterReplaceRequest,
    RosterReplacementCandidatesRead,
    RosterSaveDraftRequest,
    RosterSaveUpdateDraftRequest,
    RosterSaveUpdateDraftResponse,
    RosterStaffRead,
    RosterWeekRead,
    RosterAttendanceResponseRead,
    StaffRosterWeekRead,
    ShiftConfigRead,
    ShiftConfigUpdateRequest,
)
from app.services.roster_attendance_service import get_branch_roster_attendance_for_date
from app.services.roster_service import (
    create_cover_request,
    create_cross_branch_request,
    delete_roster_week,
    get_cross_branch_candidates_for_shift,
    get_roster_availability,
    get_replacement_candidates,
    get_roster_staff,
    get_roster_week,
    get_shift_config,
    get_staff_published_roster,
    list_cover_requests,
    publish_roster,
    replace_roster_entry,
    respond_cover_request,
    discard_published_update_draft,
    save_draft_roster,
    save_published_update_draft,
    save_shift_config,
    update_published_roster,
)


router = APIRouter(prefix="/api/roster", tags=["roster"])
staff_router = APIRouter(prefix="/api/staff/me", tags=["staff roster"])


@staff_router.get("/roster", response_model=StaffRosterWeekRead)
def read_my_roster(
    week_start: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffRosterWeekRead:
    return get_staff_published_roster(db, current_user, week_start)


@router.get("/shift-config/{branch_id}", response_model=list[ShiftConfigRead])
def read_shift_config(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> list[ShiftConfigRead]:
    return get_shift_config(db, branch_id, current_user)


@router.put("/shift-config/{branch_id}", response_model=list[ShiftConfigRead])
def update_shift_config(
    branch_id: UUID,
    payload: ShiftConfigUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> list[ShiftConfigRead]:
    return save_shift_config(db, branch_id, current_user, payload.items)


@router.get("/{branch_id}/attendance", response_model=RosterAttendanceResponseRead)
def read_roster_attendance(
    branch_id: UUID,
    date: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> RosterAttendanceResponseRead:
    return get_branch_roster_attendance_for_date(db, branch_id, current_user, date)


@router.get("/cover-requests", response_model=RosterCoverRequestListRead)
def read_cover_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.STAFF,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> RosterCoverRequestListRead:
    return list_cover_requests(db, current_user)


@router.post("/cover-requests/{request_id}/respond", response_model=RosterCoverRequestRead)
def respond_to_cover_request(
    request_id: UUID,
    payload: RosterCoverRequestRespond,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.STAFF,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> RosterCoverRequestRead:
    return respond_cover_request(db, request_id, current_user, payload)


@router.get(
    "/{branch_id}/entries/{entry_id}/replacement-candidates",
    response_model=RosterReplacementCandidatesRead,
)
def read_replacement_candidates(
    branch_id: UUID,
    entry_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterReplacementCandidatesRead:
    return get_replacement_candidates(db, branch_id, entry_id, current_user)


@router.get(
    "/{branch_id}/cross-branch-candidates",
    response_model=RosterCrossBranchCandidatesRead,
)
def read_cross_branch_candidates(
    branch_id: UUID,
    week_start: date = Query(...),
    day_of_week: str = Query(...),
    role_name: str = Query(...),
    shift_start: time = Query(...),
    shift_end: time = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterCrossBranchCandidatesRead:
    return get_cross_branch_candidates_for_shift(
        db,
        branch_id,
        current_user,
        week_start,
        day_of_week,
        role_name,
        shift_start,
        shift_end,
    )


@router.post(
    "/{branch_id}/cross-branch-requests",
    response_model=RosterCrossBranchRequestCreateResponse,
)
def create_roster_cross_branch_request(
    branch_id: UUID,
    payload: RosterCrossBranchRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterCrossBranchRequestCreateResponse:
    return create_cross_branch_request(db, branch_id, current_user, payload)


@router.post("/{branch_id}/entries/{entry_id}/replace", response_model=RosterWeekRead)
def replace_published_roster_entry(
    branch_id: UUID,
    entry_id: UUID,
    payload: RosterReplaceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterWeekRead:
    updated = replace_roster_entry(db, branch_id, entry_id, current_user, payload)
    return get_roster_week(db, branch_id, updated.week_start, current_user)


@router.post(
    "/{branch_id}/entries/{entry_id}/cover-requests",
    response_model=RosterCoverRequestRead,
)
def create_roster_cover_request(
    branch_id: UUID,
    entry_id: UUID,
    payload: RosterCoverRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterCoverRequestRead:
    return create_cover_request(db, branch_id, entry_id, current_user, payload)


@router.put("/{branch_id}/published", response_model=RosterPublishedUpdateResponse)
def update_published_roster_week(
    branch_id: UUID,
    payload: RosterPublishedUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterPublishedUpdateResponse:
    return update_published_roster(db, branch_id, current_user, payload)


@router.post(
    "/{branch_id}/published/update-draft",
    response_model=RosterSaveUpdateDraftResponse,
)
def save_published_roster_update_draft(
    branch_id: UUID,
    payload: RosterSaveUpdateDraftRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterSaveUpdateDraftResponse:
    return save_published_update_draft(db, branch_id, current_user, payload)


@router.delete(
    "/{branch_id}/published/update-draft",
    response_model=RosterWeekRead,
)
def discard_published_roster_update_draft(
    branch_id: UUID,
    week_start: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterWeekRead:
    return discard_published_update_draft(db, branch_id, current_user, week_start)


@router.delete("/{branch_id}", response_model=RosterDeleteResponse)
def delete_roster(
    branch_id: UUID,
    week_start: date = Query(...),
    confirm: bool = Query(default=False),
    reason: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterDeleteResponse:
    return delete_roster_week(
        db,
        branch_id,
        current_user,
        week_start,
        confirm,
        reason,
    )


@router.get("/{branch_id}", response_model=RosterWeekRead)
def read_roster_week(
    branch_id: UUID,
    week_start: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAKEHOLDER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> RosterWeekRead:
    return get_roster_week(db, branch_id, week_start, current_user)


@router.post("/{branch_id}", response_model=RosterWeekRead)
def save_roster_draft(
    branch_id: UUID,
    payload: RosterSaveDraftRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterWeekRead:
    return save_draft_roster(
        db,
        branch_id,
        current_user,
        payload.week_start,
        payload.entries,
        payload.cross_branch_entries,
    )


@router.post("/{branch_id}/publish", response_model=RosterPublishResponse)
def publish_roster_week(
    branch_id: UUID,
    payload: RosterPublishRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RosterPublishResponse:
    return publish_roster(
        db,
        branch_id,
        current_user,
        payload.week_start,
        payload.confirm_warnings,
    )


@router.get("/{branch_id}/availability", response_model=list[RosterAvailabilityRead])
def read_roster_availability(
    branch_id: UUID,
    week_start: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> list[RosterAvailabilityRead]:
    return get_roster_availability(db, branch_id, current_user, week_start)


@router.get("/staff/{branch_id}", response_model=list[RosterStaffRead])
def read_roster_staff(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> list[RosterStaffRead]:
    return get_roster_staff(db, branch_id, current_user)
