"""Quantity stock mode, step 4: warehouse -> branch orders in amounts.

The branch's cart and order are unchanged. In quantity mode the warehouse packs by amount
(no unit scans), dispatch moves the packed amounts out of the warehouse (TRANSFER_OUT), and the
branch confirms what arrived (TRANSFER_IN), by voice or in the app. A shortfall opens a
discrepancy case with item-by-item amounts; head office settles it as found at the branch,
back at the warehouse, or lost in transit. See docs/QUANTITY_STOCK_MODE_DESIGN.md, section 5.2.
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import ROUND_FLOOR, Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.inventory import (
    InventoryDispatch,
    InventoryOrder,
    InventoryOrderItem,
    InventoryReceivingDiscrepancyCase,
    InventoryReceivingSession,
)
from app.models.stock_ledger import StockMovementSource, StockMovementType
from app.models.user import User
from app.schemas.app_settings import StockMode
from app.schemas.inventory import (
    InventoryDispatchStatus,
    InventoryOrderStatus,
    InventoryReceivingDiscrepancyStatus,
    InventoryReceivingSessionStatus,
)
from app.schemas.stock import (
    DispatchOrderRequest,
    OrderReceiptRead,
    PackOrderRequest,
    ReceiveOrderRequest,
    ResolveShortageRequest,
    ShortageLine,
    ShortageResolution,
    TransferOrder,
    TransferOrderLine,
    TransferOrderListResponse,
    TransferShortage,
    TransferShortageListResponse,
)
from app.services import inventory_service
from app.services.app_settings_service import get_stock_mode
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_super_admin_and_ibc_admin_user_ids,
)
from app.services.stock_ledger_service import (
    QUANTITY_STEP,
    StockLocation,
    get_stock_balance,
    record_stock_movement,
)
from app.services.stock_usage_service import (
    ADMIN_ROLES,
    BRANCH_WRITE_ROLES,
    assigned_branch_ids,
    ensure_can_write,
    ensure_quantity_mode,
)


TO_PACK = {InventoryOrderStatus.SUBMITTED.value, InventoryOrderStatus.PACKING.value}
TO_DISPATCH = {InventoryOrderStatus.PACKED.value, InventoryOrderStatus.PARTIALLY_PACKED.value}
OPEN_CASE = {
    InventoryReceivingDiscrepancyStatus.OPEN.value,
    InventoryReceivingDiscrepancyStatus.UNDER_REVIEW.value,
}
ZERO = Decimal(0)


def _q(value) -> Decimal:
    return Decimal(str(value)).quantize(QUANTITY_STEP)


def _ensure_admin(user: User, what: str) -> None:
    if user.role not in ADMIN_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Only head office admins can {what}.")


def _packs(amount: Decimal, pack_size: Decimal) -> int:
    size = pack_size if pack_size and pack_size > 0 else Decimal(1)
    return int((amount / size).to_integral_value(rounding=ROUND_FLOOR))


def _order_query():
    return select(InventoryOrder).options(
        joinedload(InventoryOrder.branch),
        selectinload(InventoryOrder.items).joinedload(InventoryOrderItem.item),
    )


def _get_order(db: Session, order_id: UUID, *, lock: bool = False) -> InventoryOrder:
    if lock:
        # Lock the order row so two people cannot pack, dispatch or receive it at once.
        db.execute(select(InventoryOrder.id).where(InventoryOrder.id == order_id).with_for_update())
    order = db.scalar(_order_query().where(InventoryOrder.id == order_id))
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    return order


def _read(db: Session, order: InventoryOrder, *, with_warehouse_stock: bool = False) -> TransferOrder:
    lines = []
    for oi in sorted(order.items, key=lambda x: (x.item_name_snapshot or "").lower()):
        item = oi.item
        lines.append(
            TransferOrderLine(
                order_item_id=oi.id,
                item_id=oi.item_id,
                item_name=item.item_name if item else oi.item_name_snapshot,
                unit=item.unit if item else oi.unit,
                pack_size=item.pack_size if item else oi.pack_size,
                requested_quantity=_q(oi.requested_quantity),
                packed_quantity=_q(oi.packed_quantity or 0),
                received_quantity=oi.received_quantity,
                warehouse_stock=(
                    get_stock_balance(db, StockLocation.warehouse(), oi.item_id) if with_warehouse_stock else None
                ),
            )
        )
    return TransferOrder(
        order_id=order.id,
        order_number=order.order_number,
        branch_id=order.branch_id,
        branch_name=order.branch.name if order.branch else None,
        status=order.status,
        submitted_at=order.submitted_at,
        packed_at=order.packed_at,
        dispatched_at=order.dispatched_at,
        packing_shortage_reason=order.packing_shortage_reason,
        delivery_person_name=order.delivery_person_name,
        lines=lines,
    )


def _empty_unless_quantity(db: Session) -> TransferOrderListResponse | None:
    mode = get_stock_mode(db)
    return None if mode == StockMode.QUANTITY else TransferOrderListResponse(stock_mode=mode.value, items=[])


# --- warehouse: pack and dispatch -------------------------------------------------------


def list_warehouse_orders(db: Session, actor_user: User) -> TransferOrderListResponse:
    """Orders the warehouse still has to pack or dispatch, oldest first."""
    _ensure_admin(actor_user, "see warehouse orders")
    empty = _empty_unless_quantity(db)
    if empty is not None:
        return empty
    orders = db.scalars(
        _order_query()
        .where(InventoryOrder.status.in_(TO_PACK | TO_DISPATCH))
        .order_by(InventoryOrder.submitted_at)
    ).all()
    return TransferOrderListResponse(
        stock_mode=StockMode.QUANTITY.value,
        items=[_read(db, order, with_warehouse_stock=True) for order in orders],
    )


def pack_order(
    db: Session, actor_user: User, order_id: UUID, payload: PackOrderRequest
) -> TransferOrder:
    """Record the amounts packed. Lines left out are packed as requested. Commits."""
    ensure_quantity_mode(db)
    _ensure_admin(actor_user, "pack orders")
    order = _get_order(db, order_id, lock=True)
    if order.status not in TO_PACK:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"This order is {order.status.lower()}, not waiting to be packed.")
    by_id = {oi.id: oi for oi in order.items}
    changes = {line.order_item_id: _q(line.packed_quantity) for line in payload.lines}
    if set(changes) - set(by_id):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A line does not belong to this order.")
    packed = {oi.id: changes.get(oi.id, _q(oi.requested_quantity)) for oi in order.items}
    if all(amount == 0 for amount in packed.values()):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Nothing is packed. Cancel the order instead.")
    short = any(packed[oi.id] < _q(oi.requested_quantity) for oi in order.items)
    reason = (payload.shortage_reason or "").strip() or None
    if short and not reason:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Say why less was packed (shortage reason).")

    now = datetime.now(UTC)
    for oi in order.items:
        amount = packed[oi.id]
        pack_size = oi.item.pack_size if oi.item else oi.pack_size
        missing = max(_q(oi.requested_quantity) - amount, ZERO)
        oi.packed_quantity = amount
        oi.packed_units = _packs(amount, pack_size)
        oi.shortage_quantity = missing
        oi.shortage_units = max(oi.requested_units - oi.packed_units, 0) if missing > 0 else 0
        oi.packing_status = oi.status = (
            InventoryOrderStatus.SHORTAGE.value if missing > 0 else InventoryOrderStatus.PACKED.value
        )
    order.status = InventoryOrderStatus.PARTIALLY_PACKED.value if short else InventoryOrderStatus.PACKED.value
    order.packed_at = now
    order.packed_by_id = actor_user.id
    order.packing_shortage_reason = reason if short else None
    db.commit()
    return _read(db, _get_order(db, order.id), with_warehouse_stock=True)


def dispatch_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
    payload: DispatchOrderRequest,
    *,
    source: StockMovementSource = StockMovementSource.APP,
) -> TransferOrder:
    """Send a packed order: TRANSFER_OUT from the warehouse, order IN_TRANSIT. Commits."""
    ensure_quantity_mode(db)
    _ensure_admin(actor_user, "dispatch orders")
    order = _get_order(db, order_id, lock=True)
    if order.status not in TO_DISPATCH:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only packed orders can be dispatched.")
    now = datetime.now(UTC)
    person = (payload.delivery_person_name or "").strip() or None
    note = (payload.dispatch_note or "").strip() or None
    master = order.master_barcode or f"QTY-{order.order_number}"
    dispatch = InventoryDispatch(
        order_id=order.id,
        branch_id=order.branch_id,
        master_barcode=master,
        status=InventoryDispatchStatus.IN_TRANSIT.value,
        dispatched_by_id=actor_user.id,
        dispatched_at=now,
        delivery_person_name=person,
        expected_delivery_at=payload.expected_delivery_at,
        dispatch_note=note,
    )
    db.add(dispatch)
    db.flush()
    for oi in order.items:
        if oi.packed_quantity and oi.packed_quantity > 0:
            record_stock_movement(
                db,
                location=StockLocation.warehouse(),
                item_id=oi.item_id,
                quantity=-_q(oi.packed_quantity),
                movement_type=StockMovementType.TRANSFER_OUT,
                actor_user=actor_user,
                source=source,
                note=f"{order.order_number} → {order.branch.name if order.branch else 'branch'}",
                inventory_order_id=order.id,
            )
    order.master_barcode = master
    order.status = InventoryOrderStatus.IN_TRANSIT.value
    order.dispatched_at = now
    order.dispatched_by_id = actor_user.id
    order.dispatch_id = dispatch.id
    order.delivery_person_name = person
    order.expected_delivery_at = payload.expected_delivery_at
    order.dispatch_note = note
    for oi in order.items:
        oi.status = InventoryOrderStatus.IN_TRANSIT.value
    inventory_service._notify_inventory_order_dispatched(db, order, dispatch)
    db.commit()
    return _read(db, _get_order(db, order.id))


# --- branch: confirm what arrived -------------------------------------------------------


def _can_receive_at(user: User, assigned: set[UUID], branch_id: UUID) -> bool:
    return user.role in ADMIN_ROLES or (user.role in BRANCH_WRITE_ROLES and branch_id in assigned)


def list_incoming_orders(
    db: Session, actor_user: User, location: StockLocation | None = None
) -> TransferOrderListResponse:
    """Head office orders on the way to the branches this user can receive for."""
    empty = _empty_unless_quantity(db)
    if empty is not None:
        return empty
    query = _order_query().where(InventoryOrder.status == InventoryOrderStatus.IN_TRANSIT.value)
    if location is not None:
        location.validate()
        if location.branch_id is None:
            return TransferOrderListResponse(stock_mode=StockMode.QUANTITY.value, items=[])
        query = query.where(InventoryOrder.branch_id == location.branch_id)
    assigned = assigned_branch_ids(db, actor_user)
    orders = [
        order
        for order in db.scalars(query.order_by(InventoryOrder.dispatched_at)).all()
        if _can_receive_at(actor_user, assigned, order.branch_id)
    ]
    return TransferOrderListResponse(stock_mode=StockMode.QUANTITY.value, items=[_read(db, o) for o in orders])


def receive_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
    payload: ReceiveOrderRequest,
    *,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
) -> OrderReceiptRead:
    """Add what arrived at the branch (TRANSFER_IN). A shortfall opens a case. Commits."""
    ensure_quantity_mode(db)
    order = _get_order(db, order_id, lock=True)
    branch = StockLocation.branch(order.branch_id)
    ensure_can_write(db, actor_user, branch)
    if order.status != InventoryOrderStatus.IN_TRANSIT.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This order is not on its way (already received?).")
    dispatch = db.get(InventoryDispatch, order.dispatch_id) if order.dispatch_id else None
    if dispatch is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This order has no dispatch record.")
    by_id = {oi.id: oi for oi in order.items}
    changes = {line.order_item_id: _q(line.received_quantity) for line in payload.lines}
    if set(changes) - set(by_id):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A line does not belong to this order.")

    now = datetime.now(UTC)
    session = InventoryReceivingSession(
        order_id=order.id,
        dispatch_id=dispatch.id,
        branch_id=order.branch_id,
        master_barcode=dispatch.master_barcode,
        status=InventoryReceivingSessionStatus.COMPLETED.value,
        started_by_id=actor_user.id,
        started_at=now,
        completed_by_id=actor_user.id,
        completed_at=now,
        confirmed_via=source.value,
        device_name=device_name,
        spoken_text=spoken_text,
    )
    db.add(session)
    db.flush()

    shortage_lines: list[ShortageLine] = []
    expected_packs = received_packs = 0
    for oi in order.items:
        sent = _q(oi.packed_quantity or 0)
        got = changes.get(oi.id, sent)
        oi.received_quantity = got
        pack_size = oi.item.pack_size if oi.item else oi.pack_size
        expected_packs += oi.packed_units or 0
        received_packs += min(_packs(got, pack_size), oi.packed_units or 0)
        if got > 0:
            record_stock_movement(
                db,
                location=branch,
                item_id=oi.item_id,
                quantity=got,
                movement_type=StockMovementType.TRANSFER_IN,
                actor_user=actor_user,
                source=source,
                device_name=device_name,
                spoken_text=spoken_text,
                note=order.order_number,
                inventory_order_id=order.id,
            )
        if got < sent:
            item = oi.item
            shortage_lines.append(
                ShortageLine(
                    item_id=oi.item_id,
                    item_name=item.item_name if item else oi.item_name_snapshot,
                    unit=item.unit if item else oi.unit,
                    expected=sent,
                    received=got,
                    missing=sent - got,
                )
            )

    case = None
    if shortage_lines:
        case = InventoryReceivingDiscrepancyCase(
            case_number=inventory_service.generate_receiving_discrepancy_case_number(db, now.year),
            order_id=order.id,
            dispatch_id=dispatch.id,
            receiving_session_id=session.id,
            branch_id=order.branch_id,
            status=InventoryReceivingDiscrepancyStatus.OPEN.value,
            reason=(payload.notes or "").strip() or "Less arrived than was sent.",
            expected_units=expected_packs,
            received_units=received_packs,
            missing_units=max(expected_packs - received_packs, 0),
            created_by_id=actor_user.id,
            quantity_lines=[line.model_dump(mode="json") for line in shortage_lines],
        )
        db.add(case)
        db.flush()
        order.discrepancy_case_id = case.id
        order.receiving_missing_reason = case.reason
        session.is_discrepancy_close = True
        session.missing_reason = case.reason
        order.status = dispatch.status = InventoryOrderStatus.RECEIVED_WITH_DISCREPANCY.value
    else:
        order.status = InventoryOrderStatus.RECEIVED.value
        dispatch.status = InventoryDispatchStatus.RECEIVED.value
    order.received_at = dispatch.received_at = now
    order.received_by_id = dispatch.received_by_id = actor_user.id
    for oi in order.items:
        oi.status = order.status
    _notify_receipt(db, actor_user, order, case, shortage_lines, source, device_name)
    db.commit()
    return OrderReceiptRead(
        order=_read(db, _get_order(db, order.id)),
        shortage=_shortage_read(case, order) if case else None,
    )


# --- head office: settle shortages ------------------------------------------------------


def _shortage_read(case: InventoryReceivingDiscrepancyCase, order: InventoryOrder | None = None) -> TransferShortage:
    order = order or case.order
    return TransferShortage(
        case_id=case.id,
        case_number=case.case_number,
        order_id=case.order_id,
        order_number=order.order_number if order else "",
        branch_id=case.branch_id,
        branch_name=order.branch.name if order and order.branch else None,
        status=case.status,
        reason=case.reason,
        created_at=case.created_at or datetime.now(UTC),
        lines=[ShortageLine(**line) for line in case.quantity_lines or []],
        resolution_type=case.resolution_type,
        resolution_note=case.resolution_note,
    )


def list_open_shortages(db: Session, actor_user: User) -> TransferShortageListResponse:
    _ensure_admin(actor_user, "see transfer shortages")
    cases = db.scalars(
        select(InventoryReceivingDiscrepancyCase)
        .where(
            InventoryReceivingDiscrepancyCase.quantity_lines.is_not(None),
            InventoryReceivingDiscrepancyCase.status.in_(OPEN_CASE),
        )
        .options(joinedload(InventoryReceivingDiscrepancyCase.order).joinedload(InventoryOrder.branch))
        .order_by(InventoryReceivingDiscrepancyCase.created_at)
    ).all()
    return TransferShortageListResponse(items=[_shortage_read(case) for case in cases])


def resolve_shortage(
    db: Session, actor_user: User, case_id: UUID, payload: ResolveShortageRequest
) -> TransferShortage:
    """Settle a shortage: found at the branch, back at the warehouse, or lost. Commits."""
    ensure_quantity_mode(db)
    _ensure_admin(actor_user, "settle transfer shortages")
    case = db.scalar(
        select(InventoryReceivingDiscrepancyCase)
        .where(InventoryReceivingDiscrepancyCase.id == case_id)
        .with_for_update()
    )
    if case is None or case.quantity_lines is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shortage not found.")
    if case.status not in OPEN_CASE:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This shortage is already settled.")
    note = (payload.note or "").strip() or None
    if payload.resolution == ShortageResolution.TRANSIT_LOSS and not note:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Add a note when writing stock off as lost.")
    order = db.get(InventoryOrder, case.order_id)
    target = {
        ShortageResolution.FOUND_AT_BRANCH: StockLocation.branch(case.branch_id),
        ShortageResolution.BACK_AT_WAREHOUSE: StockLocation.warehouse(),
    }.get(payload.resolution)
    if target is not None:
        for line in case.quantity_lines:
            missing = _q(line["missing"])
            if missing > 0:
                record_stock_movement(
                    db,
                    location=target,
                    item_id=UUID(line["item_id"]),
                    quantity=missing,
                    movement_type=StockMovementType.TRANSFER_IN,
                    actor_user=actor_user,
                    note=f"{case.case_number}: {payload.resolution.value.replace('_', ' ').lower()}",
                    inventory_order_id=case.order_id,
                )
    case.status = InventoryReceivingDiscrepancyStatus.RESOLVED.value
    case.resolution_type = payload.resolution.value
    case.resolution_note = note
    case.resolved_by_id = actor_user.id
    case.resolved_at = datetime.now(UTC)
    db.commit()
    db.refresh(case)
    return _shortage_read(case, order)


# --- notifications ----------------------------------------------------------------------


def _amount(value: Decimal, unit: str) -> str:
    return f"{Decimal(value).normalize():f} {unit.lower()}"


def _notify_receipt(db, actor_user, order, case, shortage_lines, source, device_name) -> None:
    """Branch manager and head office hear about every receipt (decision 4)."""
    recipients = get_assigned_branch_manager_user_ids(db, order.branch_id) + get_super_admin_and_ibc_admin_user_ids(db)
    recipients = [user_id for user_id in dict.fromkeys(recipients) if user_id != actor_user.id]
    if not recipients:
        return
    branch_name = order.branch.name if order.branch else "Branch"
    via = {"ALEXA": "Alexa", "CLAUDE": "Claude", "APP": "the app"}.get(source.value, source.value.lower())
    if device_name:
        via += f" ({device_name})"
    if shortage_lines:
        detail = "; ".join(
            f"{line.item_name} {_amount(line.received, line.unit)} of {_amount(line.expected, line.unit)}"
            for line in shortage_lines
        )
        message = f"{branch_name} received {order.order_number} short: {detail}. Case {case.case_number}."
    else:
        message = f"{branch_name} received {order.order_number} in full."
    create_notification_with_recipients(
        db,
        {
            "branch_id": order.branch_id,
            "type": "TRANSFER_RECEIVED_SHORT" if shortage_lines else "TRANSFER_RECEIVED",
            "title": f"{order.order_number} {'received short' if shortage_lines else 'received'} · {branch_name}",
            "message": f"{message} Confirmed by {actor_user.full_name} via {via}.",
            "severity": "WARNING" if shortage_lines else "INFO",
            "target_url": "/super-admin/stock-log",
            "dedupe_key": f"TRANSFER_RECEIVED:{order.id}",
            "metadata": {
                "order_id": str(order.id),
                "discrepancy_case_id": str(case.id) if case else None,
                "confirmed_by_id": str(actor_user.id),
                "source": source.value,
                "device_name": device_name,
            },
        },
        recipients,
    )
