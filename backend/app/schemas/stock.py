from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.stock_ledger import StockLocationType


class UsageKind(StrEnum):
    USED = "USED"
    WASTE = "WASTE"


class RecordUsageRequest(BaseModel):
    location_type: StockLocationType = StockLocationType.BRANCH
    branch_id: UUID | None = None
    item_id: UUID
    kind: UsageKind = UsageKind.USED
    quantity: Decimal | None = Field(default=None, gt=0, description="In the item's unit, e.g. 2.5 (kg)")
    packs: int | None = Field(default=None, gt=0, description="Whole packs; converted with the pack size")
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def one_amount(self) -> "RecordUsageRequest":
        if (self.quantity is None) == (self.packs is None):
            raise ValueError("Give either quantity or packs.")
        return self


class UndoMovementRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class StockMovementRead(BaseModel):
    id: UUID
    location_type: str
    branch_id: UUID | None
    item_id: UUID
    item_name: str
    unit: str
    quantity: Decimal
    movement_type: str
    source: str
    actor_name: str | None
    device_name: str | None
    spoken_text: str | None
    note: str | None
    expiry_date: date | None
    created_at: datetime
    reverses_movement_id: UUID | None
    undone_by_movement_id: UUID | None
    can_undo: bool


class StockMovementListResponse(BaseModel):
    items: list[StockMovementRead]
    total: int


class StockBalanceRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: str
    quantity: Decimal
    last_counted_at: datetime | None
    last_movement_at: datetime | None


class StockBalanceListResponse(BaseModel):
    location_type: str
    branch_id: UUID | None
    stock_mode: str
    items: list[StockBalanceRead]


# --- vendor delivery confirmation (quantity mode, step 3) ------------------------------


class PendingDeliveryLine(BaseModel):
    purchase_order_item_id: UUID
    item_id: UUID
    item_name: str
    unit: str
    pack_size: Decimal
    expected_packs: Decimal
    expected_amount: Decimal


class PendingDelivery(BaseModel):
    invoice_id: UUID
    purchase_order_id: UUID
    po_number: str
    vendor_name: str
    invoice_number: str | None = None
    invoice_date: date | None = None
    location_type: StockLocationType
    branch_id: UUID | None = None
    branch_name: str | None = None
    validated_at: datetime | None = None
    lines: list[PendingDeliveryLine]
    # PO products with no inventory item linked: these must be fixed before confirming.
    unlinked_products: list[str] = Field(default_factory=list)


class PendingDeliveryListResponse(BaseModel):
    stock_mode: str
    items: list[PendingDelivery]


class ConfirmDeliveryLine(BaseModel):
    purchase_order_item_id: UUID
    # What actually arrived, in the item's unit (e.g. 8 for 8 kg). Leave out: as expected.
    received_quantity: Decimal | None = Field(default=None, ge=0)
    expiry_date: date | None = None
    note: str | None = Field(default=None, max_length=500)


class ConfirmDeliveryRequest(BaseModel):
    lines: list[ConfirmDeliveryLine] = Field(default_factory=list)
    notes: str | None = Field(default=None, max_length=2000)


class ConfirmedDeliveryLine(BaseModel):
    item_id: UUID
    item_name: str
    unit: str
    expected_amount: Decimal
    received_amount: Decimal
    short_amount: Decimal
    expiry_date: date | None = None


class ConfirmedDeliveryRead(BaseModel):
    receiving_session_id: UUID
    invoice_id: UUID
    purchase_order_id: UUID
    po_number: str
    vendor_name: str
    purchase_order_status: str
    location_type: StockLocationType
    branch_id: UUID | None = None
    confirmed_by_name: str | None = None
    confirmed_via: str
    confirmed_at: datetime
    lines: list[ConfirmedDeliveryLine]


# --- warehouse -> branch orders in amounts (quantity mode, step 4) ---------------------


class TransferOrderLine(BaseModel):
    order_item_id: UUID
    item_id: UUID
    item_name: str
    unit: str
    pack_size: Decimal
    requested_quantity: Decimal
    packed_quantity: Decimal
    received_quantity: Decimal | None = None
    warehouse_stock: Decimal | None = None


class TransferOrder(BaseModel):
    order_id: UUID
    order_number: str
    branch_id: UUID
    branch_name: str | None = None
    status: str
    submitted_at: datetime | None = None
    packed_at: datetime | None = None
    dispatched_at: datetime | None = None
    packing_shortage_reason: str | None = None
    delivery_person_name: str | None = None
    lines: list[TransferOrderLine]


class TransferOrderListResponse(BaseModel):
    stock_mode: str
    items: list[TransferOrder]


class PackOrderLine(BaseModel):
    order_item_id: UUID
    # Amount packed, in the item's unit. Leave a line out: packed as requested.
    packed_quantity: Decimal = Field(ge=0)


