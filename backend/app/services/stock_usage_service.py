"""Quantity stock mode, step 2: usage, waste and undo, plus reading the ledger.

Who may do what
- Record usage/waste at a branch: Branch Managers and Staff assigned to it, and admins.
- Record usage/waste at the warehouse: Super Admin and IBC Admin.
- Undo: your own USED/WASTE entry within 15 minutes; a Branch Manager of that branch or an
  admin can undo one at any time. Deliveries and counts are corrected in their own flows.
- Read the ledger: admins everywhere; Branch Managers, Staff, Operations Managers and
  Stakeholders for their assigned branches.
All writes need the app to be in quantity stock mode.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased

from app.models.inventory import InventoryItem
from app.models.stock_ledger import (
    StockBalance,
    StockLocationType,
    StockMovement,
    StockMovementSource,
    StockMovementType,
)
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.stock import (
    StockBalanceListResponse,
    StockBalanceRead,
    StockMovementListResponse,
    StockMovementRead,
    UsageKind,
)
from app.services.app_settings_service import get_stock_mode, is_quantity_stock_mode
from app.services.stock_ledger_service import (
    ensure_whole_for_counted_unit,
    _lock_balance,
    get_stock_balance,
    QUANTITY_STEP,
    StockLocation,
    record_stock_movement,
    undo_stock_movement,
)


UNDO_WINDOW = timedelta(minutes=15)
ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
BRANCH_WRITE_ROLES = {UserRole.BRANCH_MANAGER, UserRole.STAFF}
BRANCH_READ_ROLES = {
    UserRole.BRANCH_MANAGER,
    UserRole.STAFF,
    UserRole.OPERATIONS_MANAGER,
    UserRole.STAKEHOLDER,
}
UNDOABLE_TYPES = {StockMovementType.USED.value, StockMovementType.WASTE.value}


def _forbidden(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def location_from(location_type: StockLocationType | str, branch_id: UUID | None) -> StockLocation:
    location = StockLocation(StockLocationType(location_type), branch_id)
    try:
        location.validate()
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from None
    return location


def assigned_branch_ids(db: Session, user: User) -> set[UUID]:
    return set(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(UserBranchAssignment.user_id == user.id)
        )
    )


def ensure_can_write(db: Session, user: User, location: StockLocation) -> None:
    if user.role in ADMIN_ROLES:
        return
    if location.location_type == StockLocationType.WAREHOUSE:
        raise _forbidden("Only admins can change warehouse stock.")
    if user.role not in BRANCH_WRITE_ROLES or location.branch_id not in assigned_branch_ids(db, user):
        raise _forbidden("You can only record stock for a branch you are assigned to.")


def ensure_can_read(db: Session, user: User, location: StockLocation) -> None:
    if user.role in ADMIN_ROLES:
        return
    if location.location_type == StockLocationType.WAREHOUSE:
        raise _forbidden("Only admins can view warehouse stock movements.")
    if user.role not in BRANCH_READ_ROLES or location.branch_id not in assigned_branch_ids(db, user):
        raise _forbidden("You can only view stock for a branch you are assigned to.")


def ensure_quantity_mode(db: Session) -> None:
    if not is_quantity_stock_mode(db):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Quantity stock mode is off. Stock is tracked with barcodes.",
        )


def amount_in_unit(item: InventoryItem, quantity: Decimal | float | None, packs: int | None) -> Decimal:
    """Turn `quantity` (item unit) or `packs` into a positive quantity in the item's unit."""
    if (quantity is None) == (packs is None):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Give either quantity or packs.")
    value = Decimal(packs) * item.pack_size if packs is not None else Decimal(str(quantity))
    value = value.quantize(QUANTITY_STEP)
    if value <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quantity must be more than 0.")
    ensure_whole_for_counted_unit(item.unit, value)
    return value


def usage_limit(item: InventoryItem, in_stock: Decimal) -> Decimal:
    """The most one usage/waste entry may take: what is in stock, never below zero.

    If the shelf really has more than the system, the fix is a count (recon) or confirming the
    delivery, not a negative stock. This also stops mis-heard numbers ("100000 kg").
    """
    return max(in_stock, Decimal("0"))


