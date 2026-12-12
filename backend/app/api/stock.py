"""Quantity stock mode endpoints (ledger). See app/services/stock_usage_service.py for the rules."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.stock_ledger import StockLocationType
from app.models.user import User
from app.schemas.stock import (
    RecordUsageRequest,
    StockBalanceListResponse,
    StockMovementListResponse,
    StockMovementRead,
    UndoMovementRequest,
)
from app.schemas.stock import ConfirmDeliveryRequest, ConfirmedDeliveryRead, PendingDeliveryListResponse

from app.schemas.stock import (
    DispatchOrderRequest,
    OrderReceiptRead,
    PackOrderRequest,
    ReceiveOrderRequest,
    ResolveShortageRequest,
    TransferOrder,
    TransferOrderListResponse,
    TransferShortage,
    TransferShortageListResponse,
)
from app.schemas.stock import ClosedPurchaseOrderRead, ClosePurchaseOrderRequest
from app.services import stock_transfer_service as transfers
from app.services.vendor_po_close_service import close_purchase_order
from app.schemas.stock import (
    ReconItemListResponse,
    StockCountListResponse,
    StockCountRead,
    SubmitCountRequest,
)
from app.services import stock_recon_service as recon
from app.services import stock_opening_service as opening
from app.schemas.stock import OpeningStockListResponse, RegisterOpeningStockRequest, RegisterOpeningStockResponse
from app.services.stock_delivery_service import confirm_delivery, list_pending_deliveries
from app.services.stock_usage_service import (
    list_balances,
    list_movements,
    location_from,
    read_movement,
    record_usage,
    undo_movement,
)


router = APIRouter(prefix="/api/stock", tags=["stock ledger"])


@router.get("/movements", response_model=StockMovementListResponse)
def read_stock_movements(
    location_type: StockLocationType = Query(StockLocationType.BRANCH),
    branch_id: UUID | None = Query(None),
    item_id: UUID | None = Query(None),
    movement_type: list[str] | None = Query(None),
    source: str | None = Query(None),
    since: datetime | None = Query(None),
    until: datetime | None = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockMovementListResponse:
    return list_movements(
        db,
        current_user,
        location_from(location_type, branch_id),
        item_id=item_id,
        movement_types=movement_type,
        source=source,
        since=since,
        until=until,
        limit=limit,
        offset=offset,
    )


@router.get("/balances", response_model=StockBalanceListResponse)
def read_stock_balances(
    location_type: StockLocationType = Query(StockLocationType.BRANCH),
    branch_id: UUID | None = Query(None),
    search: str | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockBalanceListResponse:
    return list_balances(db, current_user, location_from(location_type, branch_id), search=search)


@router.post("/usage", response_model=StockMovementRead)
def create_stock_usage(
    payload: RecordUsageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockMovementRead:
    movement = record_usage(
        db,
        current_user,
        location_from(payload.location_type, payload.branch_id),
        payload.item_id,
        kind=payload.kind,
        quantity=payload.quantity,
        packs=payload.packs,
        note=payload.note,
    )
    return read_movement(db, current_user, movement)


@router.post("/movements/{movement_id}/undo", response_model=StockMovementRead)
def undo_stock_movement_endpoint(
    movement_id: UUID,
    payload: UndoMovementRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockMovementRead:
    undo = undo_movement(db, current_user, movement_id, note=payload.note if payload else None)
    return read_movement(db, current_user, undo)


@router.get("/deliveries/pending", response_model=PendingDeliveryListResponse)
def read_pending_deliveries(
    location_type: StockLocationType | None = Query(None),
    branch_id: UUID | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PendingDeliveryListResponse:
    location = location_from(location_type, branch_id) if location_type else None
    return list_pending_deliveries(db, current_user, location)


@router.post("/deliveries/{invoice_id}/confirm", response_model=ConfirmedDeliveryRead)
def confirm_delivery_endpoint(
    invoice_id: UUID,
    payload: ConfirmDeliveryRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConfirmedDeliveryRead:
    return confirm_delivery(db, current_user, invoice_id, payload or ConfirmDeliveryRequest())


# --- warehouse -> branch orders (quantity mode) ----------------------------------------


@router.get("/orders/warehouse", response_model=TransferOrderListResponse)
def read_warehouse_orders(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> TransferOrderListResponse:
    return transfers.list_warehouse_orders(db, current_user)


@router.post("/orders/{order_id}/pack", response_model=TransferOrder)
def pack_order_endpoint(
    order_id: UUID,
    payload: PackOrderRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TransferOrder:
    return transfers.pack_order(db, current_user, order_id, payload or PackOrderRequest())


@router.post("/orders/{order_id}/dispatch", response_model=TransferOrder)
def dispatch_order_endpoint(
    order_id: UUID,
    payload: DispatchOrderRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TransferOrder:
    return transfers.dispatch_order(db, current_user, order_id, payload or DispatchOrderRequest())


@router.get("/orders/incoming", response_model=TransferOrderListResponse)
def read_incoming_orders(
    location_type: StockLocationType | None = Query(None),
    branch_id: UUID | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TransferOrderListResponse:
    location = location_from(location_type, branch_id) if location_type else None
    return transfers.list_incoming_orders(db, current_user, location)


@router.post("/orders/{order_id}/receive", response_model=OrderReceiptRead)
def receive_order_endpoint(
    order_id: UUID,
    payload: ReceiveOrderRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> OrderReceiptRead:
    return transfers.receive_order(db, current_user, order_id, payload or ReceiveOrderRequest())


@router.get("/shortages", response_model=TransferShortageListResponse)
def read_open_shortages(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> TransferShortageListResponse:
    return transfers.list_open_shortages(db, current_user)


@router.post("/shortages/{case_id}/resolve", response_model=TransferShortage)
def resolve_shortage_endpoint(
    case_id: UUID,
    payload: ResolveShortageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TransferShortage:
    return transfers.resolve_shortage(db, current_user, case_id, payload)


@router.post("/purchase-orders/{po_id}/close", response_model=ClosedPurchaseOrderRead)
def close_purchase_order_endpoint(
    po_id: UUID,
    payload: ClosePurchaseOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ClosedPurchaseOrderRead:
    """Close a sent or partly received vendor PO whose rest is not coming (reason required)."""
    return close_purchase_order(db, current_user, po_id, payload.reason)


@router.get("/recon/items", response_model=ReconItemListResponse)
def read_recon_items(
    location_type: StockLocationType = Query(StockLocationType.BRANCH),
    branch_id: UUID | None = Query(None),
    count: int = Query(5, ge=1, le=10),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ReconItemListResponse:
    """Items worth counting now (recon), best first."""
    return recon.list_recon_items(db, current_user, location_from(location_type, branch_id), count=count)


@router.post("/recon/counts", response_model=StockCountRead)
def submit_recon_count(
    payload: SubmitCountRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockCountRead:
    """Record what is really on the shelf; the ledger is corrected to match."""
    count = recon.submit_count(
        db,
        current_user,
        location_from(payload.location_type, payload.branch_id),
        payload.item_id,
        counted_quantity=payload.counted_quantity,
        counted_packs=payload.counted_packs,
        note=payload.note,
    )
    return recon.read_count(count)


@router.get("/recon/counts", response_model=StockCountListResponse)
def read_recon_counts(
    location_type: StockLocationType = Query(StockLocationType.BRANCH),
    branch_id: UUID | None = Query(None),
    only_differences: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockCountListResponse:
    """Recon differences report, newest first."""
    return recon.list_counts(
        db, current_user, location_from(location_type, branch_id), only_differences=only_differences, limit=limit
    )


@router.get("/opening", response_model=OpeningStockListResponse)
def read_opening_stock(
    location_type: StockLocationType = Query(StockLocationType.BRANCH),
    branch_id: UUID | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> OpeningStockListResponse:
    """Items and whether their current stock is registered yet (first-time setup)."""
    return opening.list_opening_items(db, current_user, location_from(location_type, branch_id))


@router.post("/opening", response_model=RegisterOpeningStockResponse)
def register_opening_stock(
    payload: RegisterOpeningStockRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RegisterOpeningStockResponse:
    """Register what is on the shelf now for items with no stock records yet. All or nothing."""
    counts = opening.register_opening_stock_lines(
        db,
        current_user,
        location_from(payload.location_type, payload.branch_id),
        payload.lines,
        note=payload.note,
    )
    return RegisterOpeningStockResponse(registered=len(counts), items=[recon.read_count(c) for c in counts])
