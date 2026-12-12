from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.notification import Notification, NotificationRecipient
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.notification import NotificationRead
from app.services.operations_overview_service import get_todays_operations_overview


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
STORE_OPERATION_RECIPIENT_ROLES = {
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
    UserRole.OPERATIONS_MANAGER,
}
BRANCH_NOT_OPENED_RECIPIENT_ROLES = STORE_OPERATION_RECIPIENT_ROLES | {
    UserRole.BRANCH_MANAGER,
}


def create_notification_event(db: Session, payload: dict) -> Notification:
    payload = dict(payload)
    metadata = payload.pop("metadata", None)
    dedupe_key = payload.get("dedupe_key")
    if dedupe_key:
        existing = db.scalar(
            select(Notification).where(Notification.dedupe_key == dedupe_key),
        )
        if existing is not None:
            for field in (
                "branch_id",
                "type",
                "title",
                "message",
                "severity",
                "target_url",
            ):
                if field in payload:
                    setattr(existing, field, payload[field])
            if metadata is not None:
                existing.metadata_json = metadata
            db.flush()
            return existing

    if metadata is not None:
        payload["metadata_json"] = metadata
    notification = Notification(**payload)
    db.add(notification)
    db.flush()
    return notification


def ensure_recipients(
    db: Session,
    notification: Notification,
    recipient_user_ids: list[UUID],
) -> None:
    unique_recipient_ids = list(dict.fromkeys(recipient_user_ids))
    if not unique_recipient_ids:
        return

    existing_ids = set(
        db.scalars(
            select(NotificationRecipient.recipient_user_id).where(
                NotificationRecipient.notification_id == notification.id,
                NotificationRecipient.recipient_user_id.in_(unique_recipient_ids),
            ),
        ).all(),
    )
    for recipient_user_id in unique_recipient_ids:
        if recipient_user_id in existing_ids:
            continue
        db.add(
            NotificationRecipient(
                notification_id=notification.id,
                recipient_user_id=recipient_user_id,
            ),
        )
    db.flush()


def create_notification_with_recipients(
    db: Session,
    payload: dict,
    recipient_user_ids: list[UUID],
) -> Notification:
    notification = create_notification_event(db, payload)
    ensure_recipients(db, notification, recipient_user_ids)
    return notification


def list_notifications(
    db: Session,
    actor_user: User,
    is_read: bool | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[NotificationRead], int, int]:
    query = (
        select(NotificationRecipient)
        .join(NotificationRecipient.notification)
        .where(NotificationRecipient.recipient_user_id == actor_user.id)
        .options(
            joinedload(NotificationRecipient.notification).joinedload(
                Notification.branch,
            ),
        )
    )
    count_query = select(func.count(NotificationRecipient.id)).where(
        NotificationRecipient.recipient_user_id == actor_user.id,
    )
    if is_read is not None:
        query = query.where(NotificationRecipient.is_read.is_(is_read))
        count_query = count_query.where(NotificationRecipient.is_read.is_(is_read))

    total = db.scalar(count_query) or 0
    recipient_rows = db.scalars(
        query.order_by(Notification.created_at.desc())
        .limit(limit)
        .offset(offset),
    ).all()
    unread_count = get_unread_count(db, actor_user)
    return [_to_read(row) for row in recipient_rows], total, unread_count


def get_unread_count(db: Session, actor_user: User) -> int:
    return (
        db.scalar(
            select(func.count(NotificationRecipient.id)).where(
                NotificationRecipient.recipient_user_id == actor_user.id,
                NotificationRecipient.is_read.is_(False),
            ),
        )
        or 0
    )


def mark_notifications_read(
    db: Session,
    actor_user: User,
    notification_ids: list[UUID],
) -> int:
    if not notification_ids:
        return 0

    rows = db.scalars(
        select(NotificationRecipient).where(
            NotificationRecipient.recipient_user_id == actor_user.id,
            NotificationRecipient.notification_id.in_(notification_ids),
            NotificationRecipient.is_read.is_(False),
        ),
    ).all()
    _mark_recipient_rows_read(rows)
    db.commit()
    return len(rows)