def ensure_plausible_amount(db: Session, location: StockLocation, item: InventoryItem, amount: Decimal) -> None:
    # Lock the balance row so two entries at the same moment cannot both pass the check.
    in_stock = _lock_balance(db, location, item.id).quantity
    if amount > usage_limit(item, in_stock):
        unit = (item.unit or "").lower()
        left = max(in_stock, Decimal("0")).normalize()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"{amount.normalize():f} {unit} is more than the {left:f} {unit} of {item.item_name} in stock. "
                "Say or type the amount again. If the shelf really has more, count it first (recon) "
                "or confirm the delivery."
            ),
        )


def record_usage(
    db: Session,
    actor_user: User,
    location: StockLocation,
    item_id: UUID,
    *,
    kind: UsageKind = UsageKind.USED,
    quantity: Decimal | float | None = None,
    packs: int | None = None,
    note: str | None = None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
) -> StockMovement:
    """Take stock out (used or wasted). Commits."""
    ensure_quantity_mode(db)
    ensure_can_write(db, actor_user, location)
    item = db.get(InventoryItem, item_id)
    if item is None or not item.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory item not found or inactive.")
    amount = amount_in_unit(item, quantity, packs)
    ensure_plausible_amount(db, location, item, amount)
    movement = record_stock_movement(
        db,
        location=location,
        item_id=item.id,
        quantity=-amount,
        movement_type=StockMovementType(kind.value),
        actor_user=actor_user,
        source=source,
        device_name=device_name,
        spoken_text=spoken_text,
        note=note,
    )
    db.commit()
    db.refresh(movement)
    return movement


def _can_undo(user: User, assigned: set[UUID], movement: StockMovement, now: datetime) -> bool:
    if movement.movement_type not in UNDOABLE_TYPES:
        return False
    if user.role in ADMIN_ROLES:
        return True
    if movement.location_type != StockLocationType.BRANCH.value:
        return False
    assigned = movement.branch_id in assigned
    if user.role == UserRole.BRANCH_MANAGER and assigned:
        return True
    return (
        user.role in BRANCH_WRITE_ROLES
        and assigned
        and movement.actor_user_id == user.id
        and now - movement.created_at <= UNDO_WINDOW
    )


def undo_movement(
    db: Session,
    actor_user: User,
    movement_id: UUID,
    *,
    note: str | None = None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
) -> StockMovement:
    """Undo a USED/WASTE entry (see module rules). Commits; returns the UNDO movement."""
    ensure_quantity_mode(db)
    movement = db.get(StockMovement, movement_id)
    if movement is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stock movement not found.")
    if movement.movement_type not in UNDOABLE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only usage and waste entries can be undone here.",
        )
    if not _can_undo(actor_user, assigned_branch_ids(db, actor_user), movement, datetime.now(UTC)):
        raise _forbidden(
            "You can undo your own entry within 15 minutes; after that ask the branch manager."
        )
    undo = undo_stock_movement(
        db, movement.id, actor_user=actor_user, source=source, device_name=device_name, note=note
    )
    db.commit()
    db.refresh(undo)
    return undo


def undo_last_usage(
    db: Session,
    actor_user: User,
    location: StockLocation,
    *,
    device_name: str | None = None,
    source: StockMovementSource = StockMovementSource.APP,
) -> tuple[StockMovement, StockMovement]:
    """Undo this user's (and device's, if given) latest usage/waste here from the last 15 minutes.

    Returns (original, undo). Commits.
    """
    ensure_quantity_mode(db)
    undone = aliased(StockMovement)
    query = (
        select(StockMovement)
        .where(
            StockMovement.location_type == location.location_type.value,
            StockMovement.branch_id.is_(None)
            if location.branch_id is None
            else StockMovement.branch_id == location.branch_id,
            StockMovement.actor_user_id == actor_user.id,
            StockMovement.movement_type.in_(UNDOABLE_TYPES),
            StockMovement.created_at >= datetime.now(UTC) - UNDO_WINDOW,
            ~select(undone.id).where(undone.reverses_movement_id == StockMovement.id).exists(),
        )
        .order_by(StockMovement.created_at.desc())
        .limit(1)
    )
    if device_name is not None:
        query = query.where(StockMovement.device_name == device_name)
    original = db.scalar(query)
    if original is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Nothing to undo: no usage or waste from you in the last 15 minutes.",
        )
    undo = undo_movement(db, actor_user, original.id, source=source, device_name=device_name)
    return original, undo


