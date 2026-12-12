"""Quantity stock mode: write and read the stock ledger.

Rules
- Every stock change is one `StockMovement` (append-only). Nothing is edited or deleted;
  a mistake is corrected with an UNDO movement.
- `StockBalance` for the location + item is locked and updated in the same transaction,
  so balance == sum(movements) at all times (`rebuild_stock_balances` can verify/repair).
- For branches, `BranchStockLevel.current_quantity` and `status` follow the balance, so the
  existing low-stock views and replenishment cart keep working.
- Functions here flush but never commit: the caller owns the transaction.
See docs/QUANTITY_STOCK_MODE_DESIGN.md.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.models.branch import Branch
from app.models.inventory import BranchStockLevel, InventoryItem, InventoryUnit
from app.models.stock_ledger import (
    StockBalance,
    StockLocationType,
    StockMovement,
    StockMovementSource,
    StockMovementType,
)
from app.models.user import User


QUANTITY_STEP = Decimal("0.001")

# Movement types whose sign is fixed. The rest (OPENING, RECON_ADJUST, UNDO) can go either way.
_INBOUND = {StockMovementType.VENDOR_RECEIPT, StockMovementType.TRANSFER_IN}
_OUTBOUND = {StockMovementType.TRANSFER_OUT, StockMovementType.USED, StockMovementType.WASTE}
_NOT_UNDOABLE = {StockMovementType.OPENING, StockMovementType.UNDO}


@dataclass(frozen=True)
class StockLocation:
    location_type: StockLocationType
    branch_id: UUID | None = None

    @classmethod
    def warehouse(cls) -> "StockLocation":
        return cls(StockLocationType.WAREHOUSE, None)

    @classmethod
    def branch(cls, branch_id: UUID) -> "StockLocation":
        return cls(StockLocationType.BRANCH, branch_id)

    def validate(self) -> None:
        if self.location_type == StockLocationType.WAREHOUSE and self.branch_id is not None:
            raise ValueError("The warehouse location has no branch_id.")
        if self.location_type == StockLocationType.BRANCH and self.branch_id is None:
            raise ValueError("A branch location needs a branch_id.")


def _now() -> datetime:
    return datetime.now(UTC)


def _bad_request(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def _normalize_quantity(quantity: Decimal | int | float | str) -> Decimal:
    value = Decimal(str(quantity)).quantize(QUANTITY_STEP)
    if value == 0:
        raise _bad_request("Quantity must not be zero.")
    return value


def _check_sign(movement_type: StockMovementType, quantity: Decimal) -> None:
    if movement_type in _INBOUND and quantity < 0:
        raise _bad_request(f"{movement_type.value} must add stock (positive quantity).")
    if movement_type in _OUTBOUND and quantity > 0:
        raise _bad_request(f"{movement_type.value} must remove stock (negative quantity).")


def _branch_filter(column, branch_id: UUID | None):
    return column.is_(None) if branch_id is None else column == branch_id


NOTE_MAX = 500
SPOKEN_TEXT_MAX = 1000


def clip_text(text: str | None, limit: int) -> str | None:
    """Keep stored notes/transcripts to a sane length (voice can send anything)."""
    if text is None:
        return None
    text = text.strip()
    if not text:
        return None
    return text if len(text) <= limit else text[: limit - 1] + "…"


WHOLE_UNITS = {"UNITS", "PIECES", "TINS", "BOXES", "BAGS"}


def ensure_whole_for_counted_unit(unit: str | None, amount: Decimal) -> None:
    """Items counted in tins, pieces, boxes ... take whole numbers only ("2.5 tins" is a mistake)."""
    if (unit or "").upper() in WHOLE_UNITS and amount != amount.to_integral_value():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This item is counted in {(unit or '').lower()}: give a whole number.",
        )


def _lock_balance(db: Session, location: StockLocation, item_id: UUID) -> StockBalance:
    """Get the balance row for location + item, creating it if needed, locked FOR UPDATE."""
    db.execute(
        pg_insert(StockBalance)
        .values(
            id=uuid.uuid4(),
            location_type=location.location_type.value,
            branch_id=location.branch_id,
            item_id=item_id,
            quantity=Decimal("0"),
        )
        .on_conflict_do_nothing()
    )
    return db.scalars(
        select(StockBalance)
        .where(
            StockBalance.location_type == location.location_type.value,
            _branch_filter(StockBalance.branch_id, location.branch_id),
            StockBalance.item_id == item_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()


def _sync_branch_stock_level(
    db: Session, branch_id: UUID, item_id: UUID, quantity: Decimal, when: datetime
) -> None:
    # Imported here: inventory_service is large and imports app_settings_service.
    from app.services.inventory_service import (
        _branch_limit_for_item,
        calculate_branch_stock_status,
    )

    limit = _branch_limit_for_item(db, item_id, branch_id)
    status_value = calculate_branch_stock_status(
        quantity,
        limit.min_stock if limit else None,
        limit.reorder_point if limit else None,
        limit.max_stock if limit else None,
    ).value
    level = db.scalar(
        select(BranchStockLevel).where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item_id,
        )
    )
    if level is None:
        db.add(
            BranchStockLevel(
                branch_id=branch_id,
                item_id=item_id,
                current_quantity=quantity,
                status=status_value,
                updated_at=when,
            )
        )
    else:
        level.current_quantity = quantity
        level.status = status_value
        level.updated_at = when


def record_stock_movement(
    db: Session,
    *,
    location: StockLocation,
    item_id: UUID,
    quantity: Decimal | int | float | str,
    movement_type: StockMovementType,
    actor_user: User | None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
    note: str | None = None,
    expiry_date: date | None = None,
    vendor_po_id: UUID | None = None,
    invoice_id: UUID | None = None,
    inventory_order_id: UUID | None = None,
    reverses_movement_id: UUID | None = None,
) -> StockMovement:
    """Add one movement and update the balance (and branch stock level). Does not commit."""
    location.validate()
    movement_type = StockMovementType(movement_type)
    value = _normalize_quantity(quantity)
    _check_sign(movement_type, value)
    if (movement_type == StockMovementType.UNDO) != (reverses_movement_id is not None):
        raise _bad_request("Only UNDO movements reverse another movement.")
    if db.get(InventoryItem, item_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory item not found.")
    if location.branch_id is not None and db.get(Branch, location.branch_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    now = _now()
    balance = _lock_balance(db, location, item_id)
    movement = StockMovement(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        item_id=item_id,
        quantity=value,
        movement_type=movement_type.value,
        source=StockMovementSource(source).value,
        actor_user_id=actor_user.id if actor_user else None,
        device_name=device_name,
        spoken_text=clip_text(spoken_text, SPOKEN_TEXT_MAX),
        note=clip_text(note, NOTE_MAX),
        expiry_date=expiry_date,
        vendor_po_id=vendor_po_id,
        invoice_id=invoice_id,
        inventory_order_id=inventory_order_id,
        reverses_movement_id=reverses_movement_id,
        created_at=now,
    )
    db.add(movement)
    balance.quantity = (balance.quantity + value).quantize(QUANTITY_STEP)
    balance.updated_at = now
    if location.location_type == StockLocationType.BRANCH:
        _sync_branch_stock_level(db, location.branch_id, item_id, balance.quantity, now)
    db.flush()
    return movement


def undo_stock_movement(
    db: Session,
    movement_id: UUID,
    *,
    actor_user: User | None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    note: str | None = None,
) -> StockMovement:
    """Reverse a movement with an UNDO movement of the opposite quantity. Does not commit."""
    original = db.scalars(
        select(StockMovement).where(StockMovement.id == movement_id).with_for_update()
    ).one_or_none()
    if original is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stock movement not found.")
    if StockMovementType(original.movement_type) in _NOT_UNDOABLE:
        raise _bad_request(f"{original.movement_type} movements cannot be undone.")
    already = db.scalar(
        select(StockMovement.id).where(StockMovement.reverses_movement_id == original.id)
    )
    if already is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This stock movement has already been undone.",
        )
    return record_stock_movement(
        db,
        location=StockLocation(StockLocationType(original.location_type), original.branch_id),
        item_id=original.item_id,
        quantity=-original.quantity,
        movement_type=StockMovementType.UNDO,
        actor_user=actor_user,
        source=source,
        device_name=device_name,
        note=note,
        reverses_movement_id=original.id,
    )


def get_stock_balance(db: Session, location: StockLocation, item_id: UUID) -> Decimal:
    location.validate()
    value = db.scalar(
        select(StockBalance.quantity).where(
            StockBalance.location_type == location.location_type.value,
            _branch_filter(StockBalance.branch_id, location.branch_id),
            StockBalance.item_id == item_id,
        )
    )
    return value if value is not None else Decimal("0")


def rebuild_stock_balances(db: Session) -> int:
    """Recompute every balance from the ledger. Returns how many balances were wrong.

    Normally returns 0; a non-zero result means something wrote balances outside this module.
    Does not commit.
    """
    totals = {
        (row.location_type, row.branch_id, row.item_id): row.total
        for row in db.execute(
            select(
                StockMovement.location_type,
                StockMovement.branch_id,
                StockMovement.item_id,
                func.sum(StockMovement.quantity).label("total"),
            ).group_by(StockMovement.location_type, StockMovement.branch_id, StockMovement.item_id)
        )
    }
    fixed = 0
    now = _now()
    seen = set()
    for balance in db.scalars(select(StockBalance).with_for_update()):
        key = (balance.location_type, balance.branch_id, balance.item_id)
        seen.add(key)
        expected = Decimal(totals.get(key, 0)).quantize(QUANTITY_STEP)
        if balance.quantity != expected:
            balance.quantity = expected
            balance.updated_at = now
            fixed += 1
        if balance.location_type == StockLocationType.BRANCH.value:
            _sync_branch_stock_level(db, balance.branch_id, balance.item_id, expected, now)
    for key, total in totals.items():
        if key in seen:
            continue
        location_type, branch_id, item_id = key
        balance = _lock_balance(db, StockLocation(StockLocationType(location_type), branch_id), item_id)
        balance.quantity = Decimal(total).quantize(QUANTITY_STEP)
        balance.updated_at = now
        if location_type == StockLocationType.BRANCH.value:
            _sync_branch_stock_level(db, branch_id, item_id, balance.quantity, now)
        fixed += 1
    db.flush()
    return fixed


def barcode_stock_snapshot(db: Session) -> dict[StockLocation, dict[UUID, Decimal]]:
    """Current barcode stock: AVAILABLE units at the warehouse and at each branch x pack size."""
    snapshot: dict[StockLocation, dict[UUID, Decimal]] = defaultdict(dict)
    rows = db.execute(
        select(
            InventoryUnit.current_location,
            InventoryUnit.branch_id,
            InventoryUnit.item_id,
            func.count().label("units"),
        )
        .where(
            InventoryUnit.status == "AVAILABLE",
            InventoryUnit.current_location.in_(("WAREHOUSE", "BRANCH")),
        )
        .group_by(InventoryUnit.current_location, InventoryUnit.branch_id, InventoryUnit.item_id)
    ).all()
    pack_sizes = dict(db.execute(select(InventoryItem.id, InventoryItem.pack_size)).all())
    for row in rows:
        if row.current_location == "WAREHOUSE":
            location = StockLocation.warehouse()
        elif row.branch_id is not None:
            location = StockLocation.branch(row.branch_id)
        else:
            continue
        quantity = Decimal(row.units) * pack_sizes.get(row.item_id, Decimal("0"))
        current = snapshot[location].get(row.item_id, Decimal("0"))
        snapshot[location][row.item_id] = current + quantity
    return snapshot


def apply_opening_balances(db: Session, actor_user: User | None) -> int:
    """Make every ledger balance equal the barcode stock, using OPENING movements.

    Used when switching to quantity mode. Balances that already match get no movement,
    so running it twice changes nothing. Returns the number of movements written.
    Does not commit.
    """
    snapshot = barcode_stock_snapshot(db)
    targets: dict[tuple[StockLocation, UUID], Decimal] = {
        (location, item_id): quantity
        for location, items in snapshot.items()
        for item_id, quantity in items.items()
    }
    for balance in db.scalars(select(StockBalance)):
        key = (StockLocation(StockLocationType(balance.location_type), balance.branch_id), balance.item_id)
        targets.setdefault(key, Decimal("0"))

    written = 0
    for (location, item_id), target in sorted(
        targets.items(), key=lambda kv: (kv[0][0].location_type, str(kv[0][0].branch_id), str(kv[0][1]))
    ):
        diff = target.quantize(QUANTITY_STEP) - get_stock_balance(db, location, item_id)
        if diff == 0:
            continue
        record_stock_movement(
            db,
            location=location,
            item_id=item_id,
            quantity=diff,
            movement_type=StockMovementType.OPENING,
            actor_user=actor_user,
            source=StockMovementSource.SYSTEM,
            note="Switched to quantity mode: opening stock from barcode units.",
        )
        written += 1
    return written