class PackOrderRequest(BaseModel):
    lines: list[PackOrderLine] = Field(default_factory=list)
    shortage_reason: str | None = Field(default=None, max_length=1000)


class DispatchOrderRequest(BaseModel):
    delivery_person_name: str | None = Field(default=None, max_length=255)
    expected_delivery_at: datetime | None = None
    dispatch_note: str | None = Field(default=None, max_length=1000)


class ReceiveOrderLine(BaseModel):
    order_item_id: UUID
    # What actually arrived, in the item's unit. Leave a line out: as packed.
    received_quantity: Decimal = Field(ge=0)


class ReceiveOrderRequest(BaseModel):
    lines: list[ReceiveOrderLine] = Field(default_factory=list)
    notes: str | None = Field(default=None, max_length=1000)


class ShortageLine(BaseModel):
    item_id: UUID
    item_name: str
    unit: str
    expected: Decimal
    received: Decimal
    missing: Decimal


class TransferShortage(BaseModel):
    case_id: UUID
    case_number: str
    order_id: UUID
    order_number: str
    branch_id: UUID
    branch_name: str | None = None
    status: str
    reason: str
    created_at: datetime
    lines: list[ShortageLine]
    resolution_type: str | None = None
    resolution_note: str | None = None


class TransferShortageListResponse(BaseModel):
    items: list[TransferShortage]


class ShortageResolution(StrEnum):
    FOUND_AT_BRANCH = "FOUND_AT_BRANCH"  # it turned up at the branch: add it there
    BACK_AT_WAREHOUSE = "BACK_AT_WAREHOUSE"  # it never left / came back: add it to the warehouse
    TRANSIT_LOSS = "TRANSIT_LOSS"  # lost: no stock anywhere


class ResolveShortageRequest(BaseModel):
    resolution: ShortageResolution
    note: str | None = Field(default=None, max_length=1000)


class OrderReceiptRead(BaseModel):
    order: TransferOrder
    shortage: TransferShortage | None = None


# --- closing a vendor PO whose rest is not coming ---------------------------------------


class ClosePurchaseOrderRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class ClosedPurchaseOrderRead(BaseModel):
    purchase_order_id: UUID
    po_number: str
    status: str
    closed_at: datetime
    closed_by_name: str | None = None
    reason: str


# --- recon (counting stock when staff are free) -----------------------------------------


class ReconItem(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: str
    expected_quantity: Decimal
    last_counted_at: datetime | None
    count_due: bool
    used_since_count: Decimal
    reasons: list[str]


class ReconItemListResponse(BaseModel):
    location_type: str
    branch_id: UUID | None
    alert_percent: int
    count_due_total: int = 0
    items: list[ReconItem]


class SubmitCountRequest(BaseModel):
    location_type: StockLocationType = StockLocationType.BRANCH
    branch_id: UUID | None = None
    item_id: UUID
    counted_quantity: Decimal | None = Field(None, ge=0)
    counted_packs: int | None = Field(None, ge=0)
    note: str | None = Field(None, max_length=500)

    @model_validator(mode="after")
    def _one_amount(self):
        if (self.counted_quantity is None) == (self.counted_packs is None):
            raise ValueError("Give either counted_quantity or counted_packs.")
        return self


class StockCountRead(BaseModel):
    id: UUID
    location_type: str
    branch_id: UUID | None
    item_id: UUID
    item_name: str
    unit: str
    expected_quantity: Decimal
    counted_quantity: Decimal
    difference: Decimal
    difference_percent: Decimal | None
    alerted: bool
    source: str
    counted_by_name: str | None
    device_name: str | None
    note: str | None
    created_at: datetime


class StockCountListResponse(BaseModel):
    alert_percent: int
    items: list[StockCountRead]


# --- opening stock: registering what a new branch already has ---------------------------------


class OpeningStockItem(BaseModel):
    item_id: UUID
    item_name: str
    category: str | None
    pack_description: str
    pack_size: Decimal
    unit: str
    registered: bool  # has stock records here already (registered, delivered, used or counted)
    quantity: Decimal  # current stock


class OpeningStockListResponse(BaseModel):
    location_type: str
    branch_id: UUID | None
    total: int
    registered: int
    items: list[OpeningStockItem]


class OpeningStockLine(BaseModel):
    item_id: UUID
    quantity: Decimal | None = Field(None, ge=0)
    packs: int | None = Field(None, ge=0)


class RegisterOpeningStockRequest(BaseModel):
    location_type: StockLocationType = StockLocationType.BRANCH
    branch_id: UUID | None = None
    lines: list[OpeningStockLine] = Field(min_length=1, max_length=500)
    note: str | None = Field(None, max_length=500)


class RegisterOpeningStockResponse(BaseModel):
    registered: int
    items: list[StockCountRead]
