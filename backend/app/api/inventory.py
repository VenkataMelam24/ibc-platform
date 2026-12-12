from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, Response
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles, require_warehouse_setup_access
from app.models.user import User, UserRole
from app.services.app_settings_service import is_warehouse_enabled
from app.schemas.inventory import (
    EmailVendorPOResponse,
    BarcodePrintRead,
    AddOnboardingItemToCartResponse,
    AddWarehouseProcurementCartItemRequest,
    BranchInventoryItemOnboardingListResponse,
    BranchInventoryItemOnboardingRead,
    BranchInventoryInitializeEmptyResponse,
    BranchItemUnitTraceResponse,
    BranchReplenishmentCartRead,
    BranchReplenishmentCartResponse,
    CancelInventoryOrderRequest,
    BranchStockLevelsResponse,
    BranchStockLimitRead,
    BranchStockLimitsResponse,
    BranchStockLimitsSaveRequest,
    BranchStockLimitUpdate,
    BulkUpdateCartRequest,
    ConfirmScanVarianceConsumptionRequest,
    ConfirmScanVarianceConsumptionResponse,
    CompleteStockScanResponse,
    CompletePackingRequest,
    CompletePackingResponse,
    CompleteReceivingRequest,
    CompleteReceivingResponse,
    BranchScanFoundDiscrepancyUnitRequest,
    BranchScanFoundDiscrepancyUnitResponse,
    CreateWarehouseVendorPOFromCartRequest,
    CreateWarehouseVendorPOFromCartResponse,
    ReceiveVendorPORequest,
    ReceiveVendorPOResponse,
    WarehouseVendorReceivingSessionRead,
    MarkVendorSessionLabelsPrintedResponse,
    ReceivingSessionLabelDataResponse,
    DispatchInventoryOrderRequest,
    DispatchInventoryOrderResponse,
    ConsumedUnitsResponse,
    GenerateCartResponse,
    GenerateInventoryUnitsRequest,
    GenerateInventoryUnitsResponse,
    InventoryBatchRead,
    InventoryDispatchRead,
    InventoryOrderListResponse,
    InventoryOrderRead,
    InventoryOrderStatus,
    InventoryPackingSessionRead,
    InventoryReceivingDiscrepancyCaseRead,
    InventoryReceivingDiscrepancyCaseListResponse,
    InventoryReceivingDiscrepancyStatus,
    InventoryReceivingSessionRead,
    InventoryScanVarianceRead,
    InventoryItemCreate,
    InventoryItemRead,
    InventoryItemsListResponse,
    InventoryItemStatusUpdate,
    InventoryItemUpdate,
    LinkableBranchInventoryItemsResponse,
    LinkWarehouseProductBranchItemRequest,
    InventoryVendorCreate,
    InventoryVendorListResponse,
    InventoryVendorProductPriceCreate,
    InventoryVendorProductPriceListResponse,
    InventoryVendorProductPriceRead,
    InventoryVendorProductPriceUpdate,
    InventoryVendorPriceHistoryListResponse,
    InventoryVendorRead,
    InventoryVendorUpdate,
    InventoryUnitsListResponse,
    InventoryUnitRead,
    InventoryUnitStatus,
    LabelDataResponse,
    MasterBarcodeRead,
    RecordStockScanRequest,
    RecordStockScanResponse,
    RecordPackingScanRequest,
    RecordPackingScanResponse,
    RecordReceivingScanRequest,
    RecordReceivingScanResponse,
    ReverseConsumedUnitsRequest,
    ReverseConsumedUnitsResponse,
    RequestDiscrepancyBranchScanRequest,
    StartScanSessionRequest,
    StartScanSessionResponse,
    StartPackingResponse,
    StartReceivingRequest,
    StartReceivingResponse,
    StockScanType,
    StockScanSessionRead,
    SubmitReplenishmentCartRequest,
    SubmitReplenishmentCartResponse,
    TodayScanStatusResponse,
    UnitLookupResponse,
    UpdateReceivingDiscrepancyStatusRequest,
    UpdateCartItemRequest,
    UpdateWarehouseProcurementCartItemRequest,
    WarehouseProcurementCartRead,
    WarehouseProcurementProductsResponse,
    RegenerateWarehouseProcurementCartResponse,
    WarehouseLiveInventoryResponse,
    WarehouseQuickScanBarcodeRequest,
    WarehouseQuickScanConfirmRequest,
    WarehouseQuickScanConfirmResponse,
    WarehouseQuickScanResult,
    WarehouseQuickScanSessionRead,
    WarehouseQuickScanSummary,
    WarehouseReorderSuggestionsResponse,
    WarehouseMovedOutUnitsResponse,
    WarehouseMadeProductsResponse,
    WarehouseVendorPOListResponse,
    WarehouseVendorPORead,
    WarehouseVendorPOStatus,
    ResolveWarehouseVendorInvoiceRequest,
    ValidateWarehouseVendorInvoiceRequest,
    WarehouseVendorInvoiceListResponse,
    WarehouseVendorInvoiceRead,
    WarehouseSetupProductCreate,
    WarehouseSetupProductListResponse,
    WarehouseSetupProductRead,
    WarehouseSetupProductUpdate,
    WarehouseProductAliasCreate,
    WarehouseProductAliasListResponse,
    WarehouseProductAliasRead,
    WarehouseProductAliasUpdate,
    CreateBranchVendorPOFromCartResponse,
    BranchProcurementProductsResponse,
    AddItemToBranchCartRequest,
    AddItemToBranchCartResponse,
)
from app.services.inventory_service import (
    resend_branch_vendor_po_email,
    bulk_update_replenishment_cart,
    cancel_inventory_order,
    cancel_stock_scan_session,
    clear_replenishment_cart,
    complete_stock_scan_session,
    complete_inventory_packing_session,
    complete_inventory_receiving_session,
    create_inventory_item,
    create_inventory_vendor,
    create_inventory_vendor_product_price,
    create_warehouse_vendor_po_from_cart,
    create_warehouse_product_alias,
    create_warehouse_setup_product,
    add_warehouse_procurement_cart_item,
    confirm_scan_variance_consumption,
    dispatch_inventory_order_to_branch,
    branch_scan_found_discrepancy_unit,
    debug_branch_item_unit_state,
    generate_replenishment_cart_for_branch,
    generate_inventory_units,
    get_available_item_units,
    list_warehouse_moved_out_units,
    get_branch_item_unit_traceability,
    get_branch_stock_levels,
    get_inventory_batch,
    get_item_branch_limits,
    get_item_batches,
    get_item_units,
    get_inventory_item,
    get_inventory_item_barcode,
    get_inventory_label_data,
    generate_vendor_po_pdf,
    receive_vendor_po,
    get_vendor_receiving_session,
    get_vendor_receiving_session_label_data,
    mark_vendor_receiving_session_labels_printed,
    get_inventory_order,
    get_inventory_dispatch_for_order,
    get_inventory_receiving_session,
    get_active_packing_session_for_order,
    add_onboarding_item_to_cart,
    get_admin_consumed_units,
    get_order_discrepancy_case,
    list_receiving_discrepancy_cases,
    get_order_receiving_session,
    get_current_replenishment_cart,
    get_consumed_units_for_branch,
    initialize_branch_inventory_empty,
    get_inventory_packing_session,
    get_master_barcode_data,
    get_stock_scan_session,
    get_today_scan_status,
    get_warehouse_procurement_cart,
    list_warehouse_reorder_suggestions,
    get_warehouse_vendor_purchase_order,
    get_warehouse_vendor_invoice,
    get_pending_scan_variances_for_branch,
    get_pending_branch_item_onboarding,
    lookup_inventory_unit_by_barcode,
    mark_onboarding_stock_loaded,
    mark_replenishment_cart_reviewed,
    mark_inventory_batch_labels_printed,
    list_inventory_items,
    list_linkable_branch_inventory_items,
    list_warehouse_made_products,
    list_warehouse_live_inventory,
    list_inventory_orders,
    list_inventory_vendors,
    list_inventory_vendor_product_prices,
    list_inventory_vendor_price_history,
    list_warehouse_product_aliases,
    list_warehouse_procurement_products,
    list_warehouse_vendor_purchase_orders,
    list_warehouse_vendor_invoices,
    list_warehouse_setup_products,
    record_stock_scan,
    record_inventory_packing_scan,
    record_inventory_receiving_scan,
    reverse_consumed_units,
    request_discrepancy_branch_scan,
    save_item_branch_limits,
    start_stock_scan_session,
    start_inventory_packing_session,
    start_inventory_receiving_session,
    submit_replenishment_cart_to_head_office,
    update_receiving_discrepancy_case_status,
    update_replenishment_cart_item,
    update_single_branch_limit,
    update_inventory_item,
    update_inventory_item_status,
    update_inventory_vendor,
    update_inventory_vendor_product_price,
    remove_warehouse_setup_product_image,
    remove_warehouse_procurement_cart_item,
    clear_warehouse_procurement_cart,
    cancel_warehouse_quick_scan_session,
    confirm_warehouse_quick_scan_missing,
    regenerate_warehouse_reorder_cart,
    get_warehouse_quick_scan_summary,
    update_warehouse_procurement_cart_item,
    update_warehouse_setup_product_image,
    update_warehouse_product_alias,
    update_warehouse_setup_product,
    link_warehouse_product_to_branch_inventory_item,
    upload_warehouse_vendor_invoice,
    resolve_warehouse_vendor_invoice,
    validate_warehouse_vendor_invoice,
    record_warehouse_quick_scan_barcode,
    start_warehouse_quick_scan_session,
    list_branch_procurement_products,
    add_item_to_branch_procurement_cart,
    create_branch_vendor_po_from_cart,
    list_branch_vendor_purchase_orders,
    get_branch_vendor_purchase_order,
    receive_branch_vendor_po,
    get_branch_vendor_receiving_session,
    get_branch_vendor_receiving_session_label_data,
    mark_branch_vendor_receiving_session_labels_printed,
    upload_branch_vendor_invoice,
    list_branch_vendor_invoices,
    get_branch_vendor_invoice,
    resolve_branch_vendor_invoice,
    validate_branch_vendor_invoice,
)


