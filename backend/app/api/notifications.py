from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.notification import (
    NotificationListResponse,
    NotificationMarkReadRequest,
    NotificationMarkReadResponse,
    NotificationUnreadCountResponse,
)
from app.services.inventory_service import sync_inventory_scan_reminder_notifications
from app.services.notification_service import (
    get_unread_count,
    list_notifications,
    mark_all_notifications_read,
    mark_notifications_read,
    sync_operations_notifications,
)


router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationListResponse)
def read_notifications(
    is_read: bool | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    sync_operations: bool = True,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
            UserRole.STAKEHOLDER,
            UserRole.STAFF,
        ),
    ),
) -> NotificationListResponse:
    if sync_operations:
        sync_operations_notifications(db, current_user)
        sync_inventory_scan_reminder_notifications(db, current_user)
    items, total, unread_count = list_notifications(
        db,
        current_user,
        is_read=is_read,
        limit=limit,
        offset=offset,
    )
    return NotificationListResponse(
        unread_count=unread_count,
        items=items,
        limit=limit,
        offset=offset,
        total=total,
    )


@router.get("/unread-count", response_model=NotificationUnreadCountResponse)
def read_notification_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
            UserRole.STAKEHOLDER,
            UserRole.STAFF,
        ),
    ),
) -> NotificationUnreadCountResponse:
    sync_operations_notifications(db, current_user)
    sync_inventory_scan_reminder_notifications(db, current_user)
    return NotificationUnreadCountResponse(
        unread_count=get_unread_count(db, current_user),
    )


@router.post("/mark-read", response_model=NotificationMarkReadResponse)
def mark_read(
    payload: NotificationMarkReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
            UserRole.STAKEHOLDER,
            UserRole.STAFF,
        ),
    ),
) -> NotificationMarkReadResponse:
    if payload.mark_all:
        marked_read = mark_all_notifications_read(db, current_user)
    else:
        marked_read = mark_notifications_read(
            db,
            current_user,
            payload.notification_ids or [],
        )
    return NotificationMarkReadResponse(
        marked_read=marked_read,
        unread_count=get_unread_count(db, current_user),
    )
