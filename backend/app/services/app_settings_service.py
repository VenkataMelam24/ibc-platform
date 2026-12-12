from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.app_settings import AppSettings
from app.models.inventory import (
    InventoryOrder,
    StockScanSession,
    WarehouseStockCountSession,
    WarehouseVendorPurchaseOrder,
    WarehouseVendorReceivingSession,
)
from app.models.branch import Branch
from app.schemas.app_settings import AppSettingsRead, StockMode

WAREHOUSE_ENABLED_KEY = "warehouse_enabled"
STOCK_MODE_KEY = "stock_mode"

# Orders and sessions that are part-way through a barcode flow. Switching stock mode
# while any of these exist would strand them, so the switch is refused.
_IN_FLIGHT_ORDER_STATUSES = ("PACKING", "PACKED", "PARTIALLY_PACKED", "IN_TRANSIT")
_IN_FLIGHT_SCAN_STATUSES = ("IN_PROGRESS", "REVIEW")

_VENDOR_PO_TERMINAL_STATUSES = ("RECEIVED", "CLOSED", "CANCELLED")
_INVENTORY_ORDER_TERMINAL_STATUSES = (
    "RECEIVED",
    "RECEIVED_WITH_DISCREPANCY",
    "CANCELLED",
)


def get_app_settings(db: Session) -> AppSettingsRead:
    rows = db.execute(
        select(AppSettings).where(AppSettings.key.in_((WAREHOUSE_ENABLED_KEY, STOCK_MODE_KEY)))
    ).scalars().all()
    values = {row.key: row.value for row in rows}
    warehouse = values.get(WAREHOUSE_ENABLED_KEY)
    from app.core.config import settings

    # Defaults for a database where nobody has set the mode yet (a fresh install).
    # Warehouse and barcode modes ship in the next version, so while they are not
    # available a fresh database starts without a warehouse and in quantity stock mode.
    default_mode = (
        StockMode.QUANTITY
        if not settings.BARCODE_MODE_AVAILABLE and settings.QUANTITY_STOCK_MODE_ENABLED
        else StockMode.BARCODE
    )
    try:
        stock_mode = StockMode(values.get(STOCK_MODE_KEY, default_mode.value))
    except ValueError:
        stock_mode = default_mode
    warehouse_enabled = (
        settings.WAREHOUSE_MODE_AVAILABLE if warehouse is None else warehouse.lower() == "true"
    )

    return AppSettingsRead(
        warehouse_enabled=warehouse_enabled,
        stock_mode=stock_mode,
        warehouse_available=settings.WAREHOUSE_MODE_AVAILABLE,
        barcode_available=settings.BARCODE_MODE_AVAILABLE,
    )


def is_warehouse_enabled(db: Session) -> bool:
    return get_app_settings(db).warehouse_enabled


def get_stock_mode(db: Session) -> StockMode:
    return get_app_settings(db).stock_mode


def is_quantity_stock_mode(db: Session) -> bool:
    return get_stock_mode(db) == StockMode.QUANTITY


def _upsert_setting(db: Session, key: str, value: str, actor_email: str) -> None:
    row = db.execute(select(AppSettings).where(AppSettings.key == key)).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if row is None:
        db.add(AppSettings(key=key, value=value, updated_at=now, updated_by_email=actor_email))
    else:
        row.value = value
        row.updated_at = now
        row.updated_by_email = actor_email


def _stock_mode_blockers(db: Session) -> list[str]:
    blockers = []
    orders = db.execute(
        select(InventoryOrder.order_number).where(
            InventoryOrder.status.in_(_IN_FLIGHT_ORDER_STATUSES)
        )
    ).scalars().all()
    if orders:
        blockers.append(f"{len(orders)} branch order(s) being packed or in transit ({', '.join(orders[:5])})")
    receiving = db.execute(
        select(func.count()).select_from(WarehouseVendorReceivingSession).where(
            WarehouseVendorReceivingSession.status == "PENDING_LABELS"
        )
    ).scalar_one()
    if receiving:
        blockers.append(f"{receiving} vendor delivery(ies) waiting for labels")
    scans = db.execute(
        select(func.count()).select_from(StockScanSession).where(
            StockScanSession.status.in_(_IN_FLIGHT_SCAN_STATUSES)
        )
    ).scalar_one()
    counts = db.execute(
        select(func.count()).select_from(WarehouseStockCountSession).where(
            WarehouseStockCountSession.status.in_(_IN_FLIGHT_SCAN_STATUSES)
        )
    ).scalar_one()
    if scans or counts:
        blockers.append(f"{scans + counts} stock scan session(s) still open")
    return blockers