def mark_all_notifications_read(db: Session, actor_user: User) -> int:
    rows = db.scalars(
        select(NotificationRecipient).where(
            NotificationRecipient.recipient_user_id == actor_user.id,
            NotificationRecipient.is_read.is_(False),
        ),
    ).all()
    _mark_recipient_rows_read(rows)
    db.commit()
    return len(rows)


def sync_operations_notifications(db: Session, actor_user: User) -> None:
    if actor_user.role == UserRole.STAFF:
        return

    overview = get_todays_operations_overview(db, actor_user)
    created_any = False
    for branch in overview.branches:
        if "Not opened after scheduled opening time" not in branch.alerts:
            continue

        recipient_ids = get_store_operation_recipients(
            db,
            branch.branch_id,
            include_branch_managers=True,
        )
        if not recipient_ids:
            continue

        create_notification_with_recipients(
            db,
            {
                "branch_id": branch.branch_id,
                "type": "BRANCH_NOT_OPENED",
                "title": f"{branch.branch_name} not opened",
                "message": (
                    f"{branch.branch_name} has not opened after its scheduled "
                    "opening time."
                ),
                "severity": "CRITICAL",
                "target_url": "/super-admin/operations/today",
                "dedupe_key": f"BRANCH_NOT_OPENED:{branch.branch_id}:{overview.date}",
            },
            recipient_ids,
        )
        created_any = True

    if created_any:
        db.commit()


def get_super_admin_and_ibc_admin_user_ids(db: Session) -> list[UUID]:
    return _active_user_ids_for_roles(db, [UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN])


def get_assigned_operations_manager_user_ids(
    db: Session,
    branch_id: UUID,
) -> list[UUID]:
    return _active_assigned_user_ids_for_role(
        db,
        branch_id,
        UserRole.OPERATIONS_MANAGER,
    )


def get_assigned_branch_manager_user_ids(
    db: Session,
    branch_id: UUID,
) -> list[UUID]:
    return _active_assigned_user_ids_for_role(db, branch_id, UserRole.BRANCH_MANAGER)


def get_assigned_staff_user_ids(db: Session, branch_id: UUID) -> list[UUID]:
    return _active_assigned_user_ids_for_role(db, branch_id, UserRole.STAFF)


def get_assigned_stakeholder_user_ids(db: Session, branch_id: UUID) -> list[UUID]:
    return _active_assigned_user_ids_for_role(db, branch_id, UserRole.STAKEHOLDER)


def get_store_operation_recipients(
    db: Session,
    branch_id: UUID,
    include_branch_managers: bool = False,
) -> list[UUID]:
    recipient_ids = get_super_admin_and_ibc_admin_user_ids(db)
    recipient_ids.extend(get_assigned_operations_manager_user_ids(db, branch_id))
    if include_branch_managers:
        recipient_ids.extend(get_assigned_branch_manager_user_ids(db, branch_id))
    return list(dict.fromkeys(recipient_ids))


def get_staff_availability_recipients(db: Session, branch_id: UUID) -> list[UUID]:
    return get_assigned_branch_manager_user_ids(db, branch_id)


def _active_user_ids_for_roles(db: Session, roles: list[UserRole]) -> list[UUID]:
    return list(
        db.scalars(
            select(User.id)
            .where(
                User.role.in_(roles),
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .order_by(User.full_name.asc()),
        ).all(),
    )


def _active_assigned_user_ids_for_role(
    db: Session,
    branch_id: UUID,
    role: UserRole,
) -> list[UUID]:
    return list(
        db.scalars(
            select(User.id)
            .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
            .where(
                UserBranchAssignment.branch_id == branch_id,
                User.role == role,
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            )
            .order_by(User.full_name.asc()),
        ).all(),
    )


def _mark_recipient_rows_read(rows: list[NotificationRecipient]) -> None:
    now = datetime.now(UTC)
    for row in rows:
        row.is_read = True
        row.read_at = now


def _to_read(recipient_row: NotificationRecipient) -> NotificationRead:
    notification = recipient_row.notification
    return NotificationRead(
        id=notification.id,
        branch_id=notification.branch_id,
        branch_name=notification.branch.name if notification.branch else None,
        type=notification.type,
        title=notification.title,
        message=notification.message,
        severity=notification.severity,
        target_url=notification.target_url,
        metadata=notification.metadata_json,
        is_read=recipient_row.is_read,
        read_at=recipient_row.read_at,
        created_at=notification.created_at,
    )
