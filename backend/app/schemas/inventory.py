from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, Field


class InventoryUnit(StrEnum):
    KG = "KG"
    L = "L"
    G = "G"
    ML = "ML"
    UNITS = "UNITS"
    PIECES = "PIECES"
    TINS = "TINS"
    BOXES = "BOXES"
    BAGS = "BAGS"


class StockScanType(StrEnum):
    INITIAL_LOAD = "INITIAL_LOAD"
    OPENING = "OPENING"
    STOCK_ADD = "STOCK_ADD"
    QUICK_AUDIT = "QUICK_AUDIT"
    QUICK = "QUICK"
    CLOSING = "CLOSING"


class StockScanSessionStatus(StrEnum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class BranchInventoryItemOnboardingStatus(StrEnum):
    PENDING = "PENDING"
    STOCK_LOADED = "STOCK_LOADED"
    ADDED_TO_CART = "ADDED_TO_CART"
    DISMISSED = "DISMISSED"


class BranchStockStatus(StrEnum):
    GOOD = "GOOD"
    SUGGESTED = "SUGGESTED"
    LOW = "LOW"
    CRITICAL = "CRITICAL"
    OUT_OF_STOCK = "OUT_OF_STOCK"
    UNKNOWN = "UNKNOWN"


class ReplenishmentCartStatus(StrEnum):
    DRAFT = "DRAFT"
    REVIEWED = "REVIEWED"
    SUBMITTED = "SUBMITTED"
    CLEARED = "CLEARED"


class ReplenishmentTriggerType(StrEnum):
    REQUIRED = "REQUIRED"
    SUGGESTED = "SUGGESTED"
    MANUAL = "MANUAL"


class InventoryScanVarianceStatus(StrEnum):
    PENDING = "PENDING"
    CONFIRMED_CONSUMED = "CONFIRMED_CONSUMED"
    IGNORED = "IGNORED"


class InventoryOrderStatus(StrEnum):
    SUBMITTED = "SUBMITTED"
    PACKING = "PACKING"
    PACKED = "PACKED"
    PARTIALLY_PACKED = "PARTIALLY_PACKED"
    IN_TRANSIT = "IN_TRANSIT"
    RECEIVED = "RECEIVED"
    RECEIVED_WITH_DISCREPANCY = "RECEIVED_WITH_DISCREPANCY"
    SHORTAGE = "SHORTAGE"
    CANCELLED = "CANCELLED"


class InventoryDispatchStatus(StrEnum):
    IN_TRANSIT = "IN_TRANSIT"
    RECEIVED = "RECEIVED"
    RECEIVED_WITH_DISCREPANCY = "RECEIVED_WITH_DISCREPANCY"
    CANCELLED = "CANCELLED"


class PackingSessionStatus(StrEnum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class InventoryUnitStatus(StrEnum):
    PENDING_LABELS = "PENDING_LABELS"
    AVAILABLE = "AVAILABLE"
    ASSIGNED = "ASSIGNED"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED = "DELIVERED"
    PACKED = "PACKED"
    MISSING_IN_TRANSIT = "MISSING_IN_TRANSIT"
    CONSUMED = "CONSUMED"
    EXPIRED = "EXPIRED"
    DAMAGED = "DAMAGED"
    RETIRED = "RETIRED"


class InventoryUnitLocation(StrEnum):
    WAREHOUSE = "WAREHOUSE"
    IN_TRANSIT = "IN_TRANSIT"
    BRANCH = "BRANCH"
    CONSUMED = "CONSUMED"
    RETIRED = "RETIRED"


class WarehouseQuickScanSessionStatus(StrEnum):
    IN_PROGRESS = "IN_PROGRESS"
    REVIEW = "REVIEW"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class WarehouseQuickScanStatus(StrEnum):
    MATCHED = "MATCHED"
    DUPLICATE = "DUPLICATE"
    UNKNOWN = "UNKNOWN"
    NOT_AVAILABLE = "NOT_AVAILABLE"
    WRONG_SCOPE = "WRONG_SCOPE"


class WarehouseQuickScanMissingReason(StrEnum):
    CONSUMED = "CONSUMED"
    MISSING = "MISSING"
    DAMAGED = "DAMAGED"
    COUNT_CORRECTION = "COUNT_CORRECTION"
    OTHER = "OTHER"


class InventoryReceivingSessionStatus(StrEnum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class InventoryReceivingDiscrepancyStatus(StrEnum):
    OPEN = "OPEN"
    UNDER_REVIEW = "UNDER_REVIEW"
    WAITING_BRANCH_SCAN = "WAITING_BRANCH_SCAN"
    RESOLVED = "RESOLVED"
    CANCELLED = "CANCELLED"


class DiscrepancyBranchScanReasonType(StrEnum):
    ITEM_FOUND = "ITEM_FOUND"
    RECHECK_REQUIRED = "RECHECK_REQUIRED"
    OTHER = "OTHER"


class InventoryItemCreate(BaseModel):
    item_name: str = Field(min_length=1, max_length=255)
    pack_description: str = Field(min_length=1, max_length=255)
    pack_size: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit: InventoryUnit
    price_per_unit: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


class InventoryItemUpdate(BaseModel):
    item_name: str | None = Field(default=None, min_length=1, max_length=255)
    pack_description: str | None = Field(default=None, min_length=1, max_length=255)
    pack_size: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    unit: InventoryUnit | None = None
    price_per_unit: Decimal | None = Field(
        default=None,
        ge=0,
        max_digits=10,
        decimal_places=2,
    )


class InventoryItemStatusUpdate(BaseModel):
    is_active: bool


class InventoryItemRead(BaseModel):
    id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    price_per_unit: Decimal
    currency: str
    barcode: str | None = None
    barcode_type: str | None = None
    is_active: bool
    is_branch_visible: bool = True
    is_warehouse_only: bool = False
    last_sequence_number: int | None = None
    created_at: datetime
    updated_at: datetime
    branches_configured: int = 0
    total_branches: int = 0
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    limits_configured: bool | None = None


class InventoryItemsListResponse(BaseModel):
    items: list[InventoryItemRead]
    total: int
    page: int
    limit: int
    total_pages: int
    active_count: int
    inactive_count: int


class WarehouseSetupProductRead(BaseModel):
    id: UUID
    product_name: str
    display_name: str
    product_code: str | None = None
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    category: str | None = None
    image_url: str | None = None
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    limits_configured: bool = False
    is_active: bool
    create_in_branch_inventory: bool = False
    branch_inventory_item_id: UUID | None = None
    branch_inventory_item_name: str | None = None
    branch_inventory_item_code: str | None = None
    is_branch_linked: bool = False
    aliases_count: int = 0
    linked_vendors_count: int = 0
    lowest_vendor_price: Decimal | None = None
    lowest_vendor_currency: str | None = None
    created_at: datetime
    updated_at: datetime


class WarehouseSetupProductListResponse(BaseModel):
    items: list[WarehouseSetupProductRead]
    total: int
    active_count: int
    inactive_count: int


class WarehouseSetupProductCreate(BaseModel):
    product_name: str = Field(min_length=1, max_length=255)
    display_name: str | None = Field(default=None, max_length=255)
    pack_type: str = Field(min_length=1, max_length=50)
    quantity_per_pack: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    quantity_unit: InventoryUnit
    category: str | None = Field(default=None, max_length=100)
    image_url: str | None = None
    min_stock: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    reorder_point: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    max_stock: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    is_active: bool = True
    create_in_branch_inventory: bool = False
    aliases: list[str] | None = None


class WarehouseSetupProductUpdate(BaseModel):
    product_name: str | None = Field(default=None, min_length=1, max_length=255)
    display_name: str | None = Field(default=None, max_length=255)
    pack_type: str | None = Field(default=None, min_length=1, max_length=50)
    quantity_per_pack: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    quantity_unit: InventoryUnit | None = None
    category: str | None = Field(default=None, max_length=100)
    image_url: str | None = None
    min_stock: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    reorder_point: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    max_stock: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    is_active: bool | None = None
    create_in_branch_inventory: bool | None = None
    aliases: list[str] | None = None


class LinkableBranchInventoryItemRead(BaseModel):
    id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    barcode: str
    is_active: bool


class LinkableBranchInventoryItemsResponse(BaseModel):
    items: list[LinkableBranchInventoryItemRead]
    total: int


class LinkWarehouseProductBranchItemRequest(BaseModel):
    branch_inventory_item_id: UUID


class WarehouseMadeProductRead(BaseModel):
    inventory_item_id: UUID
    item_name: str
    display_name: str
    pack_type: str
    quantity_per_pack: Decimal
    unit: InventoryUnit
    product_barcode: str
    last_sequence_number: int


class WarehouseMadeProductsResponse(BaseModel):
    items: list[WarehouseMadeProductRead]
    total: int


class WarehouseProductAliasCreate(BaseModel):
    product_id: UUID
    alias_name: str = Field(min_length=1, max_length=255)
    is_active: bool = True


class WarehouseProductAliasUpdate(BaseModel):
    product_id: UUID | None = None
    alias_name: str | None = Field(default=None, min_length=1, max_length=255)
    is_active: bool | None = None


class WarehouseProductAliasRead(BaseModel):
    id: UUID
    product_id: UUID
    product_display_name: str
    alias_name: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class WarehouseProductAliasListResponse(BaseModel):
    items: list[WarehouseProductAliasRead]
    total: int
    active_count: int
    inactive_count: int


class InventoryVendorCreate(BaseModel):
    vendor_name: str = Field(min_length=1, max_length=255)
    contact_person: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = None
    tax_number: str | None = Field(default=None, max_length=100)
    is_active: bool = True
    notes: str | None = None


class InventoryVendorUpdate(BaseModel):
    vendor_name: str | None = Field(default=None, min_length=1, max_length=255)
    contact_person: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = None
    tax_number: str | None = Field(default=None, max_length=100)
    is_active: bool | None = None
    notes: str | None = None


class InventoryVendorRead(BaseModel):
    id: UUID
    vendor_name: str
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    tax_number: str | None = None
    is_active: bool
    notes: str | None = None
    linked_products_count: int = 0
    created_at: datetime
    updated_at: datetime


class InventoryVendorListResponse(BaseModel):
    items: list[InventoryVendorRead]
    total: int
    active_count: int
    inactive_count: int


class InventoryVendorProductPriceCreate(BaseModel):
    warehouse_product_id: UUID
    vendor_id: UUID
    unit_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    currency: str = Field(default="EUR", min_length=3, max_length=3)
    min_order_quantity: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    lead_time_days: int | None = Field(default=None, ge=0)
    effective_from: date | None = None
    is_active: bool = True
    notes: str | None = None


class InventoryVendorProductPriceUpdate(BaseModel):
    warehouse_product_id: UUID | None = None
    vendor_id: UUID | None = None
    unit_price: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    min_order_quantity: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    lead_time_days: int | None = Field(default=None, ge=0)
    effective_from: date | None = None
    is_active: bool | None = None
    notes: str | None = None


class InventoryVendorProductPriceRead(BaseModel):
    id: UUID
    warehouse_product_id: UUID
    product_name: str
    display_name: str
    vendor_id: UUID
    vendor_name: str
    unit_price: Decimal
    currency: str
    min_order_quantity: Decimal | None = None
    lead_time_days: int | None = None
    effective_from: date | None = None
    is_active: bool
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class InventoryVendorProductPriceListResponse(BaseModel):
    items: list[InventoryVendorProductPriceRead]
    total: int
    active_count: int
    inactive_count: int


class InventoryVendorPriceHistoryRead(BaseModel):
    id: UUID
    vendor_price_id: UUID | None = None
    warehouse_product_id: UUID
    product_name: str
    display_name: str
    vendor_id: UUID
    vendor_name: str
    old_price: Decimal | None = None
    new_price: Decimal
    currency: str
    source: str
    changed_by_name: str | None = None
    changed_at: datetime


class InventoryVendorPriceHistoryListResponse(BaseModel):
    items: list[InventoryVendorPriceHistoryRead]
    total: int


class WarehouseProcurementCartStatus(StrEnum):
    ACTIVE = "ACTIVE"
    CLEARED = "CLEARED"
    SUBMITTED = "SUBMITTED"


class WarehouseProcurementCartItemSource(StrEnum):
    MANUAL = "manual"
    WAREHOUSE_AUTO_REORDER = "warehouse_auto_reorder"


class WarehouseReorderStockStatus(StrEnum):
    NO_STOCK = "NO_STOCK"
    BELOW_MIN = "BELOW_MIN"
    REORDER_NEEDED = "REORDER_NEEDED"
    HEALTHY = "HEALTHY"
    OVER_MAX = "OVER_MAX"
    LIMITS_MISSING = "LIMITS_MISSING"


class WarehouseReorderIssue(StrEnum):
    LIMITS_MISSING = "limits_missing"
    NO_VENDOR_PRICE = "no_vendor_price"


class WarehouseLiveStockStatus(StrEnum):
    NO_STOCK = "NO_STOCK"
    BELOW_MIN = "BELOW_MIN"
    REORDER_NEEDED = "REORDER_NEEDED"
    HEALTHY = "HEALTHY"
    OVER_MAX = "OVER_MAX"
    LIMITS_MISSING = "LIMITS_MISSING"


class WarehouseVendorPOStatus(StrEnum):
    DRAFT = "DRAFT"
    SENT = "SENT"
    PARTIALLY_RECEIVED = "PARTIALLY_RECEIVED"
    RECEIVED = "RECEIVED"
    CANCELLED = "CANCELLED"
    CLOSED = "CLOSED"


class AddWarehouseProcurementCartItemRequest(BaseModel):
    vendor_price_id: UUID
    quantity: int = Field(gt=0)
    notes: str | None = None


class UpdateWarehouseProcurementCartItemRequest(BaseModel):
    quantity: int = Field(gt=0)
    notes: str | None = None


class WarehouseProcurementCartItemRead(BaseModel):
    id: UUID
    warehouse_product_id: UUID
    product_name: str
    display_name: str
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    vendor_id: UUID
    vendor_name: str
    vendor_price_id: UUID
    quantity: int
    unit_price: Decimal
    currency: str
    line_total: Decimal
    notes: str | None = None
    source: WarehouseProcurementCartItemSource = WarehouseProcurementCartItemSource.MANUAL
    generated_at: datetime | None = None
    image_url: str | None = None
    created_at: datetime
    updated_at: datetime


class WarehouseProcurementCartVendorGroupRead(BaseModel):
    vendor_id: UUID
    vendor_name: str
    currency: str
    items: list[WarehouseProcurementCartItemRead]
    subtotal: Decimal
    total_quantity: int
    item_count: int


class WarehouseProcurementCartRead(BaseModel):
    id: UUID
    status: WarehouseProcurementCartStatus
    vendor_groups: list[WarehouseProcurementCartVendorGroupRead]
    grand_total: Decimal
    total_quantity: int
    total_items: int
    created_at: datetime
    updated_at: datetime


class WarehouseProcurementVendorPriceRead(BaseModel):
    vendor_price_id: UUID
    vendor_id: UUID
    vendor_name: str
    unit_price: Decimal
    currency: str
    min_order_quantity: Decimal | None = None
    lead_time_days: int | None = None


class WarehouseProcurementProductRead(BaseModel):
    warehouse_product_id: UUID
    product_name: str
    display_name: str
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    image_url: str | None = None
    aliases: list[str] = []
    active_vendor_prices: list[WarehouseProcurementVendorPriceRead]


class WarehouseProcurementProductsResponse(BaseModel):
    items: list[WarehouseProcurementProductRead]
    total: int


class WarehouseReorderSuggestionRead(BaseModel):
    warehouse_product_id: UUID
    product_name: str
    display_name: str
    product_code: str | None = None
    pack_size_quantity: Decimal
    available_packs_count: int
    current_stock: Decimal
    current_stock_quantity: Decimal
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    suggested_qty: int
    suggested_packs: int = 0
    quantity_unit: InventoryUnit
    stock_status: WarehouseReorderStockStatus
    default_vendor_id: UUID | None = None
    default_vendor_name: str | None = None
    default_vendor_price_id: UUID | None = None
    default_unit_price: Decimal | None = None
    currency: str | None = None
    estimated_total: Decimal | None = None
    issue: WarehouseReorderIssue | None = None


class WarehouseReorderSuggestionsResponse(BaseModel):
    items: list[WarehouseReorderSuggestionRead]
    total: int
    reorder_needed_count: int
    limits_missing_count: int
    no_vendor_price_count: int


class WarehouseLiveInventoryItemRead(BaseModel):
    warehouse_product_id: UUID
    inventory_item_id: UUID | None = None
    product_name: str
    display_name: str
    product_code: str | None = None
    category: str | None = None
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    pack_size_quantity: Decimal
    stock_unit: InventoryUnit
    current_stock: Decimal
    current_stock_quantity: Decimal
    available_packs: int
    available_packs_count: int
    latest_received_at: datetime | None = None
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    stock_status: WarehouseLiveStockStatus
    suggested_reorder_qty: Decimal | None = None
    linked_vendors_count: int = 0
    lowest_vendor_price: Decimal | None = None
    lowest_vendor_currency: str | None = None


class WarehouseLiveInventoryResponse(BaseModel):
    items: list[WarehouseLiveInventoryItemRead]
    total: int
    in_stock_count: int
    no_stock_count: int
    reorder_needed_count: int
    below_min_count: int
    limits_missing_count: int


class WarehouseQuickScanSessionRead(BaseModel):
    session_id: UUID
    status: WarehouseQuickScanSessionStatus
    started_at: datetime
    expected_units_count: int
    expected_products_count: int


class WarehouseQuickScanBarcodeRequest(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)


class WarehouseQuickScanResult(BaseModel):
    session_id: UUID
    scan_status: WarehouseQuickScanStatus
    message: str
    product_name: str | None = None
    warehouse_product_id: UUID | None = None
    stock_unit_id: UUID | None = None
    barcode: str
    pack_size: str | None = None
    batch: str | None = None
    expiry_date: date | None = None
    scanned_count: int
    expected_count: int
    remaining_count: int


class WarehouseQuickScanMissingUnitRead(BaseModel):
    stock_unit_id: UUID
    barcode: str
    batch: str | None = None
    expiry_date: date | None = None


class WarehouseQuickScanProductSummary(BaseModel):
    warehouse_product_id: UUID | None = None
    product_name: str
    expected_count: int
    scanned_count: int
    missing_count: int
    status: str
    missing_units: list[WarehouseQuickScanMissingUnitRead] = Field(default_factory=list)


class WarehouseQuickScanRecentScanRead(BaseModel):
    id: UUID
    barcode: str
    scan_status: WarehouseQuickScanStatus
    message: str | None = None
    product_name: str | None = None
    scanned_at: datetime
    scanned_by_name: str | None = None


class WarehouseQuickScanSummary(BaseModel):
    session_id: UUID
    status: WarehouseQuickScanSessionStatus
    expected_units_count: int
    matched_units_count: int
    missing_units_count: int
    unknown_scans_count: int
    duplicate_scans_count: int
    not_available_scans_count: int
    products: list[WarehouseQuickScanProductSummary]
    recent_scans: list[WarehouseQuickScanRecentScanRead] = Field(default_factory=list)


class WarehouseQuickScanConfirmRequest(BaseModel):
    reason: WarehouseQuickScanMissingReason | None = None
    note: str | None = Field(default=None, max_length=1000)


class WarehouseQuickScanChangedUnitRead(BaseModel):
    stock_unit_id: UUID
    barcode: str
    warehouse_product_id: UUID | None = None
    product_name: str
    previous_status: InventoryUnitStatus
    new_status: InventoryUnitStatus


class WarehouseQuickScanConfirmResponse(BaseModel):
    session_id: UUID
    status: WarehouseQuickScanSessionStatus
    message: str
    reason: WarehouseQuickScanMissingReason | None = None
    expected_units_count: int
    matched_units_count: int
    missing_units_count: int
    changed_units_count: int
    changed_units: list[WarehouseQuickScanChangedUnitRead] = Field(default_factory=list)


class RegenerateWarehouseProcurementCartResponse(BaseModel):
    message: str
    cart: WarehouseProcurementCartRead
    created_count: int
    skipped_limits_missing_count: int
    skipped_no_vendor_count: int
    total_suggested_qty: int


class CreateWarehouseVendorPOFromCartRequest(BaseModel):
    vendor_id: UUID
    notes: str | None = Field(default=None, max_length=2000)


class WarehouseVendorPOItemRead(BaseModel):
    id: UUID
    warehouse_product_id: UUID
    vendor_price_id: UUID | None = None
    product_name: str
    display_name: str | None = None
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    quantity: int
    unit_price: Decimal
    currency: str
    line_total: Decimal
    received_quantity: int
    notes: str | None = None


class WarehouseVendorPOReceiptRead(BaseModel):
    receiving_session_id: UUID
    received_by_name: str
    received_at: datetime
    status: str
    received_quantity: int


class WarehouseVendorPORead(BaseModel):
    id: UUID
    po_number: str
    vendor_id: UUID
    vendor_name: str
    status: WarehouseVendorPOStatus
    currency: str
    total_value: Decimal
    total_quantity: int
    item_count: int
    notes: str | None = None
    created_by_name: str
    created_at: datetime
    updated_at: datetime
    submitted_at: datetime | None = None
    closed_at: datetime | None = None
    vendor_emailed_at: datetime | None = None
    vendor_emailed_to: str | None = None
    receiving_work_status: str | None = None
    next_action: str | None = None
    has_pending_labels: bool = False
    has_remaining_quantity: bool = False
    has_unresolved_issues: bool = False
    remaining_quantity: int = 0
    latest_receiving_session_id: UUID | None = None
    receiving_events: list[WarehouseVendorPOReceiptRead] = Field(default_factory=list)
    items: list[WarehouseVendorPOItemRead] | None = None


class WarehouseVendorPOListResponse(BaseModel):
    items: list[WarehouseVendorPORead]
    total: int
    page: int
    limit: int


class CreateWarehouseVendorPOFromCartResponse(BaseModel):
    message: str
    purchase_order: WarehouseVendorPORead
    cart: WarehouseProcurementCartRead


# ─── Phase 3E: Vendor Invoice Validation ────────────────────────────────────


class WarehouseVendorInvoiceStatus(StrEnum):
    UPLOADED = "UPLOADED"
    OCR_PROCESSED = "OCR_PROCESSED"
    MATCHED = "MATCHED"
    MISMATCH_FOUND = "MISMATCH_FOUND"
    MANUAL_REVIEW = "MANUAL_REVIEW"
    VALIDATED = "VALIDATED"
    REJECTED = "REJECTED"


class WarehouseVendorInvoiceLineStatus(StrEnum):
    MATCHED = "MATCHED"
    PRODUCT_MISMATCH = "PRODUCT_MISMATCH"
    QUANTITY_MISMATCH = "QUANTITY_MISMATCH"
    PRICE_MISMATCH = "PRICE_MISMATCH"
    LINE_TOTAL_MISMATCH = "LINE_TOTAL_MISMATCH"
    MULTIPLE_MISMATCH = "MULTIPLE_MISMATCH"
    UNMATCHED = "UNMATCHED"
    RESOLVED = "RESOLVED"
    MANUAL_REVIEW = "MANUAL_REVIEW"


class WarehouseVendorInvoiceLineRead(BaseModel):
    id: UUID
    invoice_id: UUID
    purchase_order_item_id: UUID | None = None
    warehouse_product_id: UUID | None = None
    invoice_product_name: str
    matched_product_name: str | None = None
    quantity: Decimal | None = None
    unit_price: Decimal | None = None
    line_total: Decimal | None = None
    currency: str
    match_status: WarehouseVendorInvoiceLineStatus
    mismatch_reasons: list[str] = Field(default_factory=list)
    manual_resolution: dict | None = None
    po_quantity: int | None = None
    po_received_quantity: int | None = None
    po_unit_price: Decimal | None = None
    po_line_total: Decimal | None = None
    created_at: datetime
    updated_at: datetime


class WarehouseVendorInvoiceTaxBreakdownRead(BaseModel):
    rate: Decimal
    taxable_amount: Decimal | None = None
    tax_amount: Decimal
    gross_amount: Decimal | None = None


class WarehouseVendorInvoiceRead(BaseModel):
    id: UUID
    purchase_order_id: UUID
    po_number: str
    vendor_id: UUID
    vendor_name: str
    uploaded_by_name: str
    file_name: str
    file_path: str | None = None
    mime_type: str | None = None
    status: WarehouseVendorInvoiceStatus
    invoice_number: str | None = None
    invoice_date: date | None = None
    supplier_name: str | None = None
    subtotal: Decimal | None = None
    tax_total: Decimal | None = None
    grand_total: Decimal | None = None
    tax_breakdown: list[WarehouseVendorInvoiceTaxBreakdownRead] = Field(default_factory=list)
    currency: str
    validation_summary: dict | None = None
    created_at: datetime
    updated_at: datetime
    validated_at: datetime | None = None
    validated_by_name: str | None = None
    lines: list[WarehouseVendorInvoiceLineRead] = Field(default_factory=list)


class WarehouseVendorInvoiceListResponse(BaseModel):
    items: list[WarehouseVendorInvoiceRead]
    total: int


class WarehouseVendorInvoiceLineResolution(BaseModel):
    invoice_line_id: UUID
    purchase_order_item_id: UUID | None = None
    save_alias: bool = False
    # "not_ordered": the invoice line is a product we did not order; it is not received.
    product_decision: str | None = None
    quantity_decision: str | None = None
    effective_received_quantity: Decimal | None = Field(default=None, ge=0)
    shortage_quantity: Decimal | None = Field(default=None, ge=0)
    extra_quantity_accepted: Decimal | None = Field(default=None, ge=0)
    extra_quantity_rejected: Decimal | None = Field(default=None, ge=0)
    price_decision: str | None = None
    effective_unit_price: Decimal | None = Field(default=None, ge=0)
    total_difference_reviewed: bool | None = None
    mark_unresolved: bool = False


class ResolveWarehouseVendorInvoiceRequest(BaseModel):
    lines: list[WarehouseVendorInvoiceLineResolution] = Field(default_factory=list)


class ValidateWarehouseVendorInvoiceRequest(BaseModel):
    mark_review: bool = False


# ─── Phase 3D: Vendor PO Receiving ──────────────────────────────────────────


class VendorReceivingSessionStatus(StrEnum):
    PENDING_LABELS = "PENDING_LABELS"
    LABELS_PRINTED = "LABELS_PRINTED"
    CANCELLED = "CANCELLED"
    # Quantity stock mode: confirmed by voice or in the app; no labels.
    QUANTITY_CONFIRMED = "QUANTITY_CONFIRMED"


class ReceiveVendorPOLineRequest(BaseModel):
    purchase_order_item_id: UUID
    quantity_received: int = Field(ge=0)
    expiry_date: date | None = None
    batch_note: str | None = Field(default=None, max_length=500)
    rejected_quantity: int = Field(default=0, ge=0)
    rejection_reason: str | None = Field(default=None, max_length=80)
    rejection_note: str | None = Field(default=None, max_length=500)
    allow_over_receive: bool = False


class ReceiveVendorPORequest(BaseModel):
    invoice_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)
    lines: list[ReceiveVendorPOLineRequest] = Field(min_length=1)


class WarehouseVendorReceivingLineRead(BaseModel):
    id: UUID
    receiving_session_id: UUID
    purchase_order_item_id: UUID
    warehouse_product_id: UUID
    product_name: str
    display_name: str | None = None
    pack_type: str
    quantity_per_pack: Decimal
    quantity_unit: InventoryUnit
    quantity_received: int
    rejected_quantity: int = 0
    rejection_reason: str | None = None
    rejection_note: str | None = None
    expiry_date: date | None = None
    batch_id: UUID | None = None
    batch_number: str | None = None


class WarehouseVendorReceivingSessionRead(BaseModel):
    id: UUID
    purchase_order_id: UUID
    vendor_id: UUID
    vendor_name: str
    po_number: str
    invoice_id: UUID | None = None
    status: VendorReceivingSessionStatus
    received_at: datetime
    notes: str | None = None
    lines: list[WarehouseVendorReceivingLineRead]
    created_units_count: int
    batch_ids: list[UUID]
    purchase_order: WarehouseVendorPORead


class ReceiveVendorPOResponse(BaseModel):
    receiving_session: WarehouseVendorReceivingSessionRead
    purchase_order: WarehouseVendorPORead
    created_units_count: int
    batch_ids: list[UUID]


class MarkVendorSessionLabelsPrintedResponse(BaseModel):
    receiving_session: WarehouseVendorReceivingSessionRead
    purchase_order: WarehouseVendorPORead


class BarcodePrintRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    price_per_unit: Decimal
    currency: str
    barcode: str
    barcode_type: str


class BranchStockLimitInput(BaseModel):
    branch_id: UUID
    min_stock: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    reorder_point: Decimal = Field(max_digits=10, decimal_places=2)
    max_stock: Decimal = Field(max_digits=10, decimal_places=2)


class BranchStockLimitUpdate(BaseModel):
    min_stock: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    reorder_point: Decimal = Field(max_digits=10, decimal_places=2)
    max_stock: Decimal = Field(max_digits=10, decimal_places=2)


class BranchStockLimitsSaveRequest(BaseModel):
    limits: list[BranchStockLimitInput]


class BranchStockLimitRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    city: str | None = None
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    unit: InventoryUnit
    is_configured: bool
    is_active: bool | None = None
    updated_at: datetime | None = None


class BranchStockLimitsResponse(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    unit: InventoryUnit
    total_branches: int
    configured_branches: int
    limits: list[BranchStockLimitRead]


class StartScanSessionRequest(BaseModel):
    branch_id: UUID
    scan_type: StockScanType
    expected_item_id: UUID | None = None
    onboarding_id: UUID | None = None


class StartScanSessionResponse(BaseModel):
    session_id: UUID
    branch_id: UUID
    scan_type: StockScanType
    status: StockScanSessionStatus
    started_at: datetime
    total_items_expected: int
    total_items_scanned: int
    total_units_scanned: int = 0
    total_product_types_scanned: int = 0
    expected_item_id: UUID | None = None
    expected_item_name: str | None = None
    onboarding_id: UUID | None = None


class StockScanUnitRead(BaseModel):
    inventory_unit_id: UUID
    unit_barcode: str
    sequence_number: int
    scanned_at: datetime
    scanned_by_name: str


class StockScanItemRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    barcode: str | None = None
    is_scanned: bool
    quantity_scanned: Decimal | None = None
    calculated_stock_quantity: Decimal | None = None
    units_scanned_count: int = 0
    scanned_units: list[StockScanUnitRead] = Field(default_factory=list)
    scanned_at: datetime | None = None
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    current_quantity: Decimal | None = None
    stock_status: BranchStockStatus


class StockScanSessionRead(BaseModel):
    session_id: UUID
    branch_id: UUID
    branch_name: str
    scan_type: StockScanType
    status: StockScanSessionStatus
    started_by_name: str
    started_at: datetime
    completed_by_name: str | None = None
    completed_at: datetime | None = None
    total_items_expected: int
    total_items_scanned: int
    total_units_scanned: int = 0
    total_product_types_scanned: int = 0
    expected_item_id: UUID | None = None
    expected_item_name: str | None = None
    onboarding_id: UUID | None = None
    items: list[StockScanItemRead]


class RecordStockScanRequest(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)
    quantity: Decimal | None = Field(
        default=None,
        gt=0,
        max_digits=10,
        decimal_places=2,
    )


class StockAlertRead(BaseModel):
    status: BranchStockStatus
    message: str


class RecordStockScanResponse(BaseModel):
    inventory_unit_id: UUID
    unit_barcode: str
    product_barcode: str
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    sequence_number: int
    quantity_scanned: Decimal
    scanned_units_count_for_item: int
    calculated_stock_quantity: Decimal
    calculated_stock_quantity_for_item: Decimal
    total_items_scanned: int
    total_unique_units_scanned: int
    items_remaining: int
    message: str
    stock_alert: StockAlertRead | None = None


class InventoryConsumedUnitRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str | None = None
    item_id: UUID
    item_name: str
    inventory_unit_id: UUID
    unit_barcode: str
    scan_session_id: UUID | None = None
    scan_type: StockScanType
    consumed_by_name: str
    consumed_at: datetime
    reason: str | None = None
    note: str | None = None
    reversed_at: datetime | None = None
    reversed_by_name: str | None = None
    reversal_reason: str | None = None


class ReverseConsumedUnitsRequest(BaseModel):
    consumed_record_ids: list[UUID]
    restore_branch_id: UUID
    reason: str = Field(..., min_length=1, max_length=2000)


class ReversedConsumedUnitRead(BaseModel):
    consumed_record_id: UUID
    inventory_unit_id: UUID
    unit_barcode: str
    from_branch_id: UUID
    from_branch_name: str
    restored_branch_id: UUID
    restored_branch_name: str
    item_id: UUID
    item_name: str
    reversed_at: datetime
    reversed_by_name: str
    reason: str


class ReverseConsumedUnitsResponse(BaseModel):
    message: str
    reversed_count: int
    restored_branch_id: UUID
    restored_branch_name: str
    affected_items: list[str]
    reversed_units: list[ReversedConsumedUnitRead]


class InventoryScanVarianceMissingUnitRead(BaseModel):
    id: UUID
    item_id: UUID
    item_name: str
    unit_barcode: str
    inventory_unit_id: UUID


class InventoryScanVarianceRead(BaseModel):
    id: UUID
    branch_id: UUID
    scan_session_id: UUID
    scan_type: StockScanType
    status: InventoryScanVarianceStatus
    item_id: UUID
    item_name: str
    expected_units: int
    scanned_units: int
    missing_units: int
    expected_quantity: Decimal
    scanned_quantity: Decimal
    missing_quantity: Decimal
    confirmed_by_name: str | None = None
    confirmed_at: datetime | None = None
    reason: str | None = None
    missing_unit_barcodes: list[str] = Field(default_factory=list)
    missing_units_list: list[InventoryScanVarianceMissingUnitRead] = Field(default_factory=list)


class ScanVarianceConsumptionReasonType(StrEnum):
    CONSUMED = "CONSUMED"
    MISSING = "MISSING"
    OTHER = "OTHER"


class ConfirmScanVarianceConsumptionRequest(BaseModel):
    variance_ids: list[UUID] | None = None
    consume_all: bool = False
    reason_type: ScanVarianceConsumptionReasonType | None = None
    reason_note: str | None = Field(default=None, max_length=2000)
    reason: str | None = Field(default=None, max_length=2000)


class ConfirmScanVarianceConsumptionResponse(BaseModel):
    message: str
    consumed_units: list[InventoryConsumedUnitRead]
    variances: list[InventoryScanVarianceRead]


class ConsumedUnitsResponse(BaseModel):
    items: list[InventoryConsumedUnitRead]
    total_count: int
    page: int | None = None
    limit: int | None = None


class CompleteStockScanResponse(BaseModel):
    session_id: UUID
    status: StockScanSessionStatus
    completed_at: datetime
    updated_stock_count: int
    critical_items: int
    low_items: int
    suggested_items: int
    cart_ready: bool = False
    replenishment_cart_id: UUID | None = None
    replenishment_items_count: int = 0
    variances: list[InventoryScanVarianceRead] = Field(default_factory=list)
    has_pending_variance: bool = False


class BranchStockLevelRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    price_per_unit: Decimal
    current_quantity: Decimal | None = None
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    status: BranchStockStatus
    last_scanned_at: datetime | None = None
    last_scan_type: StockScanType | None = None
    last_scanned_by_name: str | None = None
    limits_configured: bool


class BranchStockSummaryRead(BaseModel):
    good_count: int
    suggested_count: int
    low_count: int
    critical_count: int
    out_of_stock_count: int
    unknown_count: int


class BranchStockLevelsResponse(BaseModel):
    branch_id: UUID
    branch_name: str
    levels: list[BranchStockLevelRead]
    summary: BranchStockSummaryRead


class BranchItemUnitTraceRead(BaseModel):
    inventory_unit_id: UUID
    unit_barcode: str
    item_id: UUID
    item_name: str
    pack_size: Decimal
    unit: InventoryUnit
    status: InventoryUnitStatus
    current_location: InventoryUnitLocation
    expiry_date: date | None = None
    days_to_expiry: int | None = None
    batch_id: UUID | None = None
    batch_number: str | None = None
    warehouse_received_at: datetime | None = None
    received_at_branch: datetime | None = None
    received_by_name: str | None = None
    receiving_session_id: UUID | None = None
    order_id: UUID | None = None
    po_number: str | None = None
    package_code: str | None = None
    packed_at: datetime | None = None
    packed_by_name: str | None = None
    dispatched_at: datetime | None = None
    delivery_person_name: str | None = None
    last_seen_scan_at: datetime | None = None
    last_seen_scan_type: StockScanType | None = None


class BranchItemUnitTraceResponse(BaseModel):
    branch_id: UUID
    item_id: UUID
    item_name: str
    pack_size: Decimal
    unit: InventoryUnit
    current_quantity: Decimal
    available_units_count: int
    expiring_soon_count: int
    oldest_received_at: datetime | None = None
    last_updated: datetime | None = None
    units: list[BranchItemUnitTraceRead]


class BranchReplenishmentCartItemRead(BaseModel):
    id: UUID
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    trigger_type: ReplenishmentTriggerType
    stock_status: BranchStockStatus | None = None
    current_quantity: Decimal
    waiting_for_arrival_units: int = 0
    waiting_for_arrival_quantity: Decimal = Decimal("0")
    effective_quantity: Decimal = Decimal("0")
    waiting_order_refs: list[str] = Field(default_factory=list)
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    suggested_units: int
    manager_units: int
    covered_quantity: Decimal
    item_note: str | None = None
    is_removed: bool
    recommended_vendor_id: UUID | None = None
    recommended_vendor_name: str | None = None
    recommended_vendor_price_id: UUID | None = None
    recommended_unit_price: Decimal | None = None
    recommended_currency: str | None = None


class BranchReplenishmentWaitingCoveredItemRead(BaseModel):
    item_id: UUID
    item_name: str
    current_quantity: Decimal
    waiting_for_arrival_quantity: Decimal
    effective_quantity: Decimal
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    unit: InventoryUnit
    waiting_order_refs: list[str] = Field(default_factory=list)


class BranchReplenishmentCartRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    status: ReplenishmentCartStatus
    generated_from_scan_session_id: UUID | None = None
    generated_at: datetime
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    submitted_order_id: UUID | None = None
    submitted_order_number: str | None = None
    submitted_at: datetime | None = None
    submitted_total_po_value: Decimal | None = None
    submitted_currency: str | None = None
    notes: str | None = None
    items: list[BranchReplenishmentCartItemRead]
    active_items_count: int
    required_count: int
    suggested_count: int
    removed_count: int
    estimated_covered_quantity: Decimal | None = None
    waiting_covered_items: list[BranchReplenishmentWaitingCoveredItemRead] = Field(default_factory=list)


class BranchReplenishmentCartResponse(BaseModel):
    cart: BranchReplenishmentCartRead | None = None
    message: str
    waiting_covered_items: list[BranchReplenishmentWaitingCoveredItemRead] = Field(default_factory=list)


class BranchInventoryInitializeEmptyResponse(BaseModel):
    message: str
    cart: BranchReplenishmentCartRead | None = None
    waiting_covered_items: list[BranchReplenishmentWaitingCoveredItemRead] = Field(default_factory=list)


class BranchInventoryItemOnboardingRead(BaseModel):
    onboarding_id: UUID
    branch_id: UUID
    item_id: UUID
    item_name: str
    pack_size: Decimal
    unit: InventoryUnit
    min_stock: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    status: BranchInventoryItemOnboardingStatus
    created_at: datetime


class BranchInventoryItemOnboardingListResponse(BaseModel):
    items: list[BranchInventoryItemOnboardingRead]


class AddOnboardingItemToCartResponse(BaseModel):
    cart: BranchReplenishmentCartRead | None = None
    waiting_covered_items: list[BranchReplenishmentWaitingCoveredItemRead] = Field(default_factory=list)
    message: str


class UpdateCartItemRequest(BaseModel):
    manager_units: int = Field(ge=0)
    item_note: str | None = Field(default=None, max_length=2000)
    is_removed: bool | None = None


class BulkUpdateCartItemRequest(BaseModel):
    cart_item_id: UUID
    manager_units: int = Field(ge=0)
    item_note: str | None = Field(default=None, max_length=2000)
    is_removed: bool | None = None


class BulkUpdateCartRequest(BaseModel):
    items: list[BulkUpdateCartItemRequest]


class GenerateCartResponse(BaseModel):
    cart: BranchReplenishmentCartRead | None = None
    generated_count: int
    required_count: int
    suggested_count: int
    message: str
    waiting_covered_items: list[BranchReplenishmentWaitingCoveredItemRead] = Field(default_factory=list)


class InventoryOrderItemRead(BaseModel):
    id: UUID
    item_id: UUID
    item_name: str
    pack_description: str | None = None
    pack_size: Decimal
    unit: InventoryUnit
    requested_units: int
    requested_quantity: Decimal
    unit_price: Decimal | None = None
    line_total: Decimal
    currency: str = "EUR"
    current_branch_quantity: Decimal | None = None
    reorder_point: Decimal | None = None
    max_stock: Decimal | None = None
    trigger_type: ReplenishmentTriggerType | None = None
    item_note: str | None = None
    status: InventoryOrderStatus
    packed_units: int = 0
    packed_quantity: Decimal = Decimal("0")
    shortage_units: int = 0
    shortage_quantity: Decimal = Decimal("0")
    packing_status: InventoryOrderStatus | None = None


class InventoryOrderRead(BaseModel):
    id: UUID
    order_number: str
    po_number: str | None = None
    branch_id: UUID
    branch_name: str
    source_cart_id: UUID
    status: InventoryOrderStatus
    submitted_by_name: str
    submitted_at: datetime
    notes: str | None = None
    items_count: int
    total_requested_units: int
    total_po_value: Decimal
    currency: str = "EUR"
    packed_at: datetime | None = None
    packed_by_name: str | None = None
    master_barcode: str | None = None
    packing_shortage_reason: str | None = None
    dispatch_id: UUID | None = None
    dispatched_at: datetime | None = None
    dispatched_by_name: str | None = None
    delivery_person_name: str | None = None
    expected_delivery_at: datetime | None = None
    dispatch_note: str | None = None
    dispatch_status: InventoryDispatchStatus | None = None
    received_at: datetime | None = None
    received_by_name: str | None = None
    receiving_status: InventoryReceivingSessionStatus | None = None
    discrepancy_case_id: UUID | None = None
    discrepancy_case_number: str | None = None
    receiving_missing_reason: str | None = None
    cancellation_reason: str | None = None
    cancelled_at: datetime | None = None
    cancelled_by_name: str | None = None
    created_at: datetime
    items: list[InventoryOrderItemRead] | None = None


class InventoryPackingOrderItemRead(BaseModel):
    order_item_id: UUID
    item_id: UUID
    item_name: str
    pack_description: str | None = None
    pack_size: Decimal
    unit: InventoryUnit
    requested_units: int
    packed_units: int
    remaining_units: int
    shortage_units: int
    requested_quantity: Decimal
    packed_quantity: Decimal
    shortage_quantity: Decimal
    status: InventoryOrderStatus


class InventoryPackedUnitRead(BaseModel):
    id: UUID
    inventory_unit_id: UUID
    unit_barcode: str
    item_id: UUID
    item_name: str
    scanned_by_name: str
    scanned_at: datetime


class InventoryPackingSessionRead(BaseModel):
    id: UUID
    order_id: UUID
    order_number: str
    po_number: str
    branch_id: UUID
    branch_name: str
    status: PackingSessionStatus
    started_by_name: str
    started_at: datetime
    completed_by_name: str | None = None
    completed_at: datetime | None = None
    is_shortage_close: bool
    shortage_reason: str | None = None
    master_barcode: str | None = None
    package_number: int
    packed_units_count: int
    requested_units_count: int
    completion_percentage: Decimal
    items: list[InventoryPackingOrderItemRead]
    packed_units: list[InventoryPackedUnitRead] | None = None


class StartPackingResponse(BaseModel):
    session: InventoryPackingSessionRead
    message: str


class RecordPackingScanRequest(BaseModel):
    barcode: str = Field(min_length=1, max_length=128)


class RecordPackingScanResponse(BaseModel):
    session: InventoryPackingSessionRead
    accepted: bool
    message: str
    scanned_unit: InventoryPackedUnitRead | None = None


class CompletePackingRequest(BaseModel):
    shortage_reason: str | None = Field(default=None, max_length=2000)


class CompletePackingResponse(BaseModel):
    order: InventoryOrderRead
    session: InventoryPackingSessionRead
    master_barcode: str
    message: str


class DispatchInventoryOrderRequest(BaseModel):
    delivery_person_name: str | None = Field(default=None, max_length=255)
    expected_delivery_at: datetime | None = None
    dispatch_note: str | None = Field(default=None, max_length=2000)


class InventoryDispatchRead(BaseModel):
    id: UUID
    order_id: UUID
    po_number: str
    branch_id: UUID
    branch_name: str
    master_barcode: str
    status: InventoryDispatchStatus
    dispatched_by_name: str
    dispatched_at: datetime
    delivery_person_name: str | None = None
    expected_delivery_at: datetime | None = None
    dispatch_note: str | None = None
    received_by_name: str | None = None
    received_at: datetime | None = None


class DispatchInventoryOrderResponse(BaseModel):
    order: InventoryOrderRead
    dispatch: InventoryDispatchRead
    message: str


class StartReceivingRequest(BaseModel):
    master_barcode: str = Field(min_length=1, max_length=128)


class InventoryReceivingOrderItemRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str | None = None
    pack_size: Decimal
    unit: InventoryUnit
    expected_units: int
    received_units: int
    remaining_units: int
    expected_quantity: Decimal
    received_quantity: Decimal
    remaining_quantity: Decimal
    remaining_unit_barcodes: list[str] = Field(default_factory=list)


class InventoryReceivedUnitRead(BaseModel):
    id: UUID
    inventory_unit_id: UUID
    unit_barcode: str
    item_id: UUID
    item_name: str
    received_by_name: str
    received_at: datetime


class InventoryReceivingMissingUnitRead(BaseModel):
    id: UUID
    inventory_unit_id: UUID
    unit_barcode: str
    item_id: UUID
    item_name: str
    marked_missing_at: datetime
    status: str = "MISSING"
    restored_at: datetime | None = None
    restored_by_name: str | None = None


class InventoryReceivingDiscrepancyCaseRead(BaseModel):
    id: UUID
    case_number: str
    order_id: UUID
    po_number: str
    branch_id: UUID
    branch_name: str
    status: InventoryReceivingDiscrepancyStatus
    reason: str
    expected_units: int
    received_units: int
    missing_units: int
    created_by_name: str
    created_at: datetime
    resolved_by_name: str | None = None
    resolved_at: datetime | None = None
    resolution_note: str | None = None
    branch_scan_requested_at: datetime | None = None
    branch_scan_requested_by_name: str | None = None
    branch_scan_reason_type: DiscrepancyBranchScanReasonType | None = None
    branch_scan_reason_note: str | None = None
    missing_unit_barcodes: list[str] = Field(default_factory=list)
    missing_units_list: list[InventoryReceivingMissingUnitRead] = Field(default_factory=list)


class InventoryReceivingDiscrepancyCaseListResponse(BaseModel):
    items: list[InventoryReceivingDiscrepancyCaseRead]
    total_count: int


class UpdateReceivingDiscrepancyStatusRequest(BaseModel):
    status: InventoryReceivingDiscrepancyStatus
    resolution_note: str | None = Field(default=None, max_length=2000)


class RequestDiscrepancyBranchScanRequest(BaseModel):
    reason_type: DiscrepancyBranchScanReasonType
    reason_note: str | None = Field(default=None, max_length=2000)


class BranchScanFoundDiscrepancyUnitRequest(BaseModel):
    unit_barcode: str = Field(min_length=1, max_length=128)


class BranchScanFoundDiscrepancyUnitResponse(BaseModel):
    case: InventoryReceivingDiscrepancyCaseRead
    restored_unit: InventoryReceivingMissingUnitRead
    message: str


class InventoryReceivingSessionRead(BaseModel):
    id: UUID
    order_id: UUID
    po_number: str
    dispatch_id: UUID
    branch_id: UUID
    branch_name: str
    master_barcode: str
    status: InventoryReceivingSessionStatus
    started_by_name: str
    started_at: datetime
    completed_by_name: str | None = None
    completed_at: datetime | None = None
    is_discrepancy_close: bool
    missing_reason: str | None = None
    expected_units_count: int
    received_units_count: int
    remaining_units_count: int
    completion_percentage: Decimal
    items: list[InventoryReceivingOrderItemRead]
    received_units: list[InventoryReceivedUnitRead]
    missing_units: list[InventoryReceivingMissingUnitRead] = Field(default_factory=list)
    discrepancy_case: InventoryReceivingDiscrepancyCaseRead | None = None


class StartReceivingResponse(BaseModel):
    session: InventoryReceivingSessionRead
    message: str


class RecordReceivingScanRequest(BaseModel):
    barcode: str = Field(min_length=1, max_length=128)


class RecordReceivingScanResponse(BaseModel):
    session: InventoryReceivingSessionRead
    accepted: bool
    message: str
    received_unit: InventoryReceivedUnitRead | None = None


class CompleteReceivingRequest(BaseModel):
    close_with_missing: bool = False
    missing_reason: str | None = Field(default=None, max_length=2000)


class CompleteReceivingResponse(BaseModel):
    order: InventoryOrderRead
    session: InventoryReceivingSessionRead
    discrepancy_case: InventoryReceivingDiscrepancyCaseRead | None = None
    message: str


class MasterBarcodeRead(BaseModel):
    master_barcode: str
    po_number: str
    branch_name: str
    packed_at: datetime | None = None
    packed_by_name: str | None = None
    total_packed_units: int
    package_number: int
    items: list[InventoryPackingOrderItemRead]


class SubmitReplenishmentCartRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=2000)


class SubmitReplenishmentCartResponse(BaseModel):
    order: InventoryOrderRead | None = None
    direct_purchase_orders: list[WarehouseVendorPORead] = Field(default_factory=list)
    cart: BranchReplenishmentCartRead
    message: str
    # Orders that could not be emailed to their vendor, and why (no address, mail failed).
    vendor_email_notes: list[str] = Field(default_factory=list)


class InventoryOrderListResponse(BaseModel):
    items: list[InventoryOrderRead]
    total: int
    page: int
    limit: int
    total_pages: int


class TodayScanStateRead(BaseModel):
    completed: bool
    in_progress: bool
    session_id: UUID | None = None
    completed_at: datetime | None = None
    completed_by_name: str | None = None


class TodayQuickScanStateRead(BaseModel):
    count: int
    in_progress: bool
    session_id: UUID | None = None
    last_completed_at: datetime | None = None
    last_completed_by_name: str | None = None


class TodayScanStatusResponse(BaseModel):
    branch_id: UUID
    branch_name: str
    initial_load_scan: TodayScanStateRead | None = None
    opening_scan: TodayScanStateRead
    quick_scans: TodayQuickScanStateRead
    stock_adds: TodayQuickScanStateRead | None = None
    closing_scan: TodayScanStateRead
    has_stock_levels: bool = False
    has_completed_scan_history: bool = False
    has_branch_units: bool = False
    can_initial_load: bool = False
    branch_inventory_initialized: bool = False
    needs_initial_setup: bool = False


class CancelInventoryOrderRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)


class GenerateInventoryUnitsRequest(BaseModel):
    item_id: UUID
    quantity: int = Field(ge=1, le=500)
    received_date: date | None = None
    expiry_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)