def update_stock_mode(db: Session, actor_user, mode: StockMode) -> AppSettingsRead:
    """Switch between barcode and quantity stock. One transaction: setting + opening stock.

    To QUANTITY: every location gets OPENING movements so its ledger balance equals the
    current barcode stock (AVAILABLE units x pack size).
    To BARCODE: branch stock levels are recalculated from barcode units again; stock added
    in quantity mode has no labels, so an initial-load scan is needed afterwards.
    """
    mode = StockMode(mode)
    current = get_stock_mode(db)
    if current == mode:
        return get_app_settings(db)

    blockers = _stock_mode_blockers(db)
    if blockers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "Cannot change stock mode: " + "; ".join(blockers) + ". Finish or cancel them first.",
                "blockers": blockers,
            },
        )

    # Imported here to avoid an import cycle (inventory_service imports this module).
    from app.models.inventory import BranchStockLevel
    from app.services.inventory_service import recalculate_branch_stock_level_from_available_units
    from app.services.stock_ledger_service import apply_opening_balances

    if mode == StockMode.QUANTITY:
        apply_opening_balances(db, actor_user)
    else:
        now = datetime.now(timezone.utc)
        for branch_id, item_id in db.execute(
            select(BranchStockLevel.branch_id, BranchStockLevel.item_id)
        ).all():
            # actor_user=None: this is a recalculation, not a scan, so scan fields stay as they were.
            recalculate_branch_stock_level_from_available_units(
                db, branch_id, item_id, updated_at=now, actor_user=None, force=True
            )

    _upsert_setting(db, STOCK_MODE_KEY, mode.value, actor_user.email)
    db.commit()
    return get_app_settings(db)


def update_warehouse_enabled(db: Session, actor_user, enabled: bool) -> AppSettingsRead:
    current_settings = get_app_settings(db)
    if current_settings.warehouse_enabled == enabled:
        return current_settings

    if enabled:
        # Enabling warehouse: check no open branch vendor POs (branch_id is not None)
        open_pos = db.execute(
            select(WarehouseVendorPurchaseOrder).where(
                WarehouseVendorPurchaseOrder.branch_id.is_not(None),
                WarehouseVendorPurchaseOrder.status.not_in(_VENDOR_PO_TERMINAL_STATUSES),
            )
        ).scalars().all()
        if open_pos:
            branch_ids = {po.branch_id for po in open_pos if po.branch_id}
            branches = {
                b.id: b.name
                for b in db.execute(select(Branch).where(Branch.id.in_(branch_ids))).scalars().all()
            }
            open_details = [
                {"po_number": po.po_number, "branch": branches.get(po.branch_id, "Unknown")}
                for po in open_pos
            ]
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": f"Cannot enable warehouse mode: {len(open_pos)} open branch vendor PO(s) must be closed first.",
                    "open_pos": open_details,
                },
            )
    else:
        # Branch-to-warehouse orders must finish before the warehouse flow is
        # disabled, otherwise an in-flight branch order loses its fulfilment path.
        active_branch_orders = db.execute(
            select(InventoryOrder).where(
                InventoryOrder.status.not_in(_INVENTORY_ORDER_TERMINAL_STATUSES),
            )
        ).scalars().all()
        open_warehouse_pos = db.execute(
            select(WarehouseVendorPurchaseOrder).where(
                WarehouseVendorPurchaseOrder.branch_id.is_(None),
                WarehouseVendorPurchaseOrder.status.not_in(_VENDOR_PO_TERMINAL_STATUSES),
            )
        ).scalars().all()

        if active_branch_orders or open_warehouse_pos:
            branch_ids = {order.branch_id for order in active_branch_orders}
            branches = {
                branch.id: branch.name
                for branch in db.execute(
                    select(Branch).where(Branch.id.in_(branch_ids))
                ).scalars().all()
            }
            open_details = [
                {
                    "po_number": order.order_number,
                    "branch": branches.get(order.branch_id, "Unknown"),
                }
                for order in active_branch_orders
            ] + [
                {"po_number": purchase_order.po_number, "branch": "Warehouse"}
                for purchase_order in open_warehouse_pos
            ]
            blockers = []
            if active_branch_orders:
                blockers.append(f"{len(active_branch_orders)} active branch order(s)")
            if open_warehouse_pos:
                blockers.append(f"{len(open_warehouse_pos)} open warehouse PO(s)")
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": (
                        "Cannot disable warehouse mode: "
                        f"{' and '.join(blockers)} must be completed or cancelled first."
                    ),
                    "open_pos": open_details,
                },
            )

    _upsert_setting(db, WAREHOUSE_ENABLED_KEY, str(enabled), actor_user.email)
    db.commit()
    return get_app_settings(db)
