"""Quantity stock mode, step 3: confirming vendor deliveries.

The invoice flow is unchanged: upload the photo, OCR, match and validate. In quantity mode a
validated invoice is then a delivery "awaiting confirmation" at its location (the warehouse, or
the branch for a branch-direct PO). Someone there confirms it in the app or by voice, saying what
actually arrived. Confirming makes one VENDOR_RECEIPT movement per line, records a receiving
session (no batches, units or labels), moves the PO to RECEIVED / PARTIALLY_RECEIVED, and tells
the location's manager. See docs/QUANTITY_STOCK_MODE_DESIGN.md, section 5.1.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import ROUND_FLOOR, Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.branch import Branch
from app.models.inventory import (
    InventoryItem,
    WarehouseVendorInvoice,
    WarehouseVendorPurchaseOrder,
    WarehouseVendorReceivingLine,
    WarehouseVendorReceivingSession,
)
from app.models.stock_ledger import StockMovementSource, StockMovementType
from app.models.user import User
from app.schemas.app_settings import StockMode
from app.schemas.inventory import (
    VendorReceivingSessionStatus,
    WarehouseVendorInvoiceStatus,
    WarehouseVendorPOStatus,
)
from app.schemas.stock import (
    ConfirmDeliveryRequest,
    ConfirmedDeliveryLine,
    ConfirmedDeliveryRead,
    PendingDelivery,
    PendingDeliveryLine,
    PendingDeliveryListResponse,
)
from app.services import inventory_service
from app.services.app_settings_service import get_stock_mode
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_super_admin_and_ibc_admin_user_ids,
)
from app.services.stock_ledger_service import QUANTITY_STEP, StockLocation, record_stock_movement
from app.services.stock_usage_service import (
    ADMIN_ROLES,
    BRANCH_WRITE_ROLES,
    assigned_branch_ids,
    ensure_can_write,
    ensure_quantity_mode,
)


CONFIRMED_STATUS = VendorReceivingSessionStatus.QUANTITY_CONFIRMED.value
SHORT_DELIVERED = "SHORT_DELIVERED"
READY_INVOICE_STATUSES = {WarehouseVendorInvoiceStatus.MATCHED.value, WarehouseVendorInvoiceStatus.VALIDATED.value}
OPEN_PO_STATUSES = {WarehouseVendorPOStatus.SENT.value, WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value}


@dataclass
class _ExpectedLine:
    po_item: object
    item: InventoryItem
    packs: Decimal
    amount: Decimal


def _location(po: WarehouseVendorPurchaseOrder) -> StockLocation:
    return StockLocation.branch(po.branch_id) if po.branch_id else StockLocation.warehouse()


def _expected(db: Session, actor_user: User, po: WarehouseVendorPurchaseOrder, invoice: WarehouseVendorInvoice):
    """Expected lines from the validated invoice (packs × pack size), one per PO item."""
    packs_by_po_item: dict[UUID, Decimal] = {}
    for line in invoice.lines:
        effective = inventory_service._invoice_effective_item(line)
        if effective is None:
            continue
        packs = Decimal(effective["quantity"])
        if packs > 0:
            po_item_id = UUID(effective["po_item_id"])
            packs_by_po_item[po_item_id] = packs_by_po_item.get(po_item_id, Decimal(0)) + packs
    po_items = {item.id: item for item in po.items}
    lines: list[_ExpectedLine] = []
    unlinked: list[str] = []
    for po_item_id, packs in packs_by_po_item.items():
        po_item = po_items.get(po_item_id)
        if po_item is None:
            continue
        item, _path = inventory_service._resolve_vendor_po_receiving_inventory_item(db, actor_user, po_item)
        if item is None:
            unlinked.append(po_item.display_name_snapshot or po_item.product_name_snapshot)
            continue
        amount = (packs * item.pack_size).quantize(QUANTITY_STEP)
        lines.append(_ExpectedLine(po_item, item, packs, amount))
    lines.sort(key=lambda line: line.item.item_name.lower())
    return lines, unlinked


def _is_awaiting(invoice: WarehouseVendorInvoice, po: WarehouseVendorPurchaseOrder) -> bool:
    return (
        invoice.status in READY_INVOICE_STATUSES
        and not inventory_service._invoice_has_unresolved_mismatches(invoice)
        and po.status in OPEN_PO_STATUSES
        and not any(session.invoice_id == invoice.id for session in po.receiving_sessions)
    )


def _can_confirm_at(user: User, assigned: set[UUID], location: StockLocation) -> bool:
    if user.role in ADMIN_ROLES:
        return True
    return location.branch_id is not None and user.role in BRANCH_WRITE_ROLES and location.branch_id in assigned


def _branch_names(db: Session, branch_ids: set[UUID]) -> dict[UUID, str]:
    if not branch_ids:
        return {}
    return dict(db.execute(select(Branch.id, Branch.name).where(Branch.id.in_(branch_ids))).all())


def list_pending_deliveries(
    db: Session, actor_user: User, location: StockLocation | None = None
) -> PendingDeliveryListResponse:
    """Validated deliveries waiting to be confirmed at the places this user can confirm for."""
    mode = get_stock_mode(db)
    if mode != StockMode.QUANTITY:
        return PendingDeliveryListResponse(stock_mode=mode.value, items=[])
    if location is not None:
        location.validate()
    assigned = assigned_branch_ids(db, actor_user)
    pos = db.scalars(
        select(WarehouseVendorPurchaseOrder)
        .where(WarehouseVendorPurchaseOrder.status.in_(OPEN_PO_STATUSES))
        .options(
            selectinload(WarehouseVendorPurchaseOrder.vendor),
            selectinload(WarehouseVendorPurchaseOrder.items),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions),
            selectinload(WarehouseVendorPurchaseOrder.invoices).selectinload(WarehouseVendorInvoice.lines),
        )
    ).all()
    found: list[tuple[WarehouseVendorPurchaseOrder, WarehouseVendorInvoice, StockLocation]] = []
    for po in pos:
        where = _location(po)
        if location is not None and where != location:
            continue
        if not _can_confirm_at(actor_user, assigned, where):
            continue
        found.extend((po, invoice, where) for invoice in po.invoices if _is_awaiting(invoice, po))
    names = _branch_names(db, {where.branch_id for _, _, where in found if where.branch_id})
    items: list[PendingDelivery] = []
    for po, invoice, where in found:
        lines, unlinked = _expected(db, actor_user, po, invoice)
        items.append(
            PendingDelivery(
                invoice_id=invoice.id,
                purchase_order_id=po.id,
                po_number=po.po_number,
                vendor_name=po.vendor.vendor_name if po.vendor else (invoice.supplier_name or "Vendor"),
                invoice_number=invoice.invoice_number,
                invoice_date=invoice.invoice_date,
                location_type=where.location_type,
                branch_id=where.branch_id,
                branch_name=names.get(where.branch_id) if where.branch_id else None,
                validated_at=invoice.validated_at,
                lines=[
                    PendingDeliveryLine(
                        purchase_order_item_id=line.po_item.id,
                        item_id=line.item.id,
                        item_name=line.item.item_name,
                        unit=line.item.unit,
                        pack_size=line.item.pack_size,
                        expected_packs=line.packs,
                        expected_amount=line.amount,
                    )
                    for line in lines
                ],
                unlinked_products=unlinked,
            )
        )
    oldest = datetime.min.replace(tzinfo=UTC)
    items.sort(key=lambda d: d.validated_at or oldest)
    return PendingDeliveryListResponse(stock_mode=mode.value, items=items)


def confirm_delivery(
    db: Session,
    actor_user: User,
    invoice_id: UUID,
    payload: ConfirmDeliveryRequest,
    *,
    source: StockMovementSource = StockMovementSource.APP,
    device_name: str | None = None,
    spoken_text: str | None = None,
) -> ConfirmedDeliveryRead:
    """Add what arrived to stock. Lines not mentioned in `payload` arrived as expected. Commits."""
    ensure_quantity_mode(db)
    # Lock the invoice so a delivery cannot be confirmed twice at the same moment.
    invoice = db.scalar(
        select(WarehouseVendorInvoice).where(WarehouseVendorInvoice.id == invoice_id).with_for_update()
    )
    if invoice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    po = inventory_service._get_warehouse_vendor_purchase_order_or_404(db, invoice.purchase_order_id)
    where = _location(po)
    ensure_can_write(db, actor_user, where)
    if any(session.invoice_id == invoice.id for session in po.receiving_sessions):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This delivery was already received.")
    if not _is_awaiting(invoice, po):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery is not ready: finish validating the invoice first.",
        )
    expected, unlinked = _expected(db, actor_user, po, invoice)
    if unlinked:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Link these products to an inventory item first: {', '.join(unlinked)}.",
        )
    if not expected:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="This invoice has no lines to receive.")
    overrides = {line.purchase_order_item_id: line for line in payload.lines}
    unknown = set(overrides) - {line.po_item.id for line in expected}
    if unknown:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A line does not belong to this delivery.")

    now = datetime.now(UTC)
    session = WarehouseVendorReceivingSession(
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        invoice_id=invoice.id,
        received_by_id=actor_user.id,
        status=CONFIRMED_STATUS,
        received_at=now,
        notes=payload.notes.strip() if payload.notes else None,
        confirmed_via=source.value,
        device_name=device_name,
        spoken_text=spoken_text,
    )
    db.add(session)
    db.flush()

    result_lines: list[ConfirmedDeliveryLine] = []
    any_short = False
    for line in expected:
        override = overrides.get(line.po_item.id)
        received = line.amount
        if override is not None and override.received_quantity is not None:
            received = Decimal(override.received_quantity).quantize(QUANTITY_STEP)
        expiry: date | None = override.expiry_date if override else None
        short = max(line.amount - received, Decimal(0))
        any_short = any_short or short > 0
        pack_size = line.item.pack_size if line.item.pack_size > 0 else Decimal(1)
        packs_received = int((received / pack_size).to_integral_value(rounding=ROUND_FLOOR))
        packs_short = max(int(line.packs) - packs_received, 0) if short > 0 else 0
        db.add(
            WarehouseVendorReceivingLine(
                receiving_session_id=session.id,
                purchase_order_item_id=line.po_item.id,
                warehouse_product_id=line.po_item.warehouse_product_id,
                quantity_received=packs_received,
                rejected_quantity=packs_short,
                rejection_reason=SHORT_DELIVERED if short > 0 else None,
                rejection_note=(override.note.strip() if override and override.note else None),
                expiry_date=expiry,
                expected_amount=line.amount,
                received_amount=received,
            )
        )
        if received > 0:
            record_stock_movement(
                db,
                location=where,
                item_id=line.item.id,
                quantity=received,
                movement_type=StockMovementType.VENDOR_RECEIPT,
                actor_user=actor_user,
                source=source,
                device_name=device_name,
                spoken_text=spoken_text,
                note=f"{po.po_number}" + (f" · {short.normalize():f} {line.item.unit} short" if short > 0 else ""),
                expiry_date=expiry,
                vendor_po_id=po.id,
                invoice_id=invoice.id,
            )
        line.po_item.received_quantity += packs_received
        result_lines.append(
            ConfirmedDeliveryLine(
                item_id=line.item.id,
                item_name=line.item.item_name,
                unit=line.item.unit,
                expected_amount=line.amount,
                received_amount=received,
                short_amount=short,
                expiry_date=expiry,
            )
        )

    fully_received = all(item.received_quantity >= item.quantity for item in po.items)
    if fully_received and not any_short:
        po.status = WarehouseVendorPOStatus.RECEIVED.value
        po.closed_at = now
    else:
        po.status = WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value
        po.closed_at = None

    vendor_name = po.vendor.vendor_name if po.vendor else (invoice.supplier_name or "Vendor")
    _notify(db, actor_user, po, where, session, vendor_name, result_lines, any_short, source, device_name)
    db.commit()

    return ConfirmedDeliveryRead(
        receiving_session_id=session.id,
        invoice_id=invoice.id,
        purchase_order_id=po.id,
        po_number=po.po_number,
        vendor_name=vendor_name,
        purchase_order_status=po.status,
        location_type=where.location_type,
        branch_id=where.branch_id,
        confirmed_by_name=actor_user.full_name,
        confirmed_via=source.value,
        confirmed_at=now,
        lines=result_lines,
    )


def _amount(value: Decimal, unit: str) -> str:
    return f"{value.normalize():f} {unit.lower()}"


def _notify(db, actor_user, po, where, session, vendor_name, lines, any_short, source, device_name) -> None:
    """Tell the location's manager about every confirmed delivery (decision 4)."""
    if where.branch_id:
        recipients = get_assigned_branch_manager_user_ids(db, where.branch_id)
        target_url = "/branch-manager/stock-log"
    else:
        recipients = get_super_admin_and_ibc_admin_user_ids(db)
        target_url = "/super-admin/stock-log"
    recipients = [user_id for user_id in recipients if user_id != actor_user.id]
    if not recipients:
        return
    parts = []
    for line in lines:
        if line.short_amount > 0:
            parts.append(
                f"{line.item_name} {_amount(line.received_amount, line.unit)} of "
                f"{_amount(line.expected_amount, line.unit)} ({_amount(line.short_amount, line.unit)} short)"
            )
        else:
            parts.append(f"{line.item_name} {_amount(line.received_amount, line.unit)}")
    via = {"ALEXA": "Alexa", "CLAUDE": "Claude", "APP": "the app"}.get(source.value, source.value.lower())
    if device_name:
        via += f" ({device_name})"
    create_notification_with_recipients(
        db,
        {
            "branch_id": where.branch_id,
            "type": "DELIVERY_CONFIRMED",
            "title": f"{vendor_name} delivery {'short' if any_short else 'received'} · {po.po_number}",
            "message": f"{'; '.join(parts)}. Confirmed by {actor_user.full_name} via {via}.",
            "severity": "WARNING" if any_short else "INFO",
            "target_url": target_url,
            "dedupe_key": f"DELIVERY_CONFIRMED:{session.id}",
            "metadata": {
                "receiving_session_id": str(session.id),
                "purchase_order_id": str(po.id),
                "confirmed_by_id": str(actor_user.id),
                "source": source.value,
                "device_name": device_name,
                "short": any_short,
            },
        },
        recipients,
    )
