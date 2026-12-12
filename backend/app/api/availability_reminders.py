from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.services.availability_reminder_service import send_auto_availability_reminders


router = APIRouter(prefix="/api/availability-reminders", tags=["availability reminders"])


class AvailabilityReminderRunRequest(BaseModel):
    force: bool = False
    reminder_window: str | None = None


@router.post("/run")
def run_availability_reminders(
    payload: AvailabilityReminderRunRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> dict[str, str | int | bool]:
    reminder_window = payload.reminder_window if payload else None
    if reminder_window is not None and reminder_window.strip().lower() not in {"morning", "evening"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="reminder_window must be 'morning' or 'evening'.",
        )
    return send_auto_availability_reminders(
        db,
        force=payload.force if payload else False,
        reminder_window=reminder_window,
    )
