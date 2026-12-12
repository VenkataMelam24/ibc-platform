from datetime import datetime, time
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.audit_log import AuditLogFilters, AuditLogListResponse, AuditLogRead


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
BRANCH_AUDIT_ROLES = {
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
    UserRole.STAKEHOLDER,
}
USER_METADATA_NAME_KEYS = {
    "staff_user_id": "staff_name",
    "reviewed_by_user_id": "reviewed_by_name",
    "created_by_user_id": "created_by_name",
    "updated_by_user_id": "updated_by_name",
    "user_id": "user_name",
}


def list_audit_logs(
    db: Session,
    actor_user: User,
    filters: AuditLogFilters,
) -> AuditLogListResponse:
    if actor_user.role == UserRole.STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff cannot access audit logs",
        )

    allowed_branch_ids = get_allowed_branch_ids_for_user(db, actor_user)
    if filters.branch_id is not None and allowed_branch_ids is not None:
        if filters.branch_id not in allowed_branch_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can view audit logs only for assigned branches",
            )

    query = select(AuditLog).options(joinedload(AuditLog.actor_user))
    if filters.actor_user_id is not None:
        query = query.where(AuditLog.actor_user_id == filters.actor_user_id)
    if filters.action:
        query = query.where(AuditLog.action.ilike(f"%{filters.action}%"))
    if filters.entity_type:
        query = query.where(AuditLog.entity_type.ilike(f"%{filters.entity_type}%"))
    if filters.date_from is not None:
        query = query.where(AuditLog.created_at >= filters.date_from)
    if filters.date_to is not None:
        query = query.where(
            AuditLog.created_at <= datetime.combine(filters.date_to.date(), time.max)
        )

    logs = list(
        db.scalars(query.order_by(AuditLog.created_at.desc()).limit(500)).all(),
    )
    branch_map = _branch_map(db)
    filtered_logs = [
        log
        for log in logs
        if _log_allowed_for_branch_scope(
            log,
            filters.branch_id,
            allowed_branch_ids,
        )
    ]
    total = len(filtered_logs)
    paged_logs = filtered_logs[filters.offset : filters.offset + filters.limit]
    user_map = _user_map(db, paged_logs)

    return AuditLogListResponse(
        items=[_to_read(log, branch_map, user_map) for log in paged_logs],
        total=total,
        limit=filters.limit,
        offset=filters.offset,
    )


def get_allowed_branch_ids_for_user(
    db: Session,
    actor_user: User,
) -> set[UUID] | None:
    if actor_user.role in ADMIN_ROLES:
        return None
    if actor_user.role in BRANCH_AUDIT_ROLES:
        return set(
            db.scalars(
                select(UserBranchAssignment.branch_id).where(
                    UserBranchAssignment.user_id == actor_user.id,
                ),
            ).all(),
        )
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view audit logs",
    )


def _log_allowed_for_branch_scope(
    log: AuditLog,
    branch_id_filter: UUID | None,
    allowed_branch_ids: set[UUID] | None,
) -> bool:
    log_branch_ids = _branch_ids_from_log(log)
    if branch_id_filter is not None and branch_id_filter not in log_branch_ids:
        return False
    if allowed_branch_ids is None:
        return True
    return bool(log_branch_ids & allowed_branch_ids)


def _branch_ids_from_log(log: AuditLog) -> set[UUID]:
    metadata = log.metadata_json or {}
    branch_ids: set[UUID] = set()

    branch_id = metadata.get("branch_id")
    if branch_id is not None:
        try:
            branch_ids.add(UUID(str(branch_id)))
        except ValueError:
            pass

    for value in metadata.get("branch_ids") or []:
        try:
            branch_ids.add(UUID(str(value)))
        except ValueError:
            pass

    if log.entity_type == "branch" and log.entity_id:
        try:
            branch_ids.add(UUID(str(log.entity_id)))
        except ValueError:
            pass
    return branch_ids


def _branch_map(db: Session) -> dict[UUID, str]:
    branches = db.scalars(select(Branch)).all()
    return {branch.id: branch.name for branch in branches}


def _user_map(db: Session, logs: list[AuditLog]) -> dict[UUID, str]:
    user_ids: set[UUID] = set()
    for log in logs:
        metadata = log.metadata_json or {}
        for metadata_key in USER_METADATA_NAME_KEYS:
            metadata_user_id = metadata.get(metadata_key)
            if metadata_user_id is None:
                continue
            try:
                user_ids.add(UUID(str(metadata_user_id)))
            except ValueError:
                continue

    if not user_ids:
        return {}

    users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    return {user.id: user.full_name or user.email for user in users}


def _resolve_metadata(
    metadata: dict | None,
    branch_map: dict[UUID, str],
    user_map: dict[UUID, str],
) -> dict | None:
    if not metadata:
        return None

    resolved = dict(metadata)
    branch_id = metadata.get("branch_id")
    if branch_id is not None and not resolved.get("branch_name"):
        try:
            branch_name = branch_map.get(UUID(str(branch_id)))
        except ValueError:
            branch_name = None
        if branch_name:
            resolved["branch_name"] = branch_name

    for metadata_key, name_key in USER_METADATA_NAME_KEYS.items():
        metadata_user_id = metadata.get(metadata_key)
        if metadata_user_id is None or resolved.get(name_key):
            continue
        try:
            user_name = user_map.get(UUID(str(metadata_user_id)))
        except ValueError:
            user_name = None
        if user_name:
            resolved[name_key] = user_name

    return resolved


def _to_read(
    log: AuditLog,
    branch_map: dict[UUID, str],
    user_map: dict[UUID, str],
) -> AuditLogRead:
    branch_ids = _branch_ids_from_log(log)
    branch_id = next(iter(branch_ids), None)
    actor = log.actor_user
    return AuditLogRead(
        id=log.id,
        actor_user_id=log.actor_user_id,
        actor_name=actor.full_name if actor else None,
        actor_email=actor.email if actor else None,
        action=log.action,
        entity_type=log.entity_type,
        entity_id=log.entity_id,
        metadata_json=log.metadata_json,
        resolved_metadata=_resolve_metadata(log.metadata_json, branch_map, user_map),
        branch_id=branch_id,
        branch_name=branch_map.get(branch_id) if branch_id else None,
        created_at=log.created_at,
    )