class InventoryUnitRead(BaseModel):
    id: UUID
    unit_barcode: str
    product_barcode: str
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    sequence_number: int
    batch_id: UUID
    batch_number: str
    status: InventoryUnitStatus
    current_location: InventoryUnitLocation
    branch_id: UUID | None = None
    branch_name: str | None = None
    received_at: datetime
    received_by_name: str
    expiry_date: date | None = None
    consumed_at: datetime | None = None
    retired_at: datetime | None = None
    retired_reason: str | None = None
    notes: str | None = None


class InventoryBatchRead(BaseModel):
    id: UUID
    batch_number: str
    item_id: UUID
    item_name: str
    product_barcode: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    quantity_received: int
    unit_barcode_start: str
    unit_barcode_end: str
    sequence_start: int
    sequence_end: int
    received_date: date
    expiry_date: date | None = None
    received_by_name: str
    labels_printed: bool
    labels_printed_at: datetime | None = None
    created_at: datetime
    units_remaining: int | None = None
    units: list[InventoryUnitRead] | None = None


class GenerateInventoryUnitsResponse(BaseModel):
    batch: InventoryBatchRead
    generated_units: list[InventoryUnitRead]
    sequence_start: int
    sequence_end: int
    unit_barcode_start: str
    unit_barcode_end: str