router = APIRouter(prefix="/api/inventory", tags=["inventory"])


@router.get("/debug/branch/{branch_id}/item/{item_id}/unit-state")
def read_branch_item_unit_state_debug(
    branch_id: UUID,
    item_id: UUID,
    order_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> dict:
    return debug_branch_item_unit_state(db, current_user, branch_id, item_id, order_id)


@router.post(
    "/units/generate",
    response_model=GenerateInventoryUnitsResponse,
)
def generate_units(
    payload: GenerateInventoryUnitsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> GenerateInventoryUnitsResponse:
    _require_warehouse_enabled(db)
    return generate_inventory_units(db, current_user, payload)


@router.get(
    "/warehouse-made/products",
    response_model=WarehouseMadeProductsResponse,
)
def read_warehouse_made_products(
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseMadeProductsResponse:
    return list_warehouse_made_products(db, current_user, search)


@router.get(
    "/units/batch/{batch_id}",
    response_model=InventoryBatchRead,
)
def read_unit_batch(
    batch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryBatchRead:
    return get_inventory_batch(db, current_user, batch_id)


@router.post(
    "/units/batch/{batch_id}/mark-labels-printed",
    response_model=InventoryBatchRead,
)
def mark_unit_batch_labels_printed(
    batch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryBatchRead:
    return mark_inventory_batch_labels_printed(db, current_user, batch_id)


@router.get(
    "/units/scan/{unit_barcode}",
    response_model=UnitLookupResponse,
)
def lookup_unit_barcode(
    unit_barcode: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAFF,
        ),
    ),
) -> UnitLookupResponse:
    return lookup_inventory_unit_by_barcode(db, current_user, unit_barcode)


@router.get(
    "/units/label-data/{batch_id}",
    response_model=LabelDataResponse,
)
def read_label_data(
    batch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> LabelDataResponse:
    return get_inventory_label_data(db, current_user, batch_id)


@router.get(
    "/batches/item/{item_id}",
    response_model=list[InventoryBatchRead],
)
def read_item_batches(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> list[InventoryBatchRead]:
    return get_item_batches(db, current_user, item_id)


@router.get(
    "/units/item/{item_id}",
    response_model=InventoryUnitsListResponse,
)
def read_item_units(
    item_id: UUID,
    status: InventoryUnitStatus | None = None,
    branch_id: UUID | None = None,
    batch_id: UUID | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryUnitsListResponse:
    return get_item_units(
        db,
        current_user,
        item_id,
        unit_status=status,
        branch_id=branch_id,
        batch_id=batch_id,
        page=page,
        limit=limit,
    )


@router.get(
    "/units/item/{item_id}/available",
    response_model=list[InventoryUnitRead],
)
def read_available_item_units(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> list[InventoryUnitRead]:
    return get_available_item_units(db, current_user, item_id)


@router.get(
    "/warehouse/units/moved-out",
    response_model=WarehouseMovedOutUnitsResponse,
)
def read_warehouse_moved_out_units(
    search: str | None = Query(default=None, max_length=120),
    item_id: UUID | None = None,
    status: InventoryUnitStatus | None = None,
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseMovedOutUnitsResponse:
    return list_warehouse_moved_out_units(
        db,
        current_user,
        search=search,
        item_id=item_id,
        unit_status=status,
        branch_id=branch_id,
        date_from=date_from,
        date_to=date_to,
        page=page,
        limit=limit,
    )


@router.get(
    "/warehouse-setup/products",
    response_model=WarehouseSetupProductListResponse,
)
def list_warehouse_products(
    search: str | None = None,
    is_active: bool | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductListResponse:
    return list_warehouse_setup_products(db, current_user, search, is_active)


@router.get(
    "/warehouse/live-inventory",
    response_model=WarehouseLiveInventoryResponse,
)
def list_warehouse_live_stock(
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseLiveInventoryResponse:
    return list_warehouse_live_inventory(db, current_user, search)


@router.post(
    "/warehouse/quick-scan/sessions",
    response_model=WarehouseQuickScanSessionRead,
    status_code=201,
)
def create_warehouse_quick_scan_session(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseQuickScanSessionRead:
    _require_warehouse_enabled(db)
    return start_warehouse_quick_scan_session(db, current_user)


@router.post(
    "/warehouse/quick-scan/sessions/{session_id}/scan",
    response_model=WarehouseQuickScanResult,
)
def scan_warehouse_quick_scan_barcode(
    session_id: UUID,
    payload: WarehouseQuickScanBarcodeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseQuickScanResult:
    _require_warehouse_enabled(db)
    return record_warehouse_quick_scan_barcode(db, current_user, session_id, payload)


@router.get(
    "/warehouse/quick-scan/sessions/{session_id}/summary",
    response_model=WarehouseQuickScanSummary,
)
def read_warehouse_quick_scan_summary(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseQuickScanSummary:
    return get_warehouse_quick_scan_summary(db, current_user, session_id)


@router.post(
    "/warehouse/quick-scan/sessions/{session_id}/confirm-missing",
    response_model=WarehouseQuickScanConfirmResponse,
)
def confirm_warehouse_quick_scan(
    session_id: UUID,
    payload: WarehouseQuickScanConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseQuickScanConfirmResponse:
    _require_warehouse_enabled(db)
    return confirm_warehouse_quick_scan_missing(db, current_user, session_id, payload)


@router.post(
    "/warehouse/quick-scan/sessions/{session_id}/cancel",
    response_model=WarehouseQuickScanSessionRead,
)
def cancel_warehouse_quick_scan(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseQuickScanSessionRead:
    return cancel_warehouse_quick_scan_session(db, current_user, session_id)


@router.post(
    "/warehouse-setup/products",
    response_model=WarehouseSetupProductRead,
)
def create_warehouse_product(
    payload: WarehouseSetupProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductRead:
    return create_warehouse_setup_product(db, current_user, payload)


@router.get(
    "/warehouse-setup/branch-products/linkable",
    response_model=LinkableBranchInventoryItemsResponse,
)
def list_linkable_branch_products(
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> LinkableBranchInventoryItemsResponse:
    return list_linkable_branch_inventory_items(db, current_user, search)


@router.patch(
    "/warehouse-setup/products/{item_id}",
    response_model=WarehouseSetupProductRead,
)
def update_warehouse_product(
    item_id: UUID,
    payload: WarehouseSetupProductUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductRead:
    return update_warehouse_setup_product(db, current_user, item_id, payload)


@router.post(
    "/warehouse-setup/products/{product_id}/link-branch-product",
    response_model=WarehouseSetupProductRead,
)
def link_warehouse_product_branch_product(
    product_id: UUID,
    payload: LinkWarehouseProductBranchItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductRead:
    return link_warehouse_product_to_branch_inventory_item(db, current_user, product_id, payload)


@router.post(
    "/warehouse-setup/products/{product_id}/image",
    response_model=WarehouseSetupProductRead,
)
async def upload_warehouse_product_image(
    product_id: UUID,
    image: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductRead:
    content = await image.read()
    return update_warehouse_setup_product_image(
        db,
        current_user,
        product_id,
        image.filename or "",
        image.content_type,
        content,
    )


@router.delete(
    "/warehouse-setup/products/{product_id}/image",
    response_model=WarehouseSetupProductRead,
)
def delete_warehouse_product_image(
    product_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseSetupProductRead:
    return remove_warehouse_setup_product_image(db, current_user, product_id)


@router.get(
    "/warehouse-setup/product-aliases",
    response_model=WarehouseProductAliasListResponse,
)
def list_warehouse_product_aliases_endpoint(
    search: str | None = None,
    is_active: bool | None = None,
    product_id: UUID | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseProductAliasListResponse:
    return list_warehouse_product_aliases(
        db,
        current_user,
        search=search,
        is_active=is_active,
        product_id=product_id,
    )


@router.post(
    "/warehouse-setup/product-aliases",
    response_model=WarehouseProductAliasRead,
)
def create_warehouse_product_alias_endpoint(
    payload: WarehouseProductAliasCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseProductAliasRead:
    return create_warehouse_product_alias(db, current_user, payload)


@router.patch(
    "/warehouse-setup/product-aliases/{alias_id}",
    response_model=WarehouseProductAliasRead,
)
def update_warehouse_product_alias_endpoint(
    alias_id: UUID,
    payload: WarehouseProductAliasUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> WarehouseProductAliasRead:
    return update_warehouse_product_alias(db, current_user, alias_id, payload)


@router.get(
    "/warehouse-setup/vendors",
    response_model=InventoryVendorListResponse,
)
def list_warehouse_vendors(
    search: str | None = None,
    is_active: bool | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorListResponse:
    return list_inventory_vendors(db, current_user, search, is_active)


@router.post(
    "/warehouse-setup/vendors",
    response_model=InventoryVendorRead,
)
def create_warehouse_vendor(
    payload: InventoryVendorCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorRead:
    return create_inventory_vendor(db, current_user, payload)


@router.patch(
    "/warehouse-setup/vendors/{vendor_id}",
    response_model=InventoryVendorRead,
)
def update_warehouse_vendor(
    vendor_id: UUID,
    payload: InventoryVendorUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorRead:
    return update_inventory_vendor(db, current_user, vendor_id, payload)


@router.get(
    "/warehouse-setup/vendor-prices",
    response_model=InventoryVendorProductPriceListResponse,
)
def list_warehouse_vendor_prices(
    search: str | None = None,
    is_active: bool | None = None,
    warehouse_product_id: UUID | None = None,
    vendor_id: UUID | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorProductPriceListResponse:
    return list_inventory_vendor_product_prices(
        db,
        current_user,
        search=search,
        is_active=is_active,
        warehouse_product_id=warehouse_product_id,
        vendor_id=vendor_id,
    )


@router.post(
    "/warehouse-setup/vendor-prices",
    response_model=InventoryVendorProductPriceRead,
)
def create_warehouse_vendor_price(
    payload: InventoryVendorProductPriceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorProductPriceRead:
    return create_inventory_vendor_product_price(db, current_user, payload)


@router.patch(
    "/warehouse-setup/vendor-prices/{price_id}",
    response_model=InventoryVendorProductPriceRead,
)
def update_warehouse_vendor_price(
    price_id: UUID,
    payload: InventoryVendorProductPriceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorProductPriceRead:
    return update_inventory_vendor_product_price(db, current_user, price_id, payload)


@router.get(
    "/warehouse-setup/price-history",
    response_model=InventoryVendorPriceHistoryListResponse,
)
def list_warehouse_vendor_price_history(
    search: str | None = None,
    warehouse_product_id: UUID | None = None,
    vendor_id: UUID | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_warehouse_setup_access),
) -> InventoryVendorPriceHistoryListResponse:
    return list_inventory_vendor_price_history(
        db,
        current_user,
        search=search,
        warehouse_product_id=warehouse_product_id,
        vendor_id=vendor_id,
    )


@router.get(
    "/warehouse-procurement/products",
    response_model=WarehouseProcurementProductsResponse,
)
def list_warehouse_procurement_products_endpoint(
    search: str | None = None,
    vendor_id: UUID | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementProductsResponse:
    return list_warehouse_procurement_products(
        db,
        current_user,
        search=search,
        vendor_id=vendor_id,
    )


@router.get(
    "/warehouse-procurement/reorder-suggestions",
    response_model=WarehouseReorderSuggestionsResponse,
)
def read_warehouse_reorder_suggestions(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseReorderSuggestionsResponse:
    return list_warehouse_reorder_suggestions(db, current_user)


@router.post(
    "/warehouse-procurement/cart/regenerate",
    response_model=RegenerateWarehouseProcurementCartResponse,
)
def regenerate_warehouse_procurement_cart_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> RegenerateWarehouseProcurementCartResponse:
    _require_warehouse_enabled(db)
    return regenerate_warehouse_reorder_cart(db, current_user)


@router.get(
    "/warehouse-procurement/cart",
    response_model=WarehouseProcurementCartRead,
)
def read_warehouse_procurement_cart(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementCartRead:
    return get_warehouse_procurement_cart(db, current_user)


@router.post(
    "/warehouse-procurement/cart/items",
    response_model=WarehouseProcurementCartRead,
)
def add_warehouse_procurement_cart_item_endpoint(
    payload: AddWarehouseProcurementCartItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementCartRead:
    _require_warehouse_enabled(db)
    return add_warehouse_procurement_cart_item(db, current_user, payload)


@router.patch(
    "/warehouse-procurement/cart/items/{cart_item_id}",
    response_model=WarehouseProcurementCartRead,
)
def update_warehouse_procurement_cart_item_endpoint(
    cart_item_id: UUID,
    payload: UpdateWarehouseProcurementCartItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementCartRead:
    _require_warehouse_enabled(db)
    return update_warehouse_procurement_cart_item(db, current_user, cart_item_id, payload)


@router.delete(
    "/warehouse-procurement/cart/items/{cart_item_id}",
    response_model=WarehouseProcurementCartRead,
)
def remove_warehouse_procurement_cart_item_endpoint(
    cart_item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementCartRead:
    _require_warehouse_enabled(db)
    return remove_warehouse_procurement_cart_item(db, current_user, cart_item_id)


@router.post(
    "/warehouse-procurement/cart/clear",
    response_model=WarehouseProcurementCartRead,
)
def clear_warehouse_procurement_cart_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseProcurementCartRead:
    _require_warehouse_enabled(db)
    return clear_warehouse_procurement_cart(db, current_user)


@router.post(
    "/warehouse-procurement/cart/vendors/{vendor_id}/create-po",
    response_model=CreateWarehouseVendorPOFromCartResponse,
)
def create_warehouse_vendor_po_from_cart_endpoint(
    vendor_id: UUID,
    payload: CreateWarehouseVendorPOFromCartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> CreateWarehouseVendorPOFromCartResponse:
    _require_warehouse_enabled(db)
    payload.vendor_id = vendor_id
    return create_warehouse_vendor_po_from_cart(db, current_user, payload)


@router.get(
    "/warehouse-procurement/purchase-orders",
    response_model=WarehouseVendorPOListResponse,
)
def read_warehouse_vendor_purchase_orders(
    search: str | None = Query(default=None, max_length=120),
    vendor_id: UUID | None = None,
    status: WarehouseVendorPOStatus | None = None,
    bucket: str | None = Query(default=None, pattern="^(pending|history)$"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorPOListResponse:
    return list_warehouse_vendor_purchase_orders(
        db,
        current_user,
        search=search,
        vendor_id=vendor_id,
        po_status=status,
        bucket=bucket,
        page=page,
        limit=limit,
    )


@router.get(
    "/warehouse-procurement/purchase-orders/{po_id}",
    response_model=WarehouseVendorPORead,
)
def read_warehouse_vendor_purchase_order(
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorPORead:
    return get_warehouse_vendor_purchase_order(db, current_user, po_id)


@router.post(
    "/warehouse-procurement/purchase-orders/{po_id}/invoice/upload",
    response_model=WarehouseVendorInvoiceRead,
)
async def upload_warehouse_vendor_purchase_order_invoice(
    po_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorInvoiceRead:
    content = await file.read()
    return upload_warehouse_vendor_invoice(
        db,
        current_user,
        po_id,
        filename=file.filename or "invoice",
        content_type=file.content_type,
        content=content,
    )


@router.get(
    "/warehouse-procurement/purchase-orders/{po_id}/invoices",
    response_model=WarehouseVendorInvoiceListResponse,
)
def read_warehouse_vendor_purchase_order_invoices(
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorInvoiceListResponse:
    return list_warehouse_vendor_invoices(db, current_user, po_id)


@router.get(
    "/warehouse-procurement/invoices/{invoice_id}",
    response_model=WarehouseVendorInvoiceRead,
)
def read_warehouse_vendor_invoice(
    invoice_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorInvoiceRead:
    return get_warehouse_vendor_invoice(db, current_user, invoice_id)


@router.post(
    "/warehouse-procurement/invoices/{invoice_id}/resolve",
    response_model=WarehouseVendorInvoiceRead,
)
def resolve_warehouse_vendor_invoice_endpoint(
    invoice_id: UUID,
    payload: ResolveWarehouseVendorInvoiceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorInvoiceRead:
    return resolve_warehouse_vendor_invoice(db, current_user, invoice_id, payload)


@router.post(
    "/warehouse-procurement/invoices/{invoice_id}/validate",
    response_model=WarehouseVendorInvoiceRead,
)
def validate_warehouse_vendor_invoice_endpoint(
    invoice_id: UUID,
    payload: ValidateWarehouseVendorInvoiceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorInvoiceRead:
    return validate_warehouse_vendor_invoice(db, current_user, invoice_id, payload)


# ─── Phase 3D: Vendor PO ─────────────────────────────────────────────────────


@router.get(
    "/warehouse-procurement/purchase-orders/{po_id}/pdf",
)
def download_warehouse_vendor_purchase_order_pdf(
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> Response:
    pdf_bytes = generate_vendor_po_pdf(db, current_user, po_id)
    po = get_warehouse_vendor_purchase_order(db, current_user, po_id)
    filename = f"{po.po_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/warehouse-procurement/purchase-orders/{po_id}/receive",
    response_model=ReceiveVendorPOResponse,
)
def receive_warehouse_vendor_purchase_order(
    po_id: UUID,
    payload: ReceiveVendorPORequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> ReceiveVendorPOResponse:
    _require_warehouse_enabled(db)
    return receive_vendor_po(db, current_user, po_id, payload)


@router.get(
    "/warehouse-procurement/receiving-sessions/{session_id}",
    response_model=WarehouseVendorReceivingSessionRead,
)
def read_warehouse_vendor_receiving_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> WarehouseVendorReceivingSessionRead:
    return get_vendor_receiving_session(db, current_user, session_id)


@router.get(
    "/warehouse-procurement/receiving-sessions/{session_id}/label-data",
    response_model=ReceivingSessionLabelDataResponse,
)
def read_warehouse_vendor_receiving_session_label_data(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> ReceivingSessionLabelDataResponse:
    return get_vendor_receiving_session_label_data(db, current_user, session_id)


@router.post(
    "/warehouse-procurement/receiving-sessions/{session_id}/mark-labels-printed",
    response_model=MarkVendorSessionLabelsPrintedResponse,
)
def mark_warehouse_vendor_receiving_session_labels_printed(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> MarkVendorSessionLabelsPrintedResponse:
    return mark_vendor_receiving_session_labels_printed(db, current_user, session_id)


@router.post("/items", response_model=InventoryItemRead)
def create_item(
    payload: InventoryItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryItemRead:
    return create_inventory_item(db, current_user, payload)


# ─── Branch Direct Procurement ───────────────────────────────────────────────

def _require_warehouse_disabled(db: Session) -> None:
    if is_warehouse_enabled(db):
        raise HTTPException(
            status_code=403,
            detail="Direct procurement is not available when warehouse mode is enabled.",
        )


def _require_warehouse_enabled(db: Session) -> None:
    if not is_warehouse_enabled(db):
        raise HTTPException(
            status_code=403,
            detail="Warehouse mode is currently disabled. Use direct vendor ordering instead.",
        )


@router.get(
    "/branch-procurement/{branch_id}/products",
    response_model=BranchProcurementProductsResponse,
)
def list_branch_products(
    branch_id: UUID,
    search: str | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchProcurementProductsResponse:
    _require_warehouse_disabled(db)
    return list_branch_procurement_products(db, current_user, branch_id, search=search)


@router.post(
    "/branch-procurement/{branch_id}/cart/add-item",
    response_model=AddItemToBranchCartResponse,
)
def add_item_to_branch_cart(
    branch_id: UUID,
    payload: AddItemToBranchCartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> AddItemToBranchCartResponse:
    _require_warehouse_disabled(db)
    return add_item_to_branch_procurement_cart(db, current_user, branch_id, payload)


@router.post(
    "/branch-procurement/{branch_id}/cart/vendors/{vendor_id}/create-po",
    response_model=CreateBranchVendorPOFromCartResponse,
)
def create_branch_vendor_po_from_cart_endpoint(
    branch_id: UUID,
    vendor_id: UUID,
    notes: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> CreateBranchVendorPOFromCartResponse:
    _require_warehouse_disabled(db)
    return create_branch_vendor_po_from_cart(db, current_user, branch_id, vendor_id, notes=notes)


@router.get(
    "/branch-procurement/{branch_id}/purchase-orders",
    response_model=WarehouseVendorPOListResponse,
)
def list_branch_procurement_purchase_orders(
    branch_id: UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorPOListResponse:
    return list_branch_vendor_purchase_orders(db, current_user, branch_id, page=page, limit=limit)


@router.get(
    "/branch-procurement/{branch_id}/purchase-orders/{po_id}",
    response_model=WarehouseVendorPORead,
)
def get_branch_procurement_purchase_order(
    branch_id: UUID,
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorPORead:
    return get_branch_vendor_purchase_order(db, current_user, branch_id, po_id)


@router.post(
    "/branch-procurement/{branch_id}/purchase-orders/{po_id}/email",
    response_model=EmailVendorPOResponse,
)
def email_branch_procurement_purchase_order(
    branch_id: UUID,
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> EmailVendorPOResponse:
    """Email (or re-email) the PO with its PDF to the vendor; the manager gets a copy."""
    return resend_branch_vendor_po_email(db, current_user, branch_id, po_id)


@router.get("/branch-procurement/{branch_id}/purchase-orders/{po_id}/pdf")
def download_branch_procurement_purchase_order_pdf(
    branch_id: UUID,
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> Response:
    # verify branch ownership first
    get_branch_vendor_purchase_order(db, current_user, branch_id, po_id)
    pdf_bytes = generate_vendor_po_pdf(db, current_user, po_id)
    po = get_branch_vendor_purchase_order(db, current_user, branch_id, po_id)
    filename = f"{po.po_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/branch-procurement/{branch_id}/purchase-orders/{po_id}/invoice/upload",
    response_model=WarehouseVendorInvoiceRead,
)
async def upload_branch_procurement_invoice(
    branch_id: UUID,
    po_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorInvoiceRead:
    content = await file.read()
    return upload_branch_vendor_invoice(
        db,
        current_user,
        branch_id,
        po_id,
        filename=file.filename or "invoice",
        content_type=file.content_type,
        content=content,
    )


@router.get(
    "/branch-procurement/{branch_id}/purchase-orders/{po_id}/invoices",
    response_model=WarehouseVendorInvoiceListResponse,
)
def list_branch_procurement_invoices(
    branch_id: UUID,
    po_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorInvoiceListResponse:
    return list_branch_vendor_invoices(db, current_user, branch_id, po_id)


@router.get(
    "/branch-procurement/{branch_id}/invoices/{invoice_id}",
    response_model=WarehouseVendorInvoiceRead,
)
def get_branch_procurement_invoice(
    branch_id: UUID,
    invoice_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorInvoiceRead:
    return get_branch_vendor_invoice(db, current_user, branch_id, invoice_id)


@router.post(
    "/branch-procurement/{branch_id}/invoices/{invoice_id}/resolve",
    response_model=WarehouseVendorInvoiceRead,
)
def resolve_branch_procurement_invoice(
    branch_id: UUID,
    invoice_id: UUID,
    payload: ResolveWarehouseVendorInvoiceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorInvoiceRead:
    return resolve_branch_vendor_invoice(db, current_user, branch_id, invoice_id, payload)


@router.post(
    "/branch-procurement/{branch_id}/invoices/{invoice_id}/validate",
    response_model=WarehouseVendorInvoiceRead,
)
def validate_branch_procurement_invoice(
    branch_id: UUID,
    invoice_id: UUID,
    payload: ValidateWarehouseVendorInvoiceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorInvoiceRead:
    return validate_branch_vendor_invoice(db, current_user, branch_id, invoice_id, payload)


@router.post(
    "/branch-procurement/{branch_id}/purchase-orders/{po_id}/receive",
    response_model=ReceiveVendorPOResponse,
)
def receive_branch_procurement_purchase_order(
    branch_id: UUID,
    po_id: UUID,
    payload: ReceiveVendorPORequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> ReceiveVendorPOResponse:
    _require_warehouse_disabled(db)
    return receive_branch_vendor_po(db, current_user, branch_id, po_id, payload)


@router.get(
    "/branch-procurement/{branch_id}/receiving-sessions/{session_id}",
    response_model=WarehouseVendorReceivingSessionRead,
)
def read_branch_procurement_receiving_session(
    branch_id: UUID,
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> WarehouseVendorReceivingSessionRead:
    return get_branch_vendor_receiving_session(db, current_user, branch_id, session_id)


@router.get(
    "/branch-procurement/{branch_id}/receiving-sessions/{session_id}/label-data",
    response_model=ReceivingSessionLabelDataResponse,
)
def read_branch_procurement_receiving_session_label_data(
    branch_id: UUID,
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> ReceivingSessionLabelDataResponse:
    return get_branch_vendor_receiving_session_label_data(db, current_user, branch_id, session_id)


@router.post(
    "/branch-procurement/{branch_id}/receiving-sessions/{session_id}/labels-printed",
    response_model=MarkVendorSessionLabelsPrintedResponse,
)
def mark_branch_procurement_receiving_session_labels_printed(
    branch_id: UUID,
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> MarkVendorSessionLabelsPrintedResponse:
    return mark_branch_vendor_receiving_session_labels_printed(db, current_user, branch_id, session_id)


# ─── End Branch Direct Procurement ───────────────────────────────────────────


@router.get("/items", response_model=InventoryItemsListResponse)
def list_items(
    search: str | None = None,
    is_active: bool | None = None,
    branch_visible_only: bool = False,
    branch_id: UUID | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> InventoryItemsListResponse:
    return list_inventory_items(
        db,
        current_user,
        search=search,
        is_active=is_active,
        page=page,
        limit=limit,
        branch_id=branch_id,
        branch_visible_only=branch_visible_only,
    )


@router.get("/items/{item_id}", response_model=InventoryItemRead)
def read_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> InventoryItemRead:
    return get_inventory_item(db, current_user, item_id)


@router.patch("/items/{item_id}", response_model=InventoryItemRead)
def update_item(
    item_id: UUID,
    payload: InventoryItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryItemRead:
    return update_inventory_item(db, current_user, item_id, payload)


@router.patch("/items/{item_id}/status", response_model=InventoryItemRead)
def update_item_status(
    item_id: UUID,
    payload: InventoryItemStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> InventoryItemRead:
    return update_inventory_item_status(db, current_user, item_id, payload)


@router.get("/items/{item_id}/barcode", response_model=BarcodePrintRead)
def read_item_barcode(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BarcodePrintRead:
    return get_inventory_item_barcode(db, current_user, item_id)


@router.get(
    "/items/{item_id}/branch-limits",
    response_model=BranchStockLimitsResponse,
)
def read_item_branch_limits(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchStockLimitsResponse:
    return get_item_branch_limits(db, current_user, item_id)


@router.post(
    "/items/{item_id}/branch-limits",
    response_model=BranchStockLimitsResponse,
)
def save_item_branch_limit_rows(
    item_id: UUID,
    payload: BranchStockLimitsSaveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchStockLimitsResponse:
    return save_item_branch_limits(db, current_user, item_id, payload)


@router.patch(
    "/items/{item_id}/branch-limits/{branch_id}",
    response_model=BranchStockLimitRead,
)
def update_item_branch_limit(
    item_id: UUID,
    branch_id: UUID,
    payload: BranchStockLimitUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN),
    ),
) -> BranchStockLimitRead:
    return update_single_branch_limit(db, current_user, item_id, branch_id, payload)


@router.post(
    "/scan/session/start",
    response_model=StartScanSessionResponse,
)
def start_scan_session(
    payload: StartScanSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.STAFF),
    ),
) -> StartScanSessionResponse:
    return start_stock_scan_session(
        db,
        current_user,
        payload.branch_id,
        payload.scan_type,
        expected_item_id=payload.expected_item_id,
        onboarding_id=payload.onboarding_id,
    )


@router.get(
    "/scan/session/{session_id}",
    response_model=StockScanSessionRead,
)
def read_scan_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAFF,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> StockScanSessionRead:
    return get_stock_scan_session(db, current_user, session_id)


@router.post(
    "/scan/session/{session_id}/scan",
    response_model=RecordStockScanResponse,
)
def record_scan(
    session_id: UUID,
    payload: RecordStockScanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.BRANCH_MANAGER, UserRole.STAFF),
    ),
) -> RecordStockScanResponse:
    return record_stock_scan(db, current_user, session_id, payload)


@router.post(
    "/scan/session/{session_id}/complete",
    response_model=CompleteStockScanResponse,
)
def complete_scan_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> CompleteStockScanResponse:
    return complete_stock_scan_session(db, current_user, session_id)


@router.post(
    "/scan/session/{session_id}/cancel",
    response_model=StartScanSessionResponse,
)
def cancel_scan_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> StartScanSessionResponse:
    return cancel_stock_scan_session(db, current_user, session_id)


@router.get(
    "/orders",
    response_model=InventoryOrderListResponse,
)
def read_inventory_orders(
    status: InventoryOrderStatus | None = None,
    branch_id: UUID | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryOrderListResponse:
    return list_inventory_orders(
        db,
        current_user,
        order_status=status,
        branch_id=branch_id,
        page=page,
        limit=limit,
    )


@router.get(
    "/orders/branch/{branch_id}",
    response_model=InventoryOrderListResponse,
)
def read_branch_inventory_orders(
    branch_id: UUID,
    status: InventoryOrderStatus | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryOrderListResponse:
    return list_inventory_orders(
        db,
        current_user,
        order_status=status,
        branch_id=branch_id,
        page=page,
        limit=limit,
    )


@router.post(
    "/orders/{order_id}/packing/start",
    response_model=StartPackingResponse,
)
def start_order_packing(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> StartPackingResponse:
    return start_inventory_packing_session(db, current_user, order_id)


@router.get(
    "/orders/{order_id}/packing",
    response_model=InventoryPackingSessionRead | None,
)
def read_order_packing_session(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> InventoryPackingSessionRead | None:
    return get_active_packing_session_for_order(db, current_user, order_id)


@router.post(
    "/orders/{order_id}/dispatch",
    response_model=DispatchInventoryOrderResponse,
)
def dispatch_inventory_order(
    order_id: UUID,
    payload: DispatchInventoryOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> DispatchInventoryOrderResponse:
    return dispatch_inventory_order_to_branch(db, current_user, order_id, payload)


@router.get(
    "/orders/{order_id}/dispatch",
    response_model=InventoryDispatchRead | None,
)
def read_inventory_order_dispatch(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryDispatchRead | None:
    return get_inventory_dispatch_for_order(db, current_user, order_id)


@router.post(
    "/orders/{order_id}/receiving/start",
    response_model=StartReceivingResponse,
)
def start_order_receiving(
    order_id: UUID,
    payload: StartReceivingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> StartReceivingResponse:
    return start_inventory_receiving_session(db, current_user, order_id, payload.master_barcode)


@router.get(
    "/orders/{order_id}/receiving",
    response_model=InventoryReceivingSessionRead | None,
)
def read_order_receiving_session(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryReceivingSessionRead | None:
    return get_order_receiving_session(db, current_user, order_id)


@router.get(
    "/receiving-discrepancies",
    response_model=InventoryReceivingDiscrepancyCaseListResponse,
)
def read_receiving_discrepancy_cases(
    branch_id: UUID | None = Query(default=None),
    status: InventoryReceivingDiscrepancyStatus | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryReceivingDiscrepancyCaseListResponse:
    return list_receiving_discrepancy_cases(
        db,
        current_user,
        branch_id=branch_id,
        case_status=status,
        search=search,
    )


@router.patch(
    "/receiving-discrepancies/{case_id}/status",
    response_model=InventoryReceivingDiscrepancyCaseRead,
)
def update_receiving_discrepancy_status(
    case_id: UUID,
    payload: UpdateReceivingDiscrepancyStatusRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> InventoryReceivingDiscrepancyCaseRead:
    return update_receiving_discrepancy_case_status(db, current_user, case_id, payload)


@router.post(
    "/discrepancies/{case_id}/request-branch-scan",
    response_model=InventoryReceivingDiscrepancyCaseRead,
)
def request_receiving_discrepancy_branch_scan(
    case_id: UUID,
    payload: RequestDiscrepancyBranchScanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> InventoryReceivingDiscrepancyCaseRead:
    return request_discrepancy_branch_scan(db, current_user, case_id, payload)


@router.post(
    "/discrepancies/{case_id}/branch-scan-found-unit",
    response_model=BranchScanFoundDiscrepancyUnitResponse,
)
def scan_found_receiving_discrepancy_unit(
    case_id: UUID,
    payload: BranchScanFoundDiscrepancyUnitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.BRANCH_MANAGER,
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
        ),
    ),
) -> BranchScanFoundDiscrepancyUnitResponse:
    return branch_scan_found_discrepancy_unit(db, current_user, case_id, payload)


@router.get(
    "/orders/{order_id}/discrepancy",
    response_model=InventoryReceivingDiscrepancyCaseRead | None,
)
def read_order_receiving_discrepancy(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryReceivingDiscrepancyCaseRead | None:
    return get_order_discrepancy_case(db, current_user, order_id)


@router.get(
    "/orders/{order_id}",
    response_model=InventoryOrderRead,
)
def read_inventory_order(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryOrderRead:
    return get_inventory_order(db, current_user, order_id)


@router.post(
    "/orders/{order_id}/cancel",
    response_model=InventoryOrderRead,
)
def cancel_order(
    order_id: UUID,
    payload: CancelInventoryOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryOrderRead:
    return cancel_inventory_order(db, current_user, order_id, payload.reason)


@router.get(
    "/packing/{session_id}",
    response_model=InventoryPackingSessionRead,
)
def read_packing_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> InventoryPackingSessionRead:
    return get_inventory_packing_session(db, current_user, session_id)


@router.get(
    "/receiving/{session_id}",
    response_model=InventoryReceivingSessionRead,
)
def read_receiving_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.OPERATIONS_MANAGER,
            UserRole.BRANCH_MANAGER,
        ),
    ),
) -> InventoryReceivingSessionRead:
    return get_inventory_receiving_session(db, current_user, session_id)


@router.post(
    "/receiving/{session_id}/scan",
    response_model=RecordReceivingScanResponse,
)
def scan_receiving_unit(
    session_id: UUID,
    payload: RecordReceivingScanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> RecordReceivingScanResponse:
    return record_inventory_receiving_scan(db, current_user, session_id, payload.barcode)


@router.post(
    "/receiving/{session_id}/complete",
    response_model=CompleteReceivingResponse,
)
def complete_receiving_session(
    session_id: UUID,
    payload: CompleteReceivingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> CompleteReceivingResponse:
    return complete_inventory_receiving_session(db, current_user, session_id, payload)


@router.post(
    "/packing/{session_id}/scan",
    response_model=RecordPackingScanResponse,
)
def scan_packing_unit(
    session_id: UUID,
    payload: RecordPackingScanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> RecordPackingScanResponse:
    return record_inventory_packing_scan(db, current_user, session_id, payload.barcode)


@router.post(
    "/packing/{session_id}/complete",
    response_model=CompletePackingResponse,
)
def complete_packing_session(
    session_id: UUID,
    payload: CompletePackingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> CompletePackingResponse:
    return complete_inventory_packing_session(db, current_user, session_id, payload)


@router.get(
    "/packing/{session_id}/master-barcode",
    response_model=MasterBarcodeRead,
)
def read_packing_master_barcode(
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> MasterBarcodeRead:
    return get_master_barcode_data(db, current_user, session_id)


@router.post(
    "/branches/{branch_id}/initialize-empty",
    response_model=BranchInventoryInitializeEmptyResponse,
)
def initialize_branch_empty_inventory(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.BRANCH_MANAGER),
    ),
) -> BranchInventoryInitializeEmptyResponse:
    return initialize_branch_inventory_empty(db, current_user, branch_id)


@router.get(
    "/branches/{branch_id}/item-onboarding/pending",
    response_model=BranchInventoryItemOnboardingListResponse,
)
def read_pending_item_onboarding(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchInventoryItemOnboardingListResponse:
    return get_pending_branch_item_onboarding(db, current_user, branch_id)


@router.post(
    "/item-onboarding/{onboarding_id}/add-to-cart",
    response_model=AddOnboardingItemToCartResponse,
)
def add_item_onboarding_to_cart(
    onboarding_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> AddOnboardingItemToCartResponse:
    return add_onboarding_item_to_cart(db, current_user, onboarding_id)


@router.post(
    "/item-onboarding/{onboarding_id}/mark-stock-loaded",
    response_model=BranchInventoryItemOnboardingRead,
)
def mark_item_onboarding_stock_loaded(
    onboarding_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchInventoryItemOnboardingRead:
    return mark_onboarding_stock_loaded(db, current_user, onboarding_id)


@router.post(
    "/replenishment-cart/{branch_id}/generate",
    response_model=GenerateCartResponse,
)
def generate_replenishment_cart(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> GenerateCartResponse:
    return generate_replenishment_cart_for_branch(db, current_user, branch_id)


@router.get(
    "/replenishment-cart/{branch_id}",
    response_model=BranchReplenishmentCartResponse,
)
def read_replenishment_cart(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> BranchReplenishmentCartResponse:
    return get_current_replenishment_cart(db, current_user, branch_id)


@router.patch(
    "/replenishment-cart/items/{cart_item_id}",
    response_model=BranchReplenishmentCartRead,
)
def update_replenishment_item(
    cart_item_id: UUID,
    payload: UpdateCartItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchReplenishmentCartRead:
    return update_replenishment_cart_item(db, current_user, cart_item_id, payload)


@router.patch(
    "/replenishment-cart/{cart_id}/bulk",
    response_model=BranchReplenishmentCartRead,
)
def bulk_update_replenishment_items(
    cart_id: UUID,
    payload: BulkUpdateCartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchReplenishmentCartRead:
    return bulk_update_replenishment_cart(db, current_user, cart_id, payload)


@router.post(
    "/replenishment-cart/{cart_id}/clear",
    response_model=BranchReplenishmentCartRead,
)
def clear_replenishment(
    cart_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchReplenishmentCartRead:
    return clear_replenishment_cart(db, current_user, cart_id)


@router.post(
    "/replenishment-cart/{cart_id}/reviewed",
    response_model=BranchReplenishmentCartRead,
)
def mark_replenishment_reviewed(
    cart_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchReplenishmentCartRead:
    return mark_replenishment_cart_reviewed(db, current_user, cart_id)


@router.post(
    "/replenishment-cart/{cart_id}/submit",
    response_model=SubmitReplenishmentCartResponse,
)
def submit_replenishment_cart(
    cart_id: UUID,
    payload: SubmitReplenishmentCartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> SubmitReplenishmentCartResponse:
    return submit_replenishment_cart_to_head_office(db, current_user, cart_id, payload)


@router.get(
    "/branches/{branch_id}/scan-variances/pending",
    response_model=list[InventoryScanVarianceRead],
)
def read_pending_scan_variances(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.BRANCH_MANAGER),
    ),
) -> list[InventoryScanVarianceRead]:
    return get_pending_scan_variances_for_branch(db, current_user, branch_id)


@router.post(
    "/branches/{branch_id}/scan-variances/confirm-consumed",
    response_model=ConfirmScanVarianceConsumptionResponse,
)
def confirm_scan_variance_consumed(
    branch_id: UUID,
    payload: ConfirmScanVarianceConsumptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.BRANCH_MANAGER),
    ),
) -> ConfirmScanVarianceConsumptionResponse:
    return confirm_scan_variance_consumption(db, current_user, branch_id, payload)


@router.post(
    "/consumed-units/reverse",
    response_model=ReverseConsumedUnitsResponse,
)
def reverse_consumed_inventory_units(
    payload: ReverseConsumedUnitsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> ReverseConsumedUnitsResponse:
    return reverse_consumed_units(db, current_user, payload)


@router.get(
    "/consumed-units",
    response_model=ConsumedUnitsResponse,
)
def read_admin_consumed_units(
    search: str | None = None,
    branch_id: UUID | None = None,
    item_id: UUID | None = None,
    include_reversed: bool = False,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN)),
) -> ConsumedUnitsResponse:
    return get_admin_consumed_units(
        db,
        current_user,
        search=search,
        branch_id=branch_id,
        item_id=item_id,
        include_reversed=include_reversed,
        page=page,
        limit=limit,
    )


@router.get(
    "/branches/{branch_id}/consumed-units",
    response_model=ConsumedUnitsResponse,
)
def read_consumed_units(
    branch_id: UUID,
    item_id: UUID | None = None,
    scan_type: StockScanType | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> ConsumedUnitsResponse:
    return get_consumed_units_for_branch(db, current_user, branch_id, item_id, scan_type)


@router.get(
    "/branches/{branch_id}/items/{item_id}/units",
    response_model=BranchItemUnitTraceResponse,
)
def read_branch_item_unit_traceability(
    branch_id: UUID,
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> BranchItemUnitTraceResponse:
    return get_branch_item_unit_traceability(db, current_user, branch_id, item_id)


@router.get(
    "/stock-levels/{branch_id}",
    response_model=BranchStockLevelsResponse,
)
def read_branch_stock_levels(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> BranchStockLevelsResponse:
    return get_branch_stock_levels(db, current_user, branch_id)


@router.get(
    "/scan/today/{branch_id}",
    response_model=TodayScanStatusResponse,
)
def read_today_scan_status(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
            UserRole.STAFF,
            UserRole.STAKEHOLDER,
        ),
    ),
) -> TodayScanStatusResponse:
    return get_today_scan_status(db, current_user, branch_id)
