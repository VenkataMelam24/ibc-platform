"""Opening stock: register what a branch already has on the shelf when it starts using IBC.

A new client's branch has stock before its first delivery is recorded. After products, vendors
and prices are set up, the manager registers the current amount of each item once (in the app or
by Alexa). That becomes the item's opening balance (an OPENING movement) and counts as a count, so
Live Inventory shows when it was counted.

Each item can be registered only while it has no stock records at that location yet (no
movements and no counts). After that, a recon count corrects it, so the opening entry can never
quietly overwrite real history. Registering 0 is allowed: it records "none on the shelf".
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.inventory import BranchStockLevel, InventoryItem
from app.models.stock_ledger import StockBalance, StockCount, StockMovement, StockMovementSource, StockMovementType
from app.models.user import User, UserRole
from app.schemas.stock import OpeningStockItem, OpeningStockLine, OpeningStockListResponse
from app.services.stock_ledger_service import (
    NOTE_MAX,
    QUANTITY_STEP,
    SPOKEN_TEXT_MAX,
    StockLocation,
    _lock_balance,
    clip_text,
    ensure_whole_for_counted_unit,
    record_stock_movement,
)
from app.services.stock_usage_service import ADMIN_ROLES, ensure_can_write, ensure_quantity_mode


def _where(column_branch, location: StockLocation):
    return column_branch.is_(None) if location.branch_id is None else column_branch == location.branch_id


def ensure_can_register(db: Session, user: User, location: StockLocation) -> None:
    """Managers and admins only: it sets the starting point every later number builds on."""
    ensure_can_write(db, user, location)
    if user.role not in ADMIN_ROLES and user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Branch Manager or an admin can register opening stock.",
        )


def registered_item_ids(db: Session, location: StockLocation) -> set[UUID]:
    moved = db.scalars(
        select(StockMovement.item_id)
        .where(StockMovement.location_type == location.location_type.value, _where(StockMovement.branch_id, location))
        .distinct()
    )
    counted = db.scalars(
        select(StockCount.item_id)
        .where(StockCount.location_type == location.location_type.value, _where(StockCount.branch_id, location))
        .distinct()
    )
    return set(moved) | set(counted)


def _items_for(db: Session, location: StockLocation) -> list[InventoryItem]:
    query = select(InventoryItem).where(InventoryItem.is_active.is_(True))
    if location.branch_id is not None:
        query = query.where(InventoryItem.is_branch_visible.is_(True))
    return list(db.scalars(query.order_by(InventoryItem.item_name.asc())))


def list_opening_items(db: Session, user: User, location: StockLocation) -> OpeningStockListResponse:
    ensure_quantity_mode(db)
    ensure_can_register(db, user, location)
    done = registered_item_ids(db, location)
    balances = {
        b.item_id: b.quantity
        for b in db.scalars(
            select(StockBalance).where(
                StockBalance.location_type == location.location_type.value, _where(StockBalance.branch_id, location)
            )
        )
    }
    items = [
        OpeningStockItem(
            item_id=item.id,
            item_name=item.item_name,
            category=getattr(item, "category", None),
            pack_description=item.pack_description,
            pack_size=item.pack_size,
            unit=str(item.unit.value if hasattr(item.unit, "value") else item.unit),
            registered=item.id in done,
            quantity=balances.get(item.id, Decimal("0")),
        )
        for item in _items_for(db, location)
    ]
    return OpeningStockListResponse(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        total=len(items),
        registered=sum(1 for i in items if i.registered),
        items=items,
    )


def _amount(item: InventoryItem, quantity: Decimal | float | None, packs: int | None) -> Decimal:
    if (quantity is None) == (packs is None):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Give either the amount or the packs.")
    amount = (Decimal(packs) * item.pack_size if packs is not None else Decimal(str(quantity))).quantize(QUANTITY_STEP)
    if amount < 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Stock cannot be negative.")
    ensure_whole_for_counted_unit(item.unit, amount)
    return amount


def _register_one(
    db: Session,
    user: User,
    location: StockLocation,
    item_id: UUID,
    quantity: Decimal | float | None,
    packs: int | None,
    *,
    done: set[UUID],
    source: StockMovementSource,
    device_name: str | None,
    spoken_text: str | None,
    note: str | None,
) -> StockCount:
    item = db.get(InventoryItem, item_id)
    if item is None or not item.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory item not found or inactive.")
    if item.id in done:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{item.item_name} already has stock records here. To correct it, do a recon count.",
        )
    amount = _amount(item, quantity, packs)
    balance = _lock_balance(db, location, item.id)
    expected = balance.quantity
    movement = None
    if amount != expected:
        movement = record_stock_movement(
            db,
            location=location,
            item_id=item.id,
            quantity=amount - expected,
            movement_type=StockMovementType.OPENING,
            actor_user=user,
            source=source,
            device_name=device_name,
            spoken_text=spoken_text,
            note=note or "Opening stock registered",
        )
    now = datetime.now(UTC)
    balance = _lock_balance(db, location, item.id)
    balance.last_counted_at = now
    balance.last_counted_by_id = user.id
    if location.branch_id is not None:
        level = db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == location.branch_id, BranchStockLevel.item_id == item.id
            )
        )
        if level is not None:
            level.last_scanned_at = now
            level.last_scanned_by_id = user.id
    count = StockCount(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        item_id=item.id,
        expected_quantity=expected,
        counted_quantity=amount,
        difference=(amount - expected).quantize(QUANTITY_STEP),
        difference_percent=None,
        alerted=False,  # an opening registration is not a recon difference
        movement_id=movement.id if movement else None,
        source=StockMovementSource(source).value,
        actor_user_id=user.id,
        device_name=device_name,
        spoken_text=clip_text(spoken_text, SPOKEN_TEXT_MAX),
        note=clip_text(note or "Opening stock", NOTE_MAX),
    )
    db.add(count)
    db.flush()
    done.add(item.id)
    return count


def register_opening_stock(
    db: Session,
    user: User,
    location: StockLocation,
    item_id: UUID,
    *,
    quantity: Decimal | float | None = None,
    packs: int | None = None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
    note: str | None = None,
) -> StockCount:
    """Register one item's opening stock. Commits."""
    ensure_quantity_mode(db)
    ensure_can_register(db, user, location)
    count = _register_one(
        db, user, location, item_id, quantity, packs,
        done=registered_item_ids(db, location), source=source,
        device_name=device_name, spoken_text=spoken_text, note=note,
    )
    db.commit()
    db.refresh(count)
    return count


def register_opening_stock_lines(
    db: Session,
    user: User,
    location: StockLocation,
    lines: list[OpeningStockLine],
    *,
    note: str | None = None,
) -> list[StockCount]:
    """Register several items at once (the app's form). All or nothing. Commits."""
    ensure_quantity_mode(db)
    ensure_can_register(db, user, location)
    seen: set[UUID] = set()
    for line in lines:
        if line.item_id in seen:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Each item can appear only once.")
        seen.add(line.item_id)
    done = registered_item_ids(db, location)
    counts = [
        _register_one(
            db, user, location, line.item_id, line.quantity, line.packs,
            done=done, source=StockMovementSource.APP, device_name=None, spoken_text=None, note=note,
        )
        for line in lines
    ]
    db.commit()
    for count in counts:
        db.refresh(count)
    return counts