class UnitLookupResponse(BaseModel):
    unit: InventoryUnitRead


class LabelDataUnit(BaseModel):
    unit_id: UUID | None = None
    unit_barcode: str
    product_barcode: str
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    quantity_represented: int = 1
    received_date: date
    expiry_date: date | None = None
    batch_id: UUID | None = None
    batch_number: str
    receiving_session_id: UUID | None = None
    po_number: str | None = None
    vendor_name: str | None = None
    status: InventoryUnitStatus | None = None
    current_location: InventoryUnitLocation | None = None


class LabelDataResponse(BaseModel):
    batch_id: UUID
    batch_number: str
    item_name: str
    product_barcode: str
    quantity: int
    labels: list[LabelDataUnit]


class ReceivingSessionLabelDataResponse(BaseModel):
    receiving_session_id: UUID
    po_number: str
    vendor_name: str
    total_labels: int
    labels: list[LabelDataUnit]


class InventoryUnitsListResponse(BaseModel):
    items: list[InventoryUnitRead]
    total: int
    page: int
    limit: int
    total_pages: int


class WarehouseMovedOutSummary(BaseModel):
    total_moved_out: int
    packed_count: int
    in_transit_count: int
    at_branch_count: int
    consumed_count: int
    issue_count: int


class WarehouseMovedOutUnitRead(BaseModel):
    unit_id: UUID
    unit_barcode: str
    item_id: UUID
    item_name: str
    display_name: str | None = None
    pack_size: Decimal
    unit: InventoryUnit
    pack_description: str | None = None
    product_barcode: str
    batch_id: UUID
    batch_number: str
    warehouse_received_at: datetime
    warehouse_received_by_name: str
    labels_printed_at: datetime | None = None
    expiry_date: date | None = None
    packed_at: datetime | None = None
    packed_by_name: str | None = None
    packing_session_id: UUID | None = None
    order_id: UUID | None = None
    order_number: str | None = None
    dispatched_at: datetime | None = None
    dispatched_by_name: str | None = None
    delivery_person: str | None = None
    destination_branch_id: UUID | None = None
    destination_branch_name: str | None = None
    branch_received_at: datetime | None = None
    branch_received_by_name: str | None = None
    discrepancy_case_id: UUID | None = None
    discrepancy_case_number: str | None = None
    missing_marked_at: datetime | None = None
    missing_restored_at: datetime | None = None
    missing_restored_by_name: str | None = None
    consumed_at: datetime | None = None
    consumed_by_name: str | None = None
    consumption_reason: str | None = None
    consumption_scan_type: StockScanType | None = None
    consumption_reversed: bool = False
    reversal_reason: str | None = None
    reversed_at: datetime | None = None
    reversed_by_name: str | None = None
    current_status: InventoryUnitStatus
    current_location: InventoryUnitLocation
    current_branch_id: UUID | None = None
    current_branch_name: str | None = None
    lifecycle_stage: str
    last_event_at: datetime


