"""Quantity stock mode, step 5: recon (counting stock when staff are free).

There is no daily count. When staff have time ("Alexa, recon start", or the Recon card in the
Stock Log) the system suggests a few items to count, most useful first:
- never counted, or not counted for a long time;
- a lot used since the last count (more chance the ledger drifted);
- near its minimum stock (a wrong number there causes a missed order).

Staff say or type what is really there. The count is compared with the ledger:
- every count is kept in `stock_counts` (also when nothing was off), for the differences report;
- a difference is booked as one RECON_ADJUST movement, so the ledger matches the shelf again;
- a difference of RECON_ALERT_PERCENT (30%) or more of the expected stock notifies the
  manager (branch) or the admins (warehouse); the person who counted is not notified.
  When nothing was expected (0 or less in stock) there is no percentage and no alert.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.inventory import BranchStockLevel, BranchStockLimit, InventoryItem
from app.models.stock_ledger import (
    StockBalance,
    StockCount,
    StockMovement,
    StockMovementSource,
    StockMovementType,
)
from app.models.user import User
from app.schemas.stock import (
    ReconItem,
    ReconItemListResponse,
    StockCountListResponse,
    StockCountRead,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_super_admin_and_ibc_admin_user_ids,
)
from app.services.stock_ledger_service import (
    NOTE_MAX,
    SPOKEN_TEXT_MAX,
    clip_text,
    ensure_whole_for_counted_unit,
    QUANTITY_STEP,
    StockLocation,
    _lock_balance,
    record_stock_movement,
)
from app.services.stock_usage_service import (
    ensure_can_read,
    ensure_can_write,
    ensure_quantity_mode,
)

MAX_SUGGESTED = 10
_OUT_TYPES = (StockMovementType.USED.value, StockMovementType.WASTE.value)


def _where(column_branch, location: StockLocation):
    return column_branch.is_(None) if location.branch_id is None else column_branch == location.branch_id


def _fmt(value: Decimal, unit: str) -> str:
    return f"{value.normalize():f} {unit.lower()}"


def list_recon_items(
    db: Session,
    actor_user: User,
    location: StockLocation,
    *,
    count: int = 5,
) -> ReconItemListResponse:
    """The items most worth counting now, best first (3–5 by default)."""
    ensure_quantity_mode(db)
    ensure_can_write(db, actor_user, location)
    count = max(1, min(count, MAX_SUGGESTED))
    now = datetime.now(UTC)
    due_after = timedelta(days=settings.RECON_COUNT_DUE_DAYS)

    balances = {
        balance.item_id: balance
        for balance in db.scalars(
            select(StockBalance).where(
                StockBalance.location_type == location.location_type.value,
                _where(StockBalance.branch_id, location),
            )
        )
    }
    min_stock: dict[UUID, Decimal] = {}
    if location.branch_id is not None:
        for limit in db.scalars(
            select(BranchStockLimit).where(
                BranchStockLimit.branch_id == location.branch_id,
                BranchStockLimit.is_active.is_(True),
            )
        ):
            if limit.min_stock is not None:
                min_stock[limit.item_id] = Decimal(limit.min_stock)

    # How much went out (used + waste) per item since its last count (or the last 30 days).
    oldest = now - timedelta(days=30)
    undone = (
        select(StockMovement.reverses_movement_id)
        .where(StockMovement.movement_type == StockMovementType.UNDO.value)
        .where(StockMovement.reverses_movement_id.is_not(None))
    )
    out_rows = db.execute(
        select(StockMovement.item_id, StockMovement.quantity, StockMovement.created_at).where(
            StockMovement.location_type == location.location_type.value,
            _where(StockMovement.branch_id, location),
            StockMovement.movement_type.in_(_OUT_TYPES),
            StockMovement.created_at >= oldest,
            StockMovement.id.not_in(undone),  # an undone entry was never really used
        )
    ).all()

    scored: list[tuple[float, str, ReconItem]] = []
    for item in db.scalars(select(InventoryItem).where(InventoryItem.is_active.is_(True))):
        balance = balances.get(item.id)
        expected = balance.quantity if balance else Decimal("0")
        last = balance.last_counted_at if balance else None
        since = last or oldest
        used = sum((-q for item_id, q, at in out_rows if item_id == item.id and at >= since), Decimal("0"))

        reasons: list[str] = []
        if last is None:
            days_score = 1.0
            reasons.append("never counted")
        else:
            days = (now - last).days
            days_score = min(days, 30) / 30
            if now - last >= due_after:
                reasons.append(f"not counted for {days} days")
        used_score = float(min(used / max(expected, item.pack_size or Decimal("1")), Decimal("1")))
        if used > 0:
            reasons.append(f"{_fmt(used, item.unit)} used since the last count")
        near_min = item.id in min_stock and expected <= min_stock[item.id] * Decimal("1.2")
        if near_min:
            reasons.append("near its minimum stock")
        score = 3 * days_score + 2 * used_score + (1 if near_min else 0)

        scored.append(
            (
                score,
                item.item_name.lower(),
                ReconItem(
                    item_id=item.id,
                    item_name=item.item_name,
                    pack_description=item.pack_description,
                    pack_size=item.pack_size,
                    unit=item.unit,
                    expected_quantity=expected,
                    last_counted_at=last,
                    count_due=last is None or now - last >= due_after,
                    used_since_count=used,
                    reasons=reasons or ["recently counted"],
                ),
            )
        )
    scored.sort(key=lambda row: (-row[0], row[1]))
    return ReconItemListResponse(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        alert_percent=settings.RECON_ALERT_PERCENT,
        count_due_total=sum(1 for row in scored if row[2].count_due),
        items=[row[2] for row in scored[:count]],
    )


def submit_count(
    db: Session,
    actor_user: User,
    location: StockLocation,
    item_id: UUID,
    *,
    counted_quantity: Decimal | float | None = None,
    counted_packs: int | None = None,
    note: str | None = None,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
) -> StockCount:
    """Record what is really on the shelf and correct the ledger. Commits."""
    ensure_quantity_mode(db)
    ensure_can_write(db, actor_user, location)
    item = db.get(InventoryItem, item_id)
    if item is None or not item.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory item not found or inactive.")
    if (counted_quantity is None) == (counted_packs is None):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Give either the amount or the packs counted.")
    counted = (
        Decimal(counted_packs) * item.pack_size if counted_packs is not None else Decimal(str(counted_quantity))
    ).quantize(QUANTITY_STEP)
    if counted < 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A count cannot be negative.")
    ensure_whole_for_counted_unit(item.unit, counted)

    balance = _lock_balance(db, location, item.id)  # locked: no movement can slip in between
    expected = balance.quantity
    difference = (counted - expected).quantize(QUANTITY_STEP)
    percent = (
        (abs(difference) / expected * 100).quantize(Decimal("0.01")) if expected > 0 else None
    )
    alerted = percent is not None and percent >= settings.RECON_ALERT_PERCENT

    movement = None
    if difference != 0:
        movement = record_stock_movement(
            db,
            location=location,
            item_id=item.id,
            quantity=difference,
            movement_type=StockMovementType.RECON_ADJUST,
            actor_user=actor_user,
            source=source,
            device_name=device_name,
            spoken_text=spoken_text,
            note=note or f"Counted {_fmt(counted, item.unit)}, expected {_fmt(expected, item.unit)}",
        )
    now = datetime.now(UTC)
    balance = _lock_balance(db, location, item.id)
    balance.last_counted_at = now
    balance.last_counted_by_id = actor_user.id
    if location.branch_id is not None:
        # Live Inventory's "Last Updated" column reads the branch stock level: in quantity mode a
        # count is what updates it (there are no barcode scans).
        level = db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == location.branch_id,
                BranchStockLevel.item_id == item.id,
            )
        )
        if level is not None:
            level.last_scanned_at = now
            level.last_scanned_by_id = actor_user.id

    count = StockCount(
        location_type=location.location_type.value,
        branch_id=location.branch_id,
        item_id=item.id,
        expected_quantity=expected,
        counted_quantity=counted,
        difference=difference,
        difference_percent=percent,
        alerted=alerted,
        movement_id=movement.id if movement else None,
        source=StockMovementSource(source).value,
        actor_user_id=actor_user.id,
        device_name=device_name,
        spoken_text=clip_text(spoken_text, SPOKEN_TEXT_MAX),
        note=clip_text(note, NOTE_MAX),
    )
    db.add(count)
    db.flush()
    if alerted:
        _notify(db, actor_user, location, item, count)
    db.commit()
    db.refresh(count)
    return count


def _notify(db: Session, actor_user: User, location: StockLocation, item: InventoryItem, count: StockCount) -> None:
    if location.branch_id is not None:
        recipients = get_assigned_branch_manager_user_ids(db, location.branch_id)
        target_url = "/branch-manager/stock-log"
    else:
        recipients = get_super_admin_and_ibc_admin_user_ids(db)
        target_url = "/super-admin/stock-log"
    recipients = [user_id for user_id in recipients if user_id != actor_user.id]
    if not recipients:
        return
    more_or_less = "more" if count.difference > 0 else "less"
    via = {"ALEXA": "Alexa", "CLAUDE": "Claude", "APP": "the app"}.get(count.source, count.source.lower())
    if count.device_name:
        via += f" ({count.device_name})"
    create_notification_with_recipients(
        db,
        {
            "branch_id": location.branch_id,
            "type": "RECON_DIFFERENCE",
            "title": f"Recon: {item.item_name} {count.difference_percent.normalize():f}% {more_or_less} than expected",
            "message": (
                f"Counted {_fmt(count.counted_quantity, item.unit)}, the system expected "
                f"{_fmt(count.expected_quantity, item.unit)} ({_fmt(abs(count.difference), item.unit)} {more_or_less}). "
                f"Stock is corrected. Counted by {actor_user.full_name} via {via}."
            ),
            "severity": "WARNING",
            "target_url": target_url,
            "dedupe_key": f"RECON_DIFFERENCE:{count.id}",
            "metadata": {
                "stock_count_id": str(count.id),
                "item_id": str(item.id),
                "counted_by_id": str(actor_user.id),
                "source": count.source,
                "device_name": count.device_name,
            },
        },
        recipients,
    )


def read_count(count: StockCount) -> StockCountRead:
    return StockCountRead(
        id=count.id,
        location_type=count.location_type,
        branch_id=count.branch_id,
        item_id=count.item_id,
        item_name=count.item.item_name,
        unit=count.item.unit,
        expected_quantity=count.expected_quantity,
        counted_quantity=count.counted_quantity,
        difference=count.difference,
        difference_percent=count.difference_percent,
        alerted=count.alerted,
        source=count.source,
        counted_by_name=count.actor.full_name if count.actor else None,
        device_name=count.device_name,
        note=count.note,
        created_at=count.created_at,
    )


def list_counts(
    db: Session,
    actor_user: User,
    location: StockLocation,
    *,
    only_differences: bool = False,
    limit: int = 50,
) -> StockCountListResponse:
    """Recon differences report: recent counts, newest first."""
    ensure_can_read(db, actor_user, location)
    query = (
        select(StockCount)
        .where(
            StockCount.location_type == location.location_type.value,
            _where(StockCount.branch_id, location),
        )
        .options(selectinload(StockCount.item), selectinload(StockCount.actor))
        .order_by(StockCount.created_at.desc())
        .limit(max(1, min(limit, 200)))
    )
    if only_differences:
        query = query.where(StockCount.difference != 0)
    return StockCountListResponse(
        alert_percent=settings.RECON_ALERT_PERCENT,
        items=[read_count(count) for count in db.scalars(query)],
    )

