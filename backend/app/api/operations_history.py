from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.operations_history import (
    OperationsHistoryBranchRead,
    OperationsHistoryCalendarResponse,
    OperationsHistoryDayResponse,
    OperationsHistoryNoteRead,
    OperationsHistoryNoteUpsert,
)
from app.services.operations_history_service import (
    get_available_branches,
    get_calendar_summary,
    get_day_detail,
    upsert_daily_note,
)


router = APIRouter(prefix="/api/operations-history", tags=["operations history"])


@router.get("/branches", response_model=list[OperationsHistoryBranchRead])
def read_operations_history_branches(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[OperationsHistoryBranchRead]:
    return get_available_branches(db, current_user)


@router.get("/calendar/{branch_id}", response_model=OperationsHistoryCalendarResponse)
def read_operations_history_calendar(
    branch_id: UUID,
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> OperationsHistoryCalendarResponse:
    return get_calendar_summary(db, current_user, branch_id, year, month)


@router.get("/day/{branch_id}", response_model=OperationsHistoryDayResponse)
def read_operations_history_day(
    branch_id: UUID,
    date: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> OperationsHistoryDayResponse:
    return get_day_detail(db, current_user, branch_id, date)


@router.post("/note/{branch_id}", response_model=OperationsHistoryNoteRead)
def save_operations_history_note(
    branch_id: UUID,
    payload: OperationsHistoryNoteUpsert,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> OperationsHistoryNoteRead:
    return upsert_daily_note(db, current_user, branch_id, payload.date, payload.note)