class WarehouseMovedOutUnitsResponse(BaseModel):
    items: list[WarehouseMovedOutUnitRead]
    total: int
    page: int
    limit: int
    total_pages: int
    summary: WarehouseMovedOutSummary


# ─── Branch Direct Procurement ───────────────────────────────────────────────


class BranchProcurementProductRead(BaseModel):
    item_id: UUID
    item_name: str
    pack_description: str
    pack_size: Decimal
    unit: InventoryUnit
    price_per_unit: Decimal
    currency: str
    active_vendor_prices: list[WarehouseProcurementVendorPriceRead]


class BranchProcurementProductsResponse(BaseModel):
    items: list[BranchProcurementProductRead]
    total: int


class AddItemToBranchCartRequest(BaseModel):
    item_id: UUID
    quantity: int = Field(ge=1)
    vendor_price_id: UUID | None = None


class AddItemToBranchCartResponse(BaseModel):
    message: str
    cart: BranchReplenishmentCartRead


class CreateBranchVendorPOFromCartResponse(BaseModel):
    message: str
    purchase_order: WarehouseVendorPORead
    cart: BranchReplenishmentCartRead
    vendor_emailed: bool = False
    # Why it was not emailed (no address, mail failed), for the manager to act on.
    vendor_email_note: str | None = None


class EmailVendorPOResponse(BaseModel):
    vendor_emailed: bool
    vendor_email_note: str | None = None
    purchase_order: WarehouseVendorPORead
