"""Close a vendor purchase order whose remaining goods are not coming.

After a short delivery a PO stays PARTIALLY_RECEIVED. Without a way to close it, it stays in
"Active orders" forever and blocks the warehouse ON/OFF switch. Closing it:
- partly received -> CLOSED, nothing received yet (SENT) -> CANCELLED;
- needs a reason, which is added to the PO notes and the audit log;
- is allowed for the branch's manager (branch PO) or an admin (any PO); staff cannot;
- is refused while a delivery for the PO still waits to be confirmed or labelled.
Stock is not touched: only what was confirmed was ever added.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.audit_log import AuditLog
from app.models.inventory import WarehouseVendorPurchaseOrder
from app.models.user import User, UserRole
from app.schemas.inventory import VendorReceivingSessionStatus, WarehouseVendorPOStatus
from app.schemas.stock import ClosedPurchaseOrderRead
from app.services.stock_delivery_service import _is_awaiting
from app.services.stock_usage_service import ADMIN_ROLES, assigned_branch_ids

CLOSABLE_STATUSES = {WarehouseVendorPOStatus.SENT.value, WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value}


def _ensure_can_close(db: Session, user: User, po: WarehouseVendorPurchaseOrder) -> None:
    if user.role in ADMIN_ROLES:
        return
    if (
        po.branch_id is not None
        and user.role == UserRole.BRANCH_MANAGER
        and po.branch_id in assigned_branch_ids(db, user)
    ):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Only the branch manager or an admin can close this purchase order.",
    )


def close_purchase_order(db: Session, actor_user: User, po_id: UUID, reason: str) -> ClosedPurchaseOrderRead:
    reason = reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Say why the order is being closed.")
    po = db.scalar(
        select(WarehouseVendorPurchaseOrder)
        .where(WarehouseVendorPurchaseOrder.id == po_id)
        .options(
            selectinload(WarehouseVendorPurchaseOrder.invoices),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions),
        )
        .with_for_update(of=WarehouseVendorPurchaseOrder)
    )
    if po is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found.")
    _ensure_can_close(db, actor_user, po)
    if po.status not in CLOSABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only sent or partly received orders can be closed (this one is {po.status}).",
        )
    if any(_is_awaiting(invoice, po) for invoice in po.invoices):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A delivery for this order is waiting to be confirmed. Confirm it first, then close the order.",
        )
    if any(s.status == VendorReceivingSessionStatus.PENDING_LABELS.value for s in po.receiving_sessions):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A delivery for this order is waiting for labels. Finish it first, then close the order.",
        )

    previous = po.status
    now = datetime.now(UTC)
    po.status = (
        WarehouseVendorPOStatus.CLOSED.value
        if previous == WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value
        else WarehouseVendorPOStatus.CANCELLED.value
    )
    po.closed_at = now
    line = f"[{now:%Y-%m-%d %H:%M} UTC] Closed by {actor_user.full_name}: {reason}"
    po.notes = f"{po.notes}\n{line}" if po.notes else line
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action="VENDOR_PO_CLOSED",
            entity_type="warehouse_vendor_purchase_order",
            entity_id=str(po.id),
            metadata_json={
                "po_number": po.po_number,
                "previous_status": previous,
                "new_status": po.status,
                "reason": reason,
                "branch_id": str(po.branch_id) if po.branch_id else None,
            },
        )
    )
    db.commit()
    return ClosedPurchaseOrderRead(
        purchase_order_id=po.id,
        po_number=po.po_number,
        status=po.status,
        closed_at=now,
        closed_by_name=actor_user.full_name,
        reason=reason,
    )