def list_movements(
    db: Session,
    actor_user: User,
    location: StockLocation,
    *,
    item_id: UUID | None = None,
    movement_id: UUID | None = None,
    movement_types: list[str] | None = None,
    source: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
) -> StockMovementListResponse:
    ensure_can_read(db, actor_user, location)
    undo = aliased(StockMovement)
    filters = [
        StockMovement.location_type == location.location_type.value,
        StockMovement.branch_id.is_(None)
        if location.branch_id is None
        else StockMovement.branch_id == location.branch_id,
    ]
    if item_id:
        filters.append(StockMovement.item_id == item_id)
    if movement_id:
        filters.append(StockMovement.id == movement_id)
    if movement_types:
        filters.append(StockMovement.movement_type.in_(movement_types))
    if source:
        filters.append(StockMovement.source == source)
    if since:
        filters.append(StockMovement.created_at >= since)
    if until:
        filters.append(StockMovement.created_at < until)

    total = db.scalar(select(func.count()).select_from(StockMovement).where(*filters)) or 0
    rows = db.execute(
        select(StockMovement, InventoryItem, User.full_name, undo.id)
        .join(InventoryItem, InventoryItem.id == StockMovement.item_id)
        .outerjoin(User, User.id == StockMovement.actor_user_id)
        .outerjoin(undo, undo.reverses_movement_id == StockMovement.id)
        .where(*filters)
        .order_by(StockMovement.created_at.desc(), StockMovement.id)
        .limit(max(1, min(limit, 200)))
        .offset(max(0, offset))
    ).all()
    now = datetime.now(UTC)
    quantity_mode = is_quantity_stock_mode(db)
    assigned = assigned_branch_ids(db, actor_user)
    items = [
        StockMovementRead(
            id=m.id,
            location_type=m.location_type,
            branch_id=m.branch_id,
            item_id=m.item_id,
            item_name=item.item_name,
            unit=item.unit,
            quantity=m.quantity,
            movement_type=m.movement_type,
            source=m.source,
            actor_name=actor_name,
            device_name=m.device_name,
            spoken_text=m.spoken_text,
            note=m.note,
            expiry_date=m.expiry_date,
            created_at=m.created_at,
            reverses_movement_id=m.reverses_movement_id,
            undone_by_movement_id=undone_by,
            can_undo=quantity_mode and undone_by is None and _can_undo(actor_user, assigned, m, now),
        )
        for m, item, actor_name, undone_by in rows
    ]
    return StockMovementListResponse(items=items, total=total)


def list_balances(
    db: Session,
    actor_user: User,
    location: StockLocation,
    *,
    search: str | None = None,
) -> StockBalanceListResponse:
    """All active items with their stock at this location (0 when there is no ledger entry)."""
    ensure_can_read(db, actor_user, location)
    last_movement = (
        select(StockMovement.item_id, func.max(StockMovement.created_at).label("last_at"))
        .where(
            StockMovement.location_type == location.location_type.value,
            StockMovement.branch_id.is_(None)
            if location.branch_id is None
            else StockMovement.branch_id == location.branch_id,
        )
        .group_by(StockMovement.item_id)
        .subquery()
    )
    query = (
        select(InventoryItem, StockBalance, last_movement.c.last_at)
        .outerjoin(
            StockBalance,
            (StockBalance.item_id == InventoryItem.id)
            & (StockBalance.location_type == location.location_type.value)
            & (
                StockBalance.branch_id.is_(None)
                if location.branch_id is None
                else StockBalance.branch_id == location.branch_id
            ),
        )
        .outerjoin(last_movement, last_movement.c.item_id == InventoryItem.id)
        .where(InventoryItem.is_active.is_(True))
        .order_by(InventoryItem.item_name)
    )
    for word in (search or "").lower().split():
        query = query.where(
            or_(
                InventoryItem.item_name.ilike(f"%{word}%"),
                InventoryItem.pack_description.ilike(f"%{word}%"),
            )
        )
    items = [
        StockBalanceRead(
            item_id=item.id,
            item_name=item.item_name,
            pack_description=item.pack_description,
            pack_size=item.pack_size,
            unit=item.unit,
            quantity=balance.quantity if balance else Decimal("0"),
            last_counted_at=balance.last_counted_at if balance else None,
            last_movement_at=last_at,
        )
        for item, balance, last_at in db.execute(query).all()
    ]
    return StockBalanceListResponse(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        stock_mode=get_stock_mode(db).value,
        items=items,
    )



def read_movement(db: Session, actor_user: User, movement: StockMovement) -> StockMovementRead:
    location = StockLocation(StockLocationType(movement.location_type), movement.branch_id)
    return list_movements(db, actor_user, location, movement_id=movement.id, limit=1).items[0]
