from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_CEILING
import json
import logging
from math import ceil
from pathlib import Path
import re
import ssl
import time as time_module
from urllib import request as urllib_request
from urllib.error import HTTPError, URLError
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy import and_, exists, func, or_, select, update as sa_update
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.orm import Session

from app.models.branch import Branch
from app.models.audit_log import AuditLog
from app.models.inventory import (
    BranchInventoryDailyLedger,
    BranchInventoryDailyUsage,
    BranchInventoryItemOnboarding,
    BranchReplenishmentCart,
    BranchReplenishmentCartItem,
    BranchStockLevel,
    BranchStockLimit,
    InventoryBatch,
    InventoryConsumedUnit,
    InventoryConsumptionReversal,
    InventoryDispatch,
    InventoryItem,
    InventoryOrder,
    InventoryOrderItem,
    InventoryPackedUnit,
    InventoryPackingSession,
    InventoryReceivedUnit,
    InventoryReceivingDiscrepancyCase,
    InventoryReceivingMissingUnit,
    InventoryReceivingSession,
    InventoryScanVariance,
    InventoryScanVarianceMissingUnit,
    InventoryUnit as InventoryUnitModel,
    InventoryVendor,
    InventoryVendorProductPrice,
    InventoryVendorPriceHistory,
    WarehouseProcurementCart,
    WarehouseProcurementCartItem,
    WarehouseVendorPurchaseOrder,
    WarehouseVendorPurchaseOrderItem,
    WarehouseVendorInvoice,
    WarehouseVendorInvoiceLine,
    WarehouseVendorReceivingSession,
    WarehouseVendorReceivingLine,
    WarehouseProduct,
    WarehouseProductAlias,
    WarehouseStockCountScan,
    WarehouseStockCountSession,
    StockScan,
    StockScanSession,
    StockScanUnit,
)
from app.models.store_status import StoreStatusAction, StoreStatusLog
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.config import settings
from app.core.datetime_utils import local_today
from app.services.app_settings_service import is_quantity_stock_mode, is_warehouse_enabled
from app.schemas.inventory import (
    BarcodePrintRead,
    AddOnboardingItemToCartResponse,
    AddWarehouseProcurementCartItemRequest,
    BranchInventoryItemOnboardingListResponse,
    BranchInventoryItemOnboardingRead,
    BranchInventoryItemOnboardingStatus,
    BranchItemUnitTraceRead,
    BranchItemUnitTraceResponse,
    BranchProcurementProductRead,
    BranchProcurementProductsResponse,
    AddItemToBranchCartRequest,
    AddItemToBranchCartResponse,
    BranchReplenishmentCartRead,
    BranchReplenishmentCartResponse,
    BranchReplenishmentCartItemRead,
    BranchReplenishmentWaitingCoveredItemRead,
    BranchInventoryInitializeEmptyResponse,
    BranchStockLevelRead,
    BranchStockLevelsResponse,
    BranchStockLimitInput,
    BranchStockLimitRead,
    BranchStockLimitsResponse,
    BranchStockLimitsSaveRequest,
    BranchStockLimitUpdate,
    BranchStockStatus,
    BranchStockSummaryRead,
    BulkUpdateCartRequest,
    ConfirmScanVarianceConsumptionRequest,
    ConfirmScanVarianceConsumptionResponse,
    CompletePackingRequest,
    CompletePackingResponse,
    CompleteReceivingRequest,
    CompleteReceivingResponse,
    BranchScanFoundDiscrepancyUnitRequest,
    BranchScanFoundDiscrepancyUnitResponse,
    CreateWarehouseVendorPOFromCartRequest,
    CreateWarehouseVendorPOFromCartResponse,
    DispatchInventoryOrderRequest,
    DispatchInventoryOrderResponse,
    GenerateInventoryUnitsRequest,
    GenerateInventoryUnitsResponse,
    GenerateCartResponse,
    ConsumedUnitsResponse,
    InventoryItemCreate,
    InventoryItemRead,
    InventoryItemsListResponse,
    InventoryItemStatusUpdate,
    InventoryItemUpdate,
    LinkableBranchInventoryItemRead,
    LinkableBranchInventoryItemsResponse,
    LinkWarehouseProductBranchItemRequest,
    InventoryVendorCreate,
    InventoryVendorListResponse,
    InventoryVendorProductPriceCreate,
    InventoryVendorProductPriceListResponse,
    InventoryVendorProductPriceRead,
    InventoryVendorProductPriceUpdate,
    InventoryVendorPriceHistoryListResponse,
    InventoryVendorPriceHistoryRead,
    InventoryVendorRead,
    InventoryVendorUpdate,
    UpdateWarehouseProcurementCartItemRequest,
    WarehouseProcurementCartItemRead,
    WarehouseProcurementCartItemSource,
    WarehouseProcurementCartRead,
    WarehouseProcurementCartStatus,
    WarehouseProcurementCartVendorGroupRead,
    WarehouseProcurementProductRead,
    WarehouseProcurementProductsResponse,
    WarehouseProcurementVendorPriceRead,
    RegenerateWarehouseProcurementCartResponse,
    WarehouseLiveInventoryItemRead,
    WarehouseLiveInventoryResponse,
    WarehouseLiveStockStatus,
    WarehouseQuickScanBarcodeRequest,
    WarehouseQuickScanChangedUnitRead,
    WarehouseQuickScanConfirmRequest,
    WarehouseQuickScanConfirmResponse,
    WarehouseQuickScanMissingReason,
    WarehouseQuickScanMissingUnitRead,
    WarehouseQuickScanProductSummary,
    WarehouseQuickScanRecentScanRead,
    WarehouseQuickScanResult,
    WarehouseQuickScanSessionRead,
    WarehouseQuickScanSessionStatus,
    WarehouseQuickScanStatus,
    WarehouseQuickScanSummary,
    WarehouseReorderIssue,
    WarehouseReorderStockStatus,
    WarehouseReorderSuggestionRead,
    WarehouseReorderSuggestionsResponse,
    WarehouseVendorPOItemRead,
    WarehouseVendorPOListResponse,
    WarehouseVendorPOReceiptRead,
    WarehouseVendorPORead,
    WarehouseVendorPOStatus,
    ResolveWarehouseVendorInvoiceRequest,
    ValidateWarehouseVendorInvoiceRequest,
    WarehouseVendorInvoiceLineRead,
    WarehouseVendorInvoiceLineStatus,
    WarehouseVendorInvoiceListResponse,
    WarehouseVendorInvoiceRead,
    WarehouseVendorInvoiceTaxBreakdownRead,
    WarehouseVendorInvoiceStatus,
    WarehouseProductAliasCreate,
    WarehouseProductAliasListResponse,
    WarehouseProductAliasRead,
    WarehouseProductAliasUpdate,
    WarehouseMovedOutSummary,
    WarehouseMovedOutUnitRead,
    WarehouseMovedOutUnitsResponse,
    WarehouseMadeProductRead,
    WarehouseMadeProductsResponse,
    WarehouseSetupProductCreate,
    WarehouseSetupProductListResponse,
    WarehouseSetupProductRead,
    WarehouseSetupProductUpdate,
    InventoryConsumedUnitRead,
    InventoryDispatchRead,
    InventoryDispatchStatus,
    InventoryOrderItemRead,
    InventoryOrderListResponse,
    InventoryOrderRead,
    InventoryOrderStatus,
    InventoryPackedUnitRead,
    InventoryPackingOrderItemRead,
    InventoryPackingSessionRead,
    InventoryReceivedUnitRead,
    InventoryReceivingDiscrepancyCaseListResponse,
    InventoryReceivingDiscrepancyCaseRead,
    InventoryReceivingDiscrepancyStatus,
    InventoryReceivingMissingUnitRead,
    InventoryReceivingOrderItemRead,
    InventoryReceivingSessionRead,
    InventoryScanVarianceMissingUnitRead,
    InventoryScanVarianceRead,
    InventoryScanVarianceStatus,
    InventoryReceivingSessionStatus,
    InventoryBatchRead,
    InventoryUnit,
    InventoryUnitLocation,
    InventoryUnitRead,
    InventoryUnitsListResponse,
    InventoryUnitStatus,
    LabelDataResponse,
    LabelDataUnit,
    ReceivingSessionLabelDataResponse,
    MasterBarcodeRead,
    PackingSessionStatus,
    CompleteStockScanResponse,
    RecordStockScanRequest,
    RecordStockScanResponse,
    RecordPackingScanResponse,
    RecordReceivingScanResponse,
    ReplenishmentCartStatus,
    ReplenishmentTriggerType,
    ReversedConsumedUnitRead,
    ReverseConsumedUnitsRequest,
    ReverseConsumedUnitsResponse,
    RequestDiscrepancyBranchScanRequest,
    DiscrepancyBranchScanReasonType,
    StartScanSessionResponse,
    StartPackingResponse,
    StartReceivingResponse,
    SubmitReplenishmentCartRequest,
    SubmitReplenishmentCartResponse,
    StockAlertRead,
    ScanVarianceConsumptionReasonType,
    StockScanItemRead,
    StockScanUnitRead,
    StockScanSessionRead,
    StockScanSessionStatus,
    StockScanType,
    TodayQuickScanStateRead,
    TodayScanStateRead,
    TodayScanStatusResponse,
    UnitLookupResponse,
    UpdateReceivingDiscrepancyStatusRequest,
    UpdateCartItemRequest,
    VendorReceivingSessionStatus,
    WarehouseVendorReceivingLineRead,
    WarehouseVendorReceivingSessionRead,
    ReceiveVendorPORequest,
    ReceiveVendorPOResponse,
    MarkVendorSessionLabelsPrintedResponse,
    CreateBranchVendorPOFromCartResponse,
    EmailVendorPOResponse,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_store_operation_recipients,
)


logger = logging.getLogger(__name__)
try:
    import certifi
except ImportError:  # pragma: no cover - optional local CA bundle
    certifi = None


def _urlopen(request: urllib_request.Request, *, timeout: int):
    context = ssl.create_default_context(cafile=certifi.where()) if certifi is not None else None
    return urllib_request.urlopen(request, timeout=timeout, context=context)


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
READ_ROLES = {
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
    UserRole.BRANCH_MANAGER,
    UserRole.OPERATIONS_MANAGER,
}
SCAN_ACCESS_ROLES = {UserRole.BRANCH_MANAGER, UserRole.STAFF}
STOCK_LEVEL_READ_ROLES = {
    UserRole.SUPER_ADMIN,
    UserRole.IBC_ADMIN,
    UserRole.BRANCH_MANAGER,
    UserRole.OPERATIONS_MANAGER,
    UserRole.STAKEHOLDER,
}
BARCODE_PREFIX = "IBC"
BARCODE_WIDTH = 6
PRODUCT_BARCODE_PATTERN = re.compile(rf"^{BARCODE_PREFIX}\d{{{BARCODE_WIDTH}}}$")
UNIT_BARCODE_PATTERN = re.compile(rf"^{BARCODE_PREFIX}\d{{{BARCODE_WIDTH}}}-\d{{4,}}$")
CLOSING_SCAN_REMINDER_WINDOW_MINUTES = 60


def _branch_visible_inventory_item_filter():
    return and_(
        InventoryItem.is_branch_visible.is_(True),
        InventoryItem.is_warehouse_only.is_(False),
    )


def create_inventory_item(
    db: Session,
    actor_user: User,
    payload: InventoryItemCreate,
) -> InventoryItemRead:
    _require_admin(actor_user)
    item = InventoryItem(
        item_name=payload.item_name.strip(),
        pack_description=payload.pack_description.strip(),
        pack_size=payload.pack_size,
        unit=payload.unit.value,
        price_per_unit=payload.price_per_unit,
        barcode=generate_next_inventory_barcode(db),
        is_branch_visible=True,
        is_warehouse_only=False,
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return serialize_inventory_item_for_role(item, actor_user)


def list_inventory_items(
    db: Session,
    actor_user: User,
    search: str | None,
    is_active: bool | None,
    page: int,
    limit: int,
    branch_id: UUID | None = None,
    branch_visible_only: bool = False,
) -> InventoryItemsListResponse:
    _require_read_access(actor_user)
    page = max(1, page)
    limit = max(1, min(100, limit))
    query = select(InventoryItem)
    count_query = select(func.count()).select_from(InventoryItem)
    active_count = _count_by_status(db, True)
    inactive_count = _count_by_status(db, False)

    filters = []
    if actor_user.role not in ADMIN_ROLES:
        filters.append(InventoryItem.is_active.is_(True))
        filters.append(_branch_visible_inventory_item_filter())
    elif is_active is not None:
        filters.append(InventoryItem.is_active.is_(is_active))
    if branch_visible_only:
        filters.append(_branch_visible_inventory_item_filter())

    normalized_search = (search or "").strip()
    if normalized_search:
        search_filter = or_(
            InventoryItem.item_name.ilike(f"%{normalized_search}%"),
            InventoryItem.pack_description.ilike(f"%{normalized_search}%"),
        )
        if actor_user.role in ADMIN_ROLES:
            search_filter = or_(
                search_filter,
                InventoryItem.barcode.ilike(f"%{normalized_search}%"),
            )
        filters.append(search_filter)

    for query_filter in filters:
        query = query.where(query_filter)
        count_query = count_query.where(query_filter)

    total = db.scalar(count_query) or 0
    items = list(
        db.scalars(
            query.order_by(InventoryItem.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit),
        ).all(),
    )
    branch_total = _active_branch_count(db) if actor_user.role in ADMIN_ROLES else 0
    configured_counts = (
        _configured_branch_counts(db, [item.id for item in items])
        if actor_user.role in ADMIN_ROLES
        else {}
    )
    branch_limit_branch_id = _branch_limit_context_branch_id(db, actor_user, branch_id)
    branch_limits = (
        _branch_limits_for_items(db, [item.id for item in items], branch_limit_branch_id)
        if branch_limit_branch_id is not None
        else {}
    )
    return InventoryItemsListResponse(
        items=[
            serialize_inventory_item_for_role(
                item,
                actor_user,
                branches_configured=configured_counts.get(item.id, 0),
                total_branches=branch_total,
                branch_limit=branch_limits.get(item.id),
            )
            for item in items
        ],
        total=total,
        page=page,
        limit=limit,
        total_pages=ceil(total / limit) if total else 1,
        active_count=active_count,
        inactive_count=inactive_count,
    )


def get_inventory_item(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> InventoryItemRead:
    item = _get_visible_item(db, actor_user, item_id)
    return serialize_inventory_item_for_role(
        item,
        actor_user,
        branches_configured=(
            _configured_branch_count(db, item.id) if actor_user.role in ADMIN_ROLES else 0
        ),
        total_branches=(
            _active_branch_count(db) if actor_user.role in ADMIN_ROLES else 0
        ),
    )


def update_inventory_item(
    db: Session,
    actor_user: User,
    item_id: UUID,
    payload: InventoryItemUpdate,
) -> InventoryItemRead:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if isinstance(value, str):
            value = value.strip()
        elif hasattr(value, "value"):
            value = value.value
        setattr(item, field, value)
    item.updated_by_id = actor_user.id
    db.commit()
    db.refresh(item)
    return serialize_inventory_item_for_role(item, actor_user)


def update_inventory_item_status(
    db: Session,
    actor_user: User,
    item_id: UUID,
    payload: InventoryItemStatusUpdate,
) -> InventoryItemRead:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    # Future inventory phases can block deactivation when active branch orders exist.
    item.is_active = payload.is_active
    item.updated_by_id = actor_user.id
    db.commit()
    db.refresh(item)
    return serialize_inventory_item_for_role(item, actor_user)


def list_warehouse_setup_products(
    db: Session,
    actor_user: User,
    search: str | None = None,
    is_active: bool | None = None,
) -> WarehouseSetupProductListResponse:
    _require_warehouse_setup_actor(db, actor_user)
    query = select(WarehouseProduct)
    filters = []
    if is_active is not None:
        filters.append(WarehouseProduct.is_active.is_(is_active))
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                WarehouseProduct.product_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.display_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.category.ilike(f"%{normalized_search}%"),
                WarehouseProduct.id.in_(
                    select(WarehouseProductAlias.product_id).where(
                        WarehouseProductAlias.alias_name.ilike(f"%{normalized_search}%"),
                    ),
                ),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)

    products = list(db.scalars(query.order_by(WarehouseProduct.product_name.asc())).all())
    product_ids = [product.id for product in products]
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, product_ids)
    alias_counts = _alias_counts_for_products(db, product_ids)
    return WarehouseSetupProductListResponse(
        items=[
            _serialize_warehouse_setup_product(
                product,
                aliases_count=alias_counts.get(product.id, 0),
                linked_vendors_count=vendor_counts.get(product.id, 0),
                lowest_price=lowest_prices.get(product.id),
            )
            for product in products
        ],
        total=len(products),
        active_count=_count_warehouse_products_by_status(db, True),
        inactive_count=_count_warehouse_products_by_status(db, False),
    )


def list_warehouse_live_inventory(
    db: Session,
    actor_user: User,
    search: str | None = None,
) -> WarehouseLiveInventoryResponse:
    _require_admin(actor_user)
    query = (
        select(WarehouseProduct)
        .where(WarehouseProduct.is_active.is_(True))
        .options(joinedload(WarehouseProduct.branch_inventory_item))
    )
    normalized_search = (search or "").strip()
    if normalized_search:
        like_value = f"%{normalized_search}%"
        query = query.where(
            or_(
                WarehouseProduct.product_name.ilike(like_value),
                WarehouseProduct.display_name.ilike(like_value),
                WarehouseProduct.product_code.ilike(like_value),
                WarehouseProduct.category.ilike(like_value),
                WarehouseProduct.pack_type.ilike(like_value),
                WarehouseProduct.quantity_unit.ilike(like_value),
            ),
        )
    products = list(db.scalars(query.order_by(WarehouseProduct.display_name.asc())).all())
    product_ids = [product.id for product in products]
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, product_ids)
    items = [
        _warehouse_live_inventory_item_read(
            db,
            product,
            linked_vendors_count=vendor_counts.get(product.id, 0),
            lowest_price=lowest_prices.get(product.id),
        )
        for product in products
    ]
    return WarehouseLiveInventoryResponse(
        items=items,
        total=len(items),
        in_stock_count=sum(1 for item in items if item.current_stock > 0),
        no_stock_count=sum(1 for item in items if item.stock_status == WarehouseLiveStockStatus.NO_STOCK),
        reorder_needed_count=sum(
            1 for item in items if item.stock_status == WarehouseLiveStockStatus.REORDER_NEEDED
        ),
        below_min_count=sum(1 for item in items if item.stock_status == WarehouseLiveStockStatus.BELOW_MIN),
        limits_missing_count=sum(1 for item in items if item.stock_status == WarehouseLiveStockStatus.LIMITS_MISSING),
    )


def start_warehouse_quick_scan_session(
    db: Session,
    actor_user: User,
) -> WarehouseQuickScanSessionRead:
    _require_admin(actor_user)
    _ensure_barcode_stock_scans(db)
    now = _utc_now()
    expected_units = _warehouse_quick_scan_expected_units(db)
    session = WarehouseStockCountSession(
        status=WarehouseQuickScanSessionStatus.IN_PROGRESS.value,
        started_by_id=actor_user.id,
        started_at=now,
        total_items_expected=len(expected_units),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return WarehouseQuickScanSessionRead(
        session_id=session.id,
        status=WarehouseQuickScanSessionStatus(session.status),
        started_at=session.started_at,
        expected_units_count=len(expected_units),
        expected_products_count=len({product.id for _unit, product in expected_units if product is not None}),
    )


def record_warehouse_quick_scan_barcode(
    db: Session,
    actor_user: User,
    session_id: UUID,
    payload: WarehouseQuickScanBarcodeRequest,
) -> WarehouseQuickScanResult:
    _require_admin(actor_user)
    session = _get_warehouse_quick_scan_session_or_404(db, session_id)
    _ensure_warehouse_quick_scan_active(session)
    barcode = payload.barcode.strip()
    if not barcode:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Barcode is required",
        )
    now = _utc_now()
    unit_row, product = _warehouse_unit_by_barcode(db, barcode)
    duplicate = db.scalar(
        select(WarehouseStockCountScan.id).where(
            WarehouseStockCountScan.session_id == session.id,
            WarehouseStockCountScan.barcode == barcode,
        ),
    )
    if duplicate is not None:
        scan = _add_warehouse_quick_scan_line(
            db,
            session,
            actor_user,
            barcode,
            WarehouseQuickScanStatus.DUPLICATE,
            "Already scanned in this count",
            now,
            unit_row=unit_row,
            product=product,
        )
        db.commit()
        return _warehouse_quick_scan_result(
            db,
            session,
            scan,
            unit_row,
            product,
            "Already scanned in this count",
        )

    if unit_row is None:
        scan = _add_warehouse_quick_scan_line(
            db,
            session,
            actor_user,
            barcode,
            WarehouseQuickScanStatus.UNKNOWN,
            "Barcode not found",
            now,
        )
        db.commit()
        return _warehouse_quick_scan_result(db, session, scan, None, None, "Barcode not found")

    if product is None:
        scan = _add_warehouse_quick_scan_line(
            db,
            session,
            actor_user,
            barcode,
            WarehouseQuickScanStatus.WRONG_SCOPE,
            "This unit is not a warehouse product",
            now,
            unit_row=unit_row,
        )
        db.commit()
        return _warehouse_quick_scan_result(
            db,
            session,
            scan,
            unit_row,
            None,
            "This unit is not a warehouse product",
        )

    if not _is_available_warehouse_unit(unit_row):
        scan = _add_warehouse_quick_scan_line(
            db,
            session,
            actor_user,
            barcode,
            WarehouseQuickScanStatus.NOT_AVAILABLE,
            "This unit is not available in warehouse",
            now,
            unit_row=unit_row,
            product=product,
        )
        db.commit()
        return _warehouse_quick_scan_result(
            db,
            session,
            scan,
            unit_row,
            product,
            "This unit is not available in warehouse",
        )

    scan = _add_warehouse_quick_scan_line(
        db,
        session,
        actor_user,
        barcode,
        WarehouseQuickScanStatus.MATCHED,
        "Matched warehouse unit",
        now,
        unit_row=unit_row,
        product=product,
    )
    db.commit()
    return _warehouse_quick_scan_result(db, session, scan, unit_row, product, "Matched warehouse unit")


def get_warehouse_quick_scan_summary(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> WarehouseQuickScanSummary:
    _require_admin(actor_user)
    session = _get_warehouse_quick_scan_session_or_404(db, session_id)
    return _warehouse_quick_scan_summary(db, session)


def confirm_warehouse_quick_scan_missing(
    db: Session,
    actor_user: User,
    session_id: UUID,
    payload: WarehouseQuickScanConfirmRequest,
) -> WarehouseQuickScanConfirmResponse:
    _require_admin(actor_user)
    session = _get_warehouse_quick_scan_session_or_404(db, session_id)
    _ensure_warehouse_quick_scan_active(session)
    summary_data = _warehouse_quick_scan_summary_data(db, session)
    missing_units = summary_data["missing_units"]
    if missing_units and payload.reason is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reason is required when missing units are confirmed",
        )

    now = _utc_now()
    changed_units: list[WarehouseQuickScanChangedUnitRead] = []
    reason = payload.reason
    note = (payload.note or "").strip() or None
    for unit_row, product in missing_units:
        previous_status = InventoryUnitStatus(unit_row.status)
        next_status = _warehouse_quick_scan_target_status(reason)
        unit_row.status = next_status.value
        if next_status == InventoryUnitStatus.CONSUMED:
            unit_row.current_location = InventoryUnitLocation.CONSUMED.value
            unit_row.consumed_at = now
            unit_row.consumed_by_id = actor_user.id
        else:
            unit_row.current_location = InventoryUnitLocation.RETIRED.value
            unit_row.retired_at = now
            unit_row.retired_reason = _warehouse_quick_scan_retired_reason(reason, note)
        unit_row.notes = _append_unit_note(
            unit_row.notes,
            f"Warehouse Quick Scan {reason.value if reason else 'NO_CHANGE'}"
            + (f": {note}" if note else ""),
        )
        changed_units.append(
            WarehouseQuickScanChangedUnitRead(
                stock_unit_id=unit_row.id,
                barcode=unit_row.unit_barcode,
                warehouse_product_id=product.id if product else None,
                product_name=_warehouse_quick_scan_product_name(product, unit_row),
                previous_status=previous_status,
                new_status=next_status,
            ),
        )

    session.status = WarehouseQuickScanSessionStatus.COMPLETED.value
    session.completed_at = now
    if note:
        session.note = note
    _write_warehouse_quick_scan_audit(
        db,
        actor_user,
        session,
        summary_data,
        reason,
        note,
        changed_units,
    )
    db.commit()
    message = (
        "Stock count completed. No missing units."
        if not missing_units
        else f"Stock count completed. {len(changed_units)} missing unit(s) removed from available warehouse stock."
    )
    return WarehouseQuickScanConfirmResponse(
        session_id=session.id,
        status=WarehouseQuickScanSessionStatus.COMPLETED,
        message=message,
        reason=reason,
        expected_units_count=summary_data["expected_units_count"],
        matched_units_count=summary_data["matched_units_count"],
        missing_units_count=len(missing_units),
        changed_units_count=len(changed_units),
        changed_units=changed_units,
    )


def cancel_warehouse_quick_scan_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> WarehouseQuickScanSessionRead:
    _require_admin(actor_user)
    session = _get_warehouse_quick_scan_session_or_404(db, session_id)
    if session.status == WarehouseQuickScanSessionStatus.COMPLETED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Completed stock counts cannot be cancelled",
        )
    if session.status != WarehouseQuickScanSessionStatus.CANCELLED.value:
        session.status = WarehouseQuickScanSessionStatus.CANCELLED.value
        session.cancelled_at = _utc_now()
        db.commit()
        db.refresh(session)
    expected_units = _warehouse_quick_scan_expected_units(db)
    return WarehouseQuickScanSessionRead(
        session_id=session.id,
        status=WarehouseQuickScanSessionStatus(session.status),
        started_at=session.started_at,
        expected_units_count=len(expected_units),
        expected_products_count=len({product.id for _unit, product in expected_units if product is not None}),
    )


def create_warehouse_setup_product(
    db: Session,
    actor_user: User,
    payload: WarehouseSetupProductCreate,
) -> WarehouseSetupProductRead:
    _require_warehouse_setup_actor(db, actor_user)
    validate_warehouse_stock_limit(
        payload.min_stock,
        payload.reorder_point,
        payload.max_stock,
        require_limits=True,
    )
    display_name = _warehouse_product_display_name(payload)
    _ensure_unique_warehouse_product_display_name(db, display_name)
    product_code = generate_next_inventory_barcode(db)
    product = WarehouseProduct(
        product_name=payload.product_name.strip(),
        display_name=display_name,
        product_code=product_code,
        pack_type=payload.pack_type.strip(),
        quantity_per_pack=payload.quantity_per_pack,
        quantity_unit=payload.quantity_unit.value,
        category=_clean_optional_text(payload.category),
        image_url=_clean_optional_text(payload.image_url),
        min_stock=payload.min_stock,
        reorder_point=payload.reorder_point,
        max_stock=payload.max_stock,
        is_active=payload.is_active,
        create_in_branch_inventory=payload.create_in_branch_inventory,
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(product)
    db.flush()
    if payload.create_in_branch_inventory:
        branch_item = _ensure_branch_inventory_item_for_warehouse_product(
            db,
            actor_user,
            product,
            product_code,
        )
        product.branch_inventory_item_id = branch_item.id
        _sync_branch_limits_from_product(db, actor_user, product)
    else:
        _ensure_warehouse_tracking_inventory_item_for_warehouse_product(
            db,
            actor_user,
            product,
            product_code,
        )
    _sync_warehouse_product_aliases(
        db,
        product_id=product.id,
        alias_names=payload.aliases,
        actor_user=actor_user,
    )
    db.commit()
    db.refresh(product)
    alias_counts = _alias_counts_for_products(db, [product.id])
    return _serialize_warehouse_setup_product(product, aliases_count=alias_counts.get(product.id, 0))


def update_warehouse_setup_product(
    db: Session,
    actor_user: User,
    item_id: UUID,
    payload: WarehouseSetupProductUpdate,
) -> WarehouseSetupProductRead:
    _require_warehouse_setup_actor(db, actor_user)
    product = _get_warehouse_product_or_404(db, item_id)
    changes = payload.model_dump(exclude_unset=True)
    alias_names = changes.pop("aliases", None)
    requested_branch_inventory = changes.pop("create_in_branch_inventory", None)
    final_min_stock = changes.get("min_stock", product.min_stock)
    final_reorder_point = changes.get("reorder_point", product.reorder_point)
    final_max_stock = changes.get("max_stock", product.max_stock)
    final_is_active = changes.get("is_active", product.is_active)
    validate_warehouse_stock_limit(
        final_min_stock,
        final_reorder_point,
        final_max_stock,
        require_limits=bool(final_is_active),
    )
    for field, value in changes.items():
        if field == "display_name":
            value = _warehouse_product_display_name_from_values(
                product_name=changes.get("product_name", product.product_name),
                display_name=value,
                pack_type=changes.get("pack_type", product.pack_type),
                quantity_per_pack=changes.get("quantity_per_pack", product.quantity_per_pack),
                quantity_unit=changes.get("quantity_unit", product.quantity_unit),
            )
            _ensure_unique_warehouse_product_display_name(db, value, exclude_product_id=product.id)
        elif isinstance(value, str) or value is None:
            value = _clean_optional_text(value)
        elif hasattr(value, "value"):
            value = value.value
        setattr(product, field, value)
    if "display_name" not in changes and any(
        key in changes for key in {"product_name", "pack_type", "quantity_per_pack", "quantity_unit"}
    ):
        product.display_name = _warehouse_product_display_name_from_values(
            product_name=product.product_name,
            display_name=product.display_name,
            pack_type=product.pack_type,
            quantity_per_pack=product.quantity_per_pack,
            quantity_unit=product.quantity_unit,
        )
        _ensure_unique_warehouse_product_display_name(db, product.display_name, exclude_product_id=product.id)
    if requested_branch_inventory is True:
        if not product.product_code:
            product.product_code = generate_next_inventory_barcode(db)
        if product.branch_inventory_item_id is None:
            branch_item = _ensure_branch_inventory_item_for_warehouse_product(
                db,
                actor_user,
                product,
                product.product_code,
            )
            product.branch_inventory_item_id = branch_item.id
        product.create_in_branch_inventory = True
    elif requested_branch_inventory is False and product.branch_inventory_item_id is None:
        product.create_in_branch_inventory = False
    _sync_branch_item_from_product(db, actor_user, product)
    _sync_branch_limits_from_product(db, actor_user, product)
    product.updated_by_id = actor_user.id
    if alias_names is not None:
        _sync_warehouse_product_aliases(
            db,
            product_id=product.id,
            alias_names=alias_names,
            actor_user=actor_user,
        )
    db.commit()
    db.refresh(product)
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, [product.id])
    alias_counts = _alias_counts_for_products(db, [product.id])
    return _serialize_warehouse_setup_product(
        product,
        aliases_count=alias_counts.get(product.id, 0),
        linked_vendors_count=vendor_counts.get(product.id, 0),
        lowest_price=lowest_prices.get(product.id),
    )


def list_linkable_branch_inventory_items(
    db: Session,
    actor_user: User,
    search: str | None = None,
) -> LinkableBranchInventoryItemsResponse:
    _require_warehouse_setup_actor(db, actor_user)
    linked_item_ids = select(WarehouseProduct.branch_inventory_item_id).where(
        WarehouseProduct.branch_inventory_item_id.is_not(None),
    )
    query = select(InventoryItem).where(
        InventoryItem.is_active.is_(True),
        _branch_visible_inventory_item_filter(),
        InventoryItem.id.not_in(linked_item_ids),
    )
    normalized_search = (search or "").strip()
    if normalized_search:
        like_value = f"%{normalized_search}%"
        query = query.where(
            or_(
                InventoryItem.item_name.ilike(like_value),
                InventoryItem.pack_description.ilike(like_value),
                InventoryItem.barcode.ilike(like_value),
            ),
        )
    items = list(db.scalars(query.order_by(InventoryItem.item_name.asc()).limit(100)).all())
    return LinkableBranchInventoryItemsResponse(
        items=[
            LinkableBranchInventoryItemRead(
                id=item.id,
                item_name=item.item_name,
                pack_description=item.pack_description,
                pack_size=item.pack_size,
                unit=item.unit,
                barcode=item.barcode,
                is_active=item.is_active,
            )
            for item in items
        ],
        total=len(items),
    )


def link_warehouse_product_to_branch_inventory_item(
    db: Session,
    actor_user: User,
    product_id: UUID,
    payload: LinkWarehouseProductBranchItemRequest,
) -> WarehouseSetupProductRead:
    _require_warehouse_setup_actor(db, actor_user)
    product = _get_warehouse_product_or_404(db, product_id)
    branch_item = db.get(InventoryItem, payload.branch_inventory_item_id)
    if branch_item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch inventory product not found.",
        )
    if not branch_item.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active branch inventory products can be linked.",
        )
    existing_link = db.scalar(
        select(WarehouseProduct).where(
            WarehouseProduct.branch_inventory_item_id == branch_item.id,
            WarehouseProduct.id != product.id,
        ),
    )
    if existing_link is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This branch product is already linked to another warehouse product.",
        )
    code_conflict = db.scalar(
        select(WarehouseProduct).where(
            WarehouseProduct.product_code == branch_item.barcode,
            WarehouseProduct.id != product.id,
        ),
    )
    if code_conflict is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This branch product barcode is already used by another warehouse product.",
        )

    product.branch_inventory_item_id = branch_item.id
    product.product_code = branch_item.barcode
    product.create_in_branch_inventory = True
    product.updated_by_id = actor_user.id
    branch_item.is_branch_visible = True
    branch_item.is_warehouse_only = False
    branch_item.updated_by_id = actor_user.id
    db.execute(
        sa_update(InventoryVendorProductPrice)
        .where(InventoryVendorProductPrice.warehouse_product_id == product.id)
        .values(item_id=branch_item.id),
    )
    db.commit()
    db.refresh(product)
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, [product.id])
    alias_counts = _alias_counts_for_products(db, [product.id])
    return _serialize_warehouse_setup_product(
        product,
        aliases_count=alias_counts.get(product.id, 0),
        linked_vendors_count=vendor_counts.get(product.id, 0),
        lowest_price=lowest_prices.get(product.id),
    )


def list_warehouse_made_products(
    db: Session,
    actor_user: User,
    search: str | None = None,
) -> WarehouseMadeProductsResponse:
    _require_admin(actor_user)
    linked_item_ids = select(WarehouseProduct.branch_inventory_item_id).where(
        WarehouseProduct.branch_inventory_item_id.is_not(None),
    )
    query = select(InventoryItem).where(
        InventoryItem.is_active.is_(True),
        _branch_visible_inventory_item_filter(),
        InventoryItem.id.not_in(linked_item_ids),
    )
    normalized_search = (search or "").strip()
    if normalized_search:
        like_value = f"%{normalized_search}%"
        query = query.where(
            or_(
                InventoryItem.item_name.ilike(like_value),
                InventoryItem.pack_description.ilike(like_value),
                InventoryItem.barcode.ilike(like_value),
            ),
        )
    items = list(db.scalars(query.order_by(InventoryItem.item_name.asc()).limit(100)).all())
    return WarehouseMadeProductsResponse(
        items=[
            WarehouseMadeProductRead(
                inventory_item_id=item.id,
                item_name=item.item_name,
                display_name=item.item_name,
                pack_type=item.pack_description,
                quantity_per_pack=item.pack_size,
                unit=item.unit,
                product_barcode=item.barcode,
                last_sequence_number=item.last_sequence_number,
            )
            for item in items
        ],
        total=len(items),
    )


def update_warehouse_setup_product_image(
    db: Session,
    actor_user: User,
    product_id: UUID,
    filename: str,
    content_type: str | None,
    content: bytes,
) -> WarehouseSetupProductRead:
    _require_warehouse_setup_actor(db, actor_user)
    product = _get_warehouse_product_or_404(db, product_id)
    image_url = _store_warehouse_product_image(filename, content_type, content)
    _delete_uploaded_file(product.image_url)
    product.image_url = image_url
    product.updated_by_id = actor_user.id
    db.commit()
    db.refresh(product)
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, [product.id])
    alias_counts = _alias_counts_for_products(db, [product.id])
    return _serialize_warehouse_setup_product(
        product,
        aliases_count=alias_counts.get(product.id, 0),
        linked_vendors_count=vendor_counts.get(product.id, 0),
        lowest_price=lowest_prices.get(product.id),
    )


def remove_warehouse_setup_product_image(
    db: Session,
    actor_user: User,
    product_id: UUID,
) -> WarehouseSetupProductRead:
    _require_warehouse_setup_actor(db, actor_user)
    product = _get_warehouse_product_or_404(db, product_id)
    _delete_uploaded_file(product.image_url)
    product.image_url = None
    product.updated_by_id = actor_user.id
    db.commit()
    db.refresh(product)
    vendor_counts, lowest_prices = _vendor_price_summary_for_products(db, [product.id])
    alias_counts = _alias_counts_for_products(db, [product.id])
    return _serialize_warehouse_setup_product(
        product,
        aliases_count=alias_counts.get(product.id, 0),
        linked_vendors_count=vendor_counts.get(product.id, 0),
        lowest_price=lowest_prices.get(product.id),
    )


def list_warehouse_product_aliases(
    db: Session,
    actor_user: User,
    search: str | None = None,
    is_active: bool | None = None,
    product_id: UUID | None = None,
) -> WarehouseProductAliasListResponse:
    _require_warehouse_setup_actor(db, actor_user)
    query = (
        select(WarehouseProductAlias)
        .join(WarehouseProduct, WarehouseProduct.id == WarehouseProductAlias.product_id)
        .options(joinedload(WarehouseProductAlias.product))
    )
    filters = []
    if is_active is not None:
        filters.append(WarehouseProductAlias.is_active.is_(is_active))
    if product_id is not None:
        filters.append(WarehouseProductAlias.product_id == product_id)
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                WarehouseProductAlias.alias_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.product_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.display_name.ilike(f"%{normalized_search}%"),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)
    aliases = list(
        db.scalars(
            query.order_by(WarehouseProductAlias.alias_name.asc(), WarehouseProductAlias.created_at.desc()),
        ).all(),
    )
    return WarehouseProductAliasListResponse(
        items=[_serialize_warehouse_product_alias(alias) for alias in aliases],
        total=len(aliases),
        active_count=_count_warehouse_aliases_by_status(db, True),
        inactive_count=_count_warehouse_aliases_by_status(db, False),
    )


def create_warehouse_product_alias(
    db: Session,
    actor_user: User,
    payload: WarehouseProductAliasCreate,
) -> WarehouseProductAliasRead:
    _require_warehouse_setup_actor(db, actor_user)
    _get_warehouse_product_or_404(db, payload.product_id)
    alias = WarehouseProductAlias(
        product_id=payload.product_id,
        alias_name=payload.alias_name.strip(),
        is_active=payload.is_active,
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(alias)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Alias already exists for this warehouse product.",
        ) from exc
    db.refresh(alias)
    return _serialize_warehouse_product_alias(alias)


def update_warehouse_product_alias(
    db: Session,
    actor_user: User,
    alias_id: UUID,
    payload: WarehouseProductAliasUpdate,
) -> WarehouseProductAliasRead:
    _require_warehouse_setup_actor(db, actor_user)
    alias = _get_warehouse_product_alias_or_404(db, alias_id)
    changes = payload.model_dump(exclude_unset=True)
    if "product_id" in changes:
        _get_warehouse_product_or_404(db, changes["product_id"])
    for field, value in changes.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(alias, field, value)
    alias.updated_by_id = actor_user.id
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Alias already exists for this warehouse product.",
        ) from exc
    db.refresh(alias)
    return _serialize_warehouse_product_alias(alias)


def list_inventory_vendors(
    db: Session,
    actor_user: User,
    search: str | None = None,
    is_active: bool | None = None,
) -> InventoryVendorListResponse:
    _require_warehouse_setup_actor(db, actor_user)
    query = select(InventoryVendor)
    filters = []
    if is_active is not None:
        filters.append(InventoryVendor.is_active.is_(is_active))
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                InventoryVendor.vendor_name.ilike(f"%{normalized_search}%"),
                InventoryVendor.contact_person.ilike(f"%{normalized_search}%"),
                InventoryVendor.email.ilike(f"%{normalized_search}%"),
                InventoryVendor.phone.ilike(f"%{normalized_search}%"),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)

    vendors = list(db.scalars(query.order_by(InventoryVendor.vendor_name.asc())).all())
    linked_counts = _linked_product_counts_for_vendors(db, [vendor.id for vendor in vendors])
    return InventoryVendorListResponse(
        items=[
            _serialize_inventory_vendor(
                vendor,
                linked_products_count=linked_counts.get(vendor.id, 0),
            )
            for vendor in vendors
        ],
        total=len(vendors),
        active_count=_count_inventory_vendors_by_status(db, True),
        inactive_count=_count_inventory_vendors_by_status(db, False),
    )


def create_inventory_vendor(
    db: Session,
    actor_user: User,
    payload: InventoryVendorCreate,
) -> InventoryVendorRead:
    _require_warehouse_setup_actor(db, actor_user)
    vendor = InventoryVendor(
        vendor_name=payload.vendor_name.strip(),
        contact_person=_clean_optional_text(payload.contact_person),
        phone=_clean_optional_text(payload.phone),
        email=_clean_optional_text(payload.email),
        address=_clean_optional_text(payload.address),
        tax_number=_clean_optional_text(payload.tax_number),
        is_active=payload.is_active,
        notes=_clean_optional_text(payload.notes),
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return _serialize_inventory_vendor(vendor)


def update_inventory_vendor(
    db: Session,
    actor_user: User,
    vendor_id: UUID,
    payload: InventoryVendorUpdate,
) -> InventoryVendorRead:
    _require_warehouse_setup_actor(db, actor_user)
    vendor = _get_inventory_vendor_or_404(db, vendor_id)
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if isinstance(value, str) or value is None:
            value = _clean_optional_text(value)
        setattr(vendor, field, value)
    vendor.updated_by_id = actor_user.id
    db.commit()
    db.refresh(vendor)
    linked_counts = _linked_product_counts_for_vendors(db, [vendor.id])
    return _serialize_inventory_vendor(
        vendor,
        linked_products_count=linked_counts.get(vendor.id, 0),
    )


def list_inventory_vendor_product_prices(
    db: Session,
    actor_user: User,
    search: str | None = None,
    is_active: bool | None = None,
    warehouse_product_id: UUID | None = None,
    vendor_id: UUID | None = None,
) -> InventoryVendorProductPriceListResponse:
    _require_warehouse_setup_actor(db, actor_user)
    query = (
        select(InventoryVendorProductPrice)
        .join(WarehouseProduct, WarehouseProduct.id == InventoryVendorProductPrice.warehouse_product_id)
        .join(InventoryVendor, InventoryVendor.id == InventoryVendorProductPrice.vendor_id)
        .options(
            joinedload(InventoryVendorProductPrice.warehouse_product),
            joinedload(InventoryVendorProductPrice.vendor),
        )
    )
    filters = []
    if is_active is not None:
        filters.append(InventoryVendorProductPrice.is_active.is_(is_active))
    if warehouse_product_id is not None:
        filters.append(InventoryVendorProductPrice.warehouse_product_id == warehouse_product_id)
    if vendor_id is not None:
        filters.append(InventoryVendorProductPrice.vendor_id == vendor_id)
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                WarehouseProduct.product_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.display_name.ilike(f"%{normalized_search}%"),
                InventoryVendor.vendor_name.ilike(f"%{normalized_search}%"),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)

    prices = list(
        db.scalars(
            query.order_by(
                InventoryVendorProductPrice.updated_at.desc(),
                InventoryVendorProductPrice.created_at.desc(),
            ),
        ).all(),
    )
    return InventoryVendorProductPriceListResponse(
        items=[_serialize_inventory_vendor_product_price(price) for price in prices],
        total=len(prices),
        active_count=_count_vendor_product_prices_by_status(db, True),
        inactive_count=_count_vendor_product_prices_by_status(db, False),
    )


def create_inventory_vendor_product_price(
    db: Session,
    actor_user: User,
    payload: InventoryVendorProductPriceCreate,
) -> InventoryVendorProductPriceRead:
    _require_warehouse_setup_actor(db, actor_user)
    warehouse_product = _get_warehouse_product_or_404(db, payload.warehouse_product_id)
    _get_inventory_vendor_or_404(db, payload.vendor_id)
    existing = db.scalar(
        select(InventoryVendorProductPrice).where(
            InventoryVendorProductPrice.vendor_id == payload.vendor_id,
            InventoryVendorProductPrice.warehouse_product_id == payload.warehouse_product_id,
        ),
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vendor price already exists for this product. Edit the existing price.",
        )
    price = InventoryVendorProductPrice(
        vendor_id=payload.vendor_id,
        item_id=_tracking_inventory_item_for_warehouse_product(db, actor_user, warehouse_product).id,
        warehouse_product_id=payload.warehouse_product_id,
        unit_price=payload.unit_price,
        currency=payload.currency.strip().upper(),
        min_order_quantity=payload.min_order_quantity,
        lead_time_days=payload.lead_time_days,
        effective_from=payload.effective_from,
        is_active=payload.is_active,
        notes=_clean_optional_text(payload.notes),
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(price)
    db.commit()
    db.refresh(price)
    _create_vendor_price_history(
        db,
        price,
        old_price=None,
        new_price=price.unit_price,
        source="MANUAL_UPDATE",
        actor_user=actor_user,
    )
    db.commit()
    db.refresh(price)
    return _serialize_inventory_vendor_product_price(price)


def update_inventory_vendor_product_price(
    db: Session,
    actor_user: User,
    price_id: UUID,
    payload: InventoryVendorProductPriceUpdate,
) -> InventoryVendorProductPriceRead:
    _require_warehouse_setup_actor(db, actor_user)
    price = _get_vendor_product_price_or_404(db, price_id)
    changes = payload.model_dump(exclude_unset=True)
    next_vendor_id = changes.get("vendor_id", price.vendor_id)
    next_product_id = changes.get("warehouse_product_id", price.warehouse_product_id)
    if "vendor_id" in changes:
        _get_inventory_vendor_or_404(db, next_vendor_id)
    next_warehouse_product = price.warehouse_product
    if "warehouse_product_id" in changes:
        next_warehouse_product = _get_warehouse_product_or_404(db, next_product_id)
    if next_vendor_id != price.vendor_id or next_product_id != price.warehouse_product_id:
        duplicate = db.scalar(
            select(InventoryVendorProductPrice).where(
                InventoryVendorProductPrice.vendor_id == next_vendor_id,
                InventoryVendorProductPrice.warehouse_product_id == next_product_id,
                InventoryVendorProductPrice.id != price.id,
            ),
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Vendor price already exists for this product. Edit the existing price.",
            )
    old_price = price.unit_price
    for field, value in changes.items():
        if field == "currency" and isinstance(value, str):
            value = value.strip().upper()
        elif isinstance(value, str) or value is None:
            value = _clean_optional_text(value)
        setattr(price, field, value)
    if next_warehouse_product is not None:
        price.item_id = _tracking_inventory_item_for_warehouse_product(
            db,
            actor_user,
            next_warehouse_product,
        ).id
    price.updated_by_id = actor_user.id
    db.commit()
    db.refresh(price)
    if "unit_price" in changes and old_price != price.unit_price:
        _create_vendor_price_history(
            db,
            price,
            old_price=old_price,
            new_price=price.unit_price,
            source="MANUAL_UPDATE",
            actor_user=actor_user,
        )
        db.commit()
        db.refresh(price)
    return _serialize_inventory_vendor_product_price(price)


def list_inventory_vendor_price_history(
    db: Session,
    actor_user: User,
    search: str | None = None,
    warehouse_product_id: UUID | None = None,
    vendor_id: UUID | None = None,
) -> InventoryVendorPriceHistoryListResponse:
    _require_warehouse_setup_actor(db, actor_user)
    query = (
        select(InventoryVendorPriceHistory)
        .join(WarehouseProduct, WarehouseProduct.id == InventoryVendorPriceHistory.warehouse_product_id)
        .join(InventoryVendor, InventoryVendor.id == InventoryVendorPriceHistory.vendor_id)
        .options(
            joinedload(InventoryVendorPriceHistory.warehouse_product),
            joinedload(InventoryVendorPriceHistory.vendor),
            joinedload(InventoryVendorPriceHistory.changed_by),
        )
    )
    filters = []
    if warehouse_product_id is not None:
        filters.append(InventoryVendorPriceHistory.warehouse_product_id == warehouse_product_id)
    if vendor_id is not None:
        filters.append(InventoryVendorPriceHistory.vendor_id == vendor_id)
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                WarehouseProduct.product_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.display_name.ilike(f"%{normalized_search}%"),
                InventoryVendor.vendor_name.ilike(f"%{normalized_search}%"),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)
    history = list(
        db.scalars(query.order_by(InventoryVendorPriceHistory.changed_at.desc())).all(),
    )
    return InventoryVendorPriceHistoryListResponse(
        items=[_serialize_vendor_price_history(item) for item in history],
        total=len(history),
    )


def list_warehouse_procurement_products(
    db: Session,
    actor_user: User,
    search: str | None = None,
    vendor_id: UUID | None = None,
) -> WarehouseProcurementProductsResponse:
    _require_admin(actor_user)
    query = (
        select(WarehouseProduct)
        .where(WarehouseProduct.is_active.is_(True))
        .options(
            selectinload(WarehouseProduct.aliases),
            selectinload(WarehouseProduct.vendor_prices).joinedload(InventoryVendorProductPrice.vendor),
        )
    )
    normalized_search = (search or "").strip()
    if normalized_search:
        query = query.where(
            or_(
                WarehouseProduct.product_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.display_name.ilike(f"%{normalized_search}%"),
                WarehouseProduct.category.ilike(f"%{normalized_search}%"),
                WarehouseProduct.id.in_(
                    select(WarehouseProductAlias.product_id).where(
                        WarehouseProductAlias.alias_name.ilike(f"%{normalized_search}%"),
                    ),
                ),
                WarehouseProduct.id.in_(
                    select(InventoryVendorProductPrice.warehouse_product_id)
                    .join(InventoryVendor, InventoryVendor.id == InventoryVendorProductPrice.vendor_id)
                    .where(InventoryVendor.vendor_name.ilike(f"%{normalized_search}%")),
                ),
            ),
        )
    if vendor_id is not None:
        query = query.where(
            WarehouseProduct.id.in_(
                select(InventoryVendorProductPrice.warehouse_product_id).where(
                    InventoryVendorProductPrice.vendor_id == vendor_id,
                    InventoryVendorProductPrice.is_active.is_(True),
                ),
            ),
        )
    products = list(db.scalars(query.order_by(WarehouseProduct.display_name.asc())).all())
    procurement_products = [
        _serialize_warehouse_procurement_product(product, vendor_id=vendor_id)
        for product in products
    ]
    procurement_products = [
        product for product in procurement_products if product.active_vendor_prices
    ]
    return WarehouseProcurementProductsResponse(
        items=procurement_products,
        total=len(procurement_products),
    )


def get_or_create_active_warehouse_procurement_cart(
    db: Session,
    actor_user: User,
) -> WarehouseProcurementCart:
    _require_admin(actor_user)
    cart = _get_active_warehouse_procurement_cart(db, actor_user)
    if cart:
        return cart
    cart = WarehouseProcurementCart(
        user_id=actor_user.id,
        status=WarehouseProcurementCartStatus.ACTIVE.value,
    )
    db.add(cart)
    db.commit()
    db.refresh(cart)
    return _get_active_warehouse_procurement_cart_or_404(db, actor_user)


def get_warehouse_procurement_cart(
    db: Session,
    actor_user: User,
) -> WarehouseProcurementCartRead:
    cart = get_or_create_active_warehouse_procurement_cart(db, actor_user)
    return _serialize_warehouse_procurement_cart(cart)


def list_warehouse_reorder_suggestions(
    db: Session,
    actor_user: User,
) -> WarehouseReorderSuggestionsResponse:
    _require_admin(actor_user)
    suggestions = _build_warehouse_reorder_suggestions(db)
    actionable_suggestions = [
        suggestion
        for suggestion in suggestions
        if suggestion.issue is not None
        or suggestion.stock_status
        in {
            WarehouseReorderStockStatus.NO_STOCK,
            WarehouseReorderStockStatus.BELOW_MIN,
            WarehouseReorderStockStatus.REORDER_NEEDED,
        }
    ]
    return WarehouseReorderSuggestionsResponse(
        items=actionable_suggestions,
        total=len(actionable_suggestions),
        reorder_needed_count=sum(
            1
            for suggestion in actionable_suggestions
            if suggestion.issue != WarehouseReorderIssue.LIMITS_MISSING
            and suggestion.stock_status
            in {
                WarehouseReorderStockStatus.NO_STOCK,
                WarehouseReorderStockStatus.BELOW_MIN,
                WarehouseReorderStockStatus.REORDER_NEEDED,
            }
        ),
        limits_missing_count=sum(
            1
            for suggestion in actionable_suggestions
            if suggestion.issue == WarehouseReorderIssue.LIMITS_MISSING
        ),
        no_vendor_price_count=sum(
            1
            for suggestion in actionable_suggestions
            if suggestion.issue == WarehouseReorderIssue.NO_VENDOR_PRICE
        ),
    )


def regenerate_warehouse_reorder_cart(
    db: Session,
    actor_user: User,
) -> RegenerateWarehouseProcurementCartResponse:
    _require_admin(actor_user)
    cart = get_or_create_active_warehouse_procurement_cart(db, actor_user)
    suggestions = _build_warehouse_reorder_suggestions(db)
    now = _utc_now()

    for item in list(cart.items):
        if item.source == WarehouseProcurementCartItemSource.WAREHOUSE_AUTO_REORDER.value:
            db.delete(item)
    db.flush()

    generated_count = 0
    total_suggested_qty = 0
    for suggestion in suggestions:
        if (
            suggestion.issue is not None
            or suggestion.suggested_packs <= 0
            or suggestion.default_vendor_price_id is None
            or suggestion.default_vendor_id is None
            or suggestion.default_unit_price is None
        ):
            continue
        generated_count += 1
        total_suggested_qty += suggestion.suggested_packs
        line_total = _warehouse_procurement_line_total(
            suggestion.suggested_packs,
            suggestion.default_unit_price,
        )
        existing_item = db.scalar(
            select(WarehouseProcurementCartItem).where(
                WarehouseProcurementCartItem.cart_id == cart.id,
                WarehouseProcurementCartItem.warehouse_product_id == suggestion.warehouse_product_id,
                WarehouseProcurementCartItem.vendor_id == suggestion.default_vendor_id,
            ),
        )
        if (
            existing_item is not None
            and existing_item.source != WarehouseProcurementCartItemSource.WAREHOUSE_AUTO_REORDER.value
        ):
            # Keep manual cart lines intact; regeneration only manages auto-generated rows.
            continue
        if existing_item:
            existing_item.vendor_price_id = suggestion.default_vendor_price_id
            existing_item.quantity = suggestion.suggested_packs
            existing_item.unit_price = suggestion.default_unit_price
            existing_item.currency = suggestion.currency or existing_item.currency
            existing_item.line_total = line_total
            existing_item.source = WarehouseProcurementCartItemSource.WAREHOUSE_AUTO_REORDER.value
            existing_item.generated_at = now
            existing_item.notes = "Generated from warehouse reorder points."
        else:
            db.add(
                WarehouseProcurementCartItem(
                    cart_id=cart.id,
                    warehouse_product_id=suggestion.warehouse_product_id,
                    vendor_id=suggestion.default_vendor_id,
                    vendor_price_id=suggestion.default_vendor_price_id,
                    quantity=suggestion.suggested_packs,
                    unit_price=suggestion.default_unit_price,
                    currency=suggestion.currency or "EUR",
                    line_total=line_total,
                    notes="Generated from warehouse reorder points.",
                    source=WarehouseProcurementCartItemSource.WAREHOUSE_AUTO_REORDER.value,
                    generated_at=now,
                ),
            )

    db.commit()
    cart = _get_active_warehouse_procurement_cart_or_404(db, actor_user)
    skipped_limits = sum(
        1 for suggestion in suggestions if suggestion.issue == WarehouseReorderIssue.LIMITS_MISSING
    )
    skipped_no_vendor = sum(
        1 for suggestion in suggestions if suggestion.issue == WarehouseReorderIssue.NO_VENDOR_PRICE
    )
    message = (
        "No warehouse products need reorder right now."
        if generated_count == 0
        else f"Warehouse cart generated with {generated_count} item{'s' if generated_count != 1 else ''}."
    )
    return RegenerateWarehouseProcurementCartResponse(
        message=message,
        cart=_serialize_warehouse_procurement_cart(cart),
        created_count=generated_count,
        skipped_limits_missing_count=skipped_limits,
        skipped_no_vendor_count=skipped_no_vendor,
        total_suggested_qty=total_suggested_qty,
    )


def add_warehouse_procurement_cart_item(
    db: Session,
    actor_user: User,
    payload: AddWarehouseProcurementCartItemRequest,
) -> WarehouseProcurementCartRead:
    cart = get_or_create_active_warehouse_procurement_cart(db, actor_user)
    vendor_price = _get_active_warehouse_vendor_price_or_404(db, payload.vendor_price_id)
    existing_item = db.scalar(
        select(WarehouseProcurementCartItem).where(
            WarehouseProcurementCartItem.cart_id == cart.id,
            WarehouseProcurementCartItem.warehouse_product_id == vendor_price.warehouse_product_id,
            WarehouseProcurementCartItem.vendor_id == vendor_price.vendor_id,
        ),
    )
    notes = _clean_optional_text(payload.notes)
    if existing_item:
        existing_item.quantity += payload.quantity
        existing_item.vendor_price_id = vendor_price.id
        existing_item.unit_price = vendor_price.unit_price
        existing_item.currency = vendor_price.currency
        existing_item.line_total = _warehouse_procurement_line_total(
            existing_item.quantity,
            existing_item.unit_price,
        )
        existing_item.source = WarehouseProcurementCartItemSource.MANUAL.value
        existing_item.generated_at = None
        if notes is not None:
            existing_item.notes = notes
    else:
        db.add(
            WarehouseProcurementCartItem(
                cart_id=cart.id,
                warehouse_product_id=vendor_price.warehouse_product_id,
                vendor_id=vendor_price.vendor_id,
                vendor_price_id=vendor_price.id,
                quantity=payload.quantity,
                unit_price=vendor_price.unit_price,
                currency=vendor_price.currency,
                line_total=_warehouse_procurement_line_total(payload.quantity, vendor_price.unit_price),
                notes=notes,
                source=WarehouseProcurementCartItemSource.MANUAL.value,
            ),
        )
    db.commit()
    return _serialize_warehouse_procurement_cart(
        _get_active_warehouse_procurement_cart_or_404(db, actor_user),
    )


def update_warehouse_procurement_cart_item(
    db: Session,
    actor_user: User,
    cart_item_id: UUID,
    payload: UpdateWarehouseProcurementCartItemRequest,
) -> WarehouseProcurementCartRead:
    item = _get_user_active_warehouse_procurement_cart_item_or_404(db, actor_user, cart_item_id)
    item.quantity = payload.quantity
    item.notes = _clean_optional_text(payload.notes)
    item.line_total = _warehouse_procurement_line_total(item.quantity, item.unit_price)
    db.commit()
    return _serialize_warehouse_procurement_cart(
        _get_active_warehouse_procurement_cart_or_404(db, actor_user),
    )


def remove_warehouse_procurement_cart_item(
    db: Session,
    actor_user: User,
    cart_item_id: UUID,
) -> WarehouseProcurementCartRead:
    item = _get_user_active_warehouse_procurement_cart_item_or_404(db, actor_user, cart_item_id)
    db.delete(item)
    db.commit()
    return _serialize_warehouse_procurement_cart(
        _get_active_warehouse_procurement_cart_or_404(db, actor_user),
    )


def clear_warehouse_procurement_cart(
    db: Session,
    actor_user: User,
) -> WarehouseProcurementCartRead:
    cart = get_or_create_active_warehouse_procurement_cart(db, actor_user)
    for item in list(cart.items):
        db.delete(item)
    db.commit()
    return _serialize_warehouse_procurement_cart(
        _get_active_warehouse_procurement_cart_or_404(db, actor_user),
    )


def create_warehouse_vendor_po_from_cart(
    db: Session,
    actor_user: User,
    payload: CreateWarehouseVendorPOFromCartRequest,
) -> CreateWarehouseVendorPOFromCartResponse:
    _require_admin(actor_user)
    vendor = _get_inventory_vendor_or_404(db, payload.vendor_id)
    if not vendor.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive vendors cannot receive new warehouse purchase orders.",
        )
    cart = get_or_create_active_warehouse_procurement_cart(db, actor_user)
    vendor_items = [
        item
        for item in cart.items
        if item.vendor_id == payload.vendor_id
    ]
    if not vendor_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No cart items found for this vendor.",
        )
    currencies = {item.currency for item in vendor_items}
    if len(currencies) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cart items for this vendor must use one currency.",
        )

    now = _utc_now()
    currency = next(iter(currencies))
    po = WarehouseVendorPurchaseOrder(
        po_number=generate_warehouse_vendor_po_number(db, vendor, now),
        vendor_id=vendor.id,
        created_by_id=actor_user.id,
        status=WarehouseVendorPOStatus.SENT.value,
        currency=currency,
        notes=_clean_optional_text(payload.notes),
    )
    db.add(po)
    db.flush()

    total_value = Decimal("0")
    total_quantity = 0
    for cart_item in sorted(
        vendor_items,
        key=lambda item: item.warehouse_product.display_name if item.warehouse_product else "",
    ):
        product = cart_item.warehouse_product
        if product is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cart item is missing its warehouse product.",
            )
        line_total = _warehouse_procurement_line_total(cart_item.quantity, cart_item.unit_price)
        total_value += line_total
        total_quantity += cart_item.quantity
        db.add(
            WarehouseVendorPurchaseOrderItem(
                purchase_order_id=po.id,
                warehouse_product_id=cart_item.warehouse_product_id,
                vendor_price_id=cart_item.vendor_price_id,
                product_name_snapshot=product.product_name,
                display_name_snapshot=product.display_name,
                pack_type_snapshot=product.pack_type,
                quantity_per_pack_snapshot=product.quantity_per_pack,
                quantity_unit_snapshot=product.quantity_unit,
                quantity=cart_item.quantity,
                unit_price=cart_item.unit_price,
                currency=cart_item.currency,
                line_total=line_total,
                received_quantity=0,
                notes=cart_item.notes,
            ),
        )

    po.total_value = total_value
    po.total_quantity = total_quantity
    po.item_count = len(vendor_items)
    for cart_item in vendor_items:
        db.delete(cart_item)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create vendor purchase order. Please try again.",
        ) from exc

    po = _get_warehouse_vendor_purchase_order_or_404(db, po.id)
    cart = _get_active_warehouse_procurement_cart_or_404(db, actor_user)
    return CreateWarehouseVendorPOFromCartResponse(
        message=f"Vendor PO {po.po_number} created.",
        purchase_order=_warehouse_vendor_po_read(po, include_items=True),
        cart=_serialize_warehouse_procurement_cart(cart),
    )


# ─── Branch Direct Procurement ───────────────────────────────────────────────


def list_branch_procurement_products(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    search: str | None = None,
) -> BranchProcurementProductsResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)

    query = (
        select(InventoryItem)
        .where(
            InventoryItem.is_active.is_(True),
            InventoryItem.is_branch_visible.is_(True),
        )
    )
    if search:
        pattern = f"%{search}%"
        query = query.where(InventoryItem.item_name.ilike(pattern))

    items = list(db.scalars(query.order_by(InventoryItem.item_name.asc())).all())
    item_ids = [item.id for item in items]

    vendor_prices = list(
        db.scalars(
            select(InventoryVendorProductPrice)
            .where(
                InventoryVendorProductPrice.item_id.in_(item_ids),
                InventoryVendorProductPrice.is_active.is_(True),
                InventoryVendorProductPrice.warehouse_product_id.is_not(None),
            )
            .options(joinedload(InventoryVendorProductPrice.vendor))
        ).all()
    )

    prices_by_item: dict[UUID, list[InventoryVendorProductPrice]] = {}
    for vp in vendor_prices:
        if vp.vendor and vp.vendor.is_active:
            prices_by_item.setdefault(vp.item_id, []).append(vp)

    result_items = []
    for item in items:
        item_vendor_prices = prices_by_item.get(item.id, [])
        if not item_vendor_prices:
            continue
        item_vendor_prices.sort(key=lambda p: (p.vendor.vendor_name, p.unit_price))
        result_items.append(
            BranchProcurementProductRead(
                item_id=item.id,
                item_name=item.item_name,
                pack_description=item.pack_description,
                pack_size=item.pack_size,
                unit=item.unit,
                price_per_unit=item.price_per_unit,
                currency=item.currency,
                active_vendor_prices=[
                    WarehouseProcurementVendorPriceRead(
                        vendor_price_id=vp.id,
                        vendor_id=vp.vendor_id,
                        vendor_name=vp.vendor.vendor_name,
                        unit_price=vp.unit_price,
                        currency=vp.currency,
                        min_order_quantity=vp.min_order_quantity,
                        lead_time_days=vp.lead_time_days,
                    )
                    for vp in item_vendor_prices
                ],
            )
        )

    return BranchProcurementProductsResponse(
        items=result_items,
        total=len(result_items),
    )


def _branch_current_quantity(db: Session, branch_id: UUID, item_id: UUID) -> Decimal:
    """What the branch has now, for a cart line the manager added by hand."""
    level = db.scalar(
        select(BranchStockLevel).where(BranchStockLevel.branch_id == branch_id, BranchStockLevel.item_id == item_id)
    )
    return level.current_quantity if level is not None else Decimal("0")


def add_item_to_branch_procurement_cart(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    payload: AddItemToBranchCartRequest,
) -> AddItemToBranchCartResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    item = db.get(InventoryItem, payload.item_id)
    if item is None or not item.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item not found or inactive.",
        )

    if payload.vendor_price_id is not None:
        selected_price = db.scalar(
            select(InventoryVendorProductPrice)
            .where(
                InventoryVendorProductPrice.id == payload.vendor_price_id,
                InventoryVendorProductPrice.item_id == item.id,
                InventoryVendorProductPrice.is_active.is_(True),
                InventoryVendorProductPrice.warehouse_product_id.is_not(None),
            )
            .options(joinedload(InventoryVendorProductPrice.vendor))
        )
        if selected_price is None or selected_price.vendor is None or not selected_price.vendor.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The selected vendor price is not active for this product.",
            )

    cart = _latest_editable_replenishment_cart(db, branch_id)
    now = _utc_now()
    if cart is None:
        branch = _get_branch_or_404(db, branch_id)
        cart = BranchReplenishmentCart(
            branch_id=branch_id,
            status=ReplenishmentCartStatus.DRAFT.value,
            generated_at=now,
        )
        db.add(cart)
        db.flush()
        cart = _latest_editable_replenishment_cart(db, branch_id)

    existing_item = next(
        (
            ci for ci in cart.items
            if ci.item_id == payload.item_id
            and ci.selected_vendor_price_id == payload.vendor_price_id
            and not ci.is_removed
        ),
        None,
    )
    # A line removed earlier for the same item and vendor still holds the unique key
    # (cart, item, vendor price): bring it back instead of inserting a duplicate.
    removed_item = next(
        (
            ci for ci in cart.items
            if ci.item_id == payload.item_id
            and ci.selected_vendor_price_id == payload.vendor_price_id
            and ci.is_removed
        ),
        None,
    )
    current_quantity = _branch_current_quantity(db, branch_id, item.id)
    if existing_item:
        existing_item.manager_units = existing_item.manager_units + payload.quantity
        existing_item.covered_quantity = Decimal(existing_item.manager_units) * existing_item.pack_size
        if existing_item.trigger_type == "MANUAL":
            existing_item.current_quantity = current_quantity
        if payload.vendor_price_id:
            existing_item.selected_vendor_price_id = payload.vendor_price_id
        existing_item.updated_at = now
    elif removed_item:
        removed_item.is_removed = False
        removed_item.removed_by_id = None
        removed_item.removed_at = None
        removed_item.trigger_type = "MANUAL"
        removed_item.manager_units = payload.quantity
        removed_item.current_quantity = current_quantity
        removed_item.covered_quantity = Decimal(payload.quantity) * removed_item.pack_size
        removed_item.updated_at = now
    else:
        cart_item = BranchReplenishmentCartItem(
            cart_id=cart.id,
            branch_id=branch_id,
            item_id=payload.item_id,
            selected_vendor_price_id=payload.vendor_price_id,
            trigger_type="MANUAL",
            stock_status=None,
            current_quantity=current_quantity,
            min_stock=None,
            reorder_point=None,
            max_stock=None,
            pack_size=item.pack_size,
            unit=item.unit,
            suggested_units=0,
            manager_units=payload.quantity,
            covered_quantity=Decimal(payload.quantity) * item.pack_size,
            is_removed=False,
        )
        db.add(cart_item)

    db.commit()
    db.refresh(cart)
    return AddItemToBranchCartResponse(
        message="Item added to cart.",
        cart=_replenishment_cart_read(cart),
    )


def create_branch_vendor_po_from_cart(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    vendor_id: UUID,
    notes: str | None = None,
) -> CreateBranchVendorPOFromCartResponse:
    """Create a vendor PO from the branch replenishment cart (warehouse-off mode)."""
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    branch = _get_branch_or_404(db, branch_id)
    vendor = _get_inventory_vendor_or_404(db, vendor_id)
    if not vendor.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive vendors cannot receive new branch purchase orders.",
        )

    # Get the active editable replenishment cart for this branch
    cart = _latest_editable_replenishment_cart(db, branch_id)
    if cart is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active replenishment cart found for this branch.",
        )

    # Filter cart items for the given vendor (via InventoryVendorProductPrice)
    vendor_price_rows = db.scalars(
        select(InventoryVendorProductPrice).where(
            InventoryVendorProductPrice.vendor_id == vendor_id,
            InventoryVendorProductPrice.is_active.is_(True),
            InventoryVendorProductPrice.item_id.isnot(None),
        )
    ).all()
    vendor_item_ids = {vp.item_id for vp in vendor_price_rows}
    vendor_price_map = {vp.item_id: vp for vp in vendor_price_rows}

    vendor_cart_items = [
        ci for ci in cart.items
        if not ci.is_removed and ci.item_id in vendor_item_ids
    ]
    if not vendor_cart_items:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No cart items found for this vendor.",
        )

    now = _utc_now()
    branch_code = (branch.code or "BRN").upper()
    po_number = f"BPO-{branch_code}-{now.strftime('%Y%m%d%H%M%S')}"

    po = WarehouseVendorPurchaseOrder(
        po_number=po_number,
        vendor_id=vendor_id,
        created_by_id=actor_user.id,
        status=WarehouseVendorPOStatus.SENT.value,
        currency="EUR",
        notes=_clean_optional_text(notes),
        branch_id=branch_id,
    )
    db.add(po)
    db.flush()

    total_value = Decimal("0")
    total_quantity = 0
    for cart_item in sorted(
        vendor_cart_items,
        key=lambda ci: ci.item.item_name if ci.item else "",
    ):
        vp = vendor_price_map[cart_item.item_id]
        item = cart_item.item
        quantity = cart_item.manager_units
        if quantity <= 0:
            quantity = cart_item.suggested_units
        if quantity <= 0:
            continue
        line_total = (vp.unit_price * quantity).quantize(Decimal("0.01"))
        total_value += line_total
        total_quantity += quantity
        db.add(
            WarehouseVendorPurchaseOrderItem(
                purchase_order_id=po.id,
                warehouse_product_id=vp.warehouse_product_id,
                vendor_price_id=vp.id,
                product_name_snapshot=item.item_name if item else "Unknown",
                display_name_snapshot=item.item_name if item else None,
                pack_type_snapshot=item.pack_description if item else "",
                quantity_per_pack_snapshot=item.pack_size if item else Decimal("1"),
                quantity_unit_snapshot=item.unit if item else "UNITS",
                quantity=quantity,
                unit_price=vp.unit_price,
                currency=vp.currency,
                line_total=line_total,
                received_quantity=0,
                notes=cart_item.item_note,
            ),
        )

    po.total_value = total_value
    po.total_quantity = total_quantity
    po.item_count = len(vendor_cart_items)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create branch vendor purchase order. Please try again.",
        ) from exc

    emailed, email_note = email_vendor_purchase_order(db, actor_user, po.id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po.id)
    db.refresh(cart)
    return CreateBranchVendorPOFromCartResponse(
        message=(
            f"Branch vendor PO {po.po_number} created and emailed to {po.vendor_emailed_to}."
            if emailed
            else f"Branch vendor PO {po.po_number} created."
        ),
        purchase_order=_warehouse_vendor_po_read(po, include_items=True),
        cart=_replenishment_cart_read(cart),
        vendor_emailed=emailed,
        vendor_email_note=email_note,
    )


def email_vendor_purchase_order(db: Session, actor_user: User, po_id: UUID) -> tuple[bool, str | None]:
    """Email a branch PO to its vendor with the PDF attached (the manager gets a copy, replies go
    to them). Returns (emailed, why not). Never raises for mail problems: the PO stays valid and
    the manager can download the PDF or resend."""
    from app.services.email_service import email_enabled, send_purchase_order_email

    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    vendor = po.vendor
    vendor_email = (vendor.email or "").strip() if vendor else ""
    if not vendor_email:
        return False, "This vendor has no email address. Add it in Vendors, or download the PDF and send it yourself."
    if not email_enabled():
        return False, "Email is not set up on this server. Download the PDF and send it yourself."
    pdf = generate_vendor_po_pdf(db, actor_user, po.id)
    branch = po.branch
    lines = [
        (
            item.display_name_snapshot or item.product_name_snapshot,
            item.pack_type_snapshot or "",
            int(item.quantity),
        )
        for item in sorted(po.items, key=lambda line: line.product_name_snapshot or "")
    ]
    sent = send_purchase_order_email(
        to=vendor_email,
        vendor_name=vendor.vendor_name,
        po_number=po.po_number,
        branch_name=branch.name if branch else "branch",
        branch_address=getattr(branch, "address", None) if branch else None,
        manager_name=actor_user.full_name,
        manager_email=actor_user.email,
        manager_phone=actor_user.phone,
        lines=lines,
        pdf=pdf,
    )
    if not sent:
        return False, f"The email to {vendor_email} could not be sent. Try Resend email, or download the PDF."
    po.vendor_emailed_at = datetime.now(timezone.utc)
    po.vendor_emailed_to = vendor_email
    db.commit()
    return True, None


def resend_branch_vendor_po_email(
    db: Session, actor_user: User, branch_id: UUID, po_id: UUID
) -> EmailVendorPOResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    if po.branch_id != branch_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found for this branch.")
    if po.status in (WarehouseVendorPOStatus.CANCELLED.value, WarehouseVendorPOStatus.CLOSED.value):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"A {po.status.lower()} order is not emailed.")
    emailed, note = email_vendor_purchase_order(db, actor_user, po.id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po.id)
    return EmailVendorPOResponse(
        vendor_emailed=emailed,
        vendor_email_note=note,
        purchase_order=_warehouse_vendor_po_read(po, include_items=True),
    )


def list_branch_vendor_purchase_orders(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    *,
    page: int = 1,
    limit: int = 50,
) -> WarehouseVendorPOListResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    base_query = (
        select(WarehouseVendorPurchaseOrder)
        .where(WarehouseVendorPurchaseOrder.branch_id == branch_id)
        .options(
            joinedload(WarehouseVendorPurchaseOrder.vendor),
            joinedload(WarehouseVendorPurchaseOrder.created_by),
            selectinload(WarehouseVendorPurchaseOrder.items),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).selectinload(WarehouseVendorReceivingSession.lines),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).joinedload(WarehouseVendorReceivingSession.received_by),
            selectinload(WarehouseVendorPurchaseOrder.invoices).selectinload(WarehouseVendorInvoice.lines),
        )
        .order_by(
            func.coalesce(
                WarehouseVendorPurchaseOrder.closed_at,
                WarehouseVendorPurchaseOrder.updated_at,
                WarehouseVendorPurchaseOrder.created_at,
            ).desc(),
            WarehouseVendorPurchaseOrder.po_number.desc(),
        )
    )
    total = (
        db.scalar(
            select(func.count())
            .select_from(WarehouseVendorPurchaseOrder)
            .where(WarehouseVendorPurchaseOrder.branch_id == branch_id),
        )
        or 0
    )
    purchase_orders = list(
        db.scalars(
            base_query.offset((page - 1) * limit).limit(limit),
        ).all(),
    )
    return WarehouseVendorPOListResponse(
        items=[_warehouse_vendor_po_read(po, include_items=False) for po in purchase_orders],
        total=total,
        page=page,
        limit=limit,
    )


def get_branch_vendor_purchase_order(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    po_id: UUID,
) -> WarehouseVendorPORead:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    if str(po.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found for this branch.")
    return _warehouse_vendor_po_read(po, include_items=True)


def _ensure_branch_po_access(db: Session, actor_user: User, branch_id: UUID, po_id: UUID) -> None:
    """Verify the PO belongs to the branch and actor is the assigned branch manager."""
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    if str(po.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found for this branch.")


def upload_branch_vendor_invoice(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    po_id: UUID,
    *,
    filename: str,
    content_type: str | None,
    content: bytes,
) -> WarehouseVendorInvoiceRead:
    _ensure_branch_po_access(db, actor_user, branch_id, po_id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    _validate_invoice_upload(filename, content_type, content)
    file_path = _store_vendor_invoice_file(po, filename, content)

    invoice = WarehouseVendorInvoice(
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        uploaded_by_id=actor_user.id,
        file_name=filename,
        file_path=file_path,
        mime_type=content_type,
        status=WarehouseVendorInvoiceStatus.UPLOADED.value,
        currency=po.currency,
    )
    db.add(invoice)
    db.flush()

    try:
        ocr_data = _extract_invoice_data(filename, content_type, content)
        _apply_invoice_ocr_and_validation(db, invoice, po, ocr_data)
    except InvoiceOCRConfigurationError as exc:
        invoice.status = WarehouseVendorInvoiceStatus.UPLOADED.value
        invoice.validation_summary = {
            "ocr_configured": False,
            "error": str(exc),
            "matched_lines": 0,
            "product_mismatches": 0,
            "quantity_mismatches": 0,
            "price_mismatches": 0,
            "line_total_mismatches": 0,
            "total_mismatches": 0,
        }
    except InvoiceValidationError as exc:
        invoice.status = WarehouseVendorInvoiceStatus.UPLOADED.value
        invoice.validation_summary = {
            "ocr_configured": True,
            "error": str(exc),
            "matched_lines": 0,
            "product_mismatches": 0,
            "quantity_mismatches": 0,
            "price_mismatches": 0,
            "line_total_mismatches": 0,
            "total_mismatches": 0,
        }

    db.commit()
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice.id))


def list_branch_vendor_invoices(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    po_id: UUID,
) -> WarehouseVendorInvoiceListResponse:
    _ensure_branch_po_access(db, actor_user, branch_id, po_id)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    invoice_visibility_filter = _vendor_invoice_visibility_filter(db, po.id)
    invoices = list(
        db.scalars(
            select(WarehouseVendorInvoice)
            .where(
                WarehouseVendorInvoice.purchase_order_id == po.id,
                invoice_visibility_filter,
            )
            .options(
                joinedload(WarehouseVendorInvoice.purchase_order),
                joinedload(WarehouseVendorInvoice.vendor),
                joinedload(WarehouseVendorInvoice.uploaded_by),
                joinedload(WarehouseVendorInvoice.validated_by),
                selectinload(WarehouseVendorInvoice.lines).options(
                    joinedload(WarehouseVendorInvoiceLine.purchase_order_item),
                ),
            )
            .order_by(WarehouseVendorInvoice.created_at.desc()),
        ).all(),
    )
    return WarehouseVendorInvoiceListResponse(
        items=[_warehouse_vendor_invoice_read(invoice) for invoice in invoices],
        total=len(invoices),
    )


def _vendor_invoice_visibility_filter(db: Session, po_id: UUID):
    linked_invoice_ids = list(
        db.scalars(
            select(WarehouseVendorReceivingSession.invoice_id)
            .where(
                WarehouseVendorReceivingSession.purchase_order_id == po_id,
                WarehouseVendorReceivingSession.invoice_id.is_not(None),
                WarehouseVendorReceivingSession.status != VendorReceivingSessionStatus.CANCELLED.value,
            )
            .distinct(),
        ).all(),
    )
    if linked_invoice_ids:
        return WarehouseVendorInvoice.id.in_(linked_invoice_ids)
    latest_invoice_id = db.scalar(
        select(WarehouseVendorInvoice.id)
        .where(WarehouseVendorInvoice.purchase_order_id == po_id)
        .order_by(WarehouseVendorInvoice.created_at.desc(), WarehouseVendorInvoice.id.desc())
        .limit(1),
    )
    return WarehouseVendorInvoice.id == latest_invoice_id


def _receiving_invoice_for_po(
    db: Session,
    po: WarehouseVendorPurchaseOrder,
    invoice_id: UUID | None,
) -> WarehouseVendorInvoice:
    invoice = (
        _get_warehouse_vendor_invoice_or_404(db, invoice_id)
        if invoice_id is not None
        else db.scalar(
            select(WarehouseVendorInvoice)
            .where(WarehouseVendorInvoice.purchase_order_id == po.id)
            .options(selectinload(WarehouseVendorInvoice.lines))
            .order_by(WarehouseVendorInvoice.created_at.desc(), WarehouseVendorInvoice.id.desc())
            .limit(1),
        )
    )
    if invoice is None or invoice.purchase_order_id != po.id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The selected invoice does not belong to this purchase order.",
        )
    if invoice.status not in {
        WarehouseVendorInvoiceStatus.MATCHED.value,
        WarehouseVendorInvoiceStatus.VALIDATED.value,
    } or _invoice_has_unresolved_mismatches(invoice):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complete invoice validation before receiving this purchase order.",
        )
    return invoice


def get_branch_vendor_invoice(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    invoice_id: UUID,
) -> WarehouseVendorInvoiceRead:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    invoice = _get_warehouse_vendor_invoice_or_404(db, invoice_id)
    if str(invoice.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found for this branch.")
    return _warehouse_vendor_invoice_read(invoice)


def resolve_branch_vendor_invoice(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    invoice_id: UUID,
    payload: ResolveWarehouseVendorInvoiceRequest,
) -> WarehouseVendorInvoiceRead:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    invoice = _get_warehouse_vendor_invoice_or_404(db, invoice_id)
    if str(invoice.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found for this branch.")
    # Delegate to the existing resolve logic (bypassing admin role check — access already verified above)
    return _resolve_vendor_invoice_logic(db, actor_user, invoice, payload)


def _resolve_vendor_invoice_logic(
    db: Session,
    actor_user: User,
    invoice: "WarehouseVendorInvoice",
    payload: ResolveWarehouseVendorInvoiceRequest,
) -> WarehouseVendorInvoiceRead:
    """Core resolution logic, shared by admin and branch-manager paths."""
    po_items_by_id = {item.id: item for item in invoice.purchase_order.items}
    invoice_lines_by_id = {line.id: line for line in invoice.lines}
    for resolution in payload.lines:
        line = invoice_lines_by_id.get(resolution.invoice_line_id)
        if line is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice line not found.")
        if line not in invoice.lines:
            # A mapped OCR line can replace the synthetic "missing from invoice"
            # row for the same PO item earlier in this payload.
            continue
        manual_resolution = dict(line.manual_resolution or {})
        if resolution.mark_unresolved:
            manual_resolution["state"] = "UNRESOLVED"
            line.match_status = WarehouseVendorInvoiceLineStatus.MULTIPLE_MISMATCH.value
            line.manual_resolution = manual_resolution
            continue
        if resolution.purchase_order_item_id:
            po_item = po_items_by_id.get(resolution.purchase_order_item_id)
            if po_item is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Invoice lines can only be mapped to products on this PO.",
                )
            line.purchase_order_item_id = po_item.id
            # Set the relationship too, so the quantity and price decisions in this same
            # resolution (and the status recalculation) compare against the mapped item.
            line.purchase_order_item = po_item
            line.warehouse_product_id = po_item.warehouse_product_id
            line.matched_product_name = po_item.display_name_snapshot or po_item.product_name_snapshot
            manual_resolution["mapped_purchase_order_item_id"] = str(po_item.id)
            manual_resolution.pop("product_decision", None)
            _remove_replaced_missing_invoice_line(invoice, line, po_item.id)
            if resolution.save_alias:
                _maybe_create_invoice_alias(db, po_item.warehouse_product, line.invoice_product_name, actor_user)
                manual_resolution["alias_saved"] = True
        elif (resolution.product_decision or "").lower() == "not_ordered" and line.purchase_order_item_id is None:
            manual_resolution["product_decision"] = "NOT_ORDERED"
        if resolution.quantity_decision:
            manual_resolution["quantity_decision"] = resolution.quantity_decision
        effective_received_quantity = resolution.effective_received_quantity
        if effective_received_quantity is None and resolution.quantity_decision and line.purchase_order_item:
            if resolution.quantity_decision in {"use_po_quantity", "KEEP_PO_QUANTITY", "CONFIRM_ORDERED_QUANTITY", "ACCEPT_ORDERED_QUANTITY", "REJECT_EXTRA_QUANTITY"}:
                effective_received_quantity = Decimal(line.purchase_order_item.quantity)
            elif resolution.quantity_decision in {"use_invoice_quantity", "ACCEPT_INVOICE_QUANTITY", "ACCEPT_SHORTAGE", "ACCEPT_ALL_EXTRA"}:
                effective_received_quantity = line.quantity
        if effective_received_quantity is not None:
            manual_resolution["effective_received_quantity"] = str(effective_received_quantity)
        if resolution.shortage_quantity is not None:
            manual_resolution["shortage_quantity"] = str(resolution.shortage_quantity)
        if resolution.extra_quantity_accepted is not None:
            manual_resolution["extra_quantity_accepted"] = str(resolution.extra_quantity_accepted)
        if resolution.extra_quantity_rejected is not None:
            manual_resolution["extra_quantity_rejected"] = str(resolution.extra_quantity_rejected)
        if resolution.price_decision:
            manual_resolution["price_decision"] = resolution.price_decision
            manual_resolution["old_unit_price"] = str(line.purchase_order_item.unit_price) if line.purchase_order_item else None
            manual_resolution["invoice_unit_price"] = str(line.unit_price) if line.unit_price is not None else None
            if resolution.price_decision in {"ACCEPT_INVOICE_PRICE", "accepted"}:
                _apply_invoice_price_to_vendor_price(db, actor_user, invoice, line)
                manual_resolution["price_update_applied"] = True
                manual_resolution["effective_unit_price"] = str(line.unit_price) if line.unit_price is not None else None
            elif resolution.price_decision in {"KEEP_PO_PRICE", "KEEP_OLD_PRICE_DISPUTED", "keep_old"}:
                manual_resolution["price_update_applied"] = False
                manual_resolution["effective_unit_price"] = (
                    str(resolution.effective_unit_price) if resolution.effective_unit_price is not None
                    else (str(line.purchase_order_item.unit_price) if line.purchase_order_item else None)
                )
        if resolution.total_difference_reviewed is not None:
            manual_resolution["total_difference_reviewed"] = resolution.total_difference_reviewed
        line.manual_resolution = manual_resolution
        _recalculate_invoice_line_status(line)
    invoice.validation_summary = _invoice_validation_summary(invoice)
    invoice.status = (
        WarehouseVendorInvoiceStatus.MATCHED.value
        if not _invoice_has_unresolved_mismatches(invoice)
        else WarehouseVendorInvoiceStatus.MISMATCH_FOUND.value
    )
    db.commit()
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice.id))


def _remove_replaced_missing_invoice_line(
    invoice: WarehouseVendorInvoice,
    mapped_line: WarehouseVendorInvoiceLine,
    purchase_order_item_id: UUID,
) -> None:
    for sibling in list(invoice.lines):
        if (
            sibling is not mapped_line
            and sibling.purchase_order_item_id == purchase_order_item_id
            and sibling.invoice_product_name == "Missing from invoice"
        ):
            invoice.lines.remove(sibling)


def validate_branch_vendor_invoice(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    invoice_id: UUID,
    payload: ValidateWarehouseVendorInvoiceRequest,
) -> WarehouseVendorInvoiceRead:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    invoice = _get_warehouse_vendor_invoice_or_404(db, invoice_id)
    if str(invoice.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found for this branch.")
    if not invoice.lines:
        reason = (invoice.validation_summary or {}).get("error")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "No items could be read from this invoice"
                + (f" ({reason})" if reason else "")
                + ". Upload a clearer photo or PDF of the full invoice."
            ),
        )
    if payload.mark_review:
        invoice.status = WarehouseVendorInvoiceStatus.MANUAL_REVIEW.value
    elif _invoice_has_unresolved_mismatches(invoice):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Resolve invoice mismatches before marking the invoice validated.",
        )
    else:
        invoice.status = WarehouseVendorInvoiceStatus.VALIDATED.value
        invoice.validated_at = _utc_now()
        invoice.validated_by_id = actor_user.id
    invoice.validation_summary = _invoice_validation_summary(invoice)
    db.commit()
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice_id))


def receive_branch_vendor_po(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    po_id: UUID,
    payload: ReceiveVendorPORequest,
) -> ReceiveVendorPOResponse:
    """Receive physical delivery for a branch vendor PO. Creates batches + PENDING_LABELS units at branch."""
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    _ensure_barcode_receiving(db)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    if str(po.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found for this branch.")

    if po.status in (WarehouseVendorPOStatus.CANCELLED.value, WarehouseVendorPOStatus.CLOSED.value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot receive delivery for a PO with status {po.status}.",
        )

    receiving_invoice = _receiving_invoice_for_po(db, po, payload.invoice_id)

    po_items_by_id = {item.id: item for item in po.items}
    active_lines = [line for line in payload.lines if line.quantity_received > 0]
    if not active_lines:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one line must have a quantity_received greater than zero.",
        )

    for line_req in active_lines:
        po_item = po_items_by_id.get(line_req.purchase_order_item_id)
        if po_item is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Purchase order item {line_req.purchase_order_item_id} does not belong to this PO.",
            )
        remaining = po_item.quantity - po_item.received_quantity
        if line_req.quantity_received > remaining and not line_req.allow_over_receive:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Cannot receive {line_req.quantity_received} packs for "
                    f"'{po_item.display_name_snapshot or po_item.product_name_snapshot}'. "
                    f"Remaining: {remaining}."
                ),
            )
        if line_req.rejected_quantity and line_req.rejected_quantity < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Rejected quantity cannot be negative.",
            )

    now = _utc_now()

    receiving_session = WarehouseVendorReceivingSession(
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        invoice_id=receiving_invoice.id,
        received_by_id=actor_user.id,
        status=VendorReceivingSessionStatus.PENDING_LABELS.value,
        received_at=now,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(receiving_session)
    db.flush()

    created_batch_ids: list[UUID] = []
    total_units_created = 0

    for line_req in active_lines:
        po_item = po_items_by_id[line_req.purchase_order_item_id]

        inventory_item, target_path = _resolve_vendor_po_receiving_inventory_item(
            db,
            actor_user,
            po_item,
        )
        if inventory_item is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Cannot generate barcodes for '{po_item.display_name_snapshot or po_item.product_name_snapshot}': "
                    "the product is not linked to a branch inventory item. "
                    "Please check product/vendor price link."
                ),
            )

        if not inventory_item.is_active:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Inventory item '{inventory_item.item_name}' is inactive and cannot receive new stock.",
            )

        qty = line_req.quantity_received
        sequence_start = inventory_item.last_sequence_number + 1
        sequence_end = inventory_item.last_sequence_number + qty
        unit_barcode_start = format_unit_barcode(inventory_item.barcode, sequence_start)
        unit_barcode_end = format_unit_barcode(inventory_item.barcode, sequence_end)

        batch = InventoryBatch(
            batch_number=generate_next_batch_number(db),
            item_id=inventory_item.id,
            quantity_received=qty,
            unit_barcode_start=unit_barcode_start,
            unit_barcode_end=unit_barcode_end,
            sequence_start=sequence_start,
            sequence_end=sequence_end,
            received_date=now.date(),
            expiry_date=line_req.expiry_date,
            received_by_id=actor_user.id,
            notes=line_req.batch_note.strip() if line_req.batch_note else None,
            labels_printed=False,
        )
        db.add(batch)
        db.flush()

        for seq in range(sequence_start, sequence_end + 1):
            db.add(
                InventoryUnitModel(
                    unit_barcode=format_unit_barcode(inventory_item.barcode, seq),
                    product_barcode=inventory_item.barcode,
                    item_id=inventory_item.id,
                    sequence_number=seq,
                    batch_id=batch.id,
                    status=InventoryUnitStatus.PENDING_LABELS.value,
                    current_location=InventoryUnitLocation.BRANCH.value,
                    branch_id=branch_id,
                    received_at=now,
                    received_by_id=actor_user.id,
                    expiry_date=line_req.expiry_date,
                    notes=line_req.batch_note.strip() if line_req.batch_note else None,
                )
            )

        inventory_item.last_sequence_number = sequence_end
        created_batch_ids.append(batch.id)
        total_units_created += qty

        # Update branch stock level (current_quantity tracks unit count)
        branch_stock = db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == branch_id,
                BranchStockLevel.item_id == inventory_item.id,
            )
        )
        if branch_stock is not None:
            pack_size = inventory_item.pack_size or Decimal("1")
            branch_stock.current_quantity += qty * pack_size
            branch_stock.updated_at = now

        db.add(
            WarehouseVendorReceivingLine(
                receiving_session_id=receiving_session.id,
                purchase_order_item_id=po_item.id,
                warehouse_product_id=po_item.warehouse_product_id,
                quantity_received=qty,
                rejected_quantity=line_req.rejected_quantity or 0,
                rejection_reason=line_req.rejection_reason.strip() if line_req.rejection_reason else None,
                rejection_note=line_req.rejection_note.strip() if line_req.rejection_note else None,
                expiry_date=line_req.expiry_date,
                batch_id=batch.id,
            )
        )

        po_item.received_quantity += qty

    total_ordered = sum(item.quantity for item in po.items)
    total_received = sum(item.received_quantity for item in po.items)
    rejected_total = sum(line.rejected_quantity or 0 for line in active_lines)
    if total_received >= total_ordered and rejected_total == 0:
        po.status = WarehouseVendorPOStatus.RECEIVED.value
        po.closed_at = now
    elif total_received > 0:
        po.status = WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value
        po.closed_at = None

    db.commit()

    refreshed_session = _get_vendor_receiving_session_or_404(db, receiving_session.id)
    refreshed_po = _get_warehouse_vendor_purchase_order_or_404(db, po.id)

    return ReceiveVendorPOResponse(
        receiving_session=_serialize_receiving_session(refreshed_session),
        purchase_order=_warehouse_vendor_po_read(refreshed_po, include_items=True),
        created_units_count=total_units_created,
        batch_ids=created_batch_ids,
    )


def get_branch_vendor_receiving_session(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    session_id: UUID,
) -> WarehouseVendorReceivingSessionRead:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    session = _get_vendor_receiving_session_or_404(db, session_id)
    if str(session.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receiving session not found for this branch.")
    return _serialize_receiving_session(session)


def get_branch_vendor_receiving_session_label_data(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    session_id: UUID,
) -> ReceivingSessionLabelDataResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    session = _get_vendor_receiving_session_or_404(db, session_id)
    if str(session.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receiving session not found for this branch.")
    return _vendor_receiving_session_label_data(db, session_id)


def mark_branch_vendor_receiving_session_labels_printed(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    session_id: UUID,
) -> MarkVendorSessionLabelsPrintedResponse:
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    session = _get_vendor_receiving_session_or_404(db, session_id)
    if str(session.purchase_order.branch_id) != str(branch_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receiving session not found for this branch.")
    return _mark_vendor_session_labels_printed(db, session_id, target_location=InventoryUnitLocation.BRANCH)


# ─── End Branch Direct Procurement ───────────────────────────────────────────


def list_warehouse_vendor_purchase_orders(
    db: Session,
    actor_user: User,
    *,
    search: str | None = None,
    vendor_id: UUID | None = None,
    po_status: WarehouseVendorPOStatus | None = None,
    bucket: str | None = None,
    page: int = 1,
    limit: int = 50,
) -> WarehouseVendorPOListResponse:
    _require_admin(actor_user)
    filters = _warehouse_vendor_po_filters(
        search=search,
        vendor_id=vendor_id,
        po_status=po_status,
    )
    filters.append(WarehouseVendorPurchaseOrder.branch_id.is_(None))
    base_query = (
        select(WarehouseVendorPurchaseOrder)
        .join(InventoryVendor, InventoryVendor.id == WarehouseVendorPurchaseOrder.vendor_id)
        .where(*filters)
        .options(
            joinedload(WarehouseVendorPurchaseOrder.vendor),
            joinedload(WarehouseVendorPurchaseOrder.created_by),
            selectinload(WarehouseVendorPurchaseOrder.items),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).selectinload(WarehouseVendorReceivingSession.lines),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).joinedload(WarehouseVendorReceivingSession.received_by),
            selectinload(WarehouseVendorPurchaseOrder.invoices).selectinload(WarehouseVendorInvoice.lines),
        )
        .order_by(WarehouseVendorPurchaseOrder.created_at.desc(), WarehouseVendorPurchaseOrder.po_number.desc())
    )
    normalized_bucket = (bucket or "").strip().lower()
    if normalized_bucket in {"pending", "history"}:
        all_purchase_orders = list(db.scalars(base_query).all())
        bucketed_purchase_orders = [
            po for po in all_purchase_orders
            if _warehouse_vendor_po_in_bucket(po, normalized_bucket)
        ]
        total = len(bucketed_purchase_orders)
        purchase_orders = bucketed_purchase_orders[(page - 1) * limit: page * limit]
    else:
        total = (
            db.scalar(
                select(func.count())
                .select_from(WarehouseVendorPurchaseOrder)
                .join(InventoryVendor, InventoryVendor.id == WarehouseVendorPurchaseOrder.vendor_id)
                .where(*filters),
            )
            or 0
        )
        purchase_orders = list(
            db.scalars(
                base_query
                .offset((page - 1) * limit)
                .limit(limit),
            ).all(),
        )
    return WarehouseVendorPOListResponse(
        items=[_warehouse_vendor_po_read(po, include_items=False) for po in purchase_orders],
        total=total,
        page=page,
        limit=limit,
    )


def get_warehouse_vendor_purchase_order(
    db: Session,
    actor_user: User,
    po_id: UUID,
) -> WarehouseVendorPORead:
    _require_admin(actor_user)
    return _warehouse_vendor_po_read(
        _get_warehouse_vendor_purchase_order_or_404(db, po_id),
        include_items=True,
    )


# ─── Phase 3E: Vendor Invoice Validation ─────────────────────────────────────


class InvoiceValidationError(Exception):
    pass


class InvoiceOCRConfigurationError(InvoiceValidationError):
    pass


INVOICE_UPLOAD_MAX_BYTES = 10 * 1024 * 1024
INVOICE_UPLOAD_CONTENT_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
}
INVOICE_TOLERANCE = Decimal("0.02")


def upload_warehouse_vendor_invoice(
    db: Session,
    actor_user: User,
    po_id: UUID,
    *,
    filename: str,
    content_type: str | None,
    content: bytes,
) -> WarehouseVendorInvoiceRead:
    _require_admin(actor_user)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    _validate_invoice_upload(filename, content_type, content)
    file_path = _store_vendor_invoice_file(po, filename, content)

    invoice = WarehouseVendorInvoice(
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        uploaded_by_id=actor_user.id,
        file_name=filename,
        file_path=file_path,
        mime_type=content_type,
        status=WarehouseVendorInvoiceStatus.UPLOADED.value,
        currency=po.currency,
    )
    db.add(invoice)
    db.flush()

    try:
        ocr_data = _extract_invoice_data(filename, content_type, content)
        _apply_invoice_ocr_and_validation(db, invoice, po, ocr_data)
    except InvoiceOCRConfigurationError as exc:
        invoice.status = WarehouseVendorInvoiceStatus.UPLOADED.value
        invoice.validation_summary = {
            "ocr_configured": False,
            "error": str(exc),
            "matched_lines": 0,
            "product_mismatches": 0,
            "quantity_mismatches": 0,
            "price_mismatches": 0,
            "line_total_mismatches": 0,
            "total_mismatches": 0,
        }
    except InvoiceValidationError as exc:
        invoice.status = WarehouseVendorInvoiceStatus.UPLOADED.value
        invoice.validation_summary = {
            "ocr_configured": True,
            "error": str(exc),
            "matched_lines": 0,
            "product_mismatches": 0,
            "quantity_mismatches": 0,
            "price_mismatches": 0,
            "line_total_mismatches": 0,
            "total_mismatches": 0,
        }

    db.commit()
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice.id))


def list_warehouse_vendor_invoices(
    db: Session,
    actor_user: User,
    po_id: UUID,
) -> WarehouseVendorInvoiceListResponse:
    _require_admin(actor_user)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    invoice_visibility_filter = _vendor_invoice_visibility_filter(db, po.id)
    invoices = list(
        db.scalars(
            select(WarehouseVendorInvoice)
            .where(
                WarehouseVendorInvoice.purchase_order_id == po.id,
                invoice_visibility_filter,
            )
            .options(
                joinedload(WarehouseVendorInvoice.purchase_order),
                joinedload(WarehouseVendorInvoice.vendor),
                joinedload(WarehouseVendorInvoice.uploaded_by),
                joinedload(WarehouseVendorInvoice.validated_by),
                selectinload(WarehouseVendorInvoice.lines).options(
                    joinedload(WarehouseVendorInvoiceLine.purchase_order_item),
                ),
            )
            .order_by(WarehouseVendorInvoice.created_at.desc()),
        ).all(),
    )
    return WarehouseVendorInvoiceListResponse(
        items=[_warehouse_vendor_invoice_read(invoice) for invoice in invoices],
        total=len(invoices),
    )


def get_warehouse_vendor_invoice(
    db: Session,
    actor_user: User,
    invoice_id: UUID,
) -> WarehouseVendorInvoiceRead:
    _require_admin(actor_user)
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice_id))


def resolve_warehouse_vendor_invoice(
    db: Session,
    actor_user: User,
    invoice_id: UUID,
    payload: ResolveWarehouseVendorInvoiceRequest,
) -> WarehouseVendorInvoiceRead:
    _require_admin(actor_user)
    invoice = _get_warehouse_vendor_invoice_or_404(db, invoice_id)
    return _resolve_vendor_invoice_logic(db, actor_user, invoice, payload)


def validate_warehouse_vendor_invoice(
    db: Session,
    actor_user: User,
    invoice_id: UUID,
    payload: ValidateWarehouseVendorInvoiceRequest,
) -> WarehouseVendorInvoiceRead:
    _require_admin(actor_user)
    invoice = _get_warehouse_vendor_invoice_or_404(db, invoice_id)
    if not invoice.lines:
        reason = (invoice.validation_summary or {}).get("error")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "No items could be read from this invoice"
                + (f" ({reason})" if reason else "")
                + ". Upload a clearer photo or PDF of the full invoice."
            ),
        )
    if payload.mark_review:
        invoice.status = WarehouseVendorInvoiceStatus.MANUAL_REVIEW.value
    elif _invoice_has_unresolved_mismatches(invoice):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Resolve invoice mismatches before marking the invoice validated.",
        )
    else:
        invoice.status = WarehouseVendorInvoiceStatus.VALIDATED.value
        invoice.validated_at = _utc_now()
        invoice.validated_by_id = actor_user.id
    invoice.validation_summary = _invoice_validation_summary(invoice)
    db.commit()
    return _warehouse_vendor_invoice_read(_get_warehouse_vendor_invoice_or_404(db, invoice_id))


# ─── Phase 3D: Vendor PO PDF ─────────────────────────────────────────────────


def generate_vendor_po_pdf(
    db: Session,
    actor_user: User,
    po_id: UUID,
) -> bytes:
    """Generate a ReportLab PDF for the given Vendor Purchase Order."""
    from io import BytesIO
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib.enums import TA_RIGHT, TA_CENTER

    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)
    if actor_user.role not in ADMIN_ROLES:
        if actor_user.role != UserRole.BRANCH_MANAGER or po.branch_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to download this purchase order.",
            )
        _ensure_branch_manager_assigned_to_branch(db, actor_user, po.branch_id)
    vendor = po.vendor
    items = sorted(
        list(po.items or []),
        key=lambda item: (item.display_name_snapshot or item.product_name_snapshot).lower(),
    )

    IBC_RED = colors.HexColor("#C0392B")
    PAGE_WIDTH, PAGE_HEIGHT = A4
    buffer = BytesIO()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=20 * mm,
        leftMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )

    styles = getSampleStyleSheet()
    normal = styles["Normal"]
    normal.fontName = "Helvetica"

    h1 = ParagraphStyle("h1", parent=normal, fontSize=18, fontName="Helvetica-Bold", textColor=IBC_RED, spaceAfter=4)
    h2 = ParagraphStyle("h2", parent=normal, fontSize=12, fontName="Helvetica-Bold", spaceAfter=2)
    small = ParagraphStyle("small", parent=normal, fontSize=8, textColor=colors.HexColor("#555555"))
    right_label = ParagraphStyle("right_label", parent=normal, fontSize=9, alignment=TA_RIGHT)
    label_bold = ParagraphStyle("label_bold", parent=normal, fontSize=9, fontName="Helvetica-Bold")
    label_val = ParagraphStyle("label_val", parent=normal, fontSize=9)

    now_str = _utc_now().strftime("%d/%m/%Y %H:%M")
    story = []

    # ── Header ──
    header_data = [
        [
            Paragraph("<b>IBC · Indian Biryani Company</b>", h1),
            Paragraph(f"Generated: {now_str}", right_label),
        ],
        [
            Paragraph("Vendor Purchase Order", h2),
            Paragraph("", normal),
        ],
    ]
    header_table = Table(header_data, colWidths=[120 * mm, None])
    header_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 4 * mm))

    # Red divider
    divider_data = [["" ]]
    divider = Table(divider_data, colWidths=[PAGE_WIDTH - 40 * mm])
    divider.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 2, IBC_RED)]))
    story.append(divider)
    story.append(Spacer(1, 5 * mm))

    # ── PO Meta ──
    created_at_str = po.created_at.strftime("%d/%m/%Y %H:%M") if po.created_at else "—"
    created_by_name = po.created_by.full_name if po.created_by else "—"

    meta_data = [
        [Paragraph("PO Number", label_bold), Paragraph(po.po_number, label_val)],
        [Paragraph("Created", label_bold), Paragraph(created_at_str, label_val)],
        [Paragraph("Created By", label_bold), Paragraph(created_by_name, label_val)],
    ]
    meta_table = Table(meta_data, colWidths=[30 * mm, None])
    meta_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 5 * mm))

    # ── Vendor ──
    story.append(Paragraph("Vendor", h2))
    vendor_rows = [
        [Paragraph("Name", label_bold), Paragraph(vendor.vendor_name if vendor else "—", label_val)],
    ]
    vendor_table = Table(vendor_rows, colWidths=[30 * mm, None])
    vendor_table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(vendor_table)
    story.append(Spacer(1, 8 * mm))

    # ── Items Table ──
    story.append(Paragraph("Order Items", h2))
    story.append(Spacer(1, 2 * mm))

    col_headers = ["S.No", "Product", "Pack", "Quantity"]
    col_header_paras = [Paragraph(f"<b>{c}</b>", small) for c in col_headers]
    table_data = [col_header_paras]

    for idx, item in enumerate(items, start=1):
        pack_desc = f"{item.quantity_per_pack_snapshot} {item.quantity_unit_snapshot} {item.pack_type_snapshot}"
        row = [
            Paragraph(str(idx), small),
            Paragraph(item.display_name_snapshot or item.product_name_snapshot, small),
            Paragraph(pack_desc, small),
            Paragraph(str(item.quantity), small),
        ]
        table_data.append(row)

    col_widths = [15 * mm, 85 * mm, 45 * mm, 25 * mm]
    items_table = Table(table_data, colWidths=col_widths, repeatRows=1)
    items_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F3F4F6")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#374151")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FAFAFA")]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(items_table)
    story.append(Spacer(1, 6 * mm))

    # ── Totals ──
    totals_data = [
        [Paragraph("Total Items", label_bold), Paragraph(str(po.item_count), label_val)],
        [Paragraph("Total Packs", label_bold), Paragraph(str(po.total_quantity), label_val)],
    ]
    totals_table = Table(totals_data, colWidths=[40 * mm, 30 * mm], hAlign="RIGHT")
    totals_table.setStyle(TableStyle([
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("ALIGN", (0, 0), (-1, -1), "LEFT"),
    ]))
    story.append(totals_table)

    # ── Notes ──
    if po.notes:
        story.append(Spacer(1, 5 * mm))
        story.append(Paragraph("Notes", h2))
        story.append(Paragraph(po.notes, label_val))

    # ── Footer ──
    story.append(Spacer(1, 10 * mm))
    story.append(divider)
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph(f"Generated by IBC Version 1 · {now_str}", small))

    doc.build(story)
    return buffer.getvalue()


# ─── Phase 3D: Vendor PO Receiving ───────────────────────────────────────────


def _get_vendor_receiving_session_or_404(
    db: Session,
    session_id: UUID,
) -> WarehouseVendorReceivingSession:
    session = db.scalar(
        select(WarehouseVendorReceivingSession)
        .where(WarehouseVendorReceivingSession.id == session_id)
        .options(
            joinedload(WarehouseVendorReceivingSession.purchase_order).options(
                joinedload(WarehouseVendorPurchaseOrder.vendor),
                joinedload(WarehouseVendorPurchaseOrder.created_by),
                selectinload(WarehouseVendorPurchaseOrder.items),
            ),
            joinedload(WarehouseVendorReceivingSession.vendor),
            joinedload(WarehouseVendorReceivingSession.received_by),
            selectinload(WarehouseVendorReceivingSession.lines).options(
                joinedload(WarehouseVendorReceivingLine.warehouse_product),
                joinedload(WarehouseVendorReceivingLine.batch),
            ),
        ),
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receiving session not found.",
        )
    return session


def _serialize_receiving_session(
    session: WarehouseVendorReceivingSession,
) -> WarehouseVendorReceivingSessionRead:
    lines: list[WarehouseVendorReceivingLineRead] = []
    batch_ids: list[UUID] = []
    total_units = 0
    for line in session.lines:
        product = line.warehouse_product
        batch = line.batch
        if batch and batch.id not in batch_ids:
            batch_ids.append(batch.id)
            total_units += batch.quantity_received
        lines.append(
            WarehouseVendorReceivingLineRead(
                id=line.id,
                receiving_session_id=line.receiving_session_id,
                purchase_order_item_id=line.purchase_order_item_id,
                warehouse_product_id=line.warehouse_product_id,
                product_name=product.product_name if product else "",
                display_name=product.display_name if product else None,
                pack_type=product.pack_type if product else "",
                quantity_per_pack=product.quantity_per_pack if product else Decimal("1"),
                quantity_unit=_inventory_unit_or_default(product.quantity_unit) if product else InventoryUnit.KG,
                quantity_received=line.quantity_received,
                rejected_quantity=line.rejected_quantity,
                rejection_reason=line.rejection_reason,
                rejection_note=line.rejection_note,
                expiry_date=line.expiry_date,
                batch_id=batch.id if batch else None,
                batch_number=batch.batch_number if batch else None,
            )
        )
    return WarehouseVendorReceivingSessionRead(
        id=session.id,
        purchase_order_id=session.purchase_order_id,
        vendor_id=session.vendor_id,
        vendor_name=session.vendor.vendor_name if session.vendor else "",
        po_number=session.purchase_order.po_number if session.purchase_order else "",
        invoice_id=session.invoice_id,
        status=VendorReceivingSessionStatus(session.status),
        received_at=session.received_at,
        notes=session.notes,
        lines=lines,
        created_units_count=total_units,
        batch_ids=batch_ids,
        purchase_order=_warehouse_vendor_po_read(session.purchase_order, include_items=True),
    )


def _ensure_barcode_stock_scans(db: Session) -> None:
    if is_quantity_stock_mode(db):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stock is tracked by quantity: barcode scans are off. Use the Stock Log or Alexa.",
        )


def _ensure_barcode_order_flow(db: Session) -> None:
    if is_quantity_stock_mode(db):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stock is tracked by quantity: pack, dispatch and receive this order from the Stock Log (or Alexa).",
        )


def _ensure_barcode_receiving(db: Session) -> None:
    if is_quantity_stock_mode(db):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stock is tracked by quantity: confirm this delivery from the Stock Log (or Alexa) instead.",
        )


def receive_vendor_po(
    db: Session,
    actor_user: User,
    po_id: UUID,
    payload: ReceiveVendorPORequest,
) -> ReceiveVendorPOResponse:
    """Receive physical delivery against a Vendor PO. Creates batches + PENDING_LABELS units."""
    _require_admin(actor_user)
    _ensure_barcode_receiving(db)
    po = _get_warehouse_vendor_purchase_order_or_404(db, po_id)

    # Guard: cannot receive against cancelled/closed POs
    if po.status in (WarehouseVendorPOStatus.CANCELLED.value, WarehouseVendorPOStatus.CLOSED.value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot receive delivery for a PO with status {po.status}.",
        )

    receiving_invoice = _receiving_invoice_for_po(db, po, payload.invoice_id)

    # Build a quick lookup of PO items by id
    po_items_by_id = {item.id: item for item in po.items}

    # Validate that at least one line has quantity > 0
    active_lines = [line for line in payload.lines if line.quantity_received > 0]
    if not active_lines:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one line must have a quantity_received greater than zero.",
        )

    # Validate each line
    for line_req in active_lines:
        po_item = po_items_by_id.get(line_req.purchase_order_item_id)
        if po_item is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Purchase order item {line_req.purchase_order_item_id} does not belong to this PO.",
            )
        remaining = po_item.quantity - po_item.received_quantity
        if line_req.quantity_received > remaining and not line_req.allow_over_receive:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Cannot receive {line_req.quantity_received} packs for "
                    f"'{po_item.display_name_snapshot or po_item.product_name_snapshot}'. "
                    f"Remaining: {remaining}."
                ),
            )
        if line_req.rejected_quantity and line_req.rejected_quantity < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Rejected quantity cannot be negative.",
            )

    now = _utc_now()

    # Create the receiving session
    receiving_session = WarehouseVendorReceivingSession(
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        invoice_id=receiving_invoice.id,
        received_by_id=actor_user.id,
        status=VendorReceivingSessionStatus.PENDING_LABELS.value,
        received_at=now,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(receiving_session)
    db.flush()

    created_batch_ids: list[UUID] = []
    total_units_created = 0

    for line_req in active_lines:
        po_item = po_items_by_id[line_req.purchase_order_item_id]

        inventory_item, target_path = _resolve_vendor_po_receiving_inventory_item(
            db,
            actor_user,
            po_item,
        )
        if inventory_item is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Cannot generate barcodes for '{po_item.display_name_snapshot or po_item.product_name_snapshot}': "
                    "the product exists in the catalogue but is not linked to a warehouse stock target. "
                    "Please check product/vendor price link."
                ),
            )
        logger.info(
            "Vendor PO receiving barcode target resolved",
            extra={
                "po_item_id": str(po_item.id),
                "product_name": po_item.display_name_snapshot or po_item.product_name_snapshot,
                "vendor_price_id": str(po_item.vendor_price_id) if po_item.vendor_price_id else None,
                "inventory_item_id": str(inventory_item.id),
                "fallback_path": target_path,
            },
        )

        if not inventory_item.is_active:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Inventory item '{inventory_item.item_name}' is inactive and cannot receive new stock.",
            )

        qty = line_req.quantity_received
        sequence_start = inventory_item.last_sequence_number + 1
        sequence_end = inventory_item.last_sequence_number + qty
        unit_barcode_start = format_unit_barcode(inventory_item.barcode, sequence_start)
        unit_barcode_end = format_unit_barcode(inventory_item.barcode, sequence_end)

        batch = InventoryBatch(
            batch_number=generate_next_batch_number(db),
            item_id=inventory_item.id,
            quantity_received=qty,
            unit_barcode_start=unit_barcode_start,
            unit_barcode_end=unit_barcode_end,
            sequence_start=sequence_start,
            sequence_end=sequence_end,
            received_date=now.date(),
            expiry_date=line_req.expiry_date,
            received_by_id=actor_user.id,
            notes=line_req.batch_note.strip() if line_req.batch_note else None,
            labels_printed=False,
        )
        db.add(batch)
        db.flush()

        for seq in range(sequence_start, sequence_end + 1):
            db.add(
                InventoryUnitModel(
                    unit_barcode=format_unit_barcode(inventory_item.barcode, seq),
                    product_barcode=inventory_item.barcode,
                    item_id=inventory_item.id,
                    sequence_number=seq,
                    batch_id=batch.id,
                    status=InventoryUnitStatus.PENDING_LABELS.value,
                    current_location=InventoryUnitLocation.WAREHOUSE.value,
                    received_at=now,
                    received_by_id=actor_user.id,
                    expiry_date=line_req.expiry_date,
                    notes=line_req.batch_note.strip() if line_req.batch_note else None,
                )
            )

        inventory_item.last_sequence_number = sequence_end
        created_batch_ids.append(batch.id)
        total_units_created += qty

        # Record the receiving line
        db.add(
            WarehouseVendorReceivingLine(
                receiving_session_id=receiving_session.id,
                purchase_order_item_id=po_item.id,
                warehouse_product_id=po_item.warehouse_product_id,
                quantity_received=qty,
                rejected_quantity=line_req.rejected_quantity or 0,
                rejection_reason=line_req.rejection_reason.strip() if line_req.rejection_reason else None,
                rejection_note=line_req.rejection_note.strip() if line_req.rejection_note else None,
                expiry_date=line_req.expiry_date,
                batch_id=batch.id,
            )
        )

        # Update PO item received_quantity
        po_item.received_quantity += qty

    # Update PO status based on total received vs ordered
    total_ordered = sum(item.quantity for item in po.items)
    total_received = sum(item.received_quantity for item in po.items)
    rejected_total = sum(line.rejected_quantity or 0 for line in active_lines)
    if total_received >= total_ordered and rejected_total == 0:
        po.status = WarehouseVendorPOStatus.RECEIVED.value
        po.closed_at = now
    elif total_received > 0:
        po.status = WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value
        po.closed_at = None

    db.commit()

    # Re-fetch with all relationships loaded
    refreshed_session = _get_vendor_receiving_session_or_404(db, receiving_session.id)
    refreshed_po = _get_warehouse_vendor_purchase_order_or_404(db, po.id)

    return ReceiveVendorPOResponse(
        receiving_session=_serialize_receiving_session(refreshed_session),
        purchase_order=_warehouse_vendor_po_read(refreshed_po, include_items=True),
        created_units_count=total_units_created,
        batch_ids=created_batch_ids,
    )


def get_vendor_receiving_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> WarehouseVendorReceivingSessionRead:
    _require_admin(actor_user)
    session = _get_vendor_receiving_session_or_404(db, session_id)
    return _serialize_receiving_session(session)


def mark_vendor_receiving_session_labels_printed(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> MarkVendorSessionLabelsPrintedResponse:
    """Mark all PENDING_LABELS units in this session AVAILABLE+WAREHOUSE, update PO status."""
    _require_admin(actor_user)
    return _mark_vendor_session_labels_printed(db, session_id, target_location=InventoryUnitLocation.WAREHOUSE)


def _mark_vendor_session_labels_printed(
    db: Session,
    session_id: UUID,
    *,
    target_location: InventoryUnitLocation = InventoryUnitLocation.WAREHOUSE,
) -> MarkVendorSessionLabelsPrintedResponse:
    session = _get_vendor_receiving_session_or_404(db, session_id)

    if session.status == VendorReceivingSessionStatus.LABELS_PRINTED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Labels already marked as printed for this session.",
        )

    now = _utc_now()
    for line in session.lines:
        if line.batch_id:
            batch = _get_batch_or_404(db, line.batch_id)
            units = _batch_units(db, batch.id)
            batch.labels_printed = True
            batch.labels_printed_at = now
            for unit_row in units:
                if unit_row.status == InventoryUnitStatus.PENDING_LABELS.value:
                    unit_row.status = InventoryUnitStatus.AVAILABLE.value
                    unit_row.current_location = target_location.value

    session.status = VendorReceivingSessionStatus.LABELS_PRINTED.value
    db.commit()

    refreshed_session = _get_vendor_receiving_session_or_404(db, session.id)
    refreshed_po = _get_warehouse_vendor_purchase_order_or_404(db, session.purchase_order_id)
    return MarkVendorSessionLabelsPrintedResponse(
        receiving_session=_serialize_receiving_session(refreshed_session),
        purchase_order=_warehouse_vendor_po_read(refreshed_po, include_items=True),
    )


def _resolve_vendor_po_receiving_inventory_item(
    db: Session,
    actor_user: User,
    po_item: WarehouseVendorPurchaseOrderItem,
) -> tuple[InventoryItem | None, str]:
    """Resolve the InventoryItem target used to create warehouse batch/unit barcodes."""
    product_name = po_item.display_name_snapshot or po_item.product_name_snapshot
    logger.debug(
        "Resolving Vendor PO receiving inventory target",
        extra={
            "po_item_id": str(po_item.id),
            "product_name": product_name,
            "warehouse_product_id": str(po_item.warehouse_product_id),
            "vendor_price_id": str(po_item.vendor_price_id) if po_item.vendor_price_id else None,
        },
    )

    direct_item = getattr(po_item, "inventory_item", None)
    if direct_item is not None:
        return direct_item, "purchase_order_item.inventory_item"
    direct_item_id = getattr(po_item, "inventory_item_id", None)
    if direct_item_id:
        item = db.get(InventoryItem, direct_item_id)
        if item is not None:
            return item, "purchase_order_item.inventory_item_id"

    warehouse_product = po_item.warehouse_product
    if warehouse_product is None and po_item.warehouse_product_id:
        warehouse_product = db.scalar(
            select(WarehouseProduct)
            .where(WarehouseProduct.id == po_item.warehouse_product_id)
            .options(joinedload(WarehouseProduct.branch_inventory_item)),
        )
    item, product_path = _inventory_item_from_warehouse_product_link(db, warehouse_product)
    if item is not None:
        _repair_vendor_price_inventory_item_link(db, actor_user, po_item.vendor_price, item)
        return item, f"purchase_order_item.warehouse_product.{product_path}"

    vendor_price = po_item.vendor_price
    if vendor_price is None and po_item.vendor_price_id:
        vendor_price = db.scalar(
            select(InventoryVendorProductPrice)
            .where(InventoryVendorProductPrice.id == po_item.vendor_price_id)
            .options(
                joinedload(InventoryVendorProductPrice.item),
                joinedload(InventoryVendorProductPrice.warehouse_product).joinedload(WarehouseProduct.branch_inventory_item),
            ),
        )
    if vendor_price is not None:
        if vendor_price.item is not None:
            return vendor_price.item, "vendor_price.item"
        item, product_path = _inventory_item_from_warehouse_product_link(db, vendor_price.warehouse_product)
        if item is not None:
            _repair_vendor_price_inventory_item_link(db, actor_user, vendor_price, item)
            return item, f"vendor_price.warehouse_product.{product_path}"

    invoice_line = db.scalar(
        select(WarehouseVendorInvoiceLine)
        .where(WarehouseVendorInvoiceLine.purchase_order_item_id == po_item.id)
        .order_by(WarehouseVendorInvoiceLine.updated_at.desc(), WarehouseVendorInvoiceLine.created_at.desc())
        .options(joinedload(WarehouseVendorInvoiceLine.warehouse_product).joinedload(WarehouseProduct.branch_inventory_item))
        .limit(1),
    )
    if invoice_line is not None:
        item, product_path = _inventory_item_from_warehouse_product_link(db, invoice_line.warehouse_product)
        if item is not None:
            _repair_vendor_price_inventory_item_link(db, actor_user, vendor_price, item)
            return item, f"matched_invoice_line.warehouse_product.{product_path}"

    logger.warning(
        "Vendor PO receiving inventory target not found",
        extra={
            "po_item_id": str(po_item.id),
            "product_name": product_name,
            "warehouse_product_id": str(po_item.warehouse_product_id),
            "vendor_price_id": str(po_item.vendor_price_id) if po_item.vendor_price_id else None,
            "inventory_item_id": None,
            "fallback_path": "not_found",
        },
    )
    return None, "not_found"


def _inventory_item_from_warehouse_product_link(
    db: Session,
    product: WarehouseProduct | None,
) -> tuple[InventoryItem | None, str]:
    if product is None:
        return None, "missing_product"
    if product.branch_inventory_item is not None:
        return product.branch_inventory_item, "branch_inventory_item"
    if product.branch_inventory_item_id:
        item = db.get(InventoryItem, product.branch_inventory_item_id)
        if item is not None:
            return item, "branch_inventory_item_id"
    if product.product_code:
        item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == product.product_code))
        if item is not None:
            return item, "product_code_inventory_barcode"
    return None, "not_linked"


def _repair_vendor_price_inventory_item_link(
    db: Session,
    actor_user: User,
    vendor_price: InventoryVendorProductPrice | None,
    item: InventoryItem,
) -> None:
    if vendor_price is None or vendor_price.item_id:
        return
    conflict = db.scalar(
        select(InventoryVendorProductPrice.id).where(
            InventoryVendorProductPrice.vendor_id == vendor_price.vendor_id,
            InventoryVendorProductPrice.item_id == item.id,
            InventoryVendorProductPrice.id != vendor_price.id,
        ),
    )
    if conflict is not None:
        logger.info(
            "Skipped vendor price inventory item backfill because vendor/item link already exists",
            extra={
                "vendor_price_id": str(vendor_price.id),
                "vendor_id": str(vendor_price.vendor_id),
                "inventory_item_id": str(item.id),
            },
        )
        return
    vendor_price.item_id = item.id
    vendor_price.updated_by_id = actor_user.id
    logger.info(
        "Backfilled vendor price inventory item link during Vendor PO receiving",
        extra={
            "vendor_price_id": str(vendor_price.id),
            "vendor_id": str(vendor_price.vendor_id),
            "inventory_item_id": str(item.id),
        },
    )


def get_inventory_item_barcode(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> BarcodePrintRead:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    return BarcodePrintRead(
        item_id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        price_per_unit=item.price_per_unit,
        currency=item.currency,
        barcode=item.barcode,
        barcode_type=item.barcode_type,
    )


def generate_inventory_units(
    db: Session,
    actor_user: User,
    payload: GenerateInventoryUnitsRequest,
) -> GenerateInventoryUnitsResponse:
    _require_admin(actor_user)
    item = _get_item_for_update_or_404(db, payload.item_id)
    if not item.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cannot generate unit barcodes for inactive inventory items.",
        )

    now = _utc_now()
    received_date = payload.received_date or now.date()
    sequence_start = item.last_sequence_number + 1
    sequence_end = item.last_sequence_number + payload.quantity
    unit_barcode_start = format_unit_barcode(item.barcode, sequence_start)
    unit_barcode_end = format_unit_barcode(item.barcode, sequence_end)
    batch = InventoryBatch(
        batch_number=generate_next_batch_number(db),
        item_id=item.id,
        quantity_received=payload.quantity,
        unit_barcode_start=unit_barcode_start,
        unit_barcode_end=unit_barcode_end,
        sequence_start=sequence_start,
        sequence_end=sequence_end,
        received_date=received_date,
        expiry_date=payload.expiry_date,
        received_by_id=actor_user.id,
        notes=payload.notes.strip() if payload.notes else None,
        labels_printed=False,
    )
    db.add(batch)
    db.flush()

    generated_units: list[InventoryUnitModel] = []
    for sequence_number in range(sequence_start, sequence_end + 1):
        unit_row = InventoryUnitModel(
            unit_barcode=format_unit_barcode(item.barcode, sequence_number),
            product_barcode=item.barcode,
            item_id=item.id,
            sequence_number=sequence_number,
            batch_id=batch.id,
            status=InventoryUnitStatus.PENDING_LABELS.value,
            current_location=InventoryUnitLocation.WAREHOUSE.value,
            received_at=now,
            received_by_id=actor_user.id,
            expiry_date=payload.expiry_date,
            notes=payload.notes.strip() if payload.notes else None,
        )
        db.add(unit_row)
        generated_units.append(unit_row)

    item.last_sequence_number = sequence_end
    db.commit()
    db.refresh(batch)
    batch = _get_batch_or_404(db, batch.id)
    units = _batch_units(db, batch.id)
    return GenerateInventoryUnitsResponse(
        batch=_inventory_batch_read(batch, units=units),
        generated_units=[_inventory_unit_read(unit) for unit in units],
        sequence_start=sequence_start,
        sequence_end=sequence_end,
        unit_barcode_start=unit_barcode_start,
        unit_barcode_end=unit_barcode_end,
    )


def get_inventory_batch(
    db: Session,
    actor_user: User,
    batch_id: UUID,
) -> InventoryBatchRead:
    _require_admin(actor_user)
    batch = _get_batch_or_404(db, batch_id)
    return _inventory_batch_read(batch, units=_batch_units(db, batch.id))


def mark_inventory_batch_labels_printed(
    db: Session,
    actor_user: User,
    batch_id: UUID,
) -> InventoryBatchRead:
    _require_admin(actor_user)
    batch = _get_batch_or_404(db, batch_id)
    units = _batch_units(db, batch.id)
    now = _utc_now()
    batch.labels_printed = True
    batch.labels_printed_at = now
    for unit_row in units:
        if unit_row.status == InventoryUnitStatus.PENDING_LABELS.value:
            unit_row.status = InventoryUnitStatus.AVAILABLE.value
            unit_row.current_location = InventoryUnitLocation.WAREHOUSE.value
    db.commit()
    batch = _get_batch_or_404(db, batch_id)
    return _inventory_batch_read(batch, units=_batch_units(db, batch.id))


def lookup_inventory_unit_by_barcode(
    db: Session,
    actor_user: User,
    unit_barcode: str,
) -> UnitLookupResponse:
    if actor_user.role not in {
        UserRole.SUPER_ADMIN,
        UserRole.IBC_ADMIN,
        UserRole.BRANCH_MANAGER,
        UserRole.STAFF,
        UserRole.OPERATIONS_MANAGER,
    }:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to look up inventory units",
        )
    unit_row = _get_unit_by_barcode_or_404(db, unit_barcode)
    return UnitLookupResponse(unit=_inventory_unit_read(unit_row))


def get_inventory_label_data(
    db: Session,
    actor_user: User,
    batch_id: UUID,
) -> LabelDataResponse:
    _require_admin(actor_user)
    batch = _get_batch_or_404(db, batch_id)
    units = _batch_units(db, batch.id)
    return LabelDataResponse(
        batch_id=batch.id,
        batch_number=batch.batch_number,
        item_name=batch.item.item_name,
        product_barcode=batch.item.barcode,
        quantity=len(units),
        labels=[
            LabelDataUnit(
                unit_id=unit_row.id,
                unit_barcode=unit_row.unit_barcode,
                product_barcode=unit_row.product_barcode,
                item_name=batch.item.item_name,
                pack_description=batch.item.pack_description,
                pack_size=batch.item.pack_size,
                unit=batch.item.unit,
                quantity_represented=1,
                received_date=batch.received_date,
                expiry_date=batch.expiry_date,
                batch_id=batch.id,
                batch_number=batch.batch_number,
                status=InventoryUnitStatus(unit_row.status),
                current_location=InventoryUnitLocation(unit_row.current_location),
            )
            for unit_row in units
        ],
    )


def get_vendor_receiving_session_label_data(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> ReceivingSessionLabelDataResponse:
    _require_admin(actor_user)
    return _vendor_receiving_session_label_data(db, session_id)


def _vendor_receiving_session_label_data(
    db: Session,
    session_id: UUID,
) -> ReceivingSessionLabelDataResponse:
    session = _get_vendor_receiving_session_or_404(db, session_id)
    labels: list[LabelDataUnit] = []
    for line in sorted(
        session.lines,
        key=lambda receiving_line: (
            receiving_line.warehouse_product.display_name
            if receiving_line.warehouse_product
            else "",
            receiving_line.created_at,
        ),
    ):
        if not line.batch_id:
            continue
        batch = line.batch or _get_batch_or_404(db, line.batch_id)
        units = _batch_units(db, batch.id)
        for unit_row in units:
            labels.append(
                LabelDataUnit(
                    unit_id=unit_row.id,
                    unit_barcode=unit_row.unit_barcode,
                    product_barcode=unit_row.product_barcode,
                    item_name=batch.item.item_name,
                    pack_description=batch.item.pack_description,
                    pack_size=batch.item.pack_size,
                    unit=batch.item.unit,
                    quantity_represented=1,
                    received_date=batch.received_date,
                    expiry_date=batch.expiry_date,
                    batch_id=batch.id,
                    batch_number=batch.batch_number,
                    receiving_session_id=session.id,
                    po_number=session.purchase_order.po_number if session.purchase_order else None,
                    vendor_name=session.vendor.vendor_name if session.vendor else None,
                    status=InventoryUnitStatus(unit_row.status),
                    current_location=InventoryUnitLocation(unit_row.current_location),
                )
            )
    if not labels:
        logger.warning(
            "No generated labels found for Vendor PO receiving session",
            extra={
                "receiving_session_id": str(session.id),
                "po_number": session.purchase_order.po_number if session.purchase_order else None,
            },
        )
    return ReceivingSessionLabelDataResponse(
        receiving_session_id=session.id,
        po_number=session.purchase_order.po_number if session.purchase_order else "",
        vendor_name=session.vendor.vendor_name if session.vendor else "",
        total_labels=len(labels),
        labels=labels,
    )


def get_item_batches(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> list[InventoryBatchRead]:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    batches = list(
        db.scalars(
            select(InventoryBatch)
            .where(InventoryBatch.item_id == item.id)
            .options(
                joinedload(InventoryBatch.item),
                joinedload(InventoryBatch.received_by),
            )
            .order_by(InventoryBatch.created_at.desc()),
        ).all(),
    )
    return [_inventory_batch_read(batch) for batch in batches]


def get_item_units(
    db: Session,
    actor_user: User,
    item_id: UUID,
    unit_status: InventoryUnitStatus | None = None,
    branch_id: UUID | None = None,
    batch_id: UUID | None = None,
    page: int = 1,
    limit: int = 50,
) -> InventoryUnitsListResponse:
    _require_admin(actor_user)
    _get_item_or_404(db, item_id)
    page = max(1, page)
    limit = max(1, min(100, limit))
    filters = [InventoryUnitModel.item_id == item_id]
    if unit_status is not None:
        filters.append(InventoryUnitModel.status == unit_status.value)
    if branch_id is not None:
        filters.append(InventoryUnitModel.branch_id == branch_id)
    if batch_id is not None:
        filters.append(InventoryUnitModel.batch_id == batch_id)

    total = (
        db.scalar(
            select(func.count())
            .select_from(InventoryUnitModel)
            .where(*filters),
        )
        or 0
    )
    units = list(
        db.scalars(
            select(InventoryUnitModel)
            .where(*filters)
            .options(
                joinedload(InventoryUnitModel.item),
                joinedload(InventoryUnitModel.batch),
                joinedload(InventoryUnitModel.branch),
                joinedload(InventoryUnitModel.received_by),
            )
            .order_by(InventoryUnitModel.sequence_number.asc())
            .offset((page - 1) * limit)
            .limit(limit),
        ).all(),
    )
    return InventoryUnitsListResponse(
        items=[_inventory_unit_read(unit_row) for unit_row in units],
        total=total,
        page=page,
        limit=limit,
        total_pages=ceil(total / limit) if total else 1,
    )


def get_available_item_units(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> list[InventoryUnitRead]:
    _require_admin(actor_user)
    _get_item_or_404(db, item_id)
    units = list(
        db.scalars(
            select(InventoryUnitModel)
            .where(
                InventoryUnitModel.item_id == item_id,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.WAREHOUSE.value,
            )
            .options(
                joinedload(InventoryUnitModel.item),
                joinedload(InventoryUnitModel.batch),
                joinedload(InventoryUnitModel.branch),
                joinedload(InventoryUnitModel.received_by),
            )
            .order_by(InventoryUnitModel.sequence_number.asc()),
        ).all(),
    )
    return [_inventory_unit_read(unit_row) for unit_row in units]


def list_warehouse_moved_out_units(
    db: Session,
    actor_user: User,
    *,
    search: str | None = None,
    item_id: UUID | None = None,
    unit_status: InventoryUnitStatus | None = None,
    branch_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    limit: int = 50,
) -> WarehouseMovedOutUnitsResponse:
    _require_admin(actor_user)
    filters = _warehouse_moved_out_filters(
        search=search,
        item_id=item_id,
        unit_status=unit_status,
        branch_id=branch_id,
        date_from=date_from,
        date_to=date_to,
    )
    total = (
        db.scalar(
            select(func.count())
            .select_from(InventoryUnitModel)
            .join(InventoryItem, InventoryItem.id == InventoryUnitModel.item_id)
            .outerjoin(Branch, Branch.id == InventoryUnitModel.branch_id)
            .where(*filters),
        )
        or 0
    )
    unit_rows = list(
        db.scalars(
            select(InventoryUnitModel)
            .join(InventoryItem, InventoryItem.id == InventoryUnitModel.item_id)
            .outerjoin(Branch, Branch.id == InventoryUnitModel.branch_id)
            .where(*filters)
            .options(
                joinedload(InventoryUnitModel.item),
                joinedload(InventoryUnitModel.batch).joinedload(InventoryBatch.received_by),
                joinedload(InventoryUnitModel.branch),
                joinedload(InventoryUnitModel.received_by),
            )
            .order_by(InventoryUnitModel.updated_at.desc(), InventoryUnitModel.received_at.desc())
            .offset((page - 1) * limit)
            .limit(limit),
        ).all(),
    )
    context = _warehouse_moved_out_context(db, [unit_row.id for unit_row in unit_rows])
    return WarehouseMovedOutUnitsResponse(
        items=[_warehouse_moved_out_unit_read(unit_row, context) for unit_row in unit_rows],
        total=total,
        page=page,
        limit=limit,
        total_pages=ceil(total / limit) if total else 1,
        summary=_warehouse_moved_out_summary(db, filters),
    )


def get_item_branch_limits(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> BranchStockLimitsResponse:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    return _branch_limits_response(db, item)


def save_item_branch_limits(
    db: Session,
    actor_user: User,
    item_id: UUID,
    payload: BranchStockLimitsSaveRequest,
) -> BranchStockLimitsResponse:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    for limit_payload in payload.limits:
        _upsert_branch_limit(db, actor_user, item, limit_payload)
    db.commit()
    return _branch_limits_response(db, item)


def update_single_branch_limit(
    db: Session,
    actor_user: User,
    item_id: UUID,
    branch_id: UUID,
    payload: BranchStockLimitUpdate,
) -> BranchStockLimitRead:
    _require_admin(actor_user)
    item = _get_item_or_404(db, item_id)
    limit = _upsert_branch_limit(
        db,
        actor_user,
        item,
        BranchStockLimitInput(branch_id=branch_id, **payload.model_dump()),
    )
    db.commit()
    db.refresh(limit)
    branch = _get_branch_or_404(db, branch_id)
    return _branch_limit_read(item, branch, limit)


def validate_branch_stock_limit(
    min_stock: Decimal,
    reorder_point: Decimal,
    max_stock: Decimal,
) -> None:
    if min_stock < Decimal("0"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Minimum stock must be greater than or equal to 0",
        )
    if reorder_point <= min_stock:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reorder point must be greater than minimum stock",
        )
    if max_stock <= reorder_point:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Maximum stock must be greater than reorder point",
        )


def validate_warehouse_stock_limit(
    min_stock: Decimal | None,
    reorder_point: Decimal | None,
    max_stock: Decimal | None,
    *,
    require_limits: bool = False,
) -> None:
    values = [min_stock, reorder_point, max_stock]
    if all(value is None for value in values):
        if require_limits:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Stock limits are required: enter Min, Reorder Point and Max.",
            )
        return
    if any(value is None for value in values):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stock limits are required: enter Min, Reorder Point and Max.",
        )
    if min_stock < Decimal("0") or reorder_point < Decimal("0") or max_stock < Decimal("0"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stock limits must be zero or more.",
        )
    if min_stock > reorder_point or reorder_point > max_stock:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stock limits must follow Min ≤ Reorder Point ≤ Max.",
        )


def calculate_branch_stock_status(
    current_quantity: Decimal | None,
    min_stock: Decimal | None,
    reorder_point: Decimal | None,
    max_stock: Decimal | None,
) -> BranchStockStatus:
    if current_quantity is None:
        return BranchStockStatus.UNKNOWN
    if min_stock is None or reorder_point is None or max_stock is None:
        return BranchStockStatus.UNKNOWN
    if current_quantity <= Decimal("0"):
        return BranchStockStatus.OUT_OF_STOCK
    if current_quantity <= min_stock:
        return BranchStockStatus.CRITICAL
    if current_quantity <= reorder_point:
        return BranchStockStatus.LOW
    suggested_threshold = reorder_point + (reorder_point * Decimal("0.10"))
    if current_quantity <= suggested_threshold:
        return BranchStockStatus.SUGGESTED
    return BranchStockStatus.GOOD


def effective_branch_stock_status(
    level: BranchStockLevel | None,
    limit: BranchStockLimit | None,
) -> BranchStockStatus:
    """The one way to get an item's stock status: current stock against the current limits."""
    active = limit if limit is not None and limit.is_active else None
    return calculate_branch_stock_status(
        level.current_quantity if level is not None else None,
        active.min_stock if active else None,
        active.reorder_point if active else None,
        active.max_stock if active else None,
    )


def _refresh_branch_level_status(db: Session, branch_id: UUID, item_id: UUID) -> None:
    """Keep the stored status in step after the limits change (other readers still use it)."""
    level = db.scalar(
        select(BranchStockLevel).where(BranchStockLevel.branch_id == branch_id, BranchStockLevel.item_id == item_id)
    )
    if level is None:
        return
    limit = db.scalar(
        select(BranchStockLimit).where(BranchStockLimit.branch_id == branch_id, BranchStockLimit.item_id == item_id)
    )
    status_value = effective_branch_stock_status(level, limit).value
    if level.status != status_value:
        level.status = status_value


def start_stock_scan_session(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    scan_type: StockScanType,
    expected_item_id: UUID | None = None,
    onboarding_id: UUID | None = None,
) -> StartScanSessionResponse:
    _ensure_barcode_stock_scans(db)
    branch = _get_branch_or_404(db, branch_id)
    _ensure_scan_actor_assigned(db, actor_user, branch_id)
    scan_type_value = _normalize_scan_type_value(scan_type.value)
    expected_item: InventoryItem | None = None
    onboarding: BranchInventoryItemOnboarding | None = None
    if onboarding_id is not None:
        onboarding = _get_onboarding_or_404(db, onboarding_id)
        if onboarding.branch_id != branch_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This onboarding item does not belong to this branch.",
            )
        if onboarding.status != BranchInventoryItemOnboardingStatus.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This onboarding item is already resolved.",
            )
        expected_item_id = onboarding.item_id
    if expected_item_id is not None:
        expected_item = _get_item_or_404(db, expected_item_id)
        if scan_type_value != StockScanType.STOCK_ADD.value:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Item-specific scans are only available for Stock Add.",
            )
        if _branch_limit_for_item(db, expected_item.id, branch_id) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This inventory item is not configured for this branch.",
            )
    if scan_type_value == StockScanType.INITIAL_LOAD.value and not _can_initial_load_branch(db, branch_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Initial stock load is only available before branch inventory is initialized.",
        )
    business_date = _branch_local_date(branch)
    now = _utc_now()
    existing_in_progress = db.scalar(
        select(StockScanSession)
        .where(
            StockScanSession.branch_id == branch_id,
            StockScanSession.scan_type == scan_type_value,
            StockScanSession.status == StockScanSessionStatus.IN_PROGRESS.value,
            StockScanSession.expected_item_id == expected_item_id,
            StockScanSession.onboarding_id == onboarding_id,
        )
        .order_by(StockScanSession.started_at.desc()),
    )
    if existing_in_progress is not None:
        existing_business_date = existing_in_progress.business_date or _branch_local_date(branch)
        if existing_business_date == business_date:
            return _start_scan_session_response(db, existing_in_progress)
        existing_in_progress.status = StockScanSessionStatus.CANCELLED.value
        existing_in_progress.cancelled_by_id = actor_user.id
        existing_in_progress.cancelled_at = now
        existing_in_progress.notes = (
            f"Auto-cancelled stale in-progress {_scan_type_label(scan_type_value)} "
            f"from {existing_business_date} when starting {business_date}."
        )
        db.flush()

    day_start, day_end = _branch_today_bounds(branch)
    single_daily_scan_types = {
        StockScanType.INITIAL_LOAD.value,
        StockScanType.OPENING.value,
        StockScanType.CLOSING.value,
    }
    if scan_type_value in single_daily_scan_types:
        completed_today = db.scalar(
            select(StockScanSession.id).where(
                StockScanSession.branch_id == branch_id,
                StockScanSession.scan_type == scan_type_value,
                StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
                StockScanSession.completed_at >= day_start,
                StockScanSession.completed_at < day_end,
            ),
        )
        if completed_today is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{_scan_type_label(scan_type_value)} already completed today.",
            )

    session = StockScanSession(
        branch_id=branch_id,
        scan_type=scan_type_value,
        status=StockScanSessionStatus.IN_PROGRESS.value,
        started_by_id=actor_user.id,
        started_at=now,
        business_date=business_date,
        expected_item_id=expected_item_id,
        onboarding_id=onboarding_id,
        total_items_expected=1 if expected_item_id is not None else _active_inventory_item_count(db),
        total_items_scanned=0,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    session.expected_item = expected_item
    return _start_scan_session_response(db, session)


def get_stock_scan_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> StockScanSessionRead:
    session = _get_scan_session_or_404(db, session_id)
    _ensure_can_view_scan_session(db, actor_user, session.branch_id)
    return _scan_session_read(db, session, actor_user)


def _start_scan_session_response(
    db: Session,
    session: StockScanSession,
) -> StartScanSessionResponse:
    expected_item = session.expected_item
    if expected_item is None and session.expected_item_id is not None:
        expected_item = db.get(InventoryItem, session.expected_item_id)
    return StartScanSessionResponse(
        session_id=session.id,
        branch_id=session.branch_id,
        scan_type=_stock_scan_type_or_default(session.scan_type),
        status=StockScanSessionStatus(session.status),
        started_at=session.started_at,
        total_items_expected=session.total_items_expected,
        total_items_scanned=session.total_items_scanned,
        total_units_scanned=_unique_unit_scan_count(db, session.id),
        total_product_types_scanned=_distinct_scanned_item_count(db, session.id),
        expected_item_id=session.expected_item_id,
        expected_item_name=expected_item.item_name if expected_item else None,
        onboarding_id=session.onboarding_id,
    )


def record_stock_scan(
    db: Session,
    actor_user: User,
    session_id: UUID,
    payload: RecordStockScanRequest,
) -> RecordStockScanResponse:
    _ensure_barcode_stock_scans(db)
    session = _get_scan_session_or_404(db, session_id)
    _ensure_scan_actor_assigned(db, actor_user, session.branch_id)
    if session.status != StockScanSessionStatus.IN_PROGRESS.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stock scan session is not in progress.",
        )
    barcode = payload.barcode.strip().upper()
    if not _is_unit_barcode(barcode):
        product_item = db.scalar(
            select(InventoryItem).where(InventoryItem.barcode == barcode),
        )
        if product_item is not None or _is_product_barcode(barcode):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please scan the individual unit barcode label, not the product barcode.",
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Barcode not recognised.",
        )

    unit_row = db.scalar(
        select(InventoryUnitModel)
        .where(InventoryUnitModel.unit_barcode == barcode)
        .options(
            joinedload(InventoryUnitModel.item),
            joinedload(InventoryUnitModel.batch),
            joinedload(InventoryUnitModel.branch),
            joinedload(InventoryUnitModel.received_by),
        ),
    )
    if unit_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Barcode not recognised.",
        )
    item = unit_row.item
    if item is None or not item.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Barcode not recognised.",
        )
    _validate_unit_for_stock_scan(db, session, unit_row)

    duplicate_scan = db.scalar(
        select(StockScanUnit.id).where(
            StockScanUnit.scan_session_id == session.id,
            or_(
                StockScanUnit.inventory_unit_id == unit_row.id,
                StockScanUnit.unit_barcode == barcode,
            ),
        ),
    )
    if duplicate_scan is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Already scanned in this session.",
        )
    now = _utc_now()
    unit_scan = StockScanUnit(
        scan_session_id=session.id,
        branch_id=session.branch_id,
        item_id=item.id,
        inventory_unit_id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        scan_type=session.scan_type,
        scanned_by_id=actor_user.id,
        scanned_at=now,
    )
    db.add(unit_scan)

    db.flush()
    session.total_items_scanned = _distinct_scanned_item_count(db, session.id)
    db.commit()
    db.refresh(unit_scan)
    db.refresh(session)

    scanned_units_count_for_item = _unique_unit_scan_count_for_item(db, session.id, item.id)
    calculated_stock_quantity = _calculated_stock_quantity(
        Decimal(scanned_units_count_for_item),
        item,
    )
    total_unique_units_scanned = _unique_unit_scan_count(db, session.id)
    limit = _branch_limit_for_item(db, item.id, session.branch_id)
    projected_status = calculate_branch_stock_status(
        calculated_stock_quantity,
        limit.min_stock if limit else None,
        limit.reorder_point if limit else None,
        limit.max_stock if limit else None,
    )
    alert = _stock_alert_for_item(item, projected_status)
    return RecordStockScanResponse(
        inventory_unit_id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        product_barcode=unit_row.product_barcode,
        item_id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        sequence_number=unit_row.sequence_number,
        quantity_scanned=Decimal(scanned_units_count_for_item),
        scanned_units_count_for_item=scanned_units_count_for_item,
        calculated_stock_quantity=calculated_stock_quantity,
        calculated_stock_quantity_for_item=calculated_stock_quantity,
        total_items_scanned=session.total_items_scanned,
        total_unique_units_scanned=total_unique_units_scanned,
        items_remaining=max(session.total_items_expected - session.total_items_scanned, 0),
        message="Unit barcode scanned.",
        stock_alert=alert,
    )


def _validate_unit_for_stock_scan(
    db: Session,
    session: StockScanSession,
    unit_row: InventoryUnitModel,
) -> None:
    if session.expected_item_id is not None and unit_row.item_id != session.expected_item_id:
        expected_item = session.expected_item or db.get(InventoryItem, session.expected_item_id)
        expected_item_name = expected_item.item_name if expected_item else "selected item"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This scan is only for {expected_item_name}.",
        )
    if _branch_limit_for_item(db, unit_row.item_id, session.branch_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This inventory item is not configured for this branch.",
        )

    scan_type_value = _normalize_scan_type_value(session.scan_type)
    if scan_type_value in {
        StockScanType.OPENING.value,
        StockScanType.QUICK_AUDIT.value,
        StockScanType.QUICK.value,
        StockScanType.CLOSING.value,
    }:
        _validate_unit_for_branch_verification_scan(session, unit_row)
        return
    if scan_type_value == StockScanType.STOCK_ADD.value:
        _validate_unit_for_stock_add_scan(session, unit_row)
        return
    if scan_type_value == StockScanType.INITIAL_LOAD.value:
        _validate_unit_for_initial_load_scan(session, unit_row)
        return


def _validate_unit_for_branch_verification_scan(
    session: StockScanSession,
    unit_row: InventoryUnitModel,
) -> None:
    _reject_uncountable_unit_status(unit_row, context="count")
    if (
        unit_row.branch_id is not None
        and unit_row.branch_id != session.branch_id
        and unit_row.current_location == InventoryUnitLocation.BRANCH.value
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit belongs to another branch and cannot be counted here.",
        )
    if unit_row.current_location == InventoryUnitLocation.WAREHOUSE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "This unit is still in warehouse stock. Use Stock Add or receiving flow "
                "before counting it in branch."
            ),
        )
    if unit_row.current_location == InventoryUnitLocation.IN_TRANSIT.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is still in transit and cannot be counted in branch inventory yet.",
        )
    if (
        unit_row.status != InventoryUnitStatus.AVAILABLE.value
        or unit_row.current_location != InventoryUnitLocation.BRANCH.value
        or unit_row.branch_id != session.branch_id
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit belongs to another branch and cannot be counted here.",
        )


def _validate_unit_for_stock_add_scan(
    session: StockScanSession,
    unit_row: InventoryUnitModel,
) -> None:
    _reject_uncountable_unit_status(unit_row, context="add")
    if unit_row.branch_id is not None and unit_row.branch_id != session.branch_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit belongs to another branch and cannot be added here.",
        )
    if (
        unit_row.current_location == InventoryUnitLocation.BRANCH.value
        and unit_row.branch_id == session.branch_id
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is already in this branch inventory.",
        )
    if unit_row.current_location == InventoryUnitLocation.IN_TRANSIT.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is still in transit and cannot be added here.",
        )
    if unit_row.current_location != InventoryUnitLocation.WAREHOUSE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit cannot be added because it is not in warehouse stock.",
        )
    if unit_row.status != InventoryUnitStatus.AVAILABLE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This unit cannot be added because its status is {unit_row.status}.",
        )


def _validate_unit_for_initial_load_scan(
    session: StockScanSession,
    unit_row: InventoryUnitModel,
) -> None:
    _reject_uncountable_unit_status(unit_row, context="load")
    if unit_row.branch_id is not None and unit_row.branch_id != session.branch_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is already assigned to another branch and cannot be loaded here.",
        )
    if unit_row.current_location == InventoryUnitLocation.IN_TRANSIT.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is still in transit and cannot be loaded into this branch.",
        )
    if unit_row.current_location not in {
        InventoryUnitLocation.WAREHOUSE.value,
        InventoryUnitLocation.BRANCH.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit cannot be loaded into branch inventory.",
        )
    if unit_row.status != InventoryUnitStatus.AVAILABLE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This unit cannot be loaded because its status is {unit_row.status}.",
        )


def _reject_uncountable_unit_status(
    unit_row: InventoryUnitModel,
    context: str,
) -> None:
    if unit_row.status == InventoryUnitStatus.PACKED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is packed for an order and cannot be counted here.",
        )
    if unit_row.status == InventoryUnitStatus.PENDING_LABELS.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "This unit is not available for stock count because labels are not "
                "confirmed/available yet."
            ),
        )
    terminal_messages = {
        InventoryUnitStatus.CONSUMED.value: "This unit was already consumed and cannot be counted.",
        InventoryUnitStatus.DAMAGED.value: "This unit is marked damaged and cannot be counted.",
        InventoryUnitStatus.EXPIRED.value: "This unit is expired and cannot be counted.",
        InventoryUnitStatus.RETIRED.value: "This unit is retired and cannot be counted.",
    }
    if unit_row.status in terminal_messages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=terminal_messages[unit_row.status],
        )
    if context == "count" and unit_row.status != InventoryUnitStatus.AVAILABLE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This unit cannot be counted because its status is {unit_row.status}.",
        )


def _move_scanned_units_into_branch(
    db: Session,
    session: StockScanSession,
    unit_scans: list[StockScanUnit],
) -> None:
    for unit_scan in unit_scans:
        unit_row = unit_scan.inventory_unit
        if unit_row is None:
            unit_row = db.get(InventoryUnitModel, unit_scan.inventory_unit_id)
        if unit_row is None:
            continue
        unit_row.current_location = InventoryUnitLocation.BRANCH.value
        unit_row.branch_id = session.branch_id
        unit_row.status = InventoryUnitStatus.AVAILABLE.value


def complete_stock_scan_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> CompleteStockScanResponse:
    _ensure_barcode_stock_scans(db)
    session = _get_scan_session_or_404(db, session_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, session.branch_id)
    if session.status != StockScanSessionStatus.IN_PROGRESS.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stock scan session is not in progress.",
        )
    now = _utc_now()
    branch = session.branch or _get_branch_or_404(db, session.branch_id)
    business_date = session.business_date or _branch_local_date(branch)
    scan_type_value = _normalize_scan_type_value(session.scan_type)
    unit_scans = list(
        db.scalars(
            select(StockScanUnit)
            .where(StockScanUnit.scan_session_id == session.id)
            .options(
                joinedload(StockScanUnit.item),
                joinedload(StockScanUnit.inventory_unit),
            ),
        ).all(),
    )
    scans_by_item: dict[UUID, list[StockScanUnit]] = {}
    for unit_scan in unit_scans:
        scans_by_item.setdefault(unit_scan.item_id, []).append(unit_scan)
    all_items = list(
        db.scalars(
            select(InventoryItem)
            .where(
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            )
            .order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    all_item_ids = [item.id for item in all_items]
    item_by_id = {item.id: item for item in all_items}
    limit_map = _branch_limits_for_items(db, all_item_ids, session.branch_id)
    critical_items = 0
    low_items = 0
    suggested_items = 0

    for item_id, item_scans in scans_by_item.items():
        item = item_by_id.get(item_id) or item_scans[0].item or _get_item_or_404(db, item_id)
        status_value = calculate_branch_stock_status(
            _calculated_stock_quantity(Decimal(len(item_scans)), item),
            limit_map.get(item_id).min_stock if limit_map.get(item_id) else None,
            limit_map.get(item_id).reorder_point if limit_map.get(item_id) else None,
            limit_map.get(item_id).max_stock if limit_map.get(item_id) else None,
        )
        if status_value in {BranchStockStatus.CRITICAL, BranchStockStatus.OUT_OF_STOCK}:
            critical_items += 1
        elif status_value == BranchStockStatus.LOW:
            low_items += 1
        elif status_value == BranchStockStatus.SUGGESTED:
            suggested_items += 1

    session.status = StockScanSessionStatus.COMPLETED.value
    session.completed_by_id = actor_user.id
    session.completed_at = now
    session.business_date = business_date
    session.total_items_scanned = len(scans_by_item)

    pending_variances: list[InventoryScanVariance] = []
    if scan_type_value == StockScanType.STOCK_ADD.value:
        _move_scanned_units_into_branch(db, session, unit_scans)
        ledger = _get_or_create_daily_ledger(db, session.branch_id, business_date)
        _update_added_ledger_counts(db, ledger, session, unit_scans)
        for item_id in scans_by_item:
            recalculate_branch_stock_level_from_available_units(
                db,
                session.branch_id,
                item_id,
                updated_at=now,
                actor_user=actor_user,
                create_if_missing=True,
            )
        if session.onboarding_id is not None:
            _resolve_item_onboarding(
                db,
                session.onboarding_id,
                actor_user,
                BranchInventoryItemOnboardingStatus.STOCK_LOADED,
                "Existing stock loaded by item-specific Stock Add scan.",
                allow_empty=not bool(unit_scans),
            )
    elif scan_type_value in {StockScanType.QUICK_AUDIT.value, StockScanType.QUICK.value}:
        pending_variances = detect_scan_variances_for_session(
            db,
            session,
            item_by_id,
            now,
        )
    elif scan_type_value == StockScanType.CLOSING.value:
        ledger = _get_or_create_daily_ledger(db, session.branch_id, business_date)
        ledger.closing_scan_session_id = session.id
        ledger.closing_completed_at = now
        ledger.closing_completed_by_id = actor_user.id
        ledger.total_closing_units = len(unit_scans)
        pending_variances = detect_scan_variances_for_session(
            db,
            session,
            item_by_id,
            now,
        )
    elif scan_type_value == StockScanType.INITIAL_LOAD.value:
        _move_scanned_units_into_branch(db, session, unit_scans)
        snapshot_item_ids = set(all_item_ids)
        for item_id in snapshot_item_ids:
            item = item_by_id.get(item_id)
            if item is None:
                continue
            _upsert_branch_stock_level_from_count(
                db,
                session.branch_id,
                item,
                len(scans_by_item.get(item_id, [])),
                limit_map.get(item_id),
                now,
                actor_user,
                session,
            )
        ledger = _get_or_create_daily_ledger(db, session.branch_id, business_date)
        ledger.initial_load_scan_session_id = session.id
    elif scan_type_value == StockScanType.OPENING.value:
        ledger = _get_or_create_daily_ledger(db, session.branch_id, business_date)
        ledger.opening_scan_session_id = session.id
        ledger.opening_completed_at = now
        ledger.opening_completed_by_id = actor_user.id
        ledger.total_opening_units = len(unit_scans)
        pending_variances = detect_scan_variances_for_session(
            db,
            session,
            item_by_id,
            now,
        )

    cart = _generate_replenishment_cart_for_branch(
        db,
        actor_user,
        session.branch_id,
        scan_session_id=session.id,
        notify=True,
    )
    cart_active_count = _cart_active_item_count(cart) if cart is not None else 0
    db.commit()
    return CompleteStockScanResponse(
        session_id=session.id,
        status=StockScanSessionStatus.COMPLETED,
        completed_at=now,
        updated_stock_count=len(scans_by_item),
        critical_items=critical_items,
        low_items=low_items,
        suggested_items=suggested_items,
        cart_ready=cart_active_count > 0,
        replenishment_cart_id=cart.id if cart and cart_active_count > 0 else None,
        replenishment_items_count=cart_active_count,
        variances=[_scan_variance_read(variance) for variance in pending_variances],
        has_pending_variance=any(
            variance.status == InventoryScanVarianceStatus.PENDING.value
            for variance in pending_variances
        ),
    )


def get_pending_scan_variances_for_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> list[InventoryScanVarianceRead]:
    _get_branch_or_404(db, branch_id)
    _ensure_can_manage_scan_variance(db, actor_user, branch_id)
    variances = list(
        db.scalars(
            select(InventoryScanVariance)
            .where(
                InventoryScanVariance.branch_id == branch_id,
                InventoryScanVariance.status == InventoryScanVarianceStatus.PENDING.value,
            )
            .options(
                joinedload(InventoryScanVariance.item),
                joinedload(InventoryScanVariance.confirmed_by),
                selectinload(InventoryScanVariance.missing_unit_rows)
                .joinedload(InventoryScanVarianceMissingUnit.item),
            )
            .order_by(InventoryScanVariance.created_at.desc()),
        ).all(),
    )
    return [_scan_variance_read(variance) for variance in variances]


def confirm_scan_variance_consumption(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    payload: ConfirmScanVarianceConsumptionRequest,
) -> ConfirmScanVarianceConsumptionResponse:
    _get_branch_or_404(db, branch_id)
    _ensure_can_manage_scan_variance(db, actor_user, branch_id)
    reason = _scan_variance_consumption_reason(payload)
    filters = [
        InventoryScanVariance.branch_id == branch_id,
        InventoryScanVariance.status == InventoryScanVarianceStatus.PENDING.value,
    ]
    if not payload.consume_all:
        variance_ids = payload.variance_ids or []
        if not variance_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Select at least one variance to confirm.",
            )
        filters.append(InventoryScanVariance.id.in_(variance_ids))
    variances = list(
        db.scalars(
            select(InventoryScanVariance)
            .where(*filters)
            .options(
                joinedload(InventoryScanVariance.item),
                joinedload(InventoryScanVariance.scan_session),
                selectinload(InventoryScanVariance.missing_unit_rows)
                .joinedload(InventoryScanVarianceMissingUnit.item),
            )
            .order_by(InventoryScanVariance.created_at.asc()),
        ).all(),
    )
    if not variances:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No pending scan variances found.",
        )
    _ensure_variance_units_do_not_belong_to_another_received_branch(
        db,
        branch_id,
        variances,
    )

    now = _utc_now()
    consumed_records: list[InventoryConsumedUnit] = []
    affected_item_ids: set[UUID] = set()
    closing_sessions: list[StockScanSession] = []
    for variance in variances:
        variance.status = InventoryScanVarianceStatus.CONFIRMED_CONSUMED.value
        variance.confirmed_by_id = actor_user.id
        variance.confirmed_at = now
        variance.reason = reason
        affected_item_ids.add(variance.item_id)
        if (
            _normalize_scan_type_value(variance.scan_type) == StockScanType.CLOSING.value
            and variance.scan_session is not None
        ):
            closing_sessions.append(variance.scan_session)
        for missing_unit in variance.missing_unit_rows:
            unit_row = db.get(InventoryUnitModel, missing_unit.inventory_unit_id)
            if unit_row is None:
                continue
            existing_consumed = db.scalar(
                select(InventoryConsumedUnit).where(
                    InventoryConsumedUnit.inventory_unit_id == unit_row.id,
                ),
            )
            if existing_consumed is not None:
                consumed_records.append(existing_consumed)
                continue
            if (
                unit_row.status != InventoryUnitStatus.AVAILABLE.value
                or unit_row.current_location != InventoryUnitLocation.BRANCH.value
                or unit_row.branch_id != branch_id
            ):
                continue
            unit_row.status = InventoryUnitStatus.CONSUMED.value
            unit_row.current_location = InventoryUnitLocation.CONSUMED.value
            unit_row.consumed_at = now
            unit_row.consumed_by_id = actor_user.id
            consumed_record = InventoryConsumedUnit(
                branch_id=branch_id,
                item_id=missing_unit.item_id,
                inventory_unit_id=unit_row.id,
                unit_barcode=unit_row.unit_barcode,
                scan_session_id=variance.scan_session_id,
                scan_type=_normalize_scan_type_value(variance.scan_type),
                consumed_by_id=actor_user.id,
                consumed_at=now,
                reason=reason,
                created_at=now,
            )
            db.add(consumed_record)
            consumed_records.append(consumed_record)

    db.flush()
    for item_id in affected_item_ids:
        recalculate_branch_stock_level_from_available_units(
            db,
            branch_id,
            item_id,
            updated_at=now,
            actor_user=None,
            create_if_missing=True,
        )
    for closing_session in closing_sessions:
        _refresh_daily_usage_for_closing_session(db, branch_id, closing_session)
    _generate_replenishment_cart_for_branch(db, actor_user, branch_id, notify=True)
    db.commit()

    refreshed_variances = _scan_variances_by_ids(db, [variance.id for variance in variances])
    refreshed_consumed = _consumed_units_by_ids(db, [record.id for record in consumed_records])
    return ConfirmScanVarianceConsumptionResponse(
        message="Stock marked as consumed and live inventory updated.",
        consumed_units=[_consumed_unit_read(record) for record in refreshed_consumed],
        variances=[_scan_variance_read(variance) for variance in refreshed_variances],
    )


def _ensure_variance_units_do_not_belong_to_another_received_branch(
    db: Session,
    branch_id: UUID,
    variances: list[InventoryScanVariance],
) -> None:
    unit_ids = {
        missing_unit.inventory_unit_id
        for variance in variances
        for missing_unit in variance.missing_unit_rows
    }
    if not unit_ids:
        return

    conflicting_received_rows = list(
        db.scalars(
            select(InventoryReceivedUnit)
            .join(InventoryOrder, InventoryOrder.id == InventoryReceivedUnit.order_id)
            .where(
                InventoryReceivedUnit.inventory_unit_id.in_(unit_ids),
                InventoryReceivedUnit.branch_id != branch_id,
                InventoryOrder.status.in_(
                    [
                        InventoryOrderStatus.RECEIVED.value,
                        InventoryOrderStatus.RECEIVED_WITH_DISCREPANCY.value,
                    ],
                ),
            )
            .options(
                joinedload(InventoryReceivedUnit.branch),
                joinedload(InventoryReceivedUnit.order),
                joinedload(InventoryReceivedUnit.inventory_unit),
            )
            .order_by(InventoryReceivedUnit.received_at.desc()),
        ).all(),
    )
    if not conflicting_received_rows:
        return

    examples = []
    for received_row in conflicting_received_rows[:5]:
        branch_name = received_row.branch.name if received_row.branch else str(received_row.branch_id)
        order_number = received_row.order.order_number if received_row.order else str(received_row.order_id)
        examples.append(f"{received_row.unit_barcode} received by {branch_name} on {order_number}")
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=(
            "This scan variance contains units received by another branch. "
            "Resolve unit ownership before confirming consumption. "
            f"Examples: {', '.join(examples)}."
        ),
    )


def _scan_variance_consumption_reason(
    payload: ConfirmScanVarianceConsumptionRequest,
) -> str:
    if payload.reason_type == ScanVarianceConsumptionReasonType.CONSUMED:
        return "Consumed"
    if payload.reason_type == ScanVarianceConsumptionReasonType.MISSING:
        return "Missing"
    if payload.reason_type == ScanVarianceConsumptionReasonType.OTHER:
        reason_note = payload.reason_note.strip() if payload.reason_note else ""
        if not reason_note:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please enter a reason.",
            )
        return reason_note
    legacy_reason = payload.reason.strip() if payload.reason else ""
    if legacy_reason:
        return legacy_reason
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail="Please select a reason.",
    )


def get_consumed_units_for_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    item_id: UUID | None = None,
    scan_type: StockScanType | None = None,
) -> ConsumedUnitsResponse:
    _get_branch_or_404(db, branch_id)
    _ensure_can_view_stock_levels(db, actor_user, branch_id)
    filters = [InventoryConsumedUnit.branch_id == branch_id]
    if item_id is not None:
        filters.append(InventoryConsumedUnit.item_id == item_id)
    if scan_type is not None:
        filters.append(InventoryConsumedUnit.scan_type == _normalize_scan_type_value(scan_type.value))
    rows = list(
        db.scalars(
            select(InventoryConsumedUnit)
            .where(*filters)
            .options(
                joinedload(InventoryConsumedUnit.item),
                joinedload(InventoryConsumedUnit.consumed_by),
            )
            .order_by(InventoryConsumedUnit.consumed_at.desc()),
        ).all(),
    )
    return ConsumedUnitsResponse(
        items=[_consumed_unit_read(row) for row in rows],
        total_count=len(rows),
    )


def get_admin_consumed_units(
    db: Session,
    actor_user: User,
    search: str | None = None,
    branch_id: UUID | None = None,
    item_id: UUID | None = None,
    include_reversed: bool = False,
    page: int = 1,
    limit: int = 50,
) -> ConsumedUnitsResponse:
    _require_admin(actor_user)
    page = max(1, page)
    limit = max(1, min(100, limit))
    filters = []
    if branch_id is not None:
        filters.append(InventoryConsumedUnit.branch_id == branch_id)
    if item_id is not None:
        filters.append(InventoryConsumedUnit.item_id == item_id)
    if not include_reversed:
        filters.append(InventoryConsumedUnit.reversed_at.is_(None))
    normalized_search = (search or "").strip()
    if normalized_search:
        filters.append(
            or_(
                InventoryConsumedUnit.unit_barcode.ilike(f"%{normalized_search}%"),
                InventoryConsumedUnit.reason.ilike(f"%{normalized_search}%"),
                InventoryItem.item_name.ilike(f"%{normalized_search}%"),
            ),
        )

    count_query = (
        select(func.count())
        .select_from(InventoryConsumedUnit)
        .join(InventoryItem, InventoryItem.id == InventoryConsumedUnit.item_id)
    )
    rows_query = (
        select(InventoryConsumedUnit)
        .join(InventoryItem, InventoryItem.id == InventoryConsumedUnit.item_id)
        .options(
            joinedload(InventoryConsumedUnit.branch),
            joinedload(InventoryConsumedUnit.item),
            joinedload(InventoryConsumedUnit.consumed_by),
            joinedload(InventoryConsumedUnit.reversed_by),
        )
        .order_by(InventoryConsumedUnit.consumed_at.desc(), InventoryConsumedUnit.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    for query_filter in filters:
        count_query = count_query.where(query_filter)
        rows_query = rows_query.where(query_filter)

    total = db.scalar(count_query) or 0
    rows = list(db.scalars(rows_query).all())
    return ConsumedUnitsResponse(
        items=[_consumed_unit_read(row) for row in rows],
        total_count=total,
        page=page,
        limit=limit,
    )


def reverse_consumed_units(
    db: Session,
    actor_user: User,
    payload: ReverseConsumedUnitsRequest,
) -> ReverseConsumedUnitsResponse:
    _require_admin(actor_user)
    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reason is required.",
        )
    restore_branch = _get_branch_or_404(db, payload.restore_branch_id)
    consumed_record_ids = list(dict.fromkeys(payload.consumed_record_ids))
    if not consumed_record_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Select at least one consumed record to reverse.",
        )

    consumed_rows = list(
        db.scalars(
            select(InventoryConsumedUnit)
            .where(InventoryConsumedUnit.id.in_(consumed_record_ids))
            .options(
                joinedload(InventoryConsumedUnit.branch),
                joinedload(InventoryConsumedUnit.item),
                joinedload(InventoryConsumedUnit.inventory_unit),
                joinedload(InventoryConsumedUnit.reversed_by),
                joinedload(InventoryConsumedUnit.reversal),
            )
            .order_by(InventoryConsumedUnit.consumed_at.asc()),
        ).all(),
    )
    if len(consumed_rows) != len(consumed_record_ids):
        found_ids = {row.id for row in consumed_rows}
        missing_ids = [str(row_id) for row_id in consumed_record_ids if row_id not in found_ids]
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Consumed records not found: {', '.join(missing_ids)}",
        )

    now = _utc_now()
    reversals: list[InventoryConsumptionReversal] = []
    affected_pairs: set[tuple[UUID, UUID]] = set()
    affected_items: dict[UUID, str] = {}

    for consumed_row in consumed_rows:
        if consumed_row.reversed_at is not None or consumed_row.reversal is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{consumed_row.unit_barcode} consumption is already reversed.",
            )
        unit_row = consumed_row.inventory_unit
        if unit_row is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{consumed_row.unit_barcode} inventory unit no longer exists.",
            )
        if (
            unit_row.status != InventoryUnitStatus.CONSUMED.value
            or unit_row.current_location != InventoryUnitLocation.CONSUMED.value
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"{consumed_row.unit_barcode} is not currently consumed "
                    "and cannot be reversed."
                ),
            )

        from_branch_id = consumed_row.branch_id
        affected_pairs.add((from_branch_id, consumed_row.item_id))
        affected_pairs.add((restore_branch.id, consumed_row.item_id))
        affected_items[consumed_row.item_id] = (
            consumed_row.item.item_name if consumed_row.item else consumed_row.unit_barcode
        )

        unit_row.status = InventoryUnitStatus.AVAILABLE.value
        unit_row.current_location = InventoryUnitLocation.BRANCH.value
        unit_row.branch_id = restore_branch.id
        unit_row.consumed_at = None
        unit_row.consumed_by_id = None

        consumed_row.reversed_at = now
        consumed_row.reversed_by_id = actor_user.id
        consumed_row.reversal_reason = reason

        reversal = InventoryConsumptionReversal(
            consumed_unit_id=consumed_row.id,
            inventory_unit_id=unit_row.id,
            unit_barcode=consumed_row.unit_barcode,
            from_branch_id=from_branch_id,
            restored_branch_id=restore_branch.id,
            reversed_by_id=actor_user.id,
            reversed_at=now,
            reason=reason,
            created_at=now,
        )
        db.add(reversal)
        reversals.append(reversal)

    db.flush()
    for branch_id, item_id in affected_pairs:
        recalculate_branch_stock_level_from_available_units(
            db,
            branch_id,
            item_id,
            updated_at=now,
            actor_user=None,
            create_if_missing=True,
        )
    for branch_id in {branch_id for branch_id, _ in affected_pairs}:
        _generate_replenishment_cart_for_branch(db, actor_user, branch_id, notify=False)
    db.commit()

    reversal_ids = [reversal.id for reversal in reversals]
    refreshed_reversals = list(
        db.scalars(
            select(InventoryConsumptionReversal)
            .where(InventoryConsumptionReversal.id.in_(reversal_ids))
            .options(
                joinedload(InventoryConsumptionReversal.consumed_unit)
                .joinedload(InventoryConsumedUnit.item),
                joinedload(InventoryConsumptionReversal.from_branch),
                joinedload(InventoryConsumptionReversal.restored_branch),
                joinedload(InventoryConsumptionReversal.reversed_by),
            )
            .order_by(InventoryConsumptionReversal.reversed_at.asc()),
        ).all(),
    )
    return ReverseConsumedUnitsResponse(
        message=(
            f"Reversed {len(refreshed_reversals)} consumed unit"
            f"{'' if len(refreshed_reversals) == 1 else 's'} and restored stock to "
            f"{restore_branch.name}."
        ),
        reversed_count=len(refreshed_reversals),
        restored_branch_id=restore_branch.id,
        restored_branch_name=restore_branch.name,
        affected_items=sorted(affected_items.values()),
        reversed_units=[
            _consumption_reversal_read(reversal)
            for reversal in refreshed_reversals
        ],
    )


def cancel_stock_scan_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> StartScanSessionResponse:
    session = _get_scan_session_or_404(db, session_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, session.branch_id)
    if session.status != StockScanSessionStatus.IN_PROGRESS.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only in-progress scan sessions can be cancelled.",
        )
    now = _utc_now()
    session.status = StockScanSessionStatus.CANCELLED.value
    session.cancelled_by_id = actor_user.id
    session.cancelled_at = now
    db.commit()
    db.refresh(session)
    return _start_scan_session_response(db, session)


def get_branch_stock_levels(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchStockLevelsResponse:
    branch = _get_branch_or_404(db, branch_id)
    _ensure_can_view_stock_levels(db, actor_user, branch_id)
    repaired_received_units = (
        False
        if is_quantity_stock_mode(db)
        else _repair_received_branch_units_from_receiving_records(db, branch_id)
    )
    item_query = select(InventoryItem).where(
        InventoryItem.is_active.is_(True),
        _branch_visible_inventory_item_filter(),
    )
    items = list(
        db.scalars(
            item_query.order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    item_ids = [item.id for item in items]
    limit_map = _branch_limits_for_items(db, item_ids, branch_id)
    levels = []
    repaired_levels = False
    now = _utc_now()
    for item in items:
        limit = limit_map.get(item.id)
        level, repaired_from_units = recalculate_branch_stock_level_from_available_units(
            db,
            branch_id,
            item.id,
            updated_at=now,
            actor_user=None,
            create_if_missing=False,
        )
        repaired_levels = repaired_from_units or repaired_levels
        levels.append(_branch_stock_level_read(item, level, limit))
    if repaired_levels or repaired_received_units:
        db.commit()
    return BranchStockLevelsResponse(
        branch_id=branch.id,
        branch_name=branch.name,
        levels=levels,
        summary=_stock_summary(levels),
    )


def _repair_received_branch_units_from_receiving_records(
    db: Session,
    branch_id: UUID,
) -> bool:
    received_rows = list(
        db.scalars(
            select(InventoryReceivedUnit)
            .join(InventoryOrder, InventoryOrder.id == InventoryReceivedUnit.order_id)
            .where(
                InventoryReceivedUnit.branch_id == branch_id,
                InventoryOrder.status.in_(
                    [
                        InventoryOrderStatus.RECEIVED.value,
                        InventoryOrderStatus.RECEIVED_WITH_DISCREPANCY.value,
                    ],
                ),
            )
            .options(joinedload(InventoryReceivedUnit.inventory_unit)),
        ).all(),
    )
    changed = False
    for received_row in received_rows:
        unit_row = received_row.inventory_unit
        if unit_row is None:
            continue
        if unit_row.status not in {
            InventoryUnitStatus.AVAILABLE.value,
            InventoryUnitStatus.DELIVERED.value,
        }:
            continue
        if (
            unit_row.branch_id == branch_id
            and unit_row.current_location == InventoryUnitLocation.BRANCH.value
            and unit_row.status == InventoryUnitStatus.AVAILABLE.value
        ):
            continue
        unit_row.status = InventoryUnitStatus.AVAILABLE.value
        unit_row.current_location = InventoryUnitLocation.BRANCH.value
        unit_row.branch_id = branch_id
        changed = True
    if changed:
        db.flush()
    return changed


def get_branch_item_unit_traceability(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    item_id: UUID,
) -> BranchItemUnitTraceResponse:
    branch = _get_branch_or_404(db, branch_id)
    item = _get_item_or_404(db, item_id)
    _ensure_can_view_stock_levels(db, actor_user, branch_id)

    units = list(
        db.scalars(
            select(InventoryUnitModel)
            .where(
                InventoryUnitModel.branch_id == branch_id,
                InventoryUnitModel.item_id == item_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
            )
            .options(
                joinedload(InventoryUnitModel.batch),
                joinedload(InventoryUnitModel.item),
            )
            .order_by(InventoryUnitModel.unit_barcode.asc()),
        ).all(),
    )
    unit_ids = [unit.id for unit in units]

    received_by_unit: dict[UUID, InventoryReceivedUnit] = {}
    packed_by_unit: dict[UUID, InventoryPackedUnit] = {}
    last_scan_by_unit: dict[UUID, StockScanUnit] = {}

    if unit_ids:
        received_rows = list(
            db.scalars(
                select(InventoryReceivedUnit)
                .where(InventoryReceivedUnit.inventory_unit_id.in_(unit_ids))
                .options(
                    joinedload(InventoryReceivedUnit.received_by),
                    joinedload(InventoryReceivedUnit.order),
                    joinedload(InventoryReceivedUnit.dispatch),
                    joinedload(InventoryReceivedUnit.receiving_session)
                    .joinedload(InventoryReceivingSession.dispatch),
                )
                .order_by(InventoryReceivedUnit.received_at.desc()),
            ).all(),
        )
        for received_row in received_rows:
            received_by_unit.setdefault(received_row.inventory_unit_id, received_row)

        packed_rows = list(
            db.scalars(
                select(InventoryPackedUnit)
                .where(InventoryPackedUnit.inventory_unit_id.in_(unit_ids))
                .options(
                    joinedload(InventoryPackedUnit.order),
                    joinedload(InventoryPackedUnit.packing_session)
                    .joinedload(InventoryPackingSession.completed_by),
                    joinedload(InventoryPackedUnit.packing_session)
                    .joinedload(InventoryPackingSession.started_by),
                )
                .order_by(InventoryPackedUnit.scanned_at.desc()),
            ).all(),
        )
        for packed_row in packed_rows:
            packed_by_unit.setdefault(packed_row.inventory_unit_id, packed_row)

        scan_rows = list(
            db.scalars(
                select(StockScanUnit)
                .where(StockScanUnit.inventory_unit_id.in_(unit_ids))
                .options(joinedload(StockScanUnit.scan_session))
                .order_by(StockScanUnit.scanned_at.desc()),
            ).all(),
        )
        for scan_row in scan_rows:
            last_scan_by_unit.setdefault(scan_row.inventory_unit_id, scan_row)

    stock_level = db.scalar(
        select(BranchStockLevel).where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item_id,
        ),
    )

    today = local_today()
    trace_rows: list[BranchItemUnitTraceRead] = []
    expiring_soon_count = 0
    oldest_received_at: datetime | None = None

    for unit_row in units:
        received_row = received_by_unit.get(unit_row.id)
        packed_row = packed_by_unit.get(unit_row.id)
        last_scan = last_scan_by_unit.get(unit_row.id)
        receiving_session = received_row.receiving_session if received_row else None
        dispatch = (
            received_row.dispatch
            if received_row and received_row.dispatch
            else receiving_session.dispatch
            if receiving_session and receiving_session.dispatch
            else None
        )
        packing_session = packed_row.packing_session if packed_row else None
        order = (
            received_row.order
            if received_row and received_row.order
            else packed_row.order
            if packed_row and packed_row.order
            else None
        )
        expiry_date = unit_row.expiry_date or (unit_row.batch.expiry_date if unit_row.batch else None)
        days_to_expiry = (expiry_date - today).days if expiry_date else None
        if days_to_expiry is not None and 0 <= days_to_expiry <= 30:
            expiring_soon_count += 1
        received_at_branch = received_row.received_at if received_row else None
        if received_at_branch and (
            oldest_received_at is None or received_at_branch < oldest_received_at
        ):
            oldest_received_at = received_at_branch

        packed_by = None
        if packing_session:
            packed_by = packing_session.completed_by or packing_session.started_by

        trace_rows.append(
            BranchItemUnitTraceRead(
                inventory_unit_id=unit_row.id,
                unit_barcode=unit_row.unit_barcode,
                item_id=item.id,
                item_name=item.item_name,
                pack_size=item.pack_size,
                unit=InventoryUnit(item.unit),
                status=InventoryUnitStatus(unit_row.status),
                current_location=InventoryUnitLocation(unit_row.current_location),
                expiry_date=expiry_date,
                days_to_expiry=days_to_expiry,
                batch_id=unit_row.batch_id,
                batch_number=unit_row.batch.batch_number if unit_row.batch else None,
                warehouse_received_at=unit_row.received_at,
                received_at_branch=received_at_branch,
                received_by_name=received_row.received_by.full_name
                if received_row and received_row.received_by
                else None,
                receiving_session_id=received_row.receiving_session_id if received_row else None,
                order_id=order.id if order else None,
                po_number=order.order_number if order else None,
                package_code=(
                    dispatch.master_barcode
                    if dispatch
                    else receiving_session.master_barcode
                    if receiving_session
                    else packing_session.master_barcode
                    if packing_session
                    else order.master_barcode
                    if order
                    else None
                ),
                packed_at=(
                    packing_session.completed_at
                    if packing_session and packing_session.completed_at
                    else packed_row.scanned_at
                    if packed_row
                    else None
                ),
                packed_by_name=packed_by.full_name if packed_by else None,
                dispatched_at=dispatch.dispatched_at if dispatch else None,
                delivery_person_name=dispatch.delivery_person_name if dispatch else None,
                last_seen_scan_at=last_scan.scanned_at if last_scan else None,
                last_seen_scan_type=StockScanType(last_scan.scan_type) if last_scan else None,
            ),
        )

    return BranchItemUnitTraceResponse(
        branch_id=branch.id,
        item_id=item.id,
        item_name=item.item_name,
        pack_size=item.pack_size,
        unit=InventoryUnit(item.unit),
        current_quantity=Decimal(len(units)) * item.pack_size,
        available_units_count=len(units),
        expiring_soon_count=expiring_soon_count,
        oldest_received_at=oldest_received_at,
        last_updated=stock_level.updated_at if stock_level else None,
        units=trace_rows,
    )


def debug_branch_item_unit_state(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    item_id: UUID,
    order_id: UUID | None = None,
) -> dict:
    if actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin and Super Admin can view inventory diagnostics.",
        )
    branch = _get_branch_or_404(db, branch_id)
    item = _get_item_or_404(db, item_id)
    order = db.get(InventoryOrder, order_id) if order_id else None

    stock_level = db.scalar(
        select(BranchStockLevel)
        .where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item_id,
        )
        .options(joinedload(BranchStockLevel.last_scanned_by)),
    )

    unit_counts = []
    count_rows = db.execute(
        select(
            InventoryUnitModel.status,
            InventoryUnitModel.current_location,
            InventoryUnitModel.branch_id,
            Branch.name,
            func.count(InventoryUnitModel.id),
        )
        .outerjoin(Branch, Branch.id == InventoryUnitModel.branch_id)
        .where(InventoryUnitModel.item_id == item_id)
        .group_by(
            InventoryUnitModel.status,
            InventoryUnitModel.current_location,
            InventoryUnitModel.branch_id,
            Branch.name,
        )
        .order_by(InventoryUnitModel.status.asc(), InventoryUnitModel.current_location.asc()),
    ).all()
    for status_value, location, unit_branch_id, unit_branch_name, count in count_rows:
        unit_counts.append(
            {
                "status": status_value,
                "current_location": location,
                "branch_id": str(unit_branch_id) if unit_branch_id else None,
                "branch_name": unit_branch_name,
                "count": count,
            },
        )

    order_filter = [InventoryPackedUnit.item_id == item_id]
    if order_id:
        order_filter.append(InventoryPackedUnit.order_id == order_id)
    packed_rows = list(
        db.scalars(
            select(InventoryPackedUnit)
            .where(*order_filter)
            .options(
                joinedload(InventoryPackedUnit.inventory_unit).joinedload(InventoryUnitModel.branch),
                joinedload(InventoryPackedUnit.order),
                joinedload(InventoryPackedUnit.scanned_by),
            )
            .order_by(InventoryPackedUnit.unit_barcode.asc()),
        ).all(),
    )

    received_filter = [InventoryReceivedUnit.item_id == item_id]
    if order_id:
        received_filter.append(InventoryReceivedUnit.order_id == order_id)
    received_rows = list(
        db.scalars(
            select(InventoryReceivedUnit)
            .where(*received_filter)
            .options(
                joinedload(InventoryReceivedUnit.inventory_unit).joinedload(InventoryUnitModel.branch),
                joinedload(InventoryReceivedUnit.branch),
                joinedload(InventoryReceivedUnit.order),
                joinedload(InventoryReceivedUnit.received_by),
            )
            .order_by(InventoryReceivedUnit.unit_barcode.asc()),
        ).all(),
    )

    diagnostic_unit_ids = {
        row.inventory_unit_id for row in packed_rows
    } | {
        row.inventory_unit_id for row in received_rows
    }
    if not diagnostic_unit_ids:
        diagnostic_unit_ids = set(
            db.scalars(
                select(InventoryUnitModel.id).where(
                    InventoryUnitModel.branch_id == branch_id,
                    InventoryUnitModel.item_id == item_id,
                ),
            ).all(),
        )

    consumed_rows = []
    receiving_missing_rows = []
    scan_variance_missing_rows = []
    if diagnostic_unit_ids:
        consumed_rows = list(
            db.scalars(
                select(InventoryConsumedUnit)
                .where(InventoryConsumedUnit.inventory_unit_id.in_(diagnostic_unit_ids))
                .options(
                    joinedload(InventoryConsumedUnit.branch),
                    joinedload(InventoryConsumedUnit.consumed_by),
                    joinedload(InventoryConsumedUnit.scan_session),
                )
                .order_by(InventoryConsumedUnit.consumed_at.desc()),
            ).all(),
        )
        receiving_missing_rows = list(
            db.scalars(
                select(InventoryReceivingMissingUnit)
                .where(InventoryReceivingMissingUnit.inventory_unit_id.in_(diagnostic_unit_ids))
                .options(joinedload(InventoryReceivingMissingUnit.branch))
                .order_by(InventoryReceivingMissingUnit.marked_missing_at.desc()),
            ).all(),
        )
        scan_variance_missing_rows = list(
            db.scalars(
                select(InventoryScanVarianceMissingUnit)
                .where(InventoryScanVarianceMissingUnit.inventory_unit_id.in_(diagnostic_unit_ids))
                .options(
                    joinedload(InventoryScanVarianceMissingUnit.branch),
                    joinedload(InventoryScanVarianceMissingUnit.variance)
                    .joinedload(InventoryScanVariance.scan_session),
                )
                .order_by(InventoryScanVarianceMissingUnit.created_at.desc()),
            ).all(),
        )

    def _unit_state(unit_row: InventoryUnitModel | None) -> dict | None:
        if unit_row is None:
            return None
        return {
            "inventory_unit_id": str(unit_row.id),
            "unit_barcode": unit_row.unit_barcode,
            "status": unit_row.status,
            "current_location": unit_row.current_location,
            "branch_id": str(unit_row.branch_id) if unit_row.branch_id else None,
            "branch_name": unit_row.branch.name if unit_row.branch else None,
            "consumed_at": unit_row.consumed_at,
            "consumed_by_id": str(unit_row.consumed_by_id) if unit_row.consumed_by_id else None,
        }

    return {
        "branch": {
            "id": str(branch.id),
            "name": branch.name,
            "code": branch.code,
        },
        "item": {
            "id": str(item.id),
            "name": item.item_name,
            "pack_size": item.pack_size,
            "unit": item.unit,
        },
        "order": {
            "id": str(order.id),
            "order_number": order.order_number,
            "status": order.status,
            "branch_id": str(order.branch_id),
        }
        if order
        else None,
        "branch_stock_level": {
            "current_quantity": stock_level.current_quantity,
            "status": stock_level.status,
            "last_scan_type": stock_level.last_scan_type,
            "last_scanned_at": stock_level.last_scanned_at,
            "last_scanned_by_name": (
                stock_level.last_scanned_by.full_name
                if stock_level and stock_level.last_scanned_by
                else None
            ),
            "last_scan_session_id": (
                str(stock_level.last_scan_session_id)
                if stock_level and stock_level.last_scan_session_id
                else None
            ),
            "updated_at": stock_level.updated_at,
        }
        if stock_level
        else None,
        "inventory_unit_counts_by_status_location_branch": unit_counts,
        "packed_units": [
            {
                "unit_barcode": row.unit_barcode,
                "packed_order_id": str(row.order_id),
                "packed_order_number": row.order.order_number if row.order else None,
                "packed_branch_id": str(row.branch_id),
                "scanned_at": row.scanned_at,
                "scanned_by_name": row.scanned_by.full_name if row.scanned_by else None,
                "unit_state": _unit_state(row.inventory_unit),
            }
            for row in packed_rows
        ],
        "received_units": [
            {
                "unit_barcode": row.unit_barcode,
                "received_order_id": str(row.order_id),
                "received_order_number": row.order.order_number if row.order else None,
                "received_branch_id": str(row.branch_id),
                "received_branch_name": row.branch.name if row.branch else None,
                "received_at": row.received_at,
                "received_by_name": row.received_by.full_name if row.received_by else None,
                "unit_state": _unit_state(row.inventory_unit),
            }
            for row in received_rows
        ],
        "consumed_records": [
            {
                "unit_barcode": row.unit_barcode,
                "branch_id": str(row.branch_id),
                "branch_name": row.branch.name if row.branch else None,
                "scan_session_id": str(row.scan_session_id) if row.scan_session_id else None,
                "scan_type": row.scan_type,
                "scan_session_branch_id": (
                    str(row.scan_session.branch_id)
                    if row.scan_session
                    else None
                ),
                "consumed_by_name": row.consumed_by.full_name if row.consumed_by else None,
                "consumed_at": row.consumed_at,
                "reason": row.reason,
            }
            for row in consumed_rows
        ],
        "receiving_missing_units": [
            {
                "unit_barcode": row.unit_barcode,
                "branch_id": str(row.branch_id),
                "branch_name": row.branch.name if row.branch else None,
                "order_id": str(row.order_id),
                "marked_missing_at": row.marked_missing_at,
            }
            for row in receiving_missing_rows
        ],
        "scan_variance_missing_units": [
            {
                "unit_barcode": row.unit_barcode,
                "branch_id": str(row.branch_id),
                "branch_name": row.branch.name if row.branch else None,
                "variance_id": str(row.variance_id),
                "variance_status": row.variance.status if row.variance else None,
                "scan_type": row.variance.scan_type if row.variance else None,
                "scan_session_id": (
                    str(row.variance.scan_session_id)
                    if row.variance
                    else None
                ),
                "scan_session_branch_id": (
                    str(row.variance.scan_session.branch_id)
                    if row.variance and row.variance.scan_session
                    else None
                ),
                "created_at": row.created_at,
            }
            for row in scan_variance_missing_rows
        ],
    }


def initialize_branch_inventory_empty(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchInventoryInitializeEmptyResponse:
    branch = _get_branch_or_404(db, branch_id)
    _ensure_can_initialize_empty_branch_inventory(db, actor_user, branch_id)
    if not _branch_inventory_initialization_state(db, branch_id)["can_initial_load"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Branch inventory is already initialized.",
        )

    configured_limits = list(
        db.scalars(
            select(BranchStockLimit)
            .join(InventoryItem, InventoryItem.id == BranchStockLimit.item_id)
            .where(
                BranchStockLimit.branch_id == branch_id,
                BranchStockLimit.is_active.is_(True),
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            )
            .options(joinedload(BranchStockLimit.item))
            .order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    now = _utc_now()
    for stock_limit in configured_limits:
        status_value = calculate_branch_stock_status(
            Decimal("0"),
            stock_limit.min_stock,
            stock_limit.reorder_point,
            stock_limit.max_stock,
        )
        level = db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == branch_id,
                BranchStockLevel.item_id == stock_limit.item_id,
            ),
        )
        if level is None:
            db.add(
                BranchStockLevel(
                    branch_id=branch_id,
                    item_id=stock_limit.item_id,
                    current_quantity=Decimal("0"),
                    status=status_value.value,
                    updated_at=now,
                ),
            )
        else:
            level.current_quantity = Decimal("0")
            level.status = status_value.value
            level.updated_at = now
    db.flush()

    cart = _generate_replenishment_cart_for_branch(db, actor_user, branch_id, notify=True)
    waiting_covered_items = _waiting_covered_items_for_branch(db, branch_id)
    db.commit()

    if not configured_limits:
        return BranchInventoryInitializeEmptyResponse(
            message="No inventory items are configured for this branch.",
            cart=None,
            waiting_covered_items=waiting_covered_items,
        )
    if cart is None:
        return BranchInventoryInitializeEmptyResponse(
            message=(
                "Branch inventory initialized as empty. No replenishment cart was created because configured items are already covered by waiting-for-arrival orders."
                if waiting_covered_items
                else "Branch inventory initialized as empty. No replenishment cart was needed."
            ),
            cart=None,
            waiting_covered_items=waiting_covered_items,
        )

    db.refresh(cart)
    return BranchInventoryInitializeEmptyResponse(
        message="Branch inventory initialized as empty.",
        cart=_replenishment_cart_read(cart),
        waiting_covered_items=waiting_covered_items,
    )


def get_pending_branch_item_onboarding(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchInventoryItemOnboardingListResponse:
    _get_branch_or_404(db, branch_id)
    _ensure_user_assigned_to_branch(db, actor_user, branch_id)
    rows = list(
        db.scalars(
            select(BranchInventoryItemOnboarding)
            .where(
                BranchInventoryItemOnboarding.branch_id == branch_id,
                BranchInventoryItemOnboarding.status == BranchInventoryItemOnboardingStatus.PENDING.value,
            )
            .options(
                joinedload(BranchInventoryItemOnboarding.item),
                joinedload(BranchInventoryItemOnboarding.stock_limit),
            )
            .order_by(BranchInventoryItemOnboarding.created_at.asc()),
        ).all(),
    )
    return BranchInventoryItemOnboardingListResponse(
        items=[_item_onboarding_read(row) for row in rows],
    )


def add_onboarding_item_to_cart(
    db: Session,
    actor_user: User,
    onboarding_id: UUID,
) -> AddOnboardingItemToCartResponse:
    onboarding = _get_onboarding_or_404(db, onboarding_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, onboarding.branch_id)
    if onboarding.status != BranchInventoryItemOnboardingStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This onboarding item is already resolved.",
        )
    item = onboarding.item or _get_item_or_404(db, onboarding.item_id)
    limit = onboarding.stock_limit or _branch_limit_for_item(db, item.id, onboarding.branch_id)
    if limit is None or not limit.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This inventory item is not configured for this branch.",
        )
    now = _utc_now()
    level, _ = recalculate_branch_stock_level_from_available_units(
        db,
        onboarding.branch_id,
        item.id,
        updated_at=now,
        actor_user=None,
        create_if_missing=True,
    )
    waiting_quantities = get_waiting_for_arrival_quantities_for_branch(db, onboarding.branch_id)
    need = calculate_replenishment_need(level, limit, item, waiting_quantities.get(item.id))
    waiting_covered_items = _waiting_covered_items_for_branch(db, onboarding.branch_id)
    if need is None:
        _resolve_item_onboarding(
            db,
            onboarding.id,
            actor_user,
            BranchInventoryItemOnboardingStatus.ADDED_TO_CART,
            "Current stock or waiting orders already cover this onboarding item.",
        )
        db.commit()
        return AddOnboardingItemToCartResponse(
            cart=None,
            waiting_covered_items=waiting_covered_items,
            message=f"{item.item_name} is already covered by current stock or waiting orders.",
        )

    cart = _latest_editable_replenishment_cart(db, onboarding.branch_id)
    if cart is None:
        cart = BranchReplenishmentCart(
            branch_id=onboarding.branch_id,
            status=ReplenishmentCartStatus.DRAFT.value,
            generated_from_scan_session_id=None,
            generated_at=now,
        )
        db.add(cart)
        db.flush()
    else:
        cart.generated_at = now
        cart.reviewed_by_id = None
        cart.reviewed_at = None

    cart_item = db.scalar(
        select(BranchReplenishmentCartItem).where(
            BranchReplenishmentCartItem.cart_id == cart.id,
            BranchReplenishmentCartItem.item_id == item.id,
        ),
    )
    if cart_item is None:
        cart_item = BranchReplenishmentCartItem(
            cart_id=cart.id,
            branch_id=onboarding.branch_id,
            item_id=item.id,
            trigger_type=need["trigger_type"].value,
            stock_status=need["stock_status"],
            current_quantity=need["current_quantity"],
            waiting_for_arrival_units=need["waiting_for_arrival_units"],
            waiting_for_arrival_quantity=need["waiting_for_arrival_quantity"],
            effective_quantity=need["effective_quantity"],
            waiting_order_refs=need["waiting_order_refs"],
            min_stock=need["min_stock"],
            reorder_point=need["reorder_point"],
            max_stock=need["max_stock"],
            pack_size=need["pack_size"],
            unit=need["unit"],
            suggested_units=need["suggested_units"],
            manager_units=need["manager_units"],
            covered_quantity=need["covered_quantity"],
        )
        db.add(cart_item)
    else:
        cart_item.trigger_type = need["trigger_type"].value
        cart_item.stock_status = need["stock_status"]
        cart_item.current_quantity = need["current_quantity"]
        cart_item.waiting_for_arrival_units = need["waiting_for_arrival_units"]
        cart_item.waiting_for_arrival_quantity = need["waiting_for_arrival_quantity"]
        cart_item.effective_quantity = need["effective_quantity"]
        cart_item.waiting_order_refs = need["waiting_order_refs"]
        cart_item.min_stock = need["min_stock"]
        cart_item.reorder_point = need["reorder_point"]
        cart_item.max_stock = need["max_stock"]
        cart_item.pack_size = need["pack_size"]
        cart_item.unit = need["unit"]
        cart_item.suggested_units = need["suggested_units"]
        cart_item.manager_units = need["manager_units"]
        cart_item.covered_quantity = need["covered_quantity"]
        cart_item.is_removed = False
        cart_item.removed_by_id = None
        cart_item.removed_at = None

    _resolve_item_onboarding(
        db,
        onboarding.id,
        actor_user,
        BranchInventoryItemOnboardingStatus.ADDED_TO_CART,
        "Added to replenishment cart from branch item onboarding.",
    )
    db.commit()
    cart = _get_replenishment_cart_or_404(db, cart.id)
    return AddOnboardingItemToCartResponse(
        cart=_replenishment_cart_read(cart),
        waiting_covered_items=waiting_covered_items,
        message=f"{item.item_name} added to Replenishment Cart.",
    )


def mark_onboarding_stock_loaded(
    db: Session,
    actor_user: User,
    onboarding_id: UUID,
) -> BranchInventoryItemOnboardingRead:
    onboarding = _get_onboarding_or_404(db, onboarding_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, onboarding.branch_id)
    _resolve_item_onboarding(
        db,
        onboarding.id,
        actor_user,
        BranchInventoryItemOnboardingStatus.STOCK_LOADED,
        "Existing stock loaded.",
    )
    db.commit()
    onboarding = _get_onboarding_or_404(db, onboarding_id)
    return _item_onboarding_read(onboarding)


def generate_replenishment_cart_for_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> GenerateCartResponse:
    _get_branch_or_404(db, branch_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
    has_stock_levels = db.scalar(
        select(BranchStockLevel.id).where(BranchStockLevel.branch_id == branch_id).limit(1),
    )
    # The manager asked for fresh suggestions: removed items come back if still needed.
    cart = _generate_replenishment_cart_for_branch(db, actor_user, branch_id, keep_removed=False)
    waiting_covered_items = _waiting_covered_items_for_branch(db, branch_id)
    pending_variance_exists = _has_pending_scan_variance(db, branch_id)
    db.commit()
    if cart is None:
        return GenerateCartResponse(
            cart=None,
            generated_count=0,
            required_count=0,
            suggested_count=0,
            message=(
                "No live stock levels found. Complete a stock scan first."
                if has_stock_levels is None
                else (
                    "No active replenishment needed. Pending scan differences must be confirmed before stock is reduced."
                    if pending_variance_exists
                    else (
                    "No new replenishment needed. Some low-stock items are already covered by waiting-for-arrival orders."
                    if waiting_covered_items
                    else "No replenishment needed."
                    )
                )
            ),
            waiting_covered_items=waiting_covered_items,
        )
    db.refresh(cart)
    cart_read = _replenishment_cart_read(cart)
    return GenerateCartResponse(
        cart=cart_read,
        generated_count=cart_read.active_items_count,
        required_count=cart_read.required_count,
        suggested_count=cart_read.suggested_count,
        message=(
            "Replenishment cart ready for review."
            if cart_read.active_items_count
            else "No replenishment needed."
        ),
        waiting_covered_items=waiting_covered_items,
    )


def get_current_replenishment_cart(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> BranchReplenishmentCartResponse:
    _get_branch_or_404(db, branch_id)
    _ensure_can_view_replenishment_cart(db, actor_user, branch_id)
    cart = _generate_replenishment_cart_for_branch(db, actor_user, branch_id)
    waiting_covered_items = _waiting_covered_items_for_branch(db, branch_id)
    pending_variance_exists = _has_pending_scan_variance(db, branch_id)
    db.commit()
    if cart is None:
        return BranchReplenishmentCartResponse(
            cart=None,
            message=(
                "No active replenishment needed. Pending scan differences must be confirmed before stock is reduced."
                if pending_variance_exists
                else "No active replenishment cart available."
            ),
            waiting_covered_items=waiting_covered_items,
        )
    db.refresh(cart)
    return BranchReplenishmentCartResponse(
        cart=_replenishment_cart_read(cart),
        message="Replenishment cart ready for review.",
        waiting_covered_items=waiting_covered_items,
    )


def update_replenishment_cart_item(
    db: Session,
    actor_user: User,
    cart_item_id: UUID,
    payload: UpdateCartItemRequest,
) -> BranchReplenishmentCartRead:
    cart_item = _get_replenishment_cart_item_or_404(db, cart_item_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, cart_item.branch_id)
    _ensure_cart_is_editable(cart_item.cart)
    _apply_cart_item_update(db, cart_item, actor_user, payload)
    db.commit()
    db.refresh(cart_item.cart)
    return _replenishment_cart_read(cart_item.cart)


def bulk_update_replenishment_cart(
    db: Session,
    actor_user: User,
    cart_id: UUID,
    payload: BulkUpdateCartRequest,
) -> BranchReplenishmentCartRead:
    cart = _get_replenishment_cart_or_404(db, cart_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, cart.branch_id)
    _ensure_cart_is_editable(cart)
    cart_items = {item.id: item for item in cart.items}
    for row in payload.items:
        cart_item = cart_items.get(row.cart_item_id)
        if cart_item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Replenishment cart item not found",
            )
        _apply_cart_item_update(
            db,
            cart_item,
            actor_user,
            UpdateCartItemRequest(
                manager_units=row.manager_units,
                item_note=row.item_note,
                is_removed=row.is_removed,
            ),
        )
    db.commit()
    db.refresh(cart)
    return _replenishment_cart_read(cart)


def clear_replenishment_cart(
    db: Session,
    actor_user: User,
    cart_id: UUID,
) -> BranchReplenishmentCartRead:
    cart = _get_replenishment_cart_or_404(db, cart_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, cart.branch_id)
    _ensure_cart_is_editable(cart)
    now = _utc_now()
    cart.status = ReplenishmentCartStatus.CLEARED.value
    cart.cleared_by_id = actor_user.id
    cart.cleared_at = now
    db.commit()
    db.refresh(cart)
    return _replenishment_cart_read(cart)


def mark_replenishment_cart_reviewed(
    db: Session,
    actor_user: User,
    cart_id: UUID,
) -> BranchReplenishmentCartRead:
    cart = _get_replenishment_cart_or_404(db, cart_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, cart.branch_id)
    _ensure_cart_is_editable(cart)
    now = _utc_now()
    cart.status = ReplenishmentCartStatus.REVIEWED.value
    cart.reviewed_by_id = actor_user.id
    cart.reviewed_at = now
    db.commit()
    db.refresh(cart)
    return _replenishment_cart_read(cart)


def submit_replenishment_cart_to_head_office(
    db: Session,
    actor_user: User,
    cart_id: UUID,
    payload: SubmitReplenishmentCartRequest,
) -> SubmitReplenishmentCartResponse:
    cart = _get_replenishment_cart_or_404(db, cart_id)
    _ensure_branch_manager_assigned_to_branch(db, actor_user, cart.branch_id)
    if cart.status not in {
        ReplenishmentCartStatus.DRAFT.value,
        ReplenishmentCartStatus.REVIEWED.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only draft or reviewed replenishment carts can be submitted.",
        )

    active_items = [
        item
        for item in cart.items
        if not item.is_removed and (item.manager_units or 0) > 0
    ]
    if not active_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cart has no items to submit.",
        )

    now = _utc_now()
    notes = payload.notes.strip() if payload.notes and payload.notes.strip() else None
    if not is_warehouse_enabled(db):
        return _submit_replenishment_cart_to_direct_vendors(
            db,
            actor_user,
            cart,
            active_items,
            notes,
            now,
        )

    order = InventoryOrder(
        order_number=generate_inventory_order_number(db, now.year),
        branch_id=cart.branch_id,
        source_cart_id=cart.id,
        status=InventoryOrderStatus.SUBMITTED.value,
        submitted_by_id=actor_user.id,
        submitted_at=now,
        notes=notes,
    )
    db.add(order)
    db.flush()

    total_po_value = Decimal("0")
    order_currency = "EUR"
    for cart_item in active_items:
        item = cart_item.item
        requested_units = cart_item.manager_units or 0
        unit_price = item.price_per_unit if item and item.price_per_unit is not None else Decimal("0")
        currency = item.currency if item and item.currency else "EUR"
        line_total = Decimal(requested_units) * unit_price
        total_po_value += line_total
        order_currency = currency
        db.add(
            InventoryOrderItem(
                order_id=order.id,
                branch_id=cart.branch_id,
                item_id=cart_item.item_id,
                source_cart_item_id=cart_item.id,
                item_name_snapshot=item.item_name if item else "Unknown item",
                pack_description_snapshot=item.pack_description if item else None,
                pack_size=cart_item.pack_size,
                unit=cart_item.unit,
                requested_units=requested_units,
                requested_quantity=Decimal(requested_units) * cart_item.pack_size,
                unit_price=unit_price,
                line_total=line_total,
                currency=currency,
                current_branch_quantity=cart_item.current_quantity,
                reorder_point=cart_item.reorder_point,
                max_stock=cart_item.max_stock,
                trigger_type=cart_item.trigger_type,
                item_note=cart_item.item_note,
                status=InventoryOrderStatus.SUBMITTED.value,
            ),
        )
    order.total_po_value = total_po_value
    order.currency = order_currency

    cart.status = ReplenishmentCartStatus.SUBMITTED.value
    if cart.reviewed_by_id is None:
        cart.reviewed_by_id = actor_user.id
    if cart.reviewed_at is None:
        cart.reviewed_at = now
    db.flush()

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create a unique inventory order number. Please try again.",
        ) from exc

    order = _get_inventory_order_or_404(db, order.id)
    cart = _get_replenishment_cart_or_404(db, cart.id)
    _notify_inventory_order_submitted(db, order, actor_user)
    db.commit()
    return SubmitReplenishmentCartResponse(
        order=_inventory_order_read(order, include_items=True),
        cart=_replenishment_cart_read(cart),
        message=f"Inventory order {order.order_number} submitted to Head Office.",
    )


def _submit_replenishment_cart_to_direct_vendors(
    db: Session,
    actor_user: User,
    cart: BranchReplenishmentCart,
    active_items: list[BranchReplenishmentCartItem],
    notes: str | None,
    now: datetime,
) -> SubmitReplenishmentCartResponse:
    item_ids = [item.item_id for item in active_items]
    price_rows = list(
        db.scalars(
            select(InventoryVendorProductPrice)
            .where(
                InventoryVendorProductPrice.item_id.in_(item_ids),
                InventoryVendorProductPrice.is_active.is_(True),
            )
            .options(joinedload(InventoryVendorProductPrice.vendor))
            .order_by(
                InventoryVendorProductPrice.item_id,
                InventoryVendorProductPrice.unit_price,
                InventoryVendorProductPrice.id,
            )
        ).all()
    )
    lowest_by_item: dict[UUID, InventoryVendorProductPrice] = {}
    for price in price_rows:
        if price.vendor and price.vendor.is_active:
            lowest_by_item.setdefault(price.item_id, price)

    missing_items = [
        item.item.item_name if item.item else "Unknown item"
        for item in active_items
        if item.item_id not in lowest_by_item
    ]
    if missing_items:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Direct ordering requires an active vendor price for: "
                + ", ".join(sorted(missing_items))
            ),
        )

    grouped: dict[
        tuple[UUID, str],
        list[tuple[BranchReplenishmentCartItem, InventoryVendorProductPrice]],
    ] = {}
    for cart_item in active_items:
        selected = cart_item.selected_vendor_price
        price = (
            selected
            if (
                selected
                and selected.item_id == cart_item.item_id
                and selected.warehouse_product_id is not None
                and selected.is_active
                and selected.vendor
                and selected.vendor.is_active
            )
            else lowest_by_item[cart_item.item_id]
        )
        grouped.setdefault((price.vendor_id, price.currency), []).append((cart_item, price))

    created_ids: list[UUID] = []
    branch = cart.branch or _get_branch_or_404(db, cart.branch_id)
    branch_code = re.sub(r"[^A-Z0-9]+", "", (branch.code or "BRN").upper())[:8]
    for (vendor_id, currency), rows in grouped.items():
        price = rows[0][1]
        vendor = price.vendor
        po = WarehouseVendorPurchaseOrder(
            po_number=(
                f"BPO-{branch_code}-{now:%Y%m%d%H%M%S}-{str(uuid4())[:6].upper()}"
            ),
            vendor_id=vendor_id,
            created_by_id=actor_user.id,
            status=WarehouseVendorPOStatus.SENT.value,
            currency=currency,
            notes=notes,
            submitted_at=now,
            branch_id=cart.branch_id,
        )
        db.add(po)
        db.flush()
        total_value = Decimal("0")
        total_quantity = 0
        for cart_item, vendor_price in rows:
            quantity = cart_item.manager_units or cart_item.suggested_units
            line_total = (Decimal(quantity) * vendor_price.unit_price).quantize(Decimal("0.01"))
            total_value += line_total
            total_quantity += quantity
            item = cart_item.item
            db.add(
                WarehouseVendorPurchaseOrderItem(
                    purchase_order_id=po.id,
                    warehouse_product_id=vendor_price.warehouse_product_id,
                    vendor_price_id=vendor_price.id,
                    product_name_snapshot=item.item_name if item else "Unknown item",
                    display_name_snapshot=item.item_name if item else None,
                    pack_type_snapshot=item.pack_description if item else "",
                    quantity_per_pack_snapshot=cart_item.pack_size,
                    quantity_unit_snapshot=cart_item.unit,
                    quantity=quantity,
                    unit_price=vendor_price.unit_price,
                    currency=vendor_price.currency,
                    line_total=line_total,
                    received_quantity=0,
                    notes=cart_item.item_note,
                )
            )
        po.total_value = total_value
        po.total_quantity = total_quantity
        po.item_count = len(rows)
        created_ids.append(po.id)

    cart.status = ReplenishmentCartStatus.SUBMITTED.value
    cart.notes = notes
    cart.reviewed_by_id = cart.reviewed_by_id or actor_user.id
    cart.reviewed_at = cart.reviewed_at or now
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create direct vendor purchase orders. Please try again.",
        ) from exc

    # Email each order to its vendor with the PDF (the manager gets a copy). A mail problem never
    # undoes the orders: the manager sees which ones were not emailed and can resend or download.
    email_notes: list[str] = []
    emailed_count = 0
    for po_id in created_ids:
        emailed, note = email_vendor_purchase_order(db, actor_user, po_id)
        if emailed:
            emailed_count += 1
        elif note:
            po_number = _get_warehouse_vendor_purchase_order_or_404(db, po_id).po_number
            email_notes.append(f"{po_number}: {note}")

    purchase_orders = [
        _warehouse_vendor_po_read(
            _get_warehouse_vendor_purchase_order_or_404(db, po_id),
            include_items=True,
        )
        for po_id in created_ids
    ]
    refreshed_cart = _get_replenishment_cart_or_404(db, cart.id)
    message = f"Created {len(purchase_orders)} vendor order(s) using the lowest active prices."
    if emailed_count:
        message += f" {emailed_count} emailed to the vendor with the PDF."
    return SubmitReplenishmentCartResponse(
        order=None,
        direct_purchase_orders=purchase_orders,
        cart=_replenishment_cart_read(refreshed_cart),
        message=message,
        vendor_email_notes=email_notes,
    )


def list_inventory_orders(
    db: Session,
    actor_user: User,
    order_status: InventoryOrderStatus | None = None,
    branch_id: UUID | None = None,
    page: int = 1,
    limit: int = 20,
) -> InventoryOrderListResponse:
    page = max(1, page)
    limit = max(1, min(100, limit))
    query = select(InventoryOrder).options(
        joinedload(InventoryOrder.branch),
        joinedload(InventoryOrder.submitted_by),
        selectinload(InventoryOrder.items),
    )
    count_query = select(func.count()).select_from(InventoryOrder)
    filters = []

    if order_status is not None:
        filters.append(InventoryOrder.status == order_status.value)
    if branch_id is not None:
        _ensure_can_view_inventory_order_branch(db, actor_user, branch_id)
        filters.append(InventoryOrder.branch_id == branch_id)
    elif actor_user.role == UserRole.BRANCH_MANAGER:
        assigned_branch_ids = _assigned_branch_ids(db, actor_user)
        if not assigned_branch_ids:
            return InventoryOrderListResponse(
                items=[],
                total=0,
                page=page,
                limit=limit,
                total_pages=1,
            )
        filters.append(InventoryOrder.branch_id.in_(assigned_branch_ids))
    elif actor_user.role not in {
        UserRole.SUPER_ADMIN,
        UserRole.IBC_ADMIN,
        UserRole.OPERATIONS_MANAGER,
    }:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view inventory orders",
        )

    for query_filter in filters:
        query = query.where(query_filter)
        count_query = count_query.where(query_filter)

    total = db.scalar(count_query) or 0
    orders = list(
        db.scalars(
            query.order_by(InventoryOrder.submitted_at.desc())
            .offset((page - 1) * limit)
            .limit(limit),
        ).all(),
    )
    return InventoryOrderListResponse(
        items=[_inventory_order_read(order) for order in orders],
        total=total,
        page=page,
        limit=limit,
        total_pages=ceil(total / limit) if total else 1,
    )


def get_inventory_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> InventoryOrderRead:
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, order.branch_id)
    return _inventory_order_read(order, include_items=True)


def cancel_inventory_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
    reason: str,
) -> InventoryOrderRead:
    from app.schemas.inventory import CancelInventoryOrderRequest  # noqa: F401 (used for type hint clarity)
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, order.branch_id)
    cancellable = {
        InventoryOrderStatus.SUBMITTED.value,
        InventoryOrderStatus.PACKING.value,
    }
    if order.status not in cancellable:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Orders with status '{order.status}' cannot be cancelled. Only SUBMITTED or PACKING orders can be cancelled.",
        )
    order.status = InventoryOrderStatus.CANCELLED.value
    order.cancellation_reason = reason
    order.cancelled_at = _utc_now()
    order.cancelled_by_id = actor_user.id
    db.commit()
    db.refresh(order)
    return _inventory_order_read(order, include_items=True)


def start_inventory_packing_session(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> StartPackingResponse:
    _ensure_inventory_packing_actor(actor_user)
    _ensure_barcode_order_flow(db)
    order = _get_inventory_order_or_404(db, order_id)
    if order.status in {
        InventoryOrderStatus.PACKED.value,
        InventoryOrderStatus.PARTIALLY_PACKED.value,
        InventoryOrderStatus.CANCELLED.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cancelled orders cannot be packed."
                if order.status == InventoryOrderStatus.CANCELLED.value
                else "This order has already been packed."
            ),
        )
    existing = _active_packing_session_for_order(db, order.id)
    if existing is not None:
        return StartPackingResponse(
            session=_packing_session_read(existing, include_units=True),
            message="Packing session already in progress.",
        )

    now = _utc_now()
    session = InventoryPackingSession(
        order_id=order.id,
        branch_id=order.branch_id,
        status=PackingSessionStatus.IN_PROGRESS.value,
        started_by_id=actor_user.id,
        started_at=now,
        package_number=1,
    )
    db.add(session)
    order.status = InventoryOrderStatus.PACKING.value
    for item in order.items:
        if item.packing_status not in {
            InventoryOrderStatus.PACKED.value,
            InventoryOrderStatus.SHORTAGE.value,
        }:
            item.packing_status = InventoryOrderStatus.PACKING.value
            item.status = InventoryOrderStatus.PACKING.value
    db.commit()
    session = _get_packing_session_or_404(db, session.id)
    return StartPackingResponse(
        session=_packing_session_read(session, include_units=True),
        message="Packing session started.",
    )


def get_active_packing_session_for_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> InventoryPackingSessionRead | None:
    _ensure_inventory_packing_actor(actor_user)
    order = _get_inventory_order_or_404(db, order_id)
    session = _active_packing_session_for_order(db, order.id) or _latest_packing_session_for_order(db, order.id)
    return _packing_session_read(session, include_units=True) if session else None


def get_inventory_packing_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> InventoryPackingSessionRead:
    _ensure_inventory_packing_actor(actor_user)
    session = _get_packing_session_or_404(db, session_id)
    return _packing_session_read(session, include_units=True)


def record_inventory_packing_scan(
    db: Session,
    actor_user: User,
    session_id: UUID,
    barcode: str,
) -> RecordPackingScanResponse:
    _ensure_barcode_order_flow(db)
    _ensure_inventory_packing_actor(actor_user)
    session = _get_packing_session_or_404(db, session_id)
    if session.status != PackingSessionStatus.IN_PROGRESS.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Packing session is not in progress.",
        )
    normalized_barcode = barcode.strip().upper()
    if not _is_unit_barcode(normalized_barcode):
        product_item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == normalized_barcode))
        if product_item is not None or _is_product_barcode(normalized_barcode):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please scan the individual unit barcode label, not the product barcode.",
            )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Barcode not recognised.")

    unit_row = db.scalar(
        select(InventoryUnitModel)
        .where(InventoryUnitModel.unit_barcode == normalized_barcode)
        .options(joinedload(InventoryUnitModel.item)),
    )
    if unit_row is None or unit_row.item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Barcode not recognised.")

    terminal_messages = {
        InventoryUnitStatus.CONSUMED.value: "This unit was already consumed and cannot be packed.",
        InventoryUnitStatus.DAMAGED.value: "This unit is marked damaged and cannot be packed.",
        InventoryUnitStatus.EXPIRED.value: "This unit is expired and cannot be packed.",
        InventoryUnitStatus.RETIRED.value: "This unit is retired and cannot be packed.",
        InventoryUnitStatus.PACKED.value: "This unit is already packed.",
    }
    if unit_row.status in terminal_messages:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=terminal_messages[unit_row.status])
    if unit_row.status != InventoryUnitStatus.AVAILABLE.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This unit is not available for packing.")
    if unit_row.current_location != InventoryUnitLocation.WAREHOUSE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This unit is not in warehouse stock and cannot be packed.",
        )

    order_item = next((item for item in session.order.items if item.item_id == unit_row.item_id), None)
    if order_item is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This item is not part of this order.")
    if (order_item.packed_units or 0) >= order_item.requested_units:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Requested quantity already packed for this item.",
        )
    duplicate = db.scalar(
        select(InventoryPackedUnit.id).where(
            InventoryPackedUnit.order_id == session.order_id,
            InventoryPackedUnit.inventory_unit_id == unit_row.id,
        ),
    )
    if duplicate is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This unit is already packed for this order.")

    now = _utc_now()
    packed_unit = InventoryPackedUnit(
        packing_session_id=session.id,
        order_id=session.order_id,
        order_item_id=order_item.id,
        branch_id=session.branch_id,
        item_id=unit_row.item_id,
        inventory_unit_id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        scanned_by_id=actor_user.id,
        scanned_at=now,
    )
    db.add(packed_unit)
    order_item.packed_units = (order_item.packed_units or 0) + 1
    order_item.packed_quantity = Decimal(order_item.packed_units) * order_item.pack_size
    order_item.shortage_units = 0
    order_item.shortage_quantity = Decimal("0")
    if order_item.packed_units >= order_item.requested_units:
        order_item.packing_status = InventoryOrderStatus.PACKED.value
        order_item.status = InventoryOrderStatus.PACKED.value
    else:
        order_item.packing_status = InventoryOrderStatus.PACKING.value
        order_item.status = InventoryOrderStatus.PACKING.value
    unit_row.status = InventoryUnitStatus.PACKED.value
    unit_row.current_location = InventoryUnitLocation.WAREHOUSE.value
    db.commit()
    session = _get_packing_session_or_404(db, session.id)
    packed_unit = db.get(InventoryPackedUnit, packed_unit.id)
    return RecordPackingScanResponse(
        session=_packing_session_read(session, include_units=True),
        accepted=True,
        message="Packed successfully.",
        scanned_unit=_packed_unit_read(packed_unit) if packed_unit else None,
    )


def complete_inventory_packing_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
    payload: CompletePackingRequest,
) -> CompletePackingResponse:
    _ensure_inventory_packing_actor(actor_user)
    _ensure_barcode_order_flow(db)
    session = _get_packing_session_or_404(db, session_id)
    if session.status != PackingSessionStatus.IN_PROGRESS.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Packing session is not in progress.")

    remaining_items = [item for item in session.order.items if (item.requested_units - (item.packed_units or 0)) > 0]
    shortage_reason = payload.shortage_reason.strip() if payload.shortage_reason and payload.shortage_reason.strip() else None
    if remaining_items and not shortage_reason:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Shortage reason is required when closing packing with remaining units.",
        )

    now = _utc_now()
    is_shortage = bool(remaining_items)
    for item in session.order.items:
        remaining_units = max(0, item.requested_units - (item.packed_units or 0))
        item.shortage_units = remaining_units if is_shortage else 0
        item.shortage_quantity = Decimal(item.shortage_units) * item.pack_size
        item.packed_quantity = Decimal(item.packed_units or 0) * item.pack_size
        if item.shortage_units > 0:
            item.packing_status = InventoryOrderStatus.SHORTAGE.value
            item.status = InventoryOrderStatus.SHORTAGE.value
        else:
            item.packing_status = InventoryOrderStatus.PACKED.value
            item.status = InventoryOrderStatus.PACKED.value

    master_barcode = _master_barcode_for_order(session.order, session.package_number)
    session.status = PackingSessionStatus.COMPLETED.value
    session.completed_by_id = actor_user.id
    session.completed_at = now
    session.is_shortage_close = is_shortage
    session.shortage_reason = shortage_reason
    session.master_barcode = master_barcode

    session.order.status = (
        InventoryOrderStatus.PARTIALLY_PACKED.value if is_shortage else InventoryOrderStatus.PACKED.value
    )
    session.order.packed_by_id = actor_user.id
    session.order.packed_at = now
    session.order.master_barcode = master_barcode
    session.order.packing_shortage_reason = shortage_reason
    db.commit()
    session = _get_packing_session_or_404(db, session.id)
    order = _get_inventory_order_or_404(db, session.order_id)
    return CompletePackingResponse(
        order=_inventory_order_read(order, include_items=True),
        session=_packing_session_read(session, include_units=True),
        master_barcode=master_barcode,
        message="Packing completed with shortage." if is_shortage else "Packing completed.",
    )


def get_master_barcode_data(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> MasterBarcodeRead:
    _ensure_inventory_packing_actor(actor_user)
    session = _get_packing_session_or_404(db, session_id)
    if not session.master_barcode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Master barcode has not been generated yet.")
    read = _packing_session_read(session, include_units=False)
    return MasterBarcodeRead(
        master_barcode=session.master_barcode,
        po_number=session.order.order_number,
        branch_name=session.branch.name if session.branch else "",
        packed_at=session.completed_at,
        packed_by_name=session.completed_by.full_name if session.completed_by else None,
        total_packed_units=read.packed_units_count,
        package_number=session.package_number,
        items=read.items,
    )


def dispatch_inventory_order_to_branch(
    db: Session,
    actor_user: User,
    order_id: UUID,
    payload: DispatchInventoryOrderRequest,
) -> DispatchInventoryOrderResponse:
    _ensure_inventory_packing_actor(actor_user)
    _ensure_barcode_order_flow(db)
    order = _get_inventory_order_or_404(db, order_id)
    if order.status == InventoryOrderStatus.IN_TRANSIT.value:
        existing_dispatch = _dispatch_for_order(db, order.id)
        if existing_dispatch is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This order has already been dispatched.",
            )
        return DispatchInventoryOrderResponse(
            order=_inventory_order_read(order, include_items=True),
            dispatch=_inventory_dispatch_read(existing_dispatch),
            message="This order has already been dispatched.",
        )
    if order.status not in {
        InventoryOrderStatus.PACKED.value,
        InventoryOrderStatus.PARTIALLY_PACKED.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only packed orders can be dispatched.",
        )
    if not order.master_barcode:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Master barcode is required before dispatch.",
        )

    packed_units = list(
        db.scalars(
            select(InventoryPackedUnit)
            .where(InventoryPackedUnit.order_id == order.id)
            .options(joinedload(InventoryPackedUnit.inventory_unit)),
        ).all(),
    )
    if not packed_units:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Order has no packed units to dispatch.",
        )

    packing_session = _latest_packing_session_for_order(db, order.id)
    now = _utc_now()
    delivery_person_name = (
        payload.delivery_person_name.strip()
        if payload.delivery_person_name and payload.delivery_person_name.strip()
        else None
    )
    dispatch_note = (
        payload.dispatch_note.strip()
        if payload.dispatch_note and payload.dispatch_note.strip()
        else None
    )
    dispatch = InventoryDispatch(
        order_id=order.id,
        packing_session_id=packing_session.id if packing_session else None,
        branch_id=order.branch_id,
        master_barcode=order.master_barcode,
        status=InventoryDispatchStatus.IN_TRANSIT.value,
        dispatched_by_id=actor_user.id,
        dispatched_at=now,
        delivery_person_name=delivery_person_name,
        expected_delivery_at=payload.expected_delivery_at,
        dispatch_note=dispatch_note,
    )
    db.add(dispatch)
    db.flush()

    order.status = InventoryOrderStatus.IN_TRANSIT.value
    order.dispatched_at = now
    order.dispatched_by_id = actor_user.id
    order.dispatch_id = dispatch.id
    order.delivery_person_name = delivery_person_name
    order.expected_delivery_at = payload.expected_delivery_at
    order.dispatch_note = dispatch_note

    for packed_unit in packed_units:
        unit_row = packed_unit.inventory_unit
        if unit_row is None:
            continue
        unit_row.status = InventoryUnitStatus.IN_TRANSIT.value
        unit_row.current_location = InventoryUnitLocation.IN_TRANSIT.value

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing_dispatch = _dispatch_for_order(db, order_id)
        if existing_dispatch is not None:
            order = _get_inventory_order_or_404(db, order_id)
            return DispatchInventoryOrderResponse(
                order=_inventory_order_read(order, include_items=True),
                dispatch=_inventory_dispatch_read(existing_dispatch),
                message="This order has already been dispatched.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not dispatch this order. Please try again.",
        ) from exc

    order = _get_inventory_order_or_404(db, order.id)
    dispatch = _get_inventory_dispatch_or_404(db, dispatch.id)
    _notify_inventory_order_dispatched(db, order, dispatch)
    db.commit()
    return DispatchInventoryOrderResponse(
        order=_inventory_order_read(order, include_items=True),
        dispatch=_inventory_dispatch_read(dispatch),
        message="Order dispatched to branch.",
    )


def get_inventory_dispatch_for_order(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> InventoryDispatchRead | None:
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, order.branch_id)
    dispatch = _dispatch_for_order(db, order.id)
    return _inventory_dispatch_read(dispatch) if dispatch else None


def generate_receiving_discrepancy_case_number(db: Session, year: int | None = None) -> str:
    case_year = year or _utc_now().year
    prefix = f"INV-DISC-{case_year}-"
    latest_number = db.scalar(
        select(InventoryReceivingDiscrepancyCase.case_number)
        .where(InventoryReceivingDiscrepancyCase.case_number.like(f"{prefix}%"))
        .order_by(InventoryReceivingDiscrepancyCase.case_number.desc())
        .limit(1),
    )
    next_sequence = 1
    if latest_number:
        try:
            next_sequence = int(latest_number.rsplit("-", 1)[1]) + 1
        except (IndexError, ValueError):
            next_sequence = 1
    return f"{prefix}{next_sequence:04d}"


def start_inventory_receiving_session(
    db: Session,
    actor_user: User,
    order_id: UUID,
    master_barcode: str,
) -> StartReceivingResponse:
    _ensure_inventory_receiving_actor(db, actor_user, order_id)
    _ensure_barcode_order_flow(db)
    order = _get_inventory_order_or_404(db, order_id)
    if order.status != InventoryOrderStatus.IN_TRANSIT.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This order is not in transit.")
    _ensure_user_assigned_to_branch(db, actor_user, order.branch_id)
    dispatch = _dispatch_for_order(db, order.id)
    if dispatch is None or dispatch.status != InventoryDispatchStatus.IN_TRANSIT.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This order is not in transit.")
    normalized_master = master_barcode.strip().upper()
    expected_master = (order.master_barcode or dispatch.master_barcode or "").strip().upper()
    if not normalized_master or normalized_master != expected_master:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This package does not belong to this order.",
        )
    existing = _active_receiving_session_for_order(db, order.id)
    if existing is not None:
        return StartReceivingResponse(
            session=_receiving_session_read(db, existing, include_units=True),
            message="Receiving session already in progress.",
        )

    now = _utc_now()
    session = InventoryReceivingSession(
        order_id=order.id,
        dispatch_id=dispatch.id,
        branch_id=order.branch_id,
        master_barcode=dispatch.master_barcode,
        status=InventoryReceivingSessionStatus.IN_PROGRESS.value,
        started_by_id=actor_user.id,
        started_at=now,
    )
    db.add(session)
    db.commit()
    session = _get_receiving_session_or_404(db, session.id)
    return StartReceivingResponse(
        session=_receiving_session_read(db, session, include_units=True),
        message="Receiving session started.",
    )


def get_order_receiving_session(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> InventoryReceivingSessionRead | None:
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, order.branch_id)
    session = _active_receiving_session_for_order(db, order.id) or _latest_receiving_session_for_order(db, order.id)
    return _receiving_session_read(db, session, include_units=True) if session else None


def get_inventory_receiving_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
) -> InventoryReceivingSessionRead:
    session = _get_receiving_session_or_404(db, session_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, session.branch_id)
    return _receiving_session_read(db, session, include_units=True)


def record_inventory_receiving_scan(
    db: Session,
    actor_user: User,
    session_id: UUID,
    barcode: str,
) -> RecordReceivingScanResponse:
    _ensure_barcode_order_flow(db)
    session = _get_receiving_session_or_404(db, session_id)
    _ensure_inventory_receiving_session_actor(db, actor_user, session)
    if session.status != InventoryReceivingSessionStatus.IN_PROGRESS.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Receiving session is not in progress.")

    normalized_barcode = barcode.strip().upper()
    if not _is_unit_barcode(normalized_barcode):
        product_item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == normalized_barcode))
        if product_item is not None or _is_product_barcode(normalized_barcode):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please scan the individual unit barcode label, not the product barcode.",
            )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Barcode not recognised.")

    unit_row = db.scalar(
        select(InventoryUnitModel)
        .where(InventoryUnitModel.unit_barcode == normalized_barcode)
        .options(joinedload(InventoryUnitModel.item)),
    )
    if unit_row is None or unit_row.item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Barcode not recognised.")

    packed_unit = db.scalar(
        select(InventoryPackedUnit)
        .where(
            InventoryPackedUnit.order_id == session.order_id,
            InventoryPackedUnit.inventory_unit_id == unit_row.id,
        )
        .options(joinedload(InventoryPackedUnit.item), joinedload(InventoryPackedUnit.order_item)),
    )
    if packed_unit is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This unit was not dispatched for this order.")

    duplicate = db.scalar(
        select(InventoryReceivedUnit.id).where(
            InventoryReceivedUnit.order_id == session.order_id,
            InventoryReceivedUnit.inventory_unit_id == unit_row.id,
        ),
    )
    if duplicate is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This unit is already scanned for receiving.")

    status_messages = {
        InventoryUnitStatus.CONSUMED.value: "This unit was already consumed and cannot be received.",
        InventoryUnitStatus.DAMAGED.value: "This unit is marked damaged and cannot be received.",
        InventoryUnitStatus.EXPIRED.value: "This unit is expired and cannot be received.",
        InventoryUnitStatus.RETIRED.value: "This unit is retired and cannot be received.",
        InventoryUnitStatus.AVAILABLE.value: "This unit has already been received.",
        InventoryUnitStatus.MISSING_IN_TRANSIT.value: "This unit was already marked missing in transit.",
    }
    if unit_row.status in status_messages:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=status_messages[unit_row.status])
    if unit_row.status not in {InventoryUnitStatus.IN_TRANSIT.value, InventoryUnitStatus.PACKED.value}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This unit cannot be received in its current status.")
    if unit_row.status == InventoryUnitStatus.PACKED.value and session.order.status != InventoryOrderStatus.IN_TRANSIT.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This unit cannot be received in its current status.")

    now = _utc_now()
    received_unit = InventoryReceivedUnit(
        receiving_session_id=session.id,
        order_id=session.order_id,
        dispatch_id=session.dispatch_id,
        branch_id=session.branch_id,
        item_id=packed_unit.item_id,
        inventory_unit_id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        received_by_id=actor_user.id,
        received_at=now,
    )
    db.add(received_unit)
    db.commit()
    session = _get_receiving_session_or_404(db, session.id)
    received_unit = db.get(InventoryReceivedUnit, received_unit.id)
    return RecordReceivingScanResponse(
        session=_receiving_session_read(db, session, include_units=True),
        accepted=True,
        message="Received scan accepted.",
        received_unit=_received_unit_read(received_unit) if received_unit else None,
    )


def complete_inventory_receiving_session(
    db: Session,
    actor_user: User,
    session_id: UUID,
    payload: CompleteReceivingRequest,
) -> CompleteReceivingResponse:
    _ensure_barcode_order_flow(db)
    session = _get_receiving_session_or_404(db, session_id)
    _ensure_inventory_receiving_session_actor(db, actor_user, session)
    if session.status != InventoryReceivingSessionStatus.IN_PROGRESS.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Receiving session is not in progress.")

    packed_units = _packed_units_for_order(db, session.order_id)
    received_unit_ids = set(
        db.scalars(
            select(InventoryReceivedUnit.inventory_unit_id).where(
                InventoryReceivedUnit.receiving_session_id == session.id,
            ),
        ).all(),
    )
    missing_packed_units = [packed_unit for packed_unit in packed_units if packed_unit.inventory_unit_id not in received_unit_ids]
    if missing_packed_units and not payload.close_with_missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Some dispatched units are still missing. Scan all units or close with missing items.",
        )
    missing_reason = payload.missing_reason.strip() if payload.missing_reason and payload.missing_reason.strip() else None
    if missing_packed_units and payload.close_with_missing and not missing_reason:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reason is required when closing with missing items.")

    now = _utc_now()
    received_units = list(
        db.scalars(
            select(InventoryReceivedUnit)
            .where(InventoryReceivedUnit.receiving_session_id == session.id)
            .options(joinedload(InventoryReceivedUnit.inventory_unit), joinedload(InventoryReceivedUnit.item)),
        ).all(),
    )
    received_item_ids: set[UUID] = set()
    for received_unit in received_units:
        unit_row = received_unit.inventory_unit
        if unit_row is None:
            continue
        unit_row.status = InventoryUnitStatus.AVAILABLE.value
        unit_row.current_location = InventoryUnitLocation.BRANCH.value
        unit_row.branch_id = session.branch_id
        received_item_ids.add(received_unit.item_id)

    discrepancy_case: InventoryReceivingDiscrepancyCase | None = None
    if missing_packed_units:
        discrepancy_case = InventoryReceivingDiscrepancyCase(
            case_number=generate_receiving_discrepancy_case_number(db, now.year),
            order_id=session.order_id,
            dispatch_id=session.dispatch_id,
            receiving_session_id=session.id,
            branch_id=session.branch_id,
            status=InventoryReceivingDiscrepancyStatus.OPEN.value,
            reason=missing_reason or "",
            expected_units=len(packed_units),
            received_units=len(received_units),
            missing_units=len(missing_packed_units),
            created_by_id=actor_user.id,
        )
        db.add(discrepancy_case)
        db.flush()
        for packed_unit in missing_packed_units:
            db.add(
                InventoryReceivingMissingUnit(
                    discrepancy_case_id=discrepancy_case.id,
                    receiving_session_id=session.id,
                    order_id=session.order_id,
                    dispatch_id=session.dispatch_id,
                    branch_id=session.branch_id,
                    item_id=packed_unit.item_id,
                    inventory_unit_id=packed_unit.inventory_unit_id,
                    unit_barcode=packed_unit.unit_barcode,
                    item_name_snapshot=(
                        packed_unit.item.item_name
                        if packed_unit.item
                        else packed_unit.order_item.item_name_snapshot
                        if packed_unit.order_item
                        else "Unknown item"
                    ),
                    marked_missing_at=now,
                ),
            )
            if packed_unit.inventory_unit is not None:
                packed_unit.inventory_unit.status = InventoryUnitStatus.MISSING_IN_TRANSIT.value
                packed_unit.inventory_unit.current_location = InventoryUnitLocation.IN_TRANSIT.value
        session.order.status = InventoryOrderStatus.RECEIVED_WITH_DISCREPANCY.value
        session.dispatch.status = InventoryDispatchStatus.RECEIVED_WITH_DISCREPANCY.value
        session.is_discrepancy_close = True
        session.missing_reason = missing_reason
        session.order.receiving_missing_reason = missing_reason
        session.order.discrepancy_case_id = discrepancy_case.id
    else:
        session.order.status = InventoryOrderStatus.RECEIVED.value
        session.dispatch.status = InventoryDispatchStatus.RECEIVED.value
        session.order.receiving_missing_reason = None

    session.order.received_at = now
    session.order.received_by_id = actor_user.id
    session.dispatch.received_at = now
    session.dispatch.received_by_id = actor_user.id
    session.status = InventoryReceivingSessionStatus.COMPLETED.value
    session.completed_at = now
    session.completed_by_id = actor_user.id

    for order_item in session.order.items:
        order_item.status = session.order.status

    for item_id in received_item_ids:
        recalculate_branch_stock_level_from_units_for_receiving(
            db,
            session.branch_id,
            item_id,
            now,
            actor_user,
        )
    _generate_replenishment_cart_for_branch(db, actor_user, session.branch_id)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not complete receiving. Please try again.",
        ) from exc

    session = _get_receiving_session_or_404(db, session.id)
    order = _get_inventory_order_or_404(db, session.order_id)
    discrepancy_case = _discrepancy_case_for_order(db, order.id)
    if discrepancy_case is not None:
        _notify_inventory_receiving_discrepancy(db, order, discrepancy_case)
        db.commit()
    return CompleteReceivingResponse(
        order=_inventory_order_read(order, include_items=True),
        session=_receiving_session_read(db, session, include_units=True),
        discrepancy_case=_discrepancy_case_read(discrepancy_case) if discrepancy_case else None,
        message=(
            "Order received with discrepancy. A case has been created for Operations review."
            if discrepancy_case
            else "Order received successfully."
        ),
    )


def get_order_discrepancy_case(
    db: Session,
    actor_user: User,
    order_id: UUID,
) -> InventoryReceivingDiscrepancyCaseRead | None:
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_can_view_inventory_order_branch(db, actor_user, order.branch_id)
    case = _discrepancy_case_for_order(db, order.id)
    return _discrepancy_case_read(case) if case else None


def list_receiving_discrepancy_cases(
    db: Session,
    actor_user: User,
    branch_id: UUID | None = None,
    case_status: InventoryReceivingDiscrepancyStatus | None = None,
    search: str | None = None,
) -> InventoryReceivingDiscrepancyCaseListResponse:
    query = select(InventoryReceivingDiscrepancyCase).options(
        joinedload(InventoryReceivingDiscrepancyCase.order),
            joinedload(InventoryReceivingDiscrepancyCase.branch),
            joinedload(InventoryReceivingDiscrepancyCase.created_by),
            joinedload(InventoryReceivingDiscrepancyCase.resolved_by),
            joinedload(InventoryReceivingDiscrepancyCase.branch_scan_requested_by),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.item),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.inventory_unit),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.restored_by),
    )
    filters = []
    if branch_id is not None:
        _ensure_can_view_inventory_order_branch(db, actor_user, branch_id)
        filters.append(InventoryReceivingDiscrepancyCase.branch_id == branch_id)
    elif actor_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        assigned_branch_ids = _assigned_branch_ids(db, actor_user)
        if not assigned_branch_ids:
            return InventoryReceivingDiscrepancyCaseListResponse(items=[], total_count=0)
        filters.append(InventoryReceivingDiscrepancyCase.branch_id.in_(assigned_branch_ids))
    elif actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view receiving discrepancy cases.",
        )
    if case_status is not None:
        filters.append(InventoryReceivingDiscrepancyCase.status == case_status.value)
    normalized_search = (search or "").strip()
    if normalized_search:
        like_value = f"%{normalized_search}%"
        query = query.join(InventoryOrder, InventoryOrder.id == InventoryReceivingDiscrepancyCase.order_id)
        filters.append(
            or_(
                InventoryReceivingDiscrepancyCase.case_number.ilike(like_value),
                InventoryOrder.order_number.ilike(like_value),
            ),
        )
    for query_filter in filters:
        query = query.where(query_filter)
    cases = list(
        db.scalars(
            query.order_by(InventoryReceivingDiscrepancyCase.created_at.desc()),
        ).all(),
    )
    return InventoryReceivingDiscrepancyCaseListResponse(
        items=[_discrepancy_case_read(case) for case in cases],
        total_count=len(cases),
    )


def update_receiving_discrepancy_case_status(
    db: Session,
    actor_user: User,
    case_id: UUID,
    payload: UpdateReceivingDiscrepancyStatusRequest,
) -> InventoryReceivingDiscrepancyCaseRead:
    if actor_user.role not in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.OPERATIONS_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to update receiving discrepancy cases.",
        )
    discrepancy_case = _get_discrepancy_case_or_404(db, case_id)
    if actor_user.role == UserRole.OPERATIONS_MANAGER:
        _ensure_user_assigned_to_branch(db, actor_user, discrepancy_case.branch_id)
    if payload.status == InventoryReceivingDiscrepancyStatus.CANCELLED and not payload.resolution_note:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Resolution note is required when closing a discrepancy case.",
        )
    discrepancy_case.status = payload.status.value
    if payload.status in {
        InventoryReceivingDiscrepancyStatus.RESOLVED,
        InventoryReceivingDiscrepancyStatus.CANCELLED,
    }:
        discrepancy_case.resolved_by_id = actor_user.id
        discrepancy_case.resolved_at = _utc_now()
    if payload.resolution_note is not None:
        discrepancy_case.resolution_note = payload.resolution_note
    db.commit()
    return _discrepancy_case_read(_get_discrepancy_case_or_404(db, case_id))


def request_discrepancy_branch_scan(
    db: Session,
    actor_user: User,
    case_id: UUID,
    payload: RequestDiscrepancyBranchScanRequest,
) -> InventoryReceivingDiscrepancyCaseRead:
    if actor_user.role not in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.OPERATIONS_MANAGER}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to request a branch discrepancy scan.",
        )
    discrepancy_case = _get_discrepancy_case_or_404(db, case_id)
    if actor_user.role == UserRole.OPERATIONS_MANAGER:
        _ensure_user_assigned_to_branch(db, actor_user, discrepancy_case.branch_id)
    if discrepancy_case.status not in {
        InventoryReceivingDiscrepancyStatus.OPEN.value,
        InventoryReceivingDiscrepancyStatus.UNDER_REVIEW.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only open or under-review discrepancy cases can be sent for branch scan.",
        )
    unresolved_missing_units = _unresolved_receiving_missing_units(discrepancy_case)
    if not unresolved_missing_units:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This discrepancy case has no unresolved missing units.",
        )
    reason_note = (payload.reason_note or "").strip()
    if payload.reason_type == DiscrepancyBranchScanReasonType.OTHER and not reason_note:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reason note is required when reason is Other.",
        )

    now = _utc_now()
    discrepancy_case.status = InventoryReceivingDiscrepancyStatus.WAITING_BRANCH_SCAN.value
    discrepancy_case.branch_scan_requested_at = now
    discrepancy_case.branch_scan_requested_by_id = actor_user.id
    discrepancy_case.branch_scan_reason_type = payload.reason_type.value
    discrepancy_case.branch_scan_reason_note = reason_note or None
    _notify_discrepancy_branch_scan_requested(db, discrepancy_case)
    db.commit()
    return _discrepancy_case_read(_get_discrepancy_case_or_404(db, case_id))


def branch_scan_found_discrepancy_unit(
    db: Session,
    actor_user: User,
    case_id: UUID,
    payload: BranchScanFoundDiscrepancyUnitRequest,
) -> BranchScanFoundDiscrepancyUnitResponse:
    if actor_user.role not in {UserRole.BRANCH_MANAGER, UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to scan found missing items.",
        )
    discrepancy_case = _get_discrepancy_case_or_404(db, case_id)
    if actor_user.role == UserRole.BRANCH_MANAGER:
        _ensure_user_assigned_to_branch(db, actor_user, discrepancy_case.branch_id)
    if discrepancy_case.status not in {
        InventoryReceivingDiscrepancyStatus.WAITING_BRANCH_SCAN.value,
        InventoryReceivingDiscrepancyStatus.UNDER_REVIEW.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This discrepancy case is not waiting for a branch scan.",
        )
    unit_barcode = payload.unit_barcode.strip().upper()
    missing_unit = next(
        (
            row
            for row in discrepancy_case.missing_unit_rows
            if row.unit_barcode.upper() == unit_barcode
        ),
        None,
    )
    if missing_unit is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This barcode is not part of this discrepancy case.",
        )
    if missing_unit.status == "RESTORED" or missing_unit.restored_at is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This missing unit has already been restored.",
        )

    unit_row = missing_unit.inventory_unit
    if unit_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory unit not found.")
    if unit_row.branch_id not in {None, discrepancy_case.branch_id}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This item belongs to another branch/case.",
        )
    if unit_row.status == InventoryUnitStatus.CONSUMED.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This unit was already consumed and cannot be restored from this discrepancy case.",
        )
    if unit_row.status == InventoryUnitStatus.DAMAGED.value:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="This unit is marked damaged.")
    if unit_row.status == InventoryUnitStatus.EXPIRED.value:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="This unit is expired.")
    if unit_row.status == InventoryUnitStatus.RETIRED.value:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="This unit is retired.")
    if unit_row.status == InventoryUnitStatus.PACKED.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This unit is packed for another order and cannot be restored here.",
        )
    if unit_row.status == InventoryUnitStatus.AVAILABLE.value and unit_row.current_location == InventoryUnitLocation.BRANCH.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This missing unit has already been restored.",
        )
    if unit_row.status != InventoryUnitStatus.MISSING_IN_TRANSIT.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This unit is not in a missing-in-transit state.",
        )

    now = _utc_now()
    unit_row.status = InventoryUnitStatus.AVAILABLE.value
    unit_row.current_location = InventoryUnitLocation.BRANCH.value
    unit_row.branch_id = discrepancy_case.branch_id
    missing_unit.status = "RESTORED"
    missing_unit.restored_at = now
    missing_unit.restored_by_id = actor_user.id
    restored_missing_unit_id = missing_unit.id
    recalculate_branch_stock_level_from_available_units(
        db,
        discrepancy_case.branch_id,
        missing_unit.item_id,
        updated_at=now,
        actor_user=actor_user,
        create_if_missing=True,
    )
    try:
        _generate_replenishment_cart_for_branch(db, actor_user, discrepancy_case.branch_id)
    except HTTPException:
        pass

    db.flush()
    remaining_missing_count = _count_unresolved_receiving_missing_units(db, discrepancy_case.id)
    discrepancy_case.missing_units = remaining_missing_count
    if remaining_missing_count == 0:
        discrepancy_case.status = InventoryReceivingDiscrepancyStatus.RESOLVED.value
        discrepancy_case.resolved_by_id = actor_user.id
        discrepancy_case.resolved_at = now
        discrepancy_case.resolution_note = "All missing units restored by branch scan."
    _notify_discrepancy_unit_restored(db, discrepancy_case, unit_barcode)
    db.commit()
    updated_case = _get_discrepancy_case_or_404(db, case_id)
    restored_row = next(row for row in updated_case.missing_unit_rows if row.id == restored_missing_unit_id)
    return BranchScanFoundDiscrepancyUnitResponse(
        case=_discrepancy_case_read(updated_case),
        restored_unit=_missing_unit_read(restored_row),
        message=(
            "Missing item restored to inventory. Discrepancy case resolved."
            if updated_case.status == InventoryReceivingDiscrepancyStatus.RESOLVED.value
            else "Missing item restored to inventory."
        ),
    )


def get_today_scan_status(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> TodayScanStatusResponse:
    branch = _get_branch_or_404(db, branch_id)
    _ensure_can_view_stock_levels(db, actor_user, branch_id)
    day_start, day_end = _branch_today_bounds(branch)
    sessions = list(
        db.scalars(
            select(StockScanSession)
            .where(
                StockScanSession.branch_id == branch_id,
                or_(
                    StockScanSession.business_date == _branch_local_date(branch),
                    and_(
                        StockScanSession.started_at >= day_start,
                        StockScanSession.started_at < day_end,
                    ),
                ),
            )
            .options(joinedload(StockScanSession.completed_by))
            .order_by(StockScanSession.started_at.desc()),
        ).all(),
    )
    initialization_state = _branch_inventory_initialization_state(db, branch_id)
    return TodayScanStatusResponse(
        branch_id=branch.id,
        branch_name=branch.name,
        initial_load_scan=_today_scan_state(sessions, StockScanType.INITIAL_LOAD),
        opening_scan=_today_scan_state(sessions, StockScanType.OPENING),
        quick_scans=_today_quick_scan_state(sessions),
        stock_adds=_today_multi_scan_state(sessions, StockScanType.STOCK_ADD),
        closing_scan=_today_scan_state(sessions, StockScanType.CLOSING),
        has_stock_levels=initialization_state["has_stock_levels"],
        has_completed_scan_history=initialization_state["has_completed_scan_history"],
        has_branch_units=initialization_state["has_branch_units"],
        can_initial_load=initialization_state["can_initial_load"],
        branch_inventory_initialized=initialization_state["branch_inventory_initialized"],
        needs_initial_setup=initialization_state["can_initial_load"],
    )


def _can_initial_load_branch(db: Session, branch_id: UUID) -> bool:
    return _branch_inventory_initialization_state(db, branch_id)["can_initial_load"]


def _branch_inventory_initialization_state(db: Session, branch_id: UUID) -> dict[str, bool]:
    has_stock_levels = bool(
        db.scalar(
            select(BranchStockLevel.id)
            .where(BranchStockLevel.branch_id == branch_id)
            .limit(1),
        ),
    )
    has_completed_scan_history = bool(
        db.scalar(
            select(StockScanSession.id)
            .where(
                StockScanSession.branch_id == branch_id,
                StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
            )
            .limit(1),
        ),
    )
    has_branch_units = bool(
        db.scalar(
            select(InventoryUnitModel.id)
            .where(
                InventoryUnitModel.branch_id == branch_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
            )
            .limit(1),
        ),
    )
    branch_inventory_initialized = (
        has_stock_levels or has_completed_scan_history or has_branch_units
    )
    return {
        "has_stock_levels": has_stock_levels,
        "has_completed_scan_history": has_completed_scan_history,
        "has_branch_units": has_branch_units,
        "branch_inventory_initialized": branch_inventory_initialized,
        "can_initial_load": not branch_inventory_initialized,
    }


def sync_inventory_scan_reminder_notifications(
    db: Session,
    actor_user: User,
    branch_ids: list[UUID] | None = None,
    force_closing: bool = False,
    commit: bool = True,
) -> None:
    if is_quantity_stock_mode(db):
        return  # no barcode scans in quantity mode, so no scan reminders
    branches = _scan_reminder_branches(db, actor_user, branch_ids)
    if not branches:
        return

    created_any = False
    for branch in branches:
        if not _branch_is_currently_open(db, branch):
            continue

        branch_date = _branch_local_date(branch).isoformat()
        recipient_ids = get_assigned_branch_manager_user_ids(db, branch.id)
        if not recipient_ids:
            continue

        if not _scan_completed_today(db, branch, StockScanType.OPENING):
            create_notification_with_recipients(
                db,
                {
                    "branch_id": branch.id,
                    "type": "INVENTORY_OPENING_SCAN_PENDING",
                    "title": "Opening inventory scan pending",
                    "message": (
                        f"{branch.name} is open. Complete the opening inventory "
                        "scan to confirm starting stock."
                    ),
                    "severity": "WARNING",
                    "target_url": "/branch-manager/inventory?tab=live",
                    "dedupe_key": (
                        f"INVENTORY_OPENING_SCAN_PENDING:{branch.id}:{branch_date}"
                    ),
                },
                recipient_ids,
            )
            created_any = True

        if (
            force_closing or _is_closing_scan_reminder_due(branch)
        ) and not _scan_completed_today(db, branch, StockScanType.CLOSING):
            create_notification_with_recipients(
                db,
                {
                    "branch_id": branch.id,
                    "type": "INVENTORY_CLOSING_SCAN_PENDING",
                    "title": "Closing inventory scan pending",
                    "message": (
                        f"{branch.name} is approaching closing. Complete the "
                        "closing inventory scan before marking the branch closed."
                    ),
                    "severity": "WARNING",
                    "target_url": "/branch-manager/inventory?tab=live",
                    "dedupe_key": (
                        f"INVENTORY_CLOSING_SCAN_PENDING:{branch.id}:{branch_date}"
                    ),
                },
                recipient_ids,
            )
            created_any = True

    if created_any and commit:
        db.commit()


def generate_next_inventory_barcode(db: Session) -> str:
    existing_barcodes = list(db.scalars(
        select(InventoryItem.barcode).where(
            InventoryItem.barcode.like(f"{BARCODE_PREFIX}%"),
        ),
    ).all())
    existing_barcodes.extend(
        db.scalars(
            select(WarehouseProduct.product_code).where(
                WarehouseProduct.product_code.like(f"{BARCODE_PREFIX}%"),
            ),
        ).all(),
    )
    highest_sequence = 0
    for barcode in existing_barcodes:
        if not barcode:
            continue
        suffix = barcode.removeprefix(BARCODE_PREFIX)
        if suffix.isdigit():
            highest_sequence = max(highest_sequence, int(suffix))

    next_sequence = highest_sequence + 1
    while True:
        candidate = f"{BARCODE_PREFIX}{next_sequence:0{BARCODE_WIDTH}d}"
        exists = db.scalar(
            select(InventoryItem.id).where(InventoryItem.barcode == candidate),
        )
        warehouse_exists = db.scalar(
            select(WarehouseProduct.id).where(WarehouseProduct.product_code == candidate),
        )
        if exists is None and warehouse_exists is None:
            return candidate
        next_sequence += 1


def generate_next_batch_number(db: Session) -> str:
    year = _utc_now().year
    prefix = f"BATCH-{year}-"
    existing_count = (
        db.scalar(
            select(func.count())
            .select_from(InventoryBatch)
            .where(InventoryBatch.batch_number.like(f"{prefix}%")),
        )
        or 0
    )
    next_sequence = existing_count + 1
    while True:
        candidate = f"{prefix}{next_sequence:04d}"
        exists = db.scalar(
            select(InventoryBatch.id).where(InventoryBatch.batch_number == candidate),
        )
        if exists is None:
            return candidate
        next_sequence += 1


def format_unit_barcode(product_barcode: str, sequence_number: int) -> str:
    sequence = f"{sequence_number:04d}" if sequence_number < 10000 else str(sequence_number)
    return f"{product_barcode}-{sequence}"


def _is_product_barcode(barcode: str) -> bool:
    return PRODUCT_BARCODE_PATTERN.fullmatch(barcode.strip().upper()) is not None


def _is_unit_barcode(barcode: str) -> bool:
    return UNIT_BARCODE_PATTERN.fullmatch(barcode.strip().upper()) is not None


def serialize_inventory_item_for_role(
    item: InventoryItem,
    actor_user: User,
    branches_configured: int = 0,
    total_branches: int = 0,
    branch_limit: BranchStockLimit | None = None,
) -> InventoryItemRead:
    can_view_barcode = actor_user.role in ADMIN_ROLES
    can_view_branch_limits = actor_user.role == UserRole.BRANCH_MANAGER
    active_branch_limit = branch_limit if branch_limit and branch_limit.is_active else None
    return InventoryItemRead(
        id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        price_per_unit=item.price_per_unit,
        currency=item.currency,
        barcode=item.barcode if can_view_barcode else None,
        barcode_type=item.barcode_type if can_view_barcode else None,
        is_active=item.is_active,
        is_branch_visible=item.is_branch_visible,
        is_warehouse_only=item.is_warehouse_only,
        last_sequence_number=item.last_sequence_number if can_view_barcode else None,
        created_at=item.created_at,
        updated_at=item.updated_at,
        branches_configured=branches_configured,
        total_branches=total_branches,
        min_stock=(
            active_branch_limit.min_stock
            if can_view_branch_limits and active_branch_limit
            else None
        ),
        reorder_point=(
            active_branch_limit.reorder_point
            if can_view_branch_limits and active_branch_limit
            else None
        ),
        max_stock=(
            active_branch_limit.max_stock
            if can_view_branch_limits and active_branch_limit
            else None
        ),
        limits_configured=bool(active_branch_limit) if can_view_branch_limits else None,
    )


def _count_by_status(db: Session, is_active: bool) -> int:
    return db.scalar(
        select(func.count())
        .select_from(InventoryItem)
        .where(InventoryItem.is_active.is_(is_active)),
    ) or 0


def _count_inventory_vendors_by_status(db: Session, is_active: bool) -> int:
    return db.scalar(
        select(func.count())
        .select_from(InventoryVendor)
        .where(InventoryVendor.is_active.is_(is_active)),
    ) or 0


def _count_vendor_product_prices_by_status(db: Session, is_active: bool) -> int:
    return db.scalar(
        select(func.count())
        .select_from(InventoryVendorProductPrice)
        .where(InventoryVendorProductPrice.is_active.is_(is_active)),
    ) or 0


def _count_warehouse_products_by_status(db: Session, is_active: bool) -> int:
    return db.scalar(
        select(func.count())
        .select_from(WarehouseProduct)
        .where(WarehouseProduct.is_active.is_(is_active)),
    ) or 0


def _count_warehouse_aliases_by_status(db: Session, is_active: bool) -> int:
    return db.scalar(
        select(func.count())
        .select_from(WarehouseProductAlias)
        .where(WarehouseProductAlias.is_active.is_(is_active)),
    ) or 0


def _vendor_price_summary_for_products(
    db: Session,
    product_ids: list[UUID],
) -> tuple[dict[UUID, int], dict[UUID, tuple[Decimal, str]]]:
    if not product_ids:
        return {}, {}
    rows = db.execute(
        select(InventoryVendorProductPrice, InventoryVendor)
        .join(InventoryVendor, InventoryVendor.id == InventoryVendorProductPrice.vendor_id)
        .where(
            InventoryVendorProductPrice.warehouse_product_id.in_(product_ids),
            InventoryVendorProductPrice.is_active.is_(True),
            InventoryVendor.is_active.is_(True),
        ),
    ).all()
    vendor_ids_by_product: dict[UUID, set[UUID]] = {}
    lowest_prices: dict[UUID, tuple[Decimal, str]] = {}
    for price, _vendor in rows:
        if price.warehouse_product_id is None:
            continue
        vendor_ids_by_product.setdefault(price.warehouse_product_id, set()).add(price.vendor_id)
        current_lowest = lowest_prices.get(price.warehouse_product_id)
        if current_lowest is None or price.unit_price < current_lowest[0]:
            lowest_prices[price.warehouse_product_id] = (price.unit_price, price.currency)
    return {
        product_id: len(vendor_ids)
        for product_id, vendor_ids in vendor_ids_by_product.items()
    }, lowest_prices


def _alias_counts_for_products(db: Session, product_ids: list[UUID]) -> dict[UUID, int]:
    if not product_ids:
        return {}
    rows = db.execute(
        select(WarehouseProductAlias.product_id, func.count(WarehouseProductAlias.id))
        .where(
            WarehouseProductAlias.product_id.in_(product_ids),
            WarehouseProductAlias.is_active.is_(True),
        )
        .group_by(WarehouseProductAlias.product_id),
    ).all()
    return {product_id: int(count or 0) for product_id, count in rows}


def _normalize_warehouse_alias_names(alias_names: list[str] | None) -> list[str]:
    normalized_aliases: list[str] = []
    seen_aliases: set[str] = set()
    for raw_alias in alias_names or []:
        alias_name = (raw_alias or "").strip()
        if not alias_name:
            continue
        alias_key = alias_name.casefold()
        if alias_key in seen_aliases:
            continue
        seen_aliases.add(alias_key)
        normalized_aliases.append(alias_name)
    return normalized_aliases


def _sync_warehouse_product_aliases(
    db: Session,
    product_id: UUID,
    alias_names: list[str] | None,
    actor_user: User,
) -> None:
    normalized_aliases = _normalize_warehouse_alias_names(alias_names)
    alias_by_key = {alias_name.casefold(): alias_name for alias_name in normalized_aliases}
    existing_aliases = list(
        db.scalars(
            select(WarehouseProductAlias).where(WarehouseProductAlias.product_id == product_id),
        ).all(),
    )
    matched_keys: set[str] = set()

    for alias in existing_aliases:
        alias_key = alias.alias_name.casefold()
        if alias_key in alias_by_key and alias_key not in matched_keys:
            alias.alias_name = alias_by_key[alias_key]
            alias.is_active = True
            alias.updated_by_id = actor_user.id
            matched_keys.add(alias_key)
        else:
            alias.is_active = False
            alias.updated_by_id = actor_user.id

    for alias_key, alias_name in alias_by_key.items():
        if alias_key in matched_keys:
            continue
        db.add(
            WarehouseProductAlias(
                product_id=product_id,
                alias_name=alias_name,
                is_active=True,
                created_by_id=actor_user.id,
                updated_by_id=actor_user.id,
            ),
        )


def _store_warehouse_product_image(
    filename: str,
    content_type: str | None,
    content: bytes,
) -> str:
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image file is empty.",
        )
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image file must be 5 MB or smaller.",
        )
    allowed_extensions = {".jpg", ".jpeg", ".png", ".webp"}
    allowed_content_types = {"image/jpeg", "image/png", "image/webp"}
    extension = Path(filename or "").suffix.lower()
    if extension not in allowed_extensions or content_type not in allowed_content_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only JPG, PNG, and WEBP product images are supported.",
        )
    product_upload_dir = settings.UPLOADS_DIR / "warehouse-products"
    product_upload_dir.mkdir(parents=True, exist_ok=True)
    safe_filename = f"{uuid4().hex}{extension}"
    target_path = product_upload_dir / safe_filename
    target_path.write_bytes(content)
    return f"/uploads/warehouse-products/{safe_filename}"


def _delete_uploaded_file(image_url: str | None) -> None:
    if not image_url or not image_url.startswith("/uploads/warehouse-products/"):
        return
    filename = Path(image_url).name
    target_path = settings.UPLOADS_DIR / "warehouse-products" / filename
    try:
        target_path.unlink(missing_ok=True)
    except OSError:
        return


def _warehouse_product_pack_description(product: WarehouseProduct) -> str:
    quantity = Decimal(str(product.quantity_per_pack))
    # Strip only decimal zeros: "10" must stay "10" (stripping "0" from it gave "1 KG Bag").
    quantity_text = (
        str(int(quantity))
        if quantity == quantity.to_integral_value()
        else f"{quantity.normalize():f}"
    )
    unit = product.quantity_unit.value if hasattr(product.quantity_unit, "value") else product.quantity_unit
    return f"{quantity_text} {unit} {product.pack_type}".strip()


def _validate_invoice_upload(filename: str, content_type: str | None, content: bytes) -> None:
    lowered = filename.lower()
    allowed_extension = lowered.endswith((".pdf", ".jpg", ".jpeg", ".png"))
    if not allowed_extension or (content_type and content_type not in INVOICE_UPLOAD_CONTENT_TYPES):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF, JPG, and PNG invoice uploads are supported.",
        )
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded invoice is empty.")
    if len(content) > INVOICE_UPLOAD_MAX_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Invoice upload exceeds 10MB.")


def _store_vendor_invoice_file(po: WarehouseVendorPurchaseOrder, filename: str, content: bytes) -> str:
    extension = Path(filename).suffix.lower() or ".bin"
    upload_dir = settings.UPLOADS_DIR / "vendor-invoices" / po.po_number
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_filename = f"{uuid4().hex}{extension}"
    target_path = upload_dir / safe_filename
    target_path.write_bytes(content)
    return f"/uploads/vendor-invoices/{po.po_number}/{safe_filename}"


def _normalize_invoice_name(value: str | None) -> str:
    text = (value or "").lower().strip()
    text = re.sub(r"(\d+)\s*(kg|kgs|kilogram|kilograms)\b", r"\1 kg", text)
    text = re.sub(r"(\d+)\s*(g|gram|grams)\b", r"\1 g", text)
    text = re.sub(r"(\d+)\s*(l|ltr|liter|litre|liters|litres)\b", r"\1 l", text)
    text = re.sub(r"(\d+)\s*(ml|milliliter|millilitre|milliliters|millilitres)\b", r"\1 ml", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(text.split())


def _money(value: object, default: Decimal | None = None) -> Decimal | None:
    if value in (None, ""):
        return default
    try:
        text = str(value).strip().replace(" ", "").replace("\xa0", "")
        text = re.sub(r"[^0-9,.\-]", "", text)
        if "," in text and "." in text:
            text = text.replace(".", "").replace(",", ".") if text.rfind(",") > text.rfind(".") else text.replace(",", "")
        elif "," in text:
            text = text.replace(",", ".") if len(text) - text.rfind(",") - 1 in {1, 2} else text.replace(",", "")
        return Decimal(text).quantize(Decimal("0.01"))
    except Exception:
        return default


def _quantity(value: object, default: Decimal | None = None) -> Decimal | None:
    money_value = _money(value, None)
    if money_value is not None:
        return Decimal(str(money_value)).quantize(Decimal("0.001"))
    return default


def _field_value(field: object) -> object:
    if not isinstance(field, dict):
        return field
    if field.get("valueObject") is not None:
        return field.get("valueObject")
    if field.get("valueArray") is not None:
        return field.get("valueArray")
    if field.get("valueCurrency") and field["valueCurrency"].get("amount") not in (None, ""):
        return field["valueCurrency"].get("amount")
    for key in ("valueString", "valueNumber", "valueInteger", "valueDate", "content", "value"):
        if field.get(key) not in (None, ""):
            return field.get(key)
    return None


def _item_field(item_object: dict, *names: str) -> object:
    for name in names:
        if name in item_object:
            return _field_value(item_object.get(name))
    return None


def _extract_invoice_data(filename: str, content_type: str | None, content: bytes) -> dict:
    if (settings.INVOICE_EXTRACTION or "").strip().lower() == "claude":
        from app.services.invoice_claude import InvoiceClaudeUnavailable, extract_invoice_with_claude

        try:
            return extract_invoice_with_claude(filename, content_type, content, _normalize_invoice_name)
        except InvoiceClaudeUnavailable as exc:
            logger.warning("Claude could not read invoice %s (%s); falling back to OCR", filename, exc)
    ocr_provider = (settings.OCR_PROVIDER or "mindee").strip().lower()
    logger.info(
        "Invoice OCR selected provider=%s filename=%s size_bytes=%s content_type=%s",
        ocr_provider,
        filename,
        len(content),
        content_type or _guess_invoice_content_type(filename),
    )
    if ocr_provider == "mindee":
        return _extract_invoice_data_with_mindee(filename, content_type, content)
    if ocr_provider == "azure":
        return _extract_invoice_data_with_azure(filename, content_type, content)
    if ocr_provider == "paddleocr":
        return _extract_invoice_data_with_paddleocr(filename, content_type, content)
    if ocr_provider in {"ocrspace", "ocr_space", "ocr.space"}:
        return _extract_invoice_data_with_ocrspace(filename, content_type, content)
    raise InvoiceOCRConfigurationError(
        f"Unsupported OCR provider '{settings.OCR_PROVIDER}'. Configure OCR_PROVIDER=ocrspace, mindee, azure, or paddleocr."
    )


def _extract_invoice_data_with_ocrspace(
    filename: str,
    content_type: str | None,
    content: bytes,
) -> dict:
    api_key = settings.OCR_SPACE_API_KEY.strip()
    api_url = (settings.OCR_SPACE_API_URL or "https://api.ocr.space/parse/image").strip()
    if not api_key:
        raise InvoiceOCRConfigurationError(
            "OCR.space is not configured. Missing: OCR_SPACE_API_KEY."
        )
    if not api_url.startswith("https://"):
        raise InvoiceOCRConfigurationError("OCR_SPACE_API_URL must be a valid HTTPS URL.")

    boundary = f"----IBCOCRSpaceInvoice{uuid4().hex}"
    body = bytearray()

    def add_field(name: str, value: str) -> None:
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        body.extend(value.encode("utf-8"))
        body.extend(b"\r\n")

    add_field("language", "auto")
    add_field("OCREngine", "3")
    add_field("isTable", "true")
    add_field("scale", "true")
    add_field("detectOrientation", "true")
    add_field("isOverlayRequired", "false")
    body.extend(f"--{boundary}\r\n".encode("utf-8"))
    safe_filename = Path(filename).name or "invoice"
    body.extend(
        f'Content-Disposition: form-data; name="file"; filename="{safe_filename}"\r\n'.encode("utf-8")
    )
    body.extend(
        f"Content-Type: {content_type or _guess_invoice_content_type(filename)}\r\n\r\n".encode("utf-8")
    )
    body.extend(content)
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode("utf-8"))

    request = urllib_request.Request(
        api_url,
        data=bytes(body),
        headers={
            "apikey": api_key,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with _urlopen(request, timeout=120) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code in {401, 403}:
            raise InvoiceValidationError("OCR.space authentication failed. Check OCR_SPACE_API_KEY.") from exc
        if exc.code == 413:
            raise InvoiceValidationError("The invoice exceeds the OCR.space file-size limit.") from exc
        if exc.code == 429:
            raise InvoiceValidationError("OCR.space free-tier limit reached. Please try again later.") from exc
        raise InvoiceValidationError("OCR.space could not process the invoice. Please try again.") from exc
    except (URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise InvoiceValidationError("OCR.space could not be reached or returned an invalid response.") from exc

    normalized = _parse_ocrspace_invoice_payload(payload)
    logger.info(
        "OCR.space extraction completed filename=%s chars=%s line_items=%s",
        filename,
        len(str(normalized.get("raw_text") or "")),
        len(normalized.get("invoice_items") or []),
    )
    return normalized


def _parse_ocrspace_invoice_payload(payload: object) -> dict:
    if not isinstance(payload, dict):
        raise InvoiceValidationError("OCR.space returned an invalid response.")

    error_messages = payload.get("ErrorMessage") or payload.get("ErrorDetails")
    if payload.get("IsErroredOnProcessing"):
        raise InvoiceValidationError(_ocrspace_error_message(error_messages))

    parsed_results = payload.get("ParsedResults")
    if not isinstance(parsed_results, list) or not parsed_results:
        raise InvoiceValidationError(_ocrspace_error_message(error_messages))

    page_texts: list[str] = []
    page_errors: list[str] = []
    for page in parsed_results:
        if not isinstance(page, dict):
            continue
        parsed_text = str(page.get("ParsedText") or "").strip()
        if parsed_text:
            page_texts.append(parsed_text)
        elif page.get("ErrorMessage") or page.get("ErrorDetails"):
            page_errors.append(_ocrspace_error_message(page.get("ErrorMessage") or page.get("ErrorDetails")))

    raw_text = "\n\n".join(page_texts).strip()
    if not raw_text:
        raise InvoiceValidationError(
            page_errors[0] if page_errors else "OCR.space could not extract text from this invoice."
        )

    parsed = _parse_invoice_raw_text(raw_text)
    table_items = _extract_invoice_items_from_markdown_tables(raw_text)
    if table_items:
        parsed["invoice_items"] = table_items
        parsed["line_items"] = [
            {
                "description": item["name"],
                "quantity": item["quantity"],
                "unit_price": item["unit_price"],
                "line_total": item["line_total"],
            }
            for item in table_items
        ]
        parsed.pop("parse_warning", None)
    elif not parsed.get("invoice_items"):
        parsed["parse_warning"] = (
            "OCR.space read the document text but no invoice product rows could be identified."
        )

    label_block_tax = _apply_invoice_label_blocks(raw_text, parsed)
    tax_breakdown = label_block_tax or (
        _extract_invoice_tax_breakdown_from_markdown_tables(raw_text)
        or _extract_invoice_tax_breakdown_from_text(
            raw_text,
            subtotal=_money(parsed.get("subtotal"), None),
            tax_total=_money(parsed.get("tax_total"), None),
            grand_total=_money(parsed.get("grand_total"), None),
        )
    )
    if tax_breakdown:
        parsed["tax_breakdown"] = tax_breakdown
        derived_subtotal = _sum_invoice_tax_breakdown_field(tax_breakdown, "taxable_amount")
        derived_tax_total = _sum_invoice_tax_breakdown_field(tax_breakdown, "tax_amount")
        derived_grand_total = _sum_invoice_tax_breakdown_field(tax_breakdown, "gross_amount")
        parsed["subtotal"] = parsed.get("subtotal") or (str(derived_subtotal) if derived_subtotal is not None else "")
        # VAT rates are informational. Sum the monetary VAT amounts printed by
        # the vendor instead of recalculating tax from those percentages.
        parsed["tax_total"] = str(derived_tax_total) if derived_tax_total is not None else (parsed.get("tax_total") or "")
        parsed["grand_total"] = parsed.get("grand_total") or (str(derived_grand_total) if derived_grand_total is not None else "")

    parsed["source"] = "ocrspace_engine_3"
    parsed["raw_text"] = raw_text
    parsed["ocr_exit_code"] = payload.get("OCRExitCode")
    parsed["processing_time_ms"] = payload.get("ProcessingTimeInMilliseconds")
    return parsed


_LABEL_INVOICE_NUMBER = re.compile(
    r"rechnungs?(?:-|\s)?(?:nr|nummer)|invoice\s*(?:no|nr|number|#)|beleg(?:-|\s)?nr", re.IGNORECASE
)
_LABEL_INVOICE_DATE = re.compile(r"rechnungsdatum|invoice\s*date|^datum\b|(?:^|/\s*)date\b", re.IGNORECASE)
_LABEL_NET = re.compile(r"netto|net\s*amount|zwischensumme|subtotal|sub-total", re.IGNORECASE)
_LABEL_TAX = re.compile(r"mwst|ust\b|umsatzsteuer|\bvat\b|\btax\b", re.IGNORECASE)
_LABEL_GROSS = re.compile(r"rechnungsbetrag|gesamtbetrag|endbetrag|amount\s*due|^total|/\s*total|brutto", re.IGNORECASE)
_RATE = re.compile(r"(\d{1,2}(?:[.,]\d{1,2})?)\s*%")


def _invoice_text_blocks(raw_text: str) -> list[list[str]]:
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in raw_text.splitlines():
        cleaned = line.strip().strip("*").strip()
        if not cleaned:
            if current:
                blocks.append(current)
                current = []
            continue
        current.append(cleaned)
    if current:
        blocks.append(current)
    return blocks


def _apply_invoice_label_blocks(raw_text: str, parsed: dict) -> list[dict] | None:
    """OCR often prints a column of labels and then the column of their values as two blocks
    ("Invoice No. / Date / ..." then "RE-2026-01207 / 12.12.2026 / ..."). Pair them line by line
    to fill the invoice number, date, net, VAT and total. Returns a tax breakdown when the net,
    VAT and total were found this way (it replaces a guess made from the raw numbers)."""
    blocks = _invoice_text_blocks(raw_text)
    found: dict[str, str] = {}
    rate: Decimal | None = None
    for labels, values in zip(blocks, blocks[1:]):
        if len(labels) != len(values) or len(labels) < 2:
            continue
        label_hits = sum(
            1 for label in labels
            if any(p.search(label) for p in (_LABEL_INVOICE_NUMBER, _LABEL_INVOICE_DATE, _LABEL_NET, _LABEL_TAX, _LABEL_GROSS))
        )
        if label_hits < 2:
            continue
        for label, value in zip(labels, values):
            if _LABEL_INVOICE_NUMBER.search(label) and re.search(r"\d", value) and "invoice_number" not in found:
                found["invoice_number"] = value.split()[0]
            elif _LABEL_INVOICE_DATE.search(label) and "invoice_date" not in found:
                normalized = _normalize_invoice_date_string(value.split()[0])
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", normalized):
                    found["invoice_date"] = normalized
            elif _LABEL_NET.search(label) and _money(value) is not None:
                found["net"] = value
            elif _LABEL_TAX.search(label) and _money(value) is not None:
                found["tax"] = value
                rate_match = _RATE.search(label)
                if rate_match:
                    rate = Decimal(rate_match.group(1).replace(",", "."))
            elif _LABEL_GROSS.search(label) and _money(value) is not None:
                found["gross"] = value
    current_number = str(parsed.get("invoice_number") or "")
    if found.get("invoice_number") and (not re.search(r"\d", current_number) or len(current_number) < 4):
        parsed["invoice_number"] = found["invoice_number"]
    elif current_number and not re.search(r"\d", current_number):
        parsed["invoice_number"] = None  # a word like "with" picked from running text
    if found.get("invoice_date") and not parsed.get("invoice_date"):
        parsed["invoice_date"] = found["invoice_date"]
    for key in ("vendor_name", "supplier_name"):
        if isinstance(parsed.get(key), str):
            parsed[key] = parsed[key].lstrip("#*> ").strip()
    net, tax = _money(found.get("net")), _money(found.get("tax"))
    gross = _money(found.get("gross")) or _money(parsed.get("grand_total"))
    if net is None or tax is None:
        return None
    parsed["net_total"] = str(net)
    parsed["subtotal"] = str(net)
    parsed["tax_total"] = str(tax)
    if gross is not None:
        parsed["grand_total"] = str(gross)
    return [
        {
            "rate": str(rate.quantize(Decimal("0.001"))) if rate is not None else None,
            "taxable_amount": str(net),
            "tax_amount": str(tax),
            "gross_amount": str(gross if gross is not None else net + tax),
        }
    ]


def _ocrspace_error_message(value: object) -> str:
    if isinstance(value, list):
        detail = " ".join(str(item) for item in value if item)
    else:
        detail = str(value or "").strip()
    return detail or "OCR.space could not process the invoice."


def _extract_invoice_items_from_markdown_tables(raw_text: str) -> list[dict]:
    rows = [line.strip() for line in raw_text.splitlines() if "|" in line]
    items: list[dict] = []
    header: list[str] | None = None
    column_indexes: dict[str, int] | None = None

    for row in rows:
        cells = [cell.strip() for cell in row.strip().strip("|").split("|")]
        if len(cells) < 3:
            continue
        if all(re.fullmatch(r":?-{2,}:?", cell.replace(" ", "")) for cell in cells):
            continue

        detected_indexes = _invoice_markdown_column_indexes(cells)
        if detected_indexes is not None:
            header = cells
            column_indexes = detected_indexes
            continue
        if header is None or column_indexes is None or len(cells) != len(header):
            continue

        description = _clean_markdown_cell(cells[column_indexes["description"]])
        quantity = _quantity(_clean_markdown_cell(cells[column_indexes["quantity"]]), None)
        unit_price = (
            _money(_clean_markdown_cell(cells[column_indexes["unit_price"]]), None)
            if "unit_price" in column_indexes
            else None
        )
        line_total = (
            _money(_clean_markdown_cell(cells[column_indexes["line_total"]]), None)
            if "line_total" in column_indexes
            else None
        )
        if not description or _is_invoice_summary_row(description) or quantity is None or quantity < 0:
            continue
        if line_total is None and unit_price is not None:
            line_total = (quantity * unit_price).quantize(Decimal("0.01"))
        if unit_price is None and line_total is not None and quantity > 0:
            unit_price = (line_total / quantity).quantize(Decimal("0.01"))
        if unit_price is None or line_total is None:
            continue
        items.append(
            {
                "name": description[:255],
                "normalized_name": _normalize_invoice_name(description),
                "quantity": str(quantity),
                "unit_price": str(unit_price),
                "line_total": str(line_total),
            }
        )
    return items


def _invoice_markdown_column_indexes(cells: list[str]) -> dict[str, int] | None:
    normalized_headers = [_normalize_invoice_name(_clean_markdown_cell(cell)) for cell in cells]

    def find_index(aliases: tuple[str, ...], excluded_tokens: set[str] | None = None) -> int | None:
        excluded_tokens = excluded_tokens or set()
        for alias in aliases:
            for index, header in enumerate(normalized_headers):
                if header == alias and not any(token in header for token in excluded_tokens):
                    return index
        for alias in aliases:
            for index, header in enumerate(normalized_headers):
                if alias in header and not any(token in header for token in excluded_tokens):
                    return index
        return None

    description_index = find_index(
        ("item description", "product name", "description", "product", "article", "item"),
        {"item no", "item number", "item code", "product code"},
    )
    quantity_index = find_index(("quantity", "qty", "menge", "units"))
    unit_price_index = find_index(
        ("unit price", "price each", "rate", "preis", "price"),
        {"total", "amount"},
    )
    line_total_index = find_index(("line total", "net amount", "amount", "betrag", "total"))
    if description_index is None or quantity_index is None:
        return None
    if unit_price_index is None and line_total_index is None:
        return None
    indexes = {"description": description_index, "quantity": quantity_index}
    if unit_price_index is not None:
        indexes["unit_price"] = unit_price_index
    if line_total_index is not None:
        indexes["line_total"] = line_total_index
    return indexes


def _clean_markdown_cell(value: str) -> str:
    cleaned = re.sub(r"[*_`]", "", value)
    cleaned = re.sub(r"<br\s*/?>", " ", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip()


def _is_invoice_summary_row(description: str) -> bool:
    return _normalize_invoice_name(description) in {
        "subtotal",
        "sub total",
        "tax",
        "vat",
        "total",
        "grand total",
        "amount due",
        "net total",
    }


def _extract_invoice_tax_breakdown_from_markdown_tables(raw_text: str) -> list[dict]:
    rows = [line.strip() for line in raw_text.splitlines() if "|" in line]
    candidates: list[tuple[int, list[dict]]] = []
    columns: dict[str, int] | None = None
    expected_cell_count = 0
    current_rows: list[dict] = []
    current_score = 0

    def finish_candidate() -> None:
        nonlocal current_rows
        if current_rows:
            candidates.append((current_score, _merge_invoice_tax_rates(current_rows)))
        current_rows = []

    for row in rows:
        cells = [cell.strip() for cell in row.strip().strip("|").split("|")]
        if len(cells) < 2:
            continue
        detected = _invoice_tax_markdown_column_indexes(cells)
        if detected is not None:
            finish_candidate()
            columns = detected
            expected_cell_count = len(cells)
            current_score = (3 if "tax_amount" in detected else 0) + (2 if "taxable_amount" in detected else 0) + (1 if "gross_amount" in detected else 0)
            continue
        if all(re.fullmatch(r":?-{2,}:?", cell.replace(" ", "")) for cell in cells):
            continue
        if columns is None or len(cells) != expected_cell_count:
            continue
        rate = _percentage(_clean_markdown_cell(cells[columns["rate"]]))
        if rate is None or rate < 0 or rate > 100:
            continue
        taxable_amount = _money(_clean_markdown_cell(cells[columns["taxable_amount"]]), None) if "taxable_amount" in columns else None
        tax_amount = _money(_clean_markdown_cell(cells[columns["tax_amount"]]), None) if "tax_amount" in columns else None
        gross_amount = _money(_clean_markdown_cell(cells[columns["gross_amount"]]), None) if "gross_amount" in columns else None
        normalized = _complete_invoice_tax_row(rate, taxable_amount, tax_amount, gross_amount)
        if normalized is not None:
            current_rows.append(normalized)
    finish_candidate()
    if not candidates:
        return []
    candidates.sort(key=lambda candidate: (candidate[0], len(candidate[1])), reverse=True)
    return candidates[0][1]


def _invoice_tax_markdown_column_indexes(cells: list[str]) -> dict[str, int] | None:
    headers = [_normalize_invoice_name(_clean_markdown_cell(cell)) for cell in cells]

    def find(aliases: tuple[str, ...], excluded: set[str] | None = None) -> int | None:
        excluded = excluded or set()
        for alias in aliases:
            for index, header in enumerate(headers):
                if (header == alias or alias in header) and not any(token in header for token in excluded):
                    return index
        return None

    rate_index = find(("tax rate", "vat rate", "tax percent", "vat percent", "steuersatz", "mwst", "ust"))
    if rate_index is None:
        return None
    taxable_index = find(("taxable amount", "net amount", "tax base", "netto", "net"), {"tax"})
    tax_index = find(("tax amount", "vat amount", "steuerbetrag", "mwst betrag", "tax", "vat"), {"rate", "percent", "satz"})
    gross_index = find(("gross amount", "brutto", "gross", "total"), {"tax", "vat"})
    if taxable_index is None and tax_index is None:
        return None
    indexes = {"rate": rate_index}
    if taxable_index is not None:
        indexes["taxable_amount"] = taxable_index
    if tax_index is not None and tax_index != rate_index:
        indexes["tax_amount"] = tax_index
    if gross_index is not None:
        indexes["gross_amount"] = gross_index
    return indexes


def _extract_invoice_tax_breakdown_from_text(
    raw_text: str,
    *,
    subtotal: Decimal | None = None,
    tax_total: Decimal | None = None,
    grand_total: Decimal | None = None,
) -> list[dict]:
    rows: list[dict] = []
    for line in raw_text.splitlines():
        rate_match = re.search(r"(\d{1,2}(?:[.,]\d{1,3})?)\s*%", line)
        if not rate_match:
            continue
        rate = _percentage(rate_match.group(1))
        amounts = [
            value
            for value in (
                _money(match.group(0), None)
                for match in re.finditer(r"(?:EUR|€)?\s*-?\d+[\d.,]*\s*(?:EUR|€)?", line[rate_match.end():])
            )
            if value is not None
        ]
        if rate is None or not amounts:
            continue
        if len(amounts) >= 3:
            taxable_amount, tax_amount, gross_amount = amounts[0], amounts[1], amounts[2]
        elif len(amounts) == 2:
            taxable_amount, tax_amount = amounts[0], amounts[1]
            gross_amount = None
        else:
            taxable_amount = None
            tax_amount = amounts[0]
            gross_amount = None
        normalized = _complete_invoice_tax_row(rate, taxable_amount, tax_amount, gross_amount)
        if normalized is not None:
            rows.append(normalized)
    if len(rows) == 1:
        row = rows[0]
        row["taxable_amount"] = row.get("taxable_amount") or (str(subtotal) if subtotal is not None else None)
        row["tax_amount"] = row.get("tax_amount") or (str(tax_total) if tax_total is not None else None)
        row["gross_amount"] = row.get("gross_amount") or (str(grand_total) if grand_total is not None else None)
    return _merge_invoice_tax_rates(rows)


def _percentage(value: object) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        cleaned = re.sub(r"[^0-9,.\-]", "", str(value)).replace(",", ".")
        return Decimal(cleaned).quantize(Decimal("0.001"))
    except Exception:
        return None


def _complete_invoice_tax_row(
    rate: Decimal,
    taxable_amount: Decimal | None,
    tax_amount: Decimal | None,
    gross_amount: Decimal | None,
) -> dict | None:
    if taxable_amount is None and gross_amount is not None and tax_amount is not None:
        taxable_amount = gross_amount - tax_amount
    if tax_amount is None and taxable_amount is not None:
        tax_amount = (taxable_amount * rate / Decimal("100")).quantize(Decimal("0.01"))
    if gross_amount is None and taxable_amount is not None and tax_amount is not None:
        gross_amount = taxable_amount + tax_amount
    if tax_amount is None:
        return None
    return {
        "rate": str(rate),
        "taxable_amount": str(taxable_amount.quantize(Decimal("0.01"))) if taxable_amount is not None else None,
        "tax_amount": str(tax_amount.quantize(Decimal("0.01"))),
        "gross_amount": str(gross_amount.quantize(Decimal("0.01"))) if gross_amount is not None else None,
    }


def _merge_invoice_tax_rates(rows: list[dict]) -> list[dict]:
    totals: dict[Decimal, dict[str, Decimal | None]] = {}
    for row in rows:
        rate = _percentage(row.get("rate"))
        if rate is None:
            continue
        bucket = totals.setdefault(
            rate,
            {"taxable_amount": None, "tax_amount": None, "gross_amount": None},
        )
        for key in ("taxable_amount", "tax_amount", "gross_amount"):
            value = _money(row.get(key), None)
            if value is not None:
                bucket[key] = (bucket[key] or Decimal("0")) + value
    return [
        {
            "rate": str(rate),
            "taxable_amount": str(values["taxable_amount"].quantize(Decimal("0.01"))) if values["taxable_amount"] is not None else None,
            "tax_amount": str(values["tax_amount"].quantize(Decimal("0.01"))) if values["tax_amount"] is not None else None,
            "gross_amount": str(values["gross_amount"].quantize(Decimal("0.01"))) if values["gross_amount"] is not None else None,
        }
        for rate, values in sorted(totals.items())
    ]


def _sum_invoice_tax_breakdown_field(rows: list[dict], field: str) -> Decimal | None:
    values = [
        value
        for row in rows
        if isinstance(row, dict)
        for value in [_money(row.get(field), None)]
        if value is not None
    ]
    return sum(values, Decimal("0")) if values else None


def _first_invoice_amount(*values: Decimal | None) -> Decimal | None:
    return next((value for value in values if value is not None), None)


def _extract_invoice_data_with_azure(filename: str, content_type: str | None, content: bytes) -> dict:
    ocr_provider = (settings.OCR_PROVIDER or "azure").strip().lower()
    if ocr_provider != "azure":
        raise InvoiceOCRConfigurationError(
            f"Unsupported OCR provider '{settings.OCR_PROVIDER}'. Configure OCR_PROVIDER=azure."
        )
    endpoint = settings.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT.strip()
    api_key = settings.AZURE_DOCUMENT_INTELLIGENCE_KEY.strip()
    model_id = (settings.AZURE_DOCUMENT_INTELLIGENCE_MODEL or "prebuilt-invoice").strip()
    api_version = settings.AZURE_DOCUMENT_INTELLIGENCE_API_VERSION.strip() or "2023-07-31"
    missing = []
    if not endpoint:
        missing.append("AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT")
    if not api_key:
        missing.append("AZURE_DOCUMENT_INTELLIGENCE_KEY")
    if not model_id:
        missing.append("AZURE_DOCUMENT_INTELLIGENCE_MODEL")
    if missing:
        raise InvoiceOCRConfigurationError(
            "Azure Document Intelligence is not configured. Missing: " + ", ".join(missing) + "."
        )

    base_endpoint = endpoint.rstrip("/")
    if not base_endpoint.endswith("/formrecognizer"):
        base_endpoint = f"{base_endpoint}/formrecognizer"
    analyze_url = f"{base_endpoint}/documentModels/{model_id}:analyze?api-version={api_version}"
    request = urllib_request.Request(
        analyze_url,
        data=content,
        headers={
            "Ocp-Apim-Subscription-Key": api_key,
            "Content-Type": content_type or _guess_invoice_content_type(filename),
        },
        method="POST",
    )
    try:
        with _urlopen(request, timeout=60) as response:
            operation_location = response.headers.get("operation-location")
    except (HTTPError, URLError, TimeoutError) as exc:
        raise InvoiceValidationError("Invoice could not be read. Please upload a clearer file or enter details manually later.") from exc
    if not operation_location:
        raise InvoiceValidationError("Azure OCR did not return an operation status URL.")

    for _ in range(60):
        poll_request = urllib_request.Request(
            operation_location,
            headers={"Ocp-Apim-Subscription-Key": api_key},
            method="GET",
        )
        try:
            with _urlopen(poll_request, timeout=60) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
            raise InvoiceValidationError("Invoice could not be read. Please upload a clearer file or enter details manually later.") from exc
        ocr_status = str(payload.get("status") or "").lower()
        if ocr_status == "succeeded":
            return _parse_azure_invoice_payload(payload)
        if ocr_status == "failed":
            raise InvoiceValidationError("Invoice could not be read. Please upload a clearer file or enter details manually later.")
        time_module.sleep(1)
    raise InvoiceValidationError("Invoice OCR timed out. Please try again.")


_paddleocr_engine = None


def _get_paddleocr_engine():
    global _paddleocr_engine
    if _paddleocr_engine is None:
        import os as _os
        _os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
        from paddleocr import PaddleOCR
        _paddleocr_engine = PaddleOCR(use_textline_orientation=True, lang="en")
    return _paddleocr_engine


def _try_pdfplumber(content: bytes, min_chars: int = 50) -> str | None:
    try:
        import pdfplumber
        import io
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            pages_text = [page.extract_text() or "" for page in pdf.pages]
        raw = "\n".join(pages_text).strip()
        if len(raw) >= min_chars:
            return raw
    except Exception:
        pass
    return None


def _extract_invoice_data_with_paddleocr(filename: str, content_type: str | None, content: bytes) -> dict:
    import tempfile
    import os

    effective_type = content_type or _guess_invoice_content_type(filename)
    is_pdf = effective_type == "application/pdf" or filename.lower().endswith(".pdf")

    if is_pdf:
        plumber_text = _try_pdfplumber(content)
        if plumber_text:
            logger.info(
                "pdfplumber extracted text from digital PDF filename=%s chars=%s",
                filename,
                len(plumber_text),
            )
            parsed = _parse_invoice_raw_text(plumber_text)
            parsed["source"] = "pdfplumber"
            parsed["raw_text"] = plumber_text
            return parsed

    images: list[str] = []
    tmp_files: list[str] = []

    try:
        if is_pdf:
            try:
                from pdf2image import convert_from_bytes
                pil_images = convert_from_bytes(content, dpi=300)
                for idx, img in enumerate(pil_images):
                    tmp_path = tempfile.mktemp(suffix=f"_page{idx}.png")
                    img.save(tmp_path, "PNG")
                    images.append(tmp_path)
                    tmp_files.append(tmp_path)
            except ImportError:
                raise InvoiceOCRConfigurationError(
                    "pdf2image is required for PDF invoice OCR. Install with: pip install pdf2image"
                )
            except Exception as exc:
                raise InvoiceValidationError(
                    "Could not convert PDF to images. Please upload a clearer file."
                ) from exc
        else:
            tmp_path = tempfile.mktemp(suffix=os.path.splitext(filename)[1] or ".png")
            with open(tmp_path, "wb") as f:
                f.write(content)
            images.append(tmp_path)
            tmp_files.append(tmp_path)

        if not images:
            raise InvoiceValidationError("No images could be extracted from the invoice file.")

        ocr = _get_paddleocr_engine()
        all_text_lines: list[str] = []

        for img_path in images:
            for result in ocr.predict(img_path):
                texts = result.get("rec_texts", [])
                polys = result.get("dt_polys", [])
                if not texts:
                    continue
                page_lines: list[tuple[float, str]] = []
                for i, text in enumerate(texts):
                    text = str(text).strip()
                    if not text:
                        continue
                    y_coord = float(polys[i][0][1]) if i < len(polys) and len(polys[i]) > 0 else 0
                    page_lines.append((y_coord, text))
                page_lines.sort(key=lambda x: x[0])
                all_text_lines.extend(text for _, text in page_lines)

        raw_text = "\n".join(all_text_lines)
        if not raw_text.strip():
            raise InvoiceValidationError(
                "OCR could not extract any text from the invoice. Please upload a clearer file."
            )

        logger.info(
            "PaddleOCR extraction completed filename=%s lines=%s chars=%s",
            filename,
            len(all_text_lines),
            len(raw_text),
        )

        parsed = _parse_invoice_raw_text(raw_text)
        parsed["source"] = "paddleocr"
        parsed["raw_text"] = raw_text
        return parsed

    finally:
        for tmp_path in tmp_files:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def _extract_invoice_data_with_mindee(filename: str, content_type: str | None, content: bytes) -> dict:
    api_key = settings.MINDEE_API_KEY.strip()
    model_id = settings.MINDEE_MODEL_ID.strip()
    enqueue_url = (settings.MINDEE_API_URL or "https://api-v2.mindee.net/v2/products/extraction/enqueue").strip()
    missing = []
    if not api_key:
        missing.append("MINDEE_API_KEY")
    if not model_id:
        missing.append("MINDEE_MODEL_ID")
    if missing:
        raise InvoiceOCRConfigurationError(
            "Mindee OCR is not configured. Missing: " + ", ".join(missing) + "."
        )
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", model_id):
        raise InvoiceOCRConfigurationError("Mindee model ID is missing or invalid.")
    if not enqueue_url.startswith("https://"):
        raise InvoiceOCRConfigurationError("Mindee API URL must be a valid HTTPS URL.")

    logger.info(
        "Mindee request started filename=%s size_bytes=%s model_id_present=%s",
        filename,
        len(content),
        bool(model_id),
    )
    enqueue_payload = _post_mindee_multipart(enqueue_url, api_key, model_id, filename, content_type, content)
    job = enqueue_payload.get("job") if isinstance(enqueue_payload, dict) else None
    if not isinstance(job, dict):
        raise InvoiceValidationError("Mindee API error: no prediction job was returned.")
    job_id = str(job.get("id") or "")
    polling_url = str(job.get("polling_url") or "")
    result_url = str(job.get("result_url") or "")
    if not job_id and not polling_url:
        raise InvoiceValidationError("Mindee API error: no polling URL was returned.")

    result_payload = _poll_mindee_result(api_key, polling_url, result_url, job_id)
    normalized = _parse_mindee_invoice_payload(result_payload)
    logger.info("Mindee request completed filename=%s", filename)
    parsed_field_count = sum(
        1
        for key in ("invoice_number", "invoice_date", "supplier_name", "subtotal", "tax_total", "grand_total")
        if normalized.get(key)
    ) + len(normalized.get("invoice_items") or [])
    logger.info(
        "Mindee parsed invoice field count=%s line_item_count=%s filename=%s",
        parsed_field_count,
        len(normalized.get("invoice_items") or []),
        filename,
    )
    return normalized


def _post_mindee_multipart(
    enqueue_url: str,
    api_key: str,
    model_id: str,
    filename: str,
    content_type: str | None,
    content: bytes,
) -> dict:
    boundary = f"----IBCMindeeInvoiceOCR{uuid4().hex}"
    body = bytearray()

    def add_field(name: str, value: str) -> None:
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        body.extend(value.encode("utf-8"))
        body.extend(b"\r\n")

    add_field("model_id", model_id)
    add_field("raw_text", "true")
    add_field("confidence", "true")
    body.extend(f"--{boundary}\r\n".encode("utf-8"))
    safe_filename = Path(filename).name or "invoice"
    body.extend(
        f'Content-Disposition: form-data; name="file"; filename="{safe_filename}"\r\n'.encode("utf-8")
    )
    body.extend(f"Content-Type: {content_type or _guess_invoice_content_type(filename)}\r\n\r\n".encode("utf-8"))
    body.extend(content)
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode("utf-8"))

    request = urllib_request.Request(
        enqueue_url,
        data=bytes(body),
        headers={
            "Authorization": api_key,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with _urlopen(request, timeout=90) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        raise _mindee_http_error(exc) from exc
    except (URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.info("Mindee request failed filename=%s", filename)
        raise InvoiceValidationError("Mindee API error. Please try again or upload a clearer file.") from exc


def _poll_mindee_result(api_key: str, polling_url: str, result_url: str, job_id: str) -> dict:
    current_polling_url = _mindee_polling_url(polling_url, job_id)
    current_result_url = result_url
    for _ in range(80):
        poll_request = urllib_request.Request(
            current_polling_url,
            headers={"Authorization": api_key, "Accept": "application/json"},
            method="GET",
        )
        try:
            with _urlopen(poll_request, timeout=60) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            raise _mindee_http_error(exc) from exc
        except (URLError, TimeoutError, json.JSONDecodeError) as exc:
            raise InvoiceValidationError("Mindee API polling failed. Please try again.") from exc
        job = payload.get("job") if isinstance(payload, dict) else None
        if not isinstance(job, dict):
            raise InvoiceValidationError("Mindee API error: no prediction job status was returned.")
        status_value = str(job.get("status") or "").lower()
        if status_value == "failed":
            raise InvoiceValidationError("Mindee API error: document processing failed.")
        current_result_url = str(job.get("result_url") or current_result_url or "")
        if status_value == "processed":
            if not current_result_url:
                raise InvoiceValidationError("Mindee API error: no prediction result URL was returned.")
            return _get_mindee_result(api_key, current_result_url)
        time_module.sleep(1.5)
    raise InvoiceValidationError("Mindee OCR timed out. Please try again.")


def _mindee_polling_url(polling_url: str, job_id: str) -> str:
    url = polling_url or f"https://api-v2.mindee.net/v2/jobs/{job_id}"
    separator = "&" if "?" in url else "?"
    return url if "redirect=" in url else f"{url}{separator}redirect=false"


def _get_mindee_result(api_key: str, result_url: str) -> dict:
    request = urllib_request.Request(
        result_url,
        headers={"Authorization": api_key, "Accept": "application/json"},
        method="GET",
    )
    try:
        with _urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        raise _mindee_http_error(exc) from exc
    except (URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise InvoiceValidationError("Mindee API result retrieval failed. Please try again.") from exc


def _mindee_http_error(exc: HTTPError) -> InvoiceValidationError:
    detail = ""
    try:
        payload = json.loads(exc.read().decode("utf-8"))
        detail = _mindee_error_detail(payload)
    except Exception:
        detail = ""
    if exc.code in {401, 403}:
        return InvoiceValidationError("Mindee authentication error. Check MINDEE_API_KEY.")
    if exc.code == 404:
        return InvoiceValidationError("Mindee model or result was not found. Check MINDEE_MODEL_ID.")
    if exc.code == 422:
        return InvoiceValidationError(detail or "Mindee API rejected the request. Check model ID and uploaded file.")
    return InvoiceValidationError(detail or "Mindee API error. Please try again.")


def _mindee_error_detail(payload: object) -> str:
    if not isinstance(payload, dict):
        return ""
    error = payload.get("error")
    if isinstance(error, dict):
        return str(error.get("detail") or error.get("title") or "")
    detail = payload.get("detail")
    if isinstance(detail, str):
        return detail
    if isinstance(detail, list):
        return " ".join(str(item.get("msg") if isinstance(item, dict) else item) for item in detail)
    return ""


def _guess_invoice_content_type(filename: str) -> str:
    lowered = filename.lower()
    if lowered.endswith(".pdf"):
        return "application/pdf"
    if lowered.endswith(".png"):
        return "image/png"
    return "image/jpeg"


def _parse_azure_invoice_payload(payload: dict) -> dict:
    analyze_result = payload.get("analyzeResult") or {}
    documents = analyze_result.get("documents") or analyze_result.get("documentResults") or []
    fields = documents[0].get("fields") if documents and isinstance(documents[0], dict) else {}
    items = []
    for raw_item in _field_value(fields.get("Items") or fields.get("items")) or []:
        item_value = _field_value(raw_item)
        item_object = item_value if isinstance(item_value, dict) else {}
        description = str(_item_field(item_object, "Description", "Name", "ProductCode", "ItemCode", "Item") or "")
        quantity = _quantity(_item_field(item_object, "Quantity", "Qty"), Decimal("0"))
        unit_price = _money(_item_field(item_object, "UnitPrice", "Price"), None)
        line_total = _money(_item_field(item_object, "Amount", "LineTotal", "TotalPrice"), None)
        if unit_price is None and line_total is not None and quantity not in (None, Decimal("0")):
            unit_price = (line_total / quantity).quantize(Decimal("0.01"))
        if line_total is None and unit_price is not None and quantity is not None:
            line_total = (unit_price * quantity).quantize(Decimal("0.01"))
        if not description and quantity in (None, Decimal("0")) and line_total is None:
            continue
        items.append(
            {
                "name": description or "Unrecognized invoice item",
                "normalized_name": _normalize_invoice_name(description),
                "quantity": str(quantity or Decimal("0")),
                "unit_price": str(unit_price or Decimal("0.00")),
                "line_total": str(line_total or Decimal("0.00")),
            }
        )
    return {
        "source": "azure_document_intelligence",
        "raw_payload": payload,
        "raw_text": analyze_result.get("content") or "",
        "invoice_number": _field_value(fields.get("InvoiceId") or fields.get("InvoiceNumber")),
        "invoice_date": _field_value(fields.get("InvoiceDate")),
        "vendor_name": _field_value(fields.get("VendorName") or fields.get("SupplierName")),
        "supplier_name": _field_value(fields.get("VendorName") or fields.get("SupplierName")),
        "net_total": str(_money(_field_value(fields.get("SubTotal") or fields.get("Subtotal")), None) or ""),
        "subtotal": str(_money(_field_value(fields.get("SubTotal") or fields.get("Subtotal")), None) or ""),
        "tax_total": str(_money(_field_value(fields.get("TotalTax") or fields.get("TaxTotal")), None) or ""),
        "grand_total": str(_money(_field_value(fields.get("InvoiceTotal") or fields.get("AmountDue") or fields.get("Total")), None) or ""),
        "line_items": [
            {
                "description": item["name"],
                "quantity": item["quantity"],
                "unit_price": item["unit_price"],
                "line_total": item["line_total"],
            }
            for item in items
        ],
        "invoice_items": items,
    }


def _parse_mindee_invoice_payload(payload: dict) -> dict:
    inference = payload.get("inference") if isinstance(payload, dict) else None
    if not isinstance(inference, dict):
        raise InvoiceValidationError("Mindee API error: no prediction returned.")
    result = inference.get("result")
    if not isinstance(result, dict):
        raise InvoiceValidationError("Mindee API error: no prediction result returned.")
    fields = result.get("fields")
    if not isinstance(fields, dict):
        raise InvoiceValidationError("Mindee API error: no invoice fields found in prediction.")

    raw_text = _mindee_raw_text(result)
    if not fields and not raw_text:
        raise InvoiceValidationError("Mindee prediction returned but no invoice fields were found.")

    invoice_number = _mindee_field_value(fields, "invoice_number", "invoice_id", "document_id", "number")
    invoice_date = _mindee_field_value(fields, "invoice_date", "date", "issue_date", "document_date")
    supplier_name = _mindee_field_value(fields, "vendor_name", "supplier_name", "supplier", "vendor", "merchant_name")
    subtotal = _money(_mindee_field_value(fields, "net_total", "subtotal", "sub_total", "net_amount", "net", "total_net"), None)
    tax_total = _money(_mindee_field_value(fields, "tax_total", "total_tax", "vat", "vat_total", "tax", "total_vat"), None)
    grand_total = _money(_mindee_field_value(fields, "grand_total", "total", "total_amount", "invoice_total", "amount_due"), None)
    currency = str(_mindee_field_value(fields, "currency", "locale_currency") or "EUR")[:3].upper()
    if currency in {"€", ""}:
        currency = "EUR"
    items = _mindee_line_items(fields)
    if raw_text:
        raw_text_data = _parse_invoice_raw_text(raw_text)
        raw_text_items = raw_text_data.get("invoice_items") or []
        expected_line_total = subtotal
        if expected_line_total is None and grand_total is not None and tax_total is not None:
            expected_line_total = grand_total - tax_total
        if _raw_text_line_items_are_better(items, raw_text_items, expected_line_total):
            logger.info(
                "Mindee line items repaired from raw OCR text structured_count=%s raw_count=%s",
                len(items),
                len(raw_text_items),
            )
            items = raw_text_items

    parse_warning = None
    if not any([invoice_number, invoice_date, supplier_name, subtotal, tax_total, grand_total, items]):
        if raw_text:
            fallback = _parse_invoice_raw_text(raw_text)
            fallback["source"] = "mindee"
            fallback["raw_payload"] = payload
            fallback["raw_text"] = raw_text
            fallback["parse_warning"] = fallback.get("parse_warning") or "Mindee returned raw OCR text but no invoice fields were found."
            return fallback
        parse_warning = "Mindee prediction returned but no invoice fields were found."
    elif not items:
        parse_warning = "Mindee invoice fields were found, but no line items were found."

    if not raw_text:
        raw_text = _mindee_safe_field_summary(fields)

    return {
        "source": "mindee",
        "raw_payload": payload,
        "raw_text": raw_text,
        "invoice_number": invoice_number,
        "invoice_date": invoice_date,
        "vendor_name": supplier_name,
        "supplier_name": supplier_name,
        "currency": currency,
        "net_total": str(subtotal or ""),
        "subtotal": str(subtotal or ""),
        "tax_total": str(tax_total if tax_total is not None else ""),
        "grand_total": str(grand_total or ""),
        "line_items": [
            {
                "description": item["name"],
                "quantity": item["quantity"],
                "unit_price": item["unit_price"],
                "line_total": item["line_total"],
            }
            for item in items
        ],
        "invoice_items": items,
        "parse_warning": parse_warning,
    }


def _mindee_raw_text(result: dict) -> str:
    raw_text = result.get("raw_text") or result.get("rawText")
    if isinstance(raw_text, str):
        return raw_text.strip()
    if not isinstance(raw_text, dict):
        return ""
    pages = raw_text.get("pages") or []
    return "\n".join(
        str(page.get("content") or "")
        for page in pages
        if isinstance(page, dict)
    ).strip()


def _mindee_field_value(fields: dict, *aliases: str) -> object:
    field = _mindee_field(fields, *aliases)
    return _mindee_value(field)


def _mindee_field(fields: dict, *aliases: str) -> object:
    normalized_aliases = {_normalize_mindee_key(alias) for alias in aliases}
    for key, value in fields.items():
        if _normalize_mindee_key(str(key)) in normalized_aliases:
            return value
    return None


def _normalize_mindee_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def _mindee_value(field: object) -> object:
    if field in (None, ""):
        return None
    if isinstance(field, (str, int, float, Decimal, bool)):
        return field
    if isinstance(field, list):
        return [_mindee_value(item) for item in field]
    if not isinstance(field, dict):
        return field
    for key in ("value", "content", "text"):
        value = field.get(key)
        if value not in (None, ""):
            if isinstance(value, dict) and "amount" in value:
                return value.get("amount")
            return value
    for key in ("values", "items"):
        value = field.get(key)
        if value not in (None, ""):
            return value
    if "fields" in field:
        return field.get("fields")
    return None


def _mindee_line_items(fields: dict) -> list[dict]:
    line_field = _mindee_field(fields, "line_items", "lineitems", "items", "products", "invoice_lines", "lines")
    raw_items = _mindee_list_items(line_field)
    items: list[dict] = []
    for raw_item in raw_items:
        item_fields = _mindee_item_fields(raw_item)
        if not item_fields:
            continue
        description = _clean_invoice_line_description(
            _mindee_field_value(item_fields, "description", "item_description", "product", "name", "item")
        )
        quantity = _quantity(_mindee_field_value(item_fields, "quantity", "qty"), None)
        unit_price = _money(_mindee_field_value(item_fields, "unit_price", "unitprice", "price", "unit_cost"), None)
        line_total = _money(_mindee_field_value(item_fields, "line_total", "linetotal", "total", "amount", "total_amount"), None)
        logger.info(
            "Mindee extracted invoice line description=%s quantity=%s unit_price=%s total_amount=%s",
            description,
            quantity,
            unit_price,
            line_total,
        )
        if unit_price is None and line_total is not None and quantity not in (None, Decimal("0")):
            unit_price = (line_total / quantity).quantize(Decimal("0.01"))
        if line_total is None and unit_price is not None and quantity is not None:
            line_total = (unit_price * quantity).quantize(Decimal("0.01"))
        if not description and quantity is None and line_total is None:
            continue
        items.append(
            {
                "name": description or "Unrecognized invoice item",
                "normalized_name": _normalize_invoice_name(description),
                "quantity": str(quantity or Decimal("0")),
                "unit_price": str(unit_price or Decimal("0.00")),
                "line_total": str(line_total or Decimal("0.00")),
            }
        )
    return items


def _clean_invoice_line_description(value: object) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    parts = [" ".join(part.split()) for part in re.split(r"[\r\n]+", text) if part.strip()]
    if not parts:
        return ""
    # Mindee can return duplicated product/display names in one line. Keep the most specific part.
    best = max(parts, key=lambda part: (len(_package_size_tokens(_normalize_invoice_name(part))), len(part)))
    return best[:255]


def _mindee_list_items(field: object) -> list[object]:
    if field is None:
        return []
    if isinstance(field, list):
        return field
    if isinstance(field, dict):
        for key in ("items", "values"):
            value = field.get(key)
            if isinstance(value, list):
                return value
        value = field.get("value")
        if isinstance(value, list):
            return value
    return []


def _mindee_item_fields(item: object) -> dict:
    if not isinstance(item, dict):
        return {}
    for key in ("fields", "value"):
        value = item.get(key)
        if isinstance(value, dict):
            return value
    return item


def _mindee_safe_field_summary(fields: dict) -> str:
    summary_lines = ["Mindee parsed fields:"]
    for key, value in fields.items():
        extracted = _mindee_value(value)
        if isinstance(extracted, (dict, list)):
            extracted = "[structured value]"
        if extracted not in (None, ""):
            summary_lines.append(f"{key}: {extracted}")
    return "\n".join(summary_lines)


def _raw_text_line_items_are_better(
    structured_items: list[dict],
    raw_text_items: list[dict],
    expected_total: Decimal | None,
) -> bool:
    if not raw_text_items:
        return False
    if not structured_items:
        return True
    if len(raw_text_items) > len(structured_items):
        return True
    raw_package_score = sum(len(_package_size_tokens(_normalize_invoice_name(str(item.get("name") or "")))) for item in raw_text_items)
    structured_package_score = sum(len(_package_size_tokens(_normalize_invoice_name(str(item.get("name") or "")))) for item in structured_items)
    raw_total = _invoice_items_line_total(raw_text_items)
    structured_total = _invoice_items_line_total(structured_items)
    if expected_total is not None and raw_total is not None and structured_total is not None:
        raw_delta = abs(raw_total - expected_total)
        structured_delta = abs(structured_total - expected_total)
        if raw_delta + INVOICE_TOLERANCE < structured_delta:
            return True
    return raw_package_score > structured_package_score and len(raw_text_items) >= len(structured_items)


def _invoice_items_line_total(items: list[dict]) -> Decimal | None:
    total = Decimal("0.00")
    found = False
    for item in items:
        line_total = _money(item.get("line_total"), None)
        if line_total is None:
            continue
        total += line_total
        found = True
    return total if found else None


def _parse_invoice_raw_text(raw_text: str) -> dict:
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    compact_text = "\n".join(lines)
    invoice_number = _extract_labeled_text(
        compact_text,
        [
            r"invoice\s*(?:no|number|#)",
            r"rechnung\s*nr\.?",
            r"rechnungsnummer",
        ],
        r"([A-Z0-9][A-Z0-9\-\/\.]{1,40})",
    )
    invoice_date = _extract_invoice_date_from_text(
        compact_text,
        [
            r"invoice\s*date",
            r"date",
            r"rechnungsdatum",
        ],
    )
    subtotal = _extract_labeled_money(
        compact_text,
        [
            r"net(?:\s*total)?",
            r"netto",
            r"subtotal",
            r"sub\s*total",
            r"zwischensumme",
        ],
    )
    tax_total = _extract_labeled_money(
        compact_text,
        [
            r"vat",
            r"tax",
            r"mwst\.?",
            r"ust\.?",
        ],
    )
    grand_total = _extract_labeled_money(
        compact_text,
        [
            r"grand\s*total",
            r"invoice\s*total",
            r"amount\s*due",
            r"total",
            r"betrag",
            r"gesamtbetrag",
        ],
    )
    tax_breakdown = (
        _extract_invoice_tax_breakdown_from_markdown_tables(compact_text)
        or _extract_invoice_tax_breakdown_from_text(
            compact_text,
            subtotal=subtotal,
            tax_total=tax_total,
            grand_total=grand_total,
        )
    )
    stated_tax_total = _sum_invoice_tax_breakdown_field(tax_breakdown, "tax_amount")
    if stated_tax_total is not None:
        tax_total = stated_tax_total
    vendor_name = _extract_vendor_name(lines)
    currency = "EUR" if re.search(r"\bEUR\b|€", raw_text, flags=re.IGNORECASE) else "EUR"
    invoice_items = _extract_invoice_line_items(lines)
    parse_warning = None
    if not any([invoice_number, invoice_date, vendor_name, subtotal, tax_total, grand_total, invoice_items]):
        parse_warning = "OCR text extracted but invoice fields could not be parsed."
    elif not invoice_items:
        parse_warning = "OCR text extracted, but line items could not be confidently parsed."

    return {
        "source": "raw_text_heuristics",
        "invoice_number": invoice_number,
        "invoice_date": invoice_date,
        "vendor_name": vendor_name,
        "supplier_name": vendor_name,
        "currency": currency,
        "net_total": str(subtotal or ""),
        "subtotal": str(subtotal or ""),
        "tax_total": str(tax_total if tax_total is not None else ""),
        "grand_total": str(grand_total or ""),
        "tax_breakdown": tax_breakdown,
        "line_items": [
            {
                "description": item["name"],
                "quantity": item["quantity"],
                "unit_price": item["unit_price"],
                "line_total": item["line_total"],
            }
            for item in invoice_items
        ],
        "invoice_items": invoice_items,
        "parse_warning": parse_warning,
    }


def _extract_labeled_text(text: str, labels: list[str], value_pattern: str) -> str | None:
    for label in labels:
        match = re.search(
            rf"(?:{label})\s*(?:[:#\-]|\s)\s*{value_pattern}",
            text,
            flags=re.IGNORECASE,
        )
        if match:
            return str(match.group(1)).strip()
    return None


def _extract_invoice_date_from_text(text: str, labels: list[str]) -> str | None:
    date_pattern = r"(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})"
    for label in labels:
        match = re.search(
            rf"(?:{label})\s*(?:[:#\-]|\s)\s*{date_pattern}",
            text,
            flags=re.IGNORECASE,
        )
        if match:
            return _normalize_invoice_date_string(match.group(1))
    return None


def _normalize_invoice_date_string(value: str) -> str:
    cleaned = value.strip().replace("/", "-").replace(".", "-")
    parts = cleaned.split("-")
    if len(parts) != 3:
        return value
    if len(parts[0]) == 4:
        year, month, day = parts
    else:
        day, month, year = parts
    if len(year) == 2:
        year = f"20{year}"
    try:
        return date(int(year), int(month), int(day)).isoformat()
    except ValueError:
        return value


def _extract_labeled_money(text: str, labels: list[str]) -> Decimal | None:
    matches: list[Decimal] = []
    lines = text.splitlines()
    amount_pattern = re.compile(
        r"(?:EUR|€)?\s*-?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s*(?:EUR|€)?",
        flags=re.IGNORECASE,
    )
    for index, line in enumerate(lines):
        for label in labels:
            label_match = re.search(rf"(?:{label})", line, flags=re.IGNORECASE)
            if not label_match:
                continue
            tail = line[label_match.end():]
            # A percentage next to VAT/TAX is a rate, never the monetary tax amount.
            tail = re.sub(r"^\s*\d{1,2}(?:[.,]\d{1,3})?\s*%", "", tail)
            amount_matches = list(amount_pattern.finditer(tail))
            if not amount_matches and index + 1 < len(lines):
                amount_matches = list(amount_pattern.finditer(lines[index + 1]))
            if not amount_matches:
                continue
            value = _money(amount_matches[-1].group(0), None)
            if value is not None:
                matches.append(value)
    return matches[-1] if matches else None


def _extract_vendor_name(lines: list[str]) -> str | None:
    skip_words = {"invoice", "rechnung", "tax invoice", "delivery note"}
    for line in lines[:8]:
        cleaned = re.sub(r"\s+", " ", line).strip(" :-")
        if not cleaned or cleaned.lower() in skip_words:
            continue
        if re.search(r"(invoice|rechnung|date|total|vat|tax|eur|€)", cleaned, flags=re.IGNORECASE):
            continue
        if len(cleaned) > 2 and re.search(r"[A-Za-z]", cleaned):
            return cleaned[:255]
    return None


def _extract_invoice_line_items(lines: list[str]) -> list[dict]:
    money_pat = r"-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|-?\d+[.,]\d{2}"
    single_line_pattern = re.compile(
        rf"^(?:(\d+)\s+)?(?P<description>[A-Za-z][A-Za-z0-9\s.,/&()\-]{{2,}}?)\s+"
        rf"(?P<quantity>\d+(?:[.,]\d{{1,3}})?)\s+"
        rf"(?P<unit_price>{money_pat})\s*(?:EUR|€)?\s+"
        rf"(?P<line_total>{money_pat})\s*(?:EUR|€)?$",
        flags=re.IGNORECASE,
    )
    desc_qty_pattern = re.compile(
        r"^(?:\d+\s+)?(?P<description>[A-Za-z][A-Za-z0-9\s.,/&()\-]{2,}?)\s+"
        r"(?P<quantity>\d+(?:[.,]\d{1,3})?)$"
    )
    desc_only_pattern = re.compile(
        r"^(?:\d+\s+)?(?P<description>[A-Za-z][A-Za-z0-9\s.,/&()\-]{2,})$"
    )
    prices_pattern = re.compile(
        rf"^(?P<unit_price>{money_pat})\s*(?:EUR|€)?\s+(?P<line_total>{money_pat})\s*(?:EUR|€)?$",
        flags=re.IGNORECASE,
    )
    qty_prices_pattern = re.compile(
        rf"^(?P<quantity>\d+(?:[.,]\d{{1,3}})?)\s+(?P<unit_price>{money_pat})\s*(?:EUR|€)?\s+(?P<line_total>{money_pat})\s*(?:EUR|€)?$",
        flags=re.IGNORECASE,
    )

    skip_words = {"invoice", "rechnung", "subtotal", "sub total", "total", "vat", "tax", "mwst", "ust",
                  "netto", "brutto", "gesamt", "betrag", "zwischensumme", "pos", "artikel", "menge",
                  "preis", "description", "quantity", "amount", "price", "item", "date", "number"}

    def _is_skip(text: str) -> bool:
        return any(word in text.lower() for word in skip_words)

    def _make_item(desc: str, qty: Decimal | None, up: Decimal | None, lt: Decimal | None) -> dict | None:
        if not desc or qty is None or lt is None:
            return None
        if up is None and qty != Decimal("0"):
            up = (lt / qty).quantize(Decimal("0.01"))
        return {
            "name": desc[:255],
            "normalized_name": _normalize_invoice_name(desc),
            "quantity": str(qty),
            "unit_price": str(up or Decimal("0.00")),
            "line_total": str(lt),
        }

    items: list[dict] = []
    consumed: set[int] = set()

    i = 0
    while i < len(lines):
        if _is_skip(lines[i]) or i in consumed:
            i += 1
            continue
        stripped = lines[i].strip()

        match = single_line_pattern.match(stripped)
        if match:
            item = _make_item(
                " ".join(match.group("description").split()),
                _quantity(match.group("quantity"), None),
                _money(match.group("unit_price"), None),
                _money(match.group("line_total"), None),
            )
            if item:
                items.append(item)
                consumed.add(i)
                i += 1
                continue

        if i < len(lines) - 1 and i + 1 not in consumed:
            next_stripped = lines[i + 1].strip()
            desc_match = desc_qty_pattern.match(stripped)
            if desc_match:
                price_match = prices_pattern.match(next_stripped)
                if price_match:
                    item = _make_item(
                        " ".join(desc_match.group("description").split()),
                        _quantity(desc_match.group("quantity"), None),
                        _money(price_match.group("unit_price"), None),
                        _money(price_match.group("line_total"), None),
                    )
                    if item:
                        items.append(item)
                        consumed.update({i, i + 1})
                        i += 2
                        continue

            desc_only_match = desc_only_pattern.match(stripped)
            if desc_only_match and not _is_skip(next_stripped):
                qty_price_match = qty_prices_pattern.match(next_stripped)
                if qty_price_match:
                    item = _make_item(
                        " ".join(desc_only_match.group("description").split()),
                        _quantity(qty_price_match.group("quantity"), None),
                        _money(qty_price_match.group("unit_price"), None),
                        _money(qty_price_match.group("line_total"), None),
                    )
                    if item:
                        items.append(item)
                        consumed.update({i, i + 1})
                        i += 2
                        continue

        i += 1

    return items


def _apply_invoice_ocr_and_validation(
    db: Session,
    invoice: WarehouseVendorInvoice,
    po: WarehouseVendorPurchaseOrder,
    ocr_data: dict,
) -> None:
    invoice.raw_ocr_json = ocr_data
    invoice.status = WarehouseVendorInvoiceStatus.OCR_PROCESSED.value
    invoice.invoice_number = str(ocr_data.get("invoice_number") or "")[:120] or None
    invoice.invoice_date = _parse_invoice_date(ocr_data.get("invoice_date"))
    invoice.supplier_name = str(ocr_data.get("supplier_name") or "")[:255] or None
    invoice.currency = str(ocr_data.get("currency") or po.currency or "EUR")[:3]
    invoice.subtotal = _money(ocr_data.get("subtotal"), None)
    invoice.tax_total = _money(ocr_data.get("tax_total"), None)
    invoice.grand_total = _money(ocr_data.get("grand_total"), None)
    invoice.tax_breakdown = [
        row
        for row in (ocr_data.get("tax_breakdown") or [])
        if isinstance(row, dict)
    ] or None

    po_items = list(po.items)
    available_po_items = list(po_items)
    for invoice_item in ocr_data.get("invoice_items") or []:
        match = _match_invoice_item_to_po_item(invoice_item, available_po_items)
        line = WarehouseVendorInvoiceLine(
            invoice=invoice,
            invoice_id=invoice.id,
            purchase_order_item_id=match.id if match else None,
            purchase_order_item=match,
            warehouse_product_id=match.warehouse_product_id if match else None,
            invoice_product_name=str(invoice_item.get("name") or "Unrecognized invoice item")[:255],
            matched_product_name=(match.display_name_snapshot or match.product_name_snapshot) if match else None,
            quantity=_quantity(invoice_item.get("quantity"), None),
            unit_price=_money(invoice_item.get("unit_price"), None),
            line_total=_money(invoice_item.get("line_total"), None),
            currency=po.currency,
        )
        _recalculate_invoice_line_status(line)
        db.add(line)
        if match in available_po_items:
            available_po_items.remove(match)
    for missing_item in available_po_items:
        db.add(
            WarehouseVendorInvoiceLine(
                invoice=invoice,
                invoice_id=invoice.id,
                purchase_order_item_id=missing_item.id,
                purchase_order_item=missing_item,
                warehouse_product_id=missing_item.warehouse_product_id,
                invoice_product_name="Missing from invoice",
                matched_product_name=missing_item.display_name_snapshot or missing_item.product_name_snapshot,
                quantity=Decimal("0"),
                unit_price=missing_item.unit_price,
                line_total=Decimal("0.00"),
                currency=po.currency,
                match_status=WarehouseVendorInvoiceLineStatus.QUANTITY_MISMATCH.value,
                mismatch_reasons=["QUANTITY_MISMATCH"],
            )
        )
    db.flush()
    invoice.validation_summary = _invoice_validation_summary(invoice)
    if ocr_data.get("parse_warning"):
        invoice.validation_summary["error"] = str(ocr_data["parse_warning"])
    raw_text = str(ocr_data.get("raw_text") or "")
    if raw_text:
        invoice.validation_summary["raw_text_length"] = len(raw_text)
        invoice.validation_summary["raw_text_preview"] = raw_text[:4000]
    invoice.status = (
        WarehouseVendorInvoiceStatus.MATCHED.value
        if not _invoice_has_unresolved_mismatches(invoice)
        else WarehouseVendorInvoiceStatus.MISMATCH_FOUND.value
    )


def _parse_invoice_date(value: object) -> date | None:
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _match_invoice_item_to_po_item(invoice_item: dict, po_items: list[WarehouseVendorPurchaseOrderItem]) -> WarehouseVendorPurchaseOrderItem | None:
    normalized = invoice_item.get("normalized_name") or _normalize_invoice_name(str(invoice_item.get("name") or ""))
    if not normalized:
        return None
    invoice_package_tokens = _package_size_tokens(normalized)
    candidate_rows: list[tuple[int, WarehouseVendorPurchaseOrderItem]] = []
    for po_item in po_items:
        candidates = _po_item_match_candidates(po_item)
        if normalized in candidates:
            return po_item
        if not _package_tokens_compatible(invoice_package_tokens, candidates):
            continue
        score = max((_invoice_name_match_score(normalized, candidate) for candidate in candidates), default=0)
        if score > 0:
            candidate_rows.append((score, po_item))
    if not candidate_rows:
        return None
    candidate_rows.sort(key=lambda row: row[0], reverse=True)
    return candidate_rows[0][1]


def _po_item_match_candidates(po_item: WarehouseVendorPurchaseOrderItem) -> set[str]:
    product = po_item.warehouse_product
    candidates = {
        _normalize_invoice_name(po_item.product_name_snapshot),
        _normalize_invoice_name(po_item.display_name_snapshot),
    }
    if product:
        candidates.add(_normalize_invoice_name(product.product_name))
        candidates.add(_normalize_invoice_name(product.display_name))
        candidates.update(_normalize_invoice_name(alias.alias_name) for alias in product.aliases if alias.is_active)
    return {candidate for candidate in candidates if candidate}


def _invoice_name_match_score(invoice_name: str, candidate: str) -> int:
    if not invoice_name or not candidate:
        return 0
    if invoice_name == candidate:
        return 100
    invoice_tokens = set(invoice_name.split())
    candidate_tokens = set(candidate.split())
    if invoice_name in candidate or candidate in invoice_name:
        overlap = len(invoice_tokens & candidate_tokens)
        return 80 + min(overlap, 10)
    important_invoice_tokens = _important_name_tokens(invoice_tokens)
    important_candidate_tokens = _important_name_tokens(candidate_tokens)
    if important_invoice_tokens and important_invoice_tokens == important_candidate_tokens:
        return 75
    if important_candidate_tokens and important_candidate_tokens.issubset(important_invoice_tokens):
        return 65
    if important_invoice_tokens and important_invoice_tokens.issubset(important_candidate_tokens):
        return 65
    overlap = len(important_invoice_tokens & important_candidate_tokens)
    if overlap >= 2 and overlap >= min(len(important_invoice_tokens), len(important_candidate_tokens)):
        return 55 + overlap
    return 0


def _important_name_tokens(tokens: set[str]) -> set[str]:
    stop_words = {"bag", "box", "pack", "pkt", "tin", "case", "unit", "pcs", "pc", "kg", "g", "l", "ml"}
    return {token for token in tokens if token and token not in stop_words}


def _package_size_tokens(normalized_name: str) -> set[str]:
    tokens = normalized_name.split()
    package_tokens: set[str] = set()
    for index, token in enumerate(tokens[:-1]):
        next_token = tokens[index + 1]
        if token.isdigit() and next_token in {"kg", "g", "l", "ml"}:
            package_tokens.add(f"{token}{next_token}")
    return package_tokens


def _package_tokens_compatible(invoice_tokens: set[str], candidates: set[str]) -> bool:
    candidate_package_tokens = set().union(*(_package_size_tokens(candidate) for candidate in candidates)) if candidates else set()
    if invoice_tokens and candidate_package_tokens:
        return bool(invoice_tokens & candidate_package_tokens)
    if not invoice_tokens or not candidate_package_tokens:
        return True
    return False


def _recalculate_invoice_line_status(line: WarehouseVendorInvoiceLine) -> None:
    reasons = []
    po_item = line.purchase_order_item
    if po_item is None:
        reasons.append("PRODUCT_MISMATCH")
    else:
        expected_qty = Decimal(po_item.received_quantity or po_item.quantity)
        if line.quantity is not None and line.quantity != expected_qty:
            reasons.append("QUANTITY_MISMATCH")
        if line.unit_price is not None and abs(line.unit_price - po_item.unit_price) > INVOICE_TOLERANCE:
            reasons.append("PRICE_MISMATCH")
        if line.quantity is not None and line.unit_price is not None and line.line_total is not None:
            calculated = (line.quantity * line.unit_price).quantize(Decimal("0.01"))
            if abs(calculated - line.line_total) > INVOICE_TOLERANCE:
                reasons.append("LINE_TOTAL_MISMATCH")

    resolution = line.manual_resolution or {}
    if ("mapped_purchase_order_item_id" in resolution or resolution.get("product_decision") == "NOT_ORDERED") and "PRODUCT_MISMATCH" in reasons:
        reasons.remove("PRODUCT_MISMATCH")
    if resolution.get("quantity_decision") in {
        "use_po_quantity",
        "use_invoice_quantity",
        "ACCEPT_INVOICE_QUANTITY",
        "KEEP_PO_QUANTITY",
        "ACCEPT_SHORTAGE",
        "CONFIRM_ORDERED_QUANTITY",
        "CUSTOM_RECEIVED_QUANTITY",
        "ACCEPT_ALL_EXTRA",
        "ACCEPT_ORDERED_QUANTITY",
        "REJECT_EXTRA_QUANTITY",
        "custom_quantity",
    } and "QUANTITY_MISMATCH" in reasons:
        reasons.remove("QUANTITY_MISMATCH")
    if resolution.get("price_decision") in {"accepted", "keep_old", "ACCEPT_INVOICE_PRICE", "KEEP_PO_PRICE", "KEEP_OLD_PRICE_DISPUTED"} and "PRICE_MISMATCH" in reasons:
        reasons.remove("PRICE_MISMATCH")
    if resolution.get("state") == "UNRESOLVED":
        reasons.append("MANUAL_REVIEW")

    line.mismatch_reasons = sorted(set(reasons))
    if not reasons:
        line.match_status = WarehouseVendorInvoiceLineStatus.MATCHED.value if not resolution else WarehouseVendorInvoiceLineStatus.RESOLVED.value
    elif len(set(reasons)) > 1:
        line.match_status = WarehouseVendorInvoiceLineStatus.MULTIPLE_MISMATCH.value
    else:
        line.match_status = next(iter(reasons))


def _invoice_validation_summary(invoice: WarehouseVendorInvoice) -> dict:
    lines = list(invoice.lines or [])
    effective_items = [_invoice_effective_item(line) for line in lines if _invoice_effective_item(line) is not None]
    reparsed_financials: dict = {}
    if isinstance(invoice.raw_ocr_json, dict):
        raw_text = str(invoice.raw_ocr_json.get("raw_text") or "")
        if raw_text:
            reparsed_financials = _parse_invoice_raw_text(raw_text)
    invoice_subtotal = _first_invoice_amount(
        _money(reparsed_financials.get("subtotal"), None),
        invoice.subtotal,
    )
    invoice_grand_total = _first_invoice_amount(
        _money(reparsed_financials.get("grand_total"), None),
        invoice.grand_total,
    )
    tax_breakdown = list(invoice.tax_breakdown or reparsed_financials.get("tax_breakdown") or [])
    stated_tax_total = _first_invoice_amount(
        _sum_invoice_tax_breakdown_field(tax_breakdown, "tax_amount"),
        _money(reparsed_financials.get("tax_total"), None),
        invoice.tax_total,
    )
    summary = {
        "matched_lines": sum(1 for line in lines if line.match_status in {"MATCHED", "RESOLVED"}),
        "product_mismatches": sum(1 for line in lines if "PRODUCT_MISMATCH" in (line.mismatch_reasons or [])),
        "quantity_mismatches": sum(1 for line in lines if "QUANTITY_MISMATCH" in (line.mismatch_reasons or [])),
        "price_mismatches": sum(1 for line in lines if "PRICE_MISMATCH" in (line.mismatch_reasons or [])),
        "line_total_mismatches": sum(1 for line in lines if "LINE_TOTAL_MISMATCH" in (line.mismatch_reasons or [])),
        "total_mismatches": 0,
        "line_count": len(lines),
        "effective_items": effective_items,
        "matched_items": effective_items,
        "total_issue_details": [],
    }
    calculated_subtotal = sum((line.line_total or Decimal("0.00") for line in lines), Decimal("0.00"))
    summary["calculated_line_total"] = str(calculated_subtotal.quantize(Decimal("0.01")))
    summary["invoice_net_total"] = str(invoice_subtotal.quantize(Decimal("0.01"))) if invoice_subtotal is not None else None
    summary["stated_tax_total"] = str(stated_tax_total.quantize(Decimal("0.01"))) if stated_tax_total is not None else None
    summary["invoice_gross_total"] = str(invoice_grand_total.quantize(Decimal("0.01"))) if invoice_grand_total is not None else None
    summary["tax_rates"] = [str(row.get("rate")) for row in tax_breakdown if isinstance(row, dict) and row.get("rate") not in (None, "")]
    if invoice_subtotal is not None and abs(invoice_subtotal - calculated_subtotal) > INVOICE_TOLERANCE:
        summary["total_mismatches"] += 1
        summary["calculated_subtotal"] = str(calculated_subtotal.quantize(Decimal("0.01")))
        summary["total_issue_details"].append(
            {
                "type": "NET_TOTAL_MISMATCH",
                "message": "The sum of the invoice product lines does not equal the stated net total.",
                "line_total_sum": str(calculated_subtotal.quantize(Decimal("0.01"))),
                "invoice_net_total": str(invoice_subtotal.quantize(Decimal("0.01"))),
                "difference": str((invoice_subtotal - calculated_subtotal).quantize(Decimal("0.01"))),
            }
        )
    if invoice_grand_total is not None and stated_tax_total is not None:
        net_for_gross = invoice_subtotal if invoice_subtotal is not None else calculated_subtotal
        calculated_grand = net_for_gross + stated_tax_total
        if abs(invoice_grand_total - calculated_grand) > INVOICE_TOLERANCE:
            summary["total_mismatches"] += 1
            summary["calculated_grand_total"] = str(calculated_grand.quantize(Decimal("0.01")))
            summary["total_issue_details"].append(
                {
                    "type": "GROSS_TOTAL_MISMATCH",
                    "message": "The stated net total plus all stated VAT amounts does not equal the gross total.",
                    "net_total": str(net_for_gross.quantize(Decimal("0.01"))),
                    "tax_total": str(stated_tax_total.quantize(Decimal("0.01"))),
                    "expected_gross_total": str(calculated_grand.quantize(Decimal("0.01"))),
                    "invoice_gross_total": str(invoice_grand_total.quantize(Decimal("0.01"))),
                    "difference": str((invoice_grand_total - calculated_grand).quantize(Decimal("0.01"))),
                }
            )
    summary["has_product_mismatch"] = summary["product_mismatches"] > 0
    summary["has_quantity_mismatch"] = summary["quantity_mismatches"] > 0
    summary["has_price_mismatch"] = summary["price_mismatches"] > 0
    summary["has_any_mismatch"] = any(
        summary[key] > 0
        for key in ("product_mismatches", "quantity_mismatches", "price_mismatches", "line_total_mismatches", "total_mismatches")
    )
    summary["manual_reconciliation_complete"] = not summary["has_product_mismatch"] and not summary["has_quantity_mismatch"] and not summary["has_price_mismatch"]
    return summary


def _invoice_effective_item(line: WarehouseVendorInvoiceLine) -> dict | None:
    po_item = line.purchase_order_item
    if po_item is None:
        return None
    resolution = line.manual_resolution or {}
    quantity = _quantity(
        resolution.get("effective_received_quantity"),
        line.quantity if line.quantity is not None else Decimal(po_item.quantity),
    )
    unit_price = _money(
        resolution.get("effective_unit_price"),
        line.unit_price if resolution.get("price_decision") in {"accepted", "ACCEPT_INVOICE_PRICE"} else po_item.unit_price,
    )
    if quantity is None:
        quantity = Decimal(po_item.quantity)
    if unit_price is None:
        unit_price = po_item.unit_price
    line_total = (quantity * unit_price).quantize(Decimal("0.01"))
    return {
        "invoice_line_id": str(line.id),
        "po_item_id": str(po_item.id),
        "warehouse_product_id": str(po_item.warehouse_product_id),
        "product_name": po_item.display_name_snapshot or po_item.product_name_snapshot,
        "quantity": str(quantity),
        "unit_price": str(unit_price.quantize(Decimal("0.01"))),
        "line_total": str(line_total),
        "quantity_decision": resolution.get("quantity_decision"),
        "price_decision": resolution.get("price_decision"),
    }


def _invoice_has_unresolved_mismatches(invoice: WarehouseVendorInvoice) -> bool:
    summary = invoice.validation_summary or _invoice_validation_summary(invoice)
    return any(
        int(summary.get(key) or 0) > 0
        for key in ("product_mismatches", "quantity_mismatches", "price_mismatches")
    )


def _maybe_create_invoice_alias(
    db: Session,
    product: WarehouseProduct | None,
    alias_name: str,
    actor_user: User,
) -> None:
    if product is None:
        return
    cleaned = " ".join(alias_name.split()).strip()
    if not cleaned or cleaned.lower() in {
        product.product_name.lower(),
        product.display_name.lower(),
        *(alias.alias_name.lower() for alias in product.aliases),
    }:
        return
    db.add(
        WarehouseProductAlias(
            product_id=product.id,
            alias_name=cleaned,
            is_active=True,
            created_by_id=actor_user.id,
            updated_by_id=actor_user.id,
        )
    )


def _apply_invoice_price_to_vendor_price(
    db: Session,
    actor_user: User,
    invoice: WarehouseVendorInvoice,
    line: WarehouseVendorInvoiceLine,
) -> None:
    if line.unit_price is None or line.warehouse_product_id is None:
        return
    vendor_price = db.scalar(
        select(InventoryVendorProductPrice).where(
            InventoryVendorProductPrice.vendor_id == invoice.vendor_id,
            InventoryVendorProductPrice.warehouse_product_id == line.warehouse_product_id,
        ),
    )
    if vendor_price is None:
        vendor_price = InventoryVendorProductPrice(
            vendor_id=invoice.vendor_id,
            warehouse_product_id=line.warehouse_product_id,
            unit_price=line.unit_price,
            currency=line.currency,
            is_active=True,
            created_by_id=actor_user.id,
            updated_by_id=actor_user.id,
        )
        db.add(vendor_price)
        db.flush()
        _create_vendor_price_history(db, vendor_price, None, line.unit_price, "INVOICE_VALIDATION", actor_user)
        return
    old_price = vendor_price.unit_price
    vendor_price.unit_price = line.unit_price
    vendor_price.is_active = True
    vendor_price.updated_by_id = actor_user.id
    _create_vendor_price_history(db, vendor_price, old_price, line.unit_price, "INVOICE_VALIDATION", actor_user)


def _create_inventory_item_for_warehouse_product(
    db: Session,
    actor_user: User,
    product: WarehouseProduct,
    product_code: str,
    branch_visible: bool,
) -> InventoryItem:
    existing_item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == product_code))
    if existing_item is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An inventory product already uses this warehouse product code.",
        )
    item = InventoryItem(
        item_name=product.product_name,
        pack_description=_warehouse_product_pack_description(product),
        pack_size=product.quantity_per_pack,
        unit=product.quantity_unit,
        price_per_unit=Decimal("0"),
        currency="EUR",
        barcode=product_code,
        barcode_type="CODE128",
        is_active=product.is_active,
        is_branch_visible=branch_visible,
        is_warehouse_only=not branch_visible,
        created_by_id=actor_user.id,
        updated_by_id=actor_user.id,
    )
    db.add(item)
    db.flush()
    return item


def _ensure_branch_inventory_item_for_warehouse_product(
    db: Session,
    actor_user: User,
    product: WarehouseProduct,
    product_code: str,
) -> InventoryItem:
    existing_item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == product_code))
    if existing_item is not None:
        existing_item.item_name = product.product_name
        existing_item.pack_description = _warehouse_product_pack_description(product)
        existing_item.pack_size = product.quantity_per_pack
        existing_item.unit = product.quantity_unit
        existing_item.is_active = product.is_active
        existing_item.is_branch_visible = True
        existing_item.is_warehouse_only = False
        existing_item.updated_by_id = actor_user.id
        db.flush()
        return existing_item
    return _create_inventory_item_for_warehouse_product(
        db,
        actor_user,
        product,
        product_code,
        branch_visible=True,
    )


def _ensure_warehouse_tracking_inventory_item_for_warehouse_product(
    db: Session,
    actor_user: User,
    product: WarehouseProduct,
    product_code: str,
) -> InventoryItem:
    existing_item = db.scalar(select(InventoryItem).where(InventoryItem.barcode == product_code))
    if existing_item is not None:
        existing_item.is_branch_visible = False
        existing_item.is_warehouse_only = True
        existing_item.updated_by_id = actor_user.id
        db.flush()
        return existing_item
    return _create_inventory_item_for_warehouse_product(
        db,
        actor_user,
        product,
        product_code,
        branch_visible=False,
    )


def _tracking_inventory_item_for_warehouse_product(
    db: Session,
    actor_user: User,
    product: WarehouseProduct,
) -> InventoryItem:
    if product.branch_inventory_item_id:
        item = db.get(InventoryItem, product.branch_inventory_item_id)
        if item is not None:
            return item
    if not product.product_code:
        product.product_code = generate_next_inventory_barcode(db)
    return _ensure_warehouse_tracking_inventory_item_for_warehouse_product(
        db,
        actor_user,
        product,
        product.product_code,
    )


def _linked_product_counts_for_vendors(
    db: Session,
    vendor_ids: list[UUID],
) -> dict[UUID, int]:
    if not vendor_ids:
        return {}
    rows = db.execute(
        select(InventoryVendorProductPrice.vendor_id, func.count(InventoryVendorProductPrice.warehouse_product_id))
        .where(
            InventoryVendorProductPrice.vendor_id.in_(vendor_ids),
            InventoryVendorProductPrice.is_active.is_(True),
            InventoryVendorProductPrice.warehouse_product_id.is_not(None),
        )
        .group_by(InventoryVendorProductPrice.vendor_id),
    ).all()
    return {vendor_id: int(count or 0) for vendor_id, count in rows}


def _serialize_warehouse_setup_product(
    product: WarehouseProduct,
    aliases_count: int = 0,
    linked_vendors_count: int = 0,
    lowest_price: tuple[Decimal, str] | None = None,
) -> WarehouseSetupProductRead:
    return WarehouseSetupProductRead(
        id=product.id,
        product_name=product.product_name,
        display_name=product.display_name,
        product_code=product.product_code,
        pack_type=product.pack_type,
        quantity_per_pack=product.quantity_per_pack,
        quantity_unit=product.quantity_unit,
        category=product.category,
        image_url=product.image_url,
        min_stock=product.min_stock,
        reorder_point=product.reorder_point,
        max_stock=product.max_stock,
        limits_configured=(
            product.min_stock is not None
            and product.reorder_point is not None
            and product.max_stock is not None
        ),
        is_active=product.is_active,
        create_in_branch_inventory=product.create_in_branch_inventory,
        branch_inventory_item_id=product.branch_inventory_item_id,
        branch_inventory_item_name=(
            product.branch_inventory_item.item_name
            if product.branch_inventory_item
            else None
        ),
        branch_inventory_item_code=(
            product.branch_inventory_item.barcode
            if product.branch_inventory_item
            else None
        ),
        is_branch_linked=bool(product.create_in_branch_inventory and product.branch_inventory_item_id),
        aliases_count=aliases_count,
        linked_vendors_count=linked_vendors_count,
        lowest_vendor_price=lowest_price[0] if lowest_price else None,
        lowest_vendor_currency=lowest_price[1] if lowest_price else None,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def _serialize_warehouse_product_alias(
    alias: WarehouseProductAlias,
) -> WarehouseProductAliasRead:
    product = alias.product
    return WarehouseProductAliasRead(
        id=alias.id,
        product_id=alias.product_id,
        product_display_name=product.display_name if product else "Unknown product",
        alias_name=alias.alias_name,
        is_active=alias.is_active,
        created_at=alias.created_at,
        updated_at=alias.updated_at,
    )


def _warehouse_vendor_invoice_line_read(line: WarehouseVendorInvoiceLine) -> WarehouseVendorInvoiceLineRead:
    po_item = line.purchase_order_item
    return WarehouseVendorInvoiceLineRead(
        id=line.id,
        invoice_id=line.invoice_id,
        purchase_order_item_id=line.purchase_order_item_id,
        warehouse_product_id=line.warehouse_product_id,
        invoice_product_name=line.invoice_product_name,
        matched_product_name=line.matched_product_name,
        quantity=line.quantity,
        unit_price=line.unit_price,
        line_total=line.line_total,
        currency=line.currency,
        match_status=WarehouseVendorInvoiceLineStatus(line.match_status),
        mismatch_reasons=list(line.mismatch_reasons or []),
        manual_resolution=line.manual_resolution,
        po_quantity=po_item.quantity if po_item else None,
        po_received_quantity=po_item.received_quantity if po_item else None,
        po_unit_price=po_item.unit_price if po_item else None,
        po_line_total=po_item.line_total if po_item else None,
        created_at=line.created_at,
        updated_at=line.updated_at,
    )


def _warehouse_vendor_invoice_read(invoice: WarehouseVendorInvoice) -> WarehouseVendorInvoiceRead:
    tax_breakdown = list(invoice.tax_breakdown or [])
    reparsed_financials: dict = {}
    if isinstance(invoice.raw_ocr_json, dict):
        raw_text = str(invoice.raw_ocr_json.get("raw_text") or "")
        if raw_text:
            reparsed_financials = _parse_invoice_raw_text(raw_text)
            # Same label/value pairing as at upload, so the header and totals read the same.
            label_block_tax = _apply_invoice_label_blocks(raw_text, reparsed_financials)
            if label_block_tax:
                reparsed_financials["tax_breakdown"] = label_block_tax
            if not tax_breakdown:
                tax_breakdown = list(reparsed_financials.get("tax_breakdown") or [])
    derived_subtotal = _sum_invoice_tax_breakdown_field(tax_breakdown, "taxable_amount")
    derived_tax_total = _sum_invoice_tax_breakdown_field(tax_breakdown, "tax_amount")
    derived_grand_total = _sum_invoice_tax_breakdown_field(tax_breakdown, "gross_amount")
    use_reparsed_ocrspace_totals = (
        isinstance(invoice.raw_ocr_json, dict)
        and invoice.raw_ocr_json.get("source") == "ocrspace_engine_3"
    )
    reparsed_subtotal = _money(reparsed_financials.get("subtotal"), None) if use_reparsed_ocrspace_totals else None
    reparsed_tax_total = _money(reparsed_financials.get("tax_total"), None) if use_reparsed_ocrspace_totals else None
    reparsed_grand_total = _money(reparsed_financials.get("grand_total"), None) if use_reparsed_ocrspace_totals else None
    validation_summary = {
        **(invoice.validation_summary or {}),
        **_invoice_validation_summary(invoice),
    }
    return WarehouseVendorInvoiceRead(
        id=invoice.id,
        purchase_order_id=invoice.purchase_order_id,
        po_number=invoice.purchase_order.po_number if invoice.purchase_order else "",
        vendor_id=invoice.vendor_id,
        vendor_name=invoice.vendor.vendor_name if invoice.vendor else "",
        uploaded_by_name=invoice.uploaded_by.full_name if invoice.uploaded_by else "",
        file_name=invoice.file_name,
        file_path=invoice.file_path,
        mime_type=invoice.mime_type,
        status=WarehouseVendorInvoiceStatus(invoice.status),
        invoice_number=invoice.invoice_number,
        invoice_date=invoice.invoice_date,
        supplier_name=invoice.supplier_name,
        subtotal=_first_invoice_amount(reparsed_subtotal, invoice.subtotal, derived_subtotal),
        tax_total=_first_invoice_amount(reparsed_tax_total, invoice.tax_total, derived_tax_total),
        grand_total=_first_invoice_amount(reparsed_grand_total, invoice.grand_total, derived_grand_total),
        tax_breakdown=[
            WarehouseVendorInvoiceTaxBreakdownRead(
                rate=_quantity(row.get("rate"), Decimal("0")) or Decimal("0"),
                taxable_amount=_money(row.get("taxable_amount"), None),
                tax_amount=_money(row.get("tax_amount"), Decimal("0")) or Decimal("0"),
                gross_amount=_money(row.get("gross_amount"), None),
            )
            for row in tax_breakdown
            if isinstance(row, dict)
        ],
        currency=invoice.currency,
        validation_summary=validation_summary,
        created_at=invoice.created_at,
        updated_at=invoice.updated_at,
        validated_at=invoice.validated_at,
        validated_by_name=invoice.validated_by.full_name if invoice.validated_by else None,
        lines=[_warehouse_vendor_invoice_line_read(line) for line in sorted(invoice.lines or [], key=lambda row: row.created_at)],
    )


def _serialize_inventory_vendor(
    vendor: InventoryVendor,
    linked_products_count: int = 0,
) -> InventoryVendorRead:
    return InventoryVendorRead(
        id=vendor.id,
        vendor_name=vendor.vendor_name,
        contact_person=vendor.contact_person,
        phone=vendor.phone,
        email=vendor.email,
        address=vendor.address,
        tax_number=vendor.tax_number,
        is_active=vendor.is_active,
        notes=vendor.notes,
        linked_products_count=linked_products_count,
        created_at=vendor.created_at,
        updated_at=vendor.updated_at,
    )


def _serialize_inventory_vendor_product_price(
    price: InventoryVendorProductPrice,
) -> InventoryVendorProductPriceRead:
    product = price.warehouse_product
    vendor = price.vendor
    return InventoryVendorProductPriceRead(
        id=price.id,
        warehouse_product_id=price.warehouse_product_id,
        product_name=product.product_name if product else "Unknown product",
        display_name=product.display_name if product else "Unknown product",
        vendor_id=price.vendor_id,
        vendor_name=vendor.vendor_name if vendor else "Unknown vendor",
        unit_price=price.unit_price,
        currency=price.currency,
        min_order_quantity=price.min_order_quantity,
        lead_time_days=price.lead_time_days,
        effective_from=price.effective_from,
        is_active=price.is_active,
        notes=price.notes,
        created_at=price.created_at,
        updated_at=price.updated_at,
    )


def _serialize_vendor_price_history(
    history: InventoryVendorPriceHistory,
) -> InventoryVendorPriceHistoryRead:
    product = history.warehouse_product
    vendor = history.vendor
    return InventoryVendorPriceHistoryRead(
        id=history.id,
        vendor_price_id=history.vendor_price_id,
        warehouse_product_id=history.warehouse_product_id,
        product_name=product.product_name if product else "Unknown product",
        display_name=product.display_name if product else "Unknown product",
        vendor_id=history.vendor_id,
        vendor_name=vendor.vendor_name if vendor else "Unknown vendor",
        old_price=history.old_price,
        new_price=history.new_price,
        currency=history.currency,
        source=history.source,
        changed_by_name=history.changed_by.full_name if history.changed_by else None,
        changed_at=history.changed_at,
    )


def _warehouse_procurement_line_total(quantity: int, unit_price: Decimal) -> Decimal:
    return Decimal(quantity) * unit_price


def generate_warehouse_vendor_po_number(
    db: Session,
    vendor: InventoryVendor,
    now: datetime | None = None,
) -> str:
    po_date = (now or _utc_now()).date()
    vendor_part = re.sub(r"[^A-Z0-9]+", "", (vendor.vendor_name or "").upper())[:10] or "VENDOR"
    prefix = f"WPO-{po_date:%Y%m%d}-{vendor_part}-"
    existing_numbers = list(
        db.scalars(
            select(WarehouseVendorPurchaseOrder.po_number).where(
                WarehouseVendorPurchaseOrder.po_number.like(f"{prefix}%"),
            ),
        ).all(),
    )
    next_sequence = 1
    pattern = re.compile(rf"^{re.escape(prefix)}(\d+)$")
    for po_number in existing_numbers:
        match = pattern.match(po_number)
        if match:
            next_sequence = max(next_sequence, int(match.group(1)) + 1)
    candidate = f"{prefix}{next_sequence:03d}"
    while candidate in existing_numbers:
        next_sequence += 1
        candidate = f"{prefix}{next_sequence:03d}"
    return candidate


def _warehouse_vendor_po_filters(
    *,
    search: str | None,
    vendor_id: UUID | None,
    po_status: WarehouseVendorPOStatus | None,
) -> list:
    filters: list = []
    if vendor_id:
        filters.append(WarehouseVendorPurchaseOrder.vendor_id == vendor_id)
    if po_status:
        filters.append(WarehouseVendorPurchaseOrder.status == po_status.value)
    normalized_search = search.strip() if search else ""
    if normalized_search:
        like_value = f"%{normalized_search}%"
        filters.append(
            or_(
                WarehouseVendorPurchaseOrder.po_number.ilike(like_value),
                InventoryVendor.vendor_name.ilike(like_value),
                exists(
                    select(WarehouseVendorPurchaseOrderItem.id).where(
                        WarehouseVendorPurchaseOrderItem.purchase_order_id == WarehouseVendorPurchaseOrder.id,
                        or_(
                            WarehouseVendorPurchaseOrderItem.product_name_snapshot.ilike(like_value),
                            WarehouseVendorPurchaseOrderItem.display_name_snapshot.ilike(like_value),
                        ),
                    ),
                ),
            ),
        )
    return filters


def _warehouse_vendor_po_bucket_filters(bucket: str | None) -> list:
    normalized = (bucket or "").strip().lower()
    if normalized not in {"pending", "history"}:
        return []
    has_pending_labels = exists(
        select(1)
        .select_from(WarehouseVendorReceivingSession)
        .where(
            WarehouseVendorReceivingSession.purchase_order_id == WarehouseVendorPurchaseOrder.id,
            WarehouseVendorReceivingSession.status == VendorReceivingSessionStatus.PENDING_LABELS.value,
        )
    )
    final_statuses = [WarehouseVendorPOStatus.RECEIVED.value, WarehouseVendorPOStatus.CLOSED.value]
    if normalized == "history":
        return [
            WarehouseVendorPurchaseOrder.status.in_(final_statuses),
            ~has_pending_labels,
        ]
    return [
        or_(
            WarehouseVendorPurchaseOrder.status.notin_(final_statuses),
            has_pending_labels,
        )
    ]


def _get_warehouse_vendor_purchase_order_or_404(
    db: Session,
    po_id: UUID,
) -> WarehouseVendorPurchaseOrder:
    purchase_order = db.scalar(
        select(WarehouseVendorPurchaseOrder)
        .where(WarehouseVendorPurchaseOrder.id == po_id)
        .options(
            joinedload(WarehouseVendorPurchaseOrder.vendor),
            joinedload(WarehouseVendorPurchaseOrder.created_by),
            selectinload(WarehouseVendorPurchaseOrder.items).joinedload(WarehouseVendorPurchaseOrderItem.warehouse_product).selectinload(WarehouseProduct.aliases),
            selectinload(WarehouseVendorPurchaseOrder.items).joinedload(WarehouseVendorPurchaseOrderItem.warehouse_product).joinedload(WarehouseProduct.branch_inventory_item),
            selectinload(WarehouseVendorPurchaseOrder.items).joinedload(WarehouseVendorPurchaseOrderItem.vendor_price).joinedload(InventoryVendorProductPrice.item),
            selectinload(WarehouseVendorPurchaseOrder.items).joinedload(WarehouseVendorPurchaseOrderItem.vendor_price).joinedload(InventoryVendorProductPrice.warehouse_product).joinedload(WarehouseProduct.branch_inventory_item),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).selectinload(WarehouseVendorReceivingSession.lines),
            selectinload(WarehouseVendorPurchaseOrder.receiving_sessions).joinedload(WarehouseVendorReceivingSession.received_by),
            selectinload(WarehouseVendorPurchaseOrder.invoices).selectinload(WarehouseVendorInvoice.lines),
        ),
    )
    if purchase_order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Warehouse vendor purchase order not found.",
        )
    return purchase_order


def _get_warehouse_vendor_invoice_or_404(
    db: Session,
    invoice_id: UUID,
) -> WarehouseVendorInvoice:
    invoice = db.scalar(
        select(WarehouseVendorInvoice)
        .where(WarehouseVendorInvoice.id == invoice_id)
        .options(
            joinedload(WarehouseVendorInvoice.purchase_order).selectinload(WarehouseVendorPurchaseOrder.items).joinedload(WarehouseVendorPurchaseOrderItem.warehouse_product).selectinload(WarehouseProduct.aliases),
            joinedload(WarehouseVendorInvoice.vendor),
            joinedload(WarehouseVendorInvoice.uploaded_by),
            joinedload(WarehouseVendorInvoice.validated_by),
            selectinload(WarehouseVendorInvoice.lines).options(
                joinedload(WarehouseVendorInvoiceLine.purchase_order_item).joinedload(WarehouseVendorPurchaseOrderItem.warehouse_product).selectinload(WarehouseProduct.aliases),
                joinedload(WarehouseVendorInvoiceLine.warehouse_product),
            ),
        ),
    )
    if invoice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor invoice not found.")
    return invoice


def _warehouse_vendor_po_read(
    purchase_order: WarehouseVendorPurchaseOrder,
    *,
    include_items: bool,
) -> WarehouseVendorPORead:
    items = sorted(
        list(purchase_order.items or []),
        key=lambda item: (item.display_name_snapshot or item.product_name_snapshot).lower(),
    )
    workflow = _warehouse_vendor_po_workflow_state(purchase_order)
    receiving_events = sorted(
        list(getattr(purchase_order, "receiving_sessions", []) or []),
        key=lambda session: session.received_at or session.created_at,
        reverse=True,
    )
    return WarehouseVendorPORead(
        id=purchase_order.id,
        po_number=purchase_order.po_number,
        vendor_id=purchase_order.vendor_id,
        vendor_name=purchase_order.vendor.vendor_name if purchase_order.vendor else "",
        status=WarehouseVendorPOStatus(purchase_order.status),
        currency=purchase_order.currency,
        total_value=purchase_order.total_value,
        total_quantity=purchase_order.total_quantity,
        item_count=purchase_order.item_count,
        notes=purchase_order.notes,
        created_by_name=purchase_order.created_by.full_name if purchase_order.created_by else "",
        created_at=purchase_order.created_at,
        updated_at=purchase_order.updated_at,
        submitted_at=purchase_order.submitted_at,
        closed_at=purchase_order.closed_at,
        vendor_emailed_at=purchase_order.vendor_emailed_at,
        vendor_emailed_to=purchase_order.vendor_emailed_to,
        receiving_work_status=workflow["receiving_work_status"],
        next_action=workflow["next_action"],
        has_pending_labels=workflow["has_pending_labels"],
        has_remaining_quantity=workflow["has_remaining_quantity"],
        has_unresolved_issues=workflow["has_unresolved_issues"],
        remaining_quantity=workflow["remaining_quantity"],
        latest_receiving_session_id=workflow["latest_receiving_session_id"],
        receiving_events=[
            WarehouseVendorPOReceiptRead(
                receiving_session_id=session.id,
                received_by_name=session.received_by.full_name if session.received_by else "Not recorded",
                received_at=session.received_at,
                status=VendorReceivingSessionStatus(session.status),
                received_quantity=sum(line.quantity_received for line in (session.lines or [])),
            )
            for session in receiving_events
            if session.status != VendorReceivingSessionStatus.CANCELLED.value
        ],
        items=[_warehouse_vendor_po_item_read(item) for item in items] if include_items else None,
    )


def _warehouse_vendor_po_item_read(
    item: WarehouseVendorPurchaseOrderItem,
) -> WarehouseVendorPOItemRead:
    return WarehouseVendorPOItemRead(
        id=item.id,
        warehouse_product_id=item.warehouse_product_id,
        vendor_price_id=item.vendor_price_id,
        product_name=item.product_name_snapshot,
        display_name=item.display_name_snapshot,
        pack_type=item.pack_type_snapshot,
        quantity_per_pack=item.quantity_per_pack_snapshot,
        quantity_unit=_inventory_unit_or_default(item.quantity_unit_snapshot),
        quantity=item.quantity,
        unit_price=item.unit_price,
        currency=item.currency,
        line_total=item.line_total,
        received_quantity=item.received_quantity,
        notes=item.notes,
    )


def _warehouse_vendor_po_workflow_state(purchase_order: WarehouseVendorPurchaseOrder) -> dict:
    sessions = sorted(
        list(getattr(purchase_order, "receiving_sessions", []) or []),
        key=lambda session: session.received_at or session.created_at,
        reverse=True,
    )
    pending_label_sessions = [
        session
        for session in sessions
        if session.status == VendorReceivingSessionStatus.PENDING_LABELS.value
    ]
    latest_session = pending_label_sessions[0] if pending_label_sessions else (sessions[0] if sessions else None)
    has_pending_labels = bool(pending_label_sessions)
    remaining_quantity = sum(
        max(0, item.quantity - item.received_quantity)
        for item in (purchase_order.items or [])
    )
    rejected_quantity = sum(
        line.rejected_quantity or 0
        for session in sessions
        for line in (session.lines or [])
    )
    has_remaining_quantity = remaining_quantity > 0
    has_unresolved_issues = _warehouse_vendor_po_has_unresolved_receiving_decisions(purchase_order)
    closed_shortage_or_rejection_quantity = (
        _warehouse_vendor_po_closed_shortage_quantity(purchase_order) + rejected_quantity
    )
    has_remaining_work = (
        has_remaining_quantity
        and remaining_quantity > closed_shortage_or_rejection_quantity
    )

    if purchase_order.status in {WarehouseVendorPOStatus.RECEIVED.value, WarehouseVendorPOStatus.CLOSED.value}:
        next_action = "view_only"
        work_status = purchase_order.status
    elif has_pending_labels and latest_session is not None:
        next_action = "confirm_labels"
        work_status = "LABELS_PENDING"
    elif purchase_order.status == WarehouseVendorPOStatus.SENT.value:
        next_action = "receive_delivery"
        work_status = "SENT"
    elif purchase_order.status == WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value:
        if has_unresolved_issues:
            next_action = "resolve_issues"
            work_status = "PARTIALLY_RECEIVED"
        elif has_remaining_work:
            next_action = "receive_remaining"
            work_status = "PARTIALLY_RECEIVED"
        else:
            next_action = "view_only"
            work_status = "PARTIALLY_RECEIVED"
    else:
        next_action = "view_only"
        work_status = purchase_order.status

    return {
        "receiving_work_status": work_status,
        "next_action": next_action,
        "has_pending_labels": has_pending_labels,
        "has_remaining_quantity": has_remaining_work,
        "has_unresolved_issues": has_unresolved_issues,
        "remaining_quantity": remaining_quantity,
        "latest_receiving_session_id": latest_session.id if latest_session else None,
    }


def _warehouse_vendor_po_in_bucket(
    purchase_order: WarehouseVendorPurchaseOrder,
    bucket: str,
) -> bool:
    workflow = _warehouse_vendor_po_workflow_state(purchase_order)
    has_open_work = workflow["next_action"] != "view_only"
    if bucket == "pending":
        return has_open_work
    if bucket == "history":
        return (
            not has_open_work
            and purchase_order.status in {
                WarehouseVendorPOStatus.RECEIVED.value,
                WarehouseVendorPOStatus.CLOSED.value,
                WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value,
            }
        )
    return True


def _warehouse_vendor_po_has_unresolved_receiving_decisions(
    purchase_order: WarehouseVendorPurchaseOrder,
) -> bool:
    invoice = _warehouse_vendor_po_latest_invoice(purchase_order)
    if invoice is None:
        return False
    if invoice.status in {
        WarehouseVendorInvoiceStatus.MANUAL_REVIEW.value,
        WarehouseVendorInvoiceStatus.REJECTED.value,
    }:
        return True
    summary = invoice.validation_summary or _invoice_validation_summary(invoice)
    if any(
        int(summary.get(key) or 0) > 0
        for key in ("product_mismatches", "quantity_mismatches", "price_mismatches")
    ):
        return True
    for line in invoice.lines or []:
        resolution = line.manual_resolution or {}
        if resolution.get("state") == "UNRESOLVED":
            return True
    return False


def _warehouse_vendor_po_closed_shortage_quantity(
    purchase_order: WarehouseVendorPurchaseOrder,
) -> int:
    closed_quantity = Decimal("0")
    invoice = _warehouse_vendor_po_latest_invoice(purchase_order)
    if invoice is None:
        return 0
    for line in invoice.lines or []:
        resolution = line.manual_resolution or {}
        if resolution.get("state") == "UNRESOLVED":
            continue
        quantity_decision = resolution.get("quantity_decision")
        if quantity_decision not in {
            "use_invoice_quantity",
            "ACCEPT_INVOICE_QUANTITY",
            "ACCEPT_SHORTAGE",
            "ACCEPT_ALL_EXTRA",
            "custom_quantity",
            "CUSTOM_RECEIVED_QUANTITY",
        }:
            continue
        shortage_quantity = _quantity(resolution.get("shortage_quantity"), Decimal("0"))
        if shortage_quantity:
            closed_quantity += shortage_quantity
    return max(0, int(closed_quantity))


def _warehouse_vendor_po_latest_invoice(
    purchase_order: WarehouseVendorPurchaseOrder,
) -> WarehouseVendorInvoice | None:
    invoices = list(getattr(purchase_order, "invoices", []) or [])
    if not invoices:
        return None
    return max(invoices, key=lambda invoice: invoice.created_at or invoice.updated_at)


def _get_active_warehouse_procurement_cart(
    db: Session,
    actor_user: User,
) -> WarehouseProcurementCart | None:
    return db.scalar(
        select(WarehouseProcurementCart)
        .where(
            WarehouseProcurementCart.user_id == actor_user.id,
            WarehouseProcurementCart.status == WarehouseProcurementCartStatus.ACTIVE.value,
        )
        .options(
            selectinload(WarehouseProcurementCart.items).options(
                joinedload(WarehouseProcurementCartItem.warehouse_product),
                joinedload(WarehouseProcurementCartItem.vendor),
                joinedload(WarehouseProcurementCartItem.vendor_price),
            ),
        )
        .order_by(WarehouseProcurementCart.updated_at.desc()),
    )


def _get_active_warehouse_procurement_cart_or_404(
    db: Session,
    actor_user: User,
) -> WarehouseProcurementCart:
    cart = _get_active_warehouse_procurement_cart(db, actor_user)
    if not cart:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active warehouse procurement cart found.",
        )
    return cart


def _get_user_active_warehouse_procurement_cart_item_or_404(
    db: Session,
    actor_user: User,
    cart_item_id: UUID,
) -> WarehouseProcurementCartItem:
    _require_admin(actor_user)
    item = db.scalar(
        select(WarehouseProcurementCartItem)
        .join(WarehouseProcurementCart, WarehouseProcurementCart.id == WarehouseProcurementCartItem.cart_id)
        .where(
            WarehouseProcurementCartItem.id == cart_item_id,
            WarehouseProcurementCart.user_id == actor_user.id,
            WarehouseProcurementCart.status == WarehouseProcurementCartStatus.ACTIVE.value,
        )
        .options(
            joinedload(WarehouseProcurementCartItem.warehouse_product),
            joinedload(WarehouseProcurementCartItem.vendor),
            joinedload(WarehouseProcurementCartItem.vendor_price),
        ),
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Warehouse procurement cart item not found.",
        )
    return item


def _get_active_warehouse_vendor_price_or_404(
    db: Session,
    vendor_price_id: UUID,
) -> InventoryVendorProductPrice:
    vendor_price = db.scalar(
        select(InventoryVendorProductPrice)
        .where(InventoryVendorProductPrice.id == vendor_price_id)
        .options(
            joinedload(InventoryVendorProductPrice.warehouse_product),
            joinedload(InventoryVendorProductPrice.vendor),
        ),
    )
    if not vendor_price:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vendor price not found.",
        )
    if not vendor_price.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive vendor prices cannot be added to the procurement cart.",
        )
    if not vendor_price.warehouse_product_id or not vendor_price.warehouse_product:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vendor price is not linked to a warehouse product.",
        )
    if not vendor_price.warehouse_product.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive warehouse products cannot be added to the procurement cart.",
        )
    if not vendor_price.vendor or not vendor_price.vendor.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
        detail="Inactive vendors cannot be added to the procurement cart.",
        )
    return vendor_price


def _build_warehouse_reorder_suggestions(
    db: Session,
) -> list[WarehouseReorderSuggestionRead]:
    products = list(
        db.scalars(
            select(WarehouseProduct)
            .where(WarehouseProduct.is_active.is_(True))
            .options(joinedload(WarehouseProduct.branch_inventory_item))
            .order_by(WarehouseProduct.display_name.asc()),
        ).all(),
    )
    suggestions: list[WarehouseReorderSuggestionRead] = []
    for product in products:
        available_packs_count = _warehouse_available_pack_count_for_product(db, product)
        pack_size_quantity = product.quantity_per_pack or Decimal("0")
        current_stock = Decimal(available_packs_count) * pack_size_quantity
        min_stock = product.min_stock
        reorder_point = product.reorder_point
        max_stock = product.max_stock
        issue: WarehouseReorderIssue | None = None
        stock_status = WarehouseReorderStockStatus.HEALTHY
        suggested_qty = 0
        suggested_packs = 0
        default_vendor_price: InventoryVendorProductPrice | None = None

        if min_stock is None or reorder_point is None or max_stock is None:
            issue = WarehouseReorderIssue.LIMITS_MISSING
            stock_status = WarehouseReorderStockStatus.LIMITS_MISSING
        else:
            if current_stock <= Decimal("0"):
                stock_status = WarehouseReorderStockStatus.NO_STOCK
            elif current_stock < min_stock:
                stock_status = WarehouseReorderStockStatus.BELOW_MIN
            elif current_stock <= reorder_point:
                stock_status = WarehouseReorderStockStatus.REORDER_NEEDED
            elif current_stock > max_stock:
                stock_status = WarehouseReorderStockStatus.OVER_MAX
            if current_stock <= reorder_point:
                suggested_delta = max_stock - current_stock
                if suggested_delta > Decimal("0"):
                    suggested_qty = int(suggested_delta.to_integral_value(rounding=ROUND_CEILING))
                    if pack_size_quantity > Decimal("0"):
                        suggested_packs = _ceil_decimal(suggested_delta / pack_size_quantity)
                    if suggested_packs > 0:
                        default_vendor_price = _lowest_active_vendor_price_for_warehouse_product(
                            db,
                            product.id,
                        )
                        if default_vendor_price is None:
                            issue = WarehouseReorderIssue.NO_VENDOR_PRICE

        estimated_total: Decimal | None = None
        if default_vendor_price is not None and suggested_packs > 0:
            estimated_total = _warehouse_procurement_line_total(
                suggested_packs,
                default_vendor_price.unit_price,
            )
        suggestions.append(
            WarehouseReorderSuggestionRead(
                warehouse_product_id=product.id,
                product_name=product.product_name,
                display_name=product.display_name,
                product_code=product.product_code,
                pack_size_quantity=pack_size_quantity,
                available_packs_count=available_packs_count,
                current_stock=current_stock,
                current_stock_quantity=current_stock,
                min_stock=min_stock,
                reorder_point=reorder_point,
                max_stock=max_stock,
                suggested_qty=suggested_qty,
                suggested_packs=suggested_packs,
                quantity_unit=InventoryUnit(product.quantity_unit),
                stock_status=stock_status,
                default_vendor_id=default_vendor_price.vendor_id if default_vendor_price else None,
                default_vendor_name=(
                    default_vendor_price.vendor.vendor_name
                    if default_vendor_price and default_vendor_price.vendor
                    else None
                ),
                default_vendor_price_id=default_vendor_price.id if default_vendor_price else None,
                default_unit_price=default_vendor_price.unit_price if default_vendor_price else None,
                currency=default_vendor_price.currency if default_vendor_price else None,
                estimated_total=estimated_total,
                issue=issue,
            ),
        )
    return suggestions


def _warehouse_available_pack_count_for_product(
    db: Session,
    product: WarehouseProduct,
) -> int:
    item, _path = _inventory_item_from_warehouse_product_link(db, product)
    if item is None:
        return 0
    return int(
        db.scalar(
            select(func.count())
            .select_from(InventoryUnitModel)
            .where(
                InventoryUnitModel.item_id == item.id,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.WAREHOUSE.value,
            ),
        )
        or 0
    )


def _warehouse_available_stock_for_product(
    db: Session,
    product: WarehouseProduct,
) -> Decimal:
    available_packs_count = _warehouse_available_pack_count_for_product(db, product)
    pack_size_quantity = product.quantity_per_pack or Decimal("0")
    return Decimal(available_packs_count) * pack_size_quantity


def _warehouse_quick_scan_expected_units(
    db: Session,
) -> list[tuple[InventoryUnitModel, WarehouseProduct | None]]:
    rows = list(
        db.execute(
            select(InventoryUnitModel, WarehouseProduct)
            .join(InventoryItem, InventoryItem.id == InventoryUnitModel.item_id)
            .join(
                WarehouseProduct,
                or_(
                    WarehouseProduct.branch_inventory_item_id == InventoryItem.id,
                    WarehouseProduct.product_code == InventoryItem.barcode,
                ),
            )
            .where(
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.WAREHOUSE.value,
                InventoryUnitModel.branch_id.is_(None),
                WarehouseProduct.is_active.is_(True),
            )
            .options(
                joinedload(InventoryUnitModel.item),
                joinedload(InventoryUnitModel.batch),
            )
            .order_by(WarehouseProduct.display_name.asc(), InventoryUnitModel.unit_barcode.asc()),
        ).all(),
    )
    return [(unit_row, product) for unit_row, product in rows]


def _warehouse_unit_by_barcode(
    db: Session,
    barcode: str,
) -> tuple[InventoryUnitModel | None, WarehouseProduct | None]:
    unit_row = db.scalar(
        select(InventoryUnitModel)
        .where(InventoryUnitModel.unit_barcode == barcode)
        .options(
            joinedload(InventoryUnitModel.item),
            joinedload(InventoryUnitModel.batch),
            joinedload(InventoryUnitModel.branch),
        ),
    )
    if unit_row is None:
        return None, None
    product = db.scalar(
        select(WarehouseProduct)
        .join(
            InventoryItem,
            or_(
                WarehouseProduct.branch_inventory_item_id == InventoryItem.id,
                WarehouseProduct.product_code == InventoryItem.barcode,
            ),
        )
        .where(
            InventoryItem.id == unit_row.item_id,
            WarehouseProduct.is_active.is_(True),
        )
        .order_by(WarehouseProduct.updated_at.desc())
        .limit(1),
    )
    return unit_row, product


def _is_available_warehouse_unit(unit_row: InventoryUnitModel) -> bool:
    return (
        unit_row.status == InventoryUnitStatus.AVAILABLE.value
        and unit_row.current_location == InventoryUnitLocation.WAREHOUSE.value
        and unit_row.branch_id is None
    )


def _add_warehouse_quick_scan_line(
    db: Session,
    session: WarehouseStockCountSession,
    actor_user: User,
    barcode: str,
    scan_status: WarehouseQuickScanStatus,
    message: str,
    scanned_at: datetime,
    *,
    unit_row: InventoryUnitModel | None = None,
    product: WarehouseProduct | None = None,
) -> WarehouseStockCountScan:
    scan = WarehouseStockCountScan(
        session_id=session.id,
        barcode=barcode,
        stock_unit_id=unit_row.id if unit_row else None,
        warehouse_product_id=product.id if product else None,
        scanned_at=scanned_at,
        scanned_by_id=actor_user.id,
        scan_status=scan_status.value,
        message=message,
    )
    db.add(scan)
    db.flush()
    return scan


def _warehouse_quick_scan_result(
    db: Session,
    session: WarehouseStockCountSession,
    scan: WarehouseStockCountScan,
    unit_row: InventoryUnitModel | None,
    product: WarehouseProduct | None,
    message: str,
) -> WarehouseQuickScanResult:
    summary_data = _warehouse_quick_scan_summary_data(db, session)
    expected_count = 0
    scanned_count = 0
    if product is not None:
        expected_count = summary_data["expected_by_product"].get(product.id, 0)
        scanned_count = summary_data["matched_by_product"].get(product.id, 0)
    return WarehouseQuickScanResult(
        session_id=session.id,
        scan_status=WarehouseQuickScanStatus(scan.scan_status),
        message=message,
        product_name=_warehouse_quick_scan_product_name(product, unit_row) if unit_row or product else None,
        warehouse_product_id=product.id if product else None,
        stock_unit_id=unit_row.id if unit_row else None,
        barcode=scan.barcode,
        pack_size=_warehouse_quick_scan_pack_size(product, unit_row),
        batch=unit_row.batch.batch_number if unit_row and unit_row.batch else None,
        expiry_date=unit_row.expiry_date if unit_row else None,
        scanned_count=scanned_count,
        expected_count=expected_count,
        remaining_count=max(0, expected_count - scanned_count),
    )


def _warehouse_quick_scan_summary(
    db: Session,
    session: WarehouseStockCountSession,
) -> WarehouseQuickScanSummary:
    data = _warehouse_quick_scan_summary_data(db, session)
    recent_scans = list(
        db.scalars(
            select(WarehouseStockCountScan)
            .where(WarehouseStockCountScan.session_id == session.id)
            .options(
                joinedload(WarehouseStockCountScan.warehouse_product),
                joinedload(WarehouseStockCountScan.scanned_by),
            )
            .order_by(WarehouseStockCountScan.scanned_at.desc())
            .limit(20),
        ).all(),
    )
    return WarehouseQuickScanSummary(
        session_id=session.id,
        status=WarehouseQuickScanSessionStatus(session.status),
        expected_units_count=data["expected_units_count"],
        matched_units_count=data["matched_units_count"],
        missing_units_count=len(data["missing_units"]),
        unknown_scans_count=data["unknown_scans_count"],
        duplicate_scans_count=data["duplicate_scans_count"],
        not_available_scans_count=data["not_available_scans_count"],
        products=data["products"],
        recent_scans=[
            WarehouseQuickScanRecentScanRead(
                id=scan.id,
                barcode=scan.barcode,
                scan_status=WarehouseQuickScanStatus(scan.scan_status),
                message=scan.message,
                product_name=scan.warehouse_product.display_name if scan.warehouse_product else None,
                scanned_at=scan.scanned_at,
                scanned_by_name=scan.scanned_by.full_name if scan.scanned_by else None,
            )
            for scan in recent_scans
        ],
    )


def _warehouse_quick_scan_summary_data(
    db: Session,
    session: WarehouseStockCountSession,
) -> dict:
    expected_units = _warehouse_quick_scan_expected_units(db)
    expected_ids = {unit_row.id for unit_row, _product in expected_units}
    expected_by_product: dict[UUID, int] = {}
    expected_product_by_id: dict[UUID, WarehouseProduct] = {}
    units_by_product: dict[UUID, list[InventoryUnitModel]] = {}
    product_by_unit_id: dict[UUID, WarehouseProduct] = {}
    for unit_row, product in expected_units:
        if product is None:
            continue
        expected_by_product[product.id] = expected_by_product.get(product.id, 0) + 1
        expected_product_by_id[product.id] = product
        units_by_product.setdefault(product.id, []).append(unit_row)
        product_by_unit_id[unit_row.id] = product

    matched_ids = set(
        db.scalars(
            select(WarehouseStockCountScan.stock_unit_id).where(
                WarehouseStockCountScan.session_id == session.id,
                WarehouseStockCountScan.scan_status == WarehouseQuickScanStatus.MATCHED.value,
                WarehouseStockCountScan.stock_unit_id.is_not(None),
            ),
        ).all(),
    )
    matched_expected_ids = expected_ids & matched_ids
    matched_by_product: dict[UUID, int] = {}
    for unit_id in matched_expected_ids:
        product = product_by_unit_id.get(unit_id)
        if product is not None:
            matched_by_product[product.id] = matched_by_product.get(product.id, 0) + 1

    scan_counts = dict(
        db.execute(
            select(WarehouseStockCountScan.scan_status, func.count())
            .where(WarehouseStockCountScan.session_id == session.id)
            .group_by(WarehouseStockCountScan.scan_status),
        ).all(),
    )

    products: list[WarehouseQuickScanProductSummary] = []
    missing_units: list[tuple[InventoryUnitModel, WarehouseProduct | None]] = []
    for product_id, product_units in units_by_product.items():
        product = expected_product_by_id[product_id]
        missing_for_product = [unit_row for unit_row in product_units if unit_row.id not in matched_expected_ids]
        for unit_row in missing_for_product:
            missing_units.append((unit_row, product))
        expected_count = expected_by_product.get(product_id, 0)
        scanned_count = matched_by_product.get(product_id, 0)
        missing_count = len(missing_for_product)
        products.append(
            WarehouseQuickScanProductSummary(
                warehouse_product_id=product.id,
                product_name=product.display_name or product.product_name,
                expected_count=expected_count,
                scanned_count=scanned_count,
                missing_count=missing_count,
                status="MATCHED" if missing_count == 0 else "MISSING",
                missing_units=[
                    WarehouseQuickScanMissingUnitRead(
                        stock_unit_id=unit_row.id,
                        barcode=unit_row.unit_barcode,
                        batch=unit_row.batch.batch_number if unit_row.batch else None,
                        expiry_date=unit_row.expiry_date,
                    )
                    for unit_row in missing_for_product
                ],
            ),
        )
    products.sort(key=lambda row: (row.status != "MISSING", row.product_name.lower()))
    return {
        "expected_units_count": len(expected_units),
        "matched_units_count": len(matched_expected_ids),
        "missing_units": missing_units,
        "unknown_scans_count": int(scan_counts.get(WarehouseQuickScanStatus.UNKNOWN.value, 0)),
        "duplicate_scans_count": int(scan_counts.get(WarehouseQuickScanStatus.DUPLICATE.value, 0)),
        "not_available_scans_count": int(scan_counts.get(WarehouseQuickScanStatus.NOT_AVAILABLE.value, 0)),
        "products": products,
        "expected_by_product": expected_by_product,
        "matched_by_product": matched_by_product,
    }


def _get_warehouse_quick_scan_session_or_404(
    db: Session,
    session_id: UUID,
) -> WarehouseStockCountSession:
    session = db.get(WarehouseStockCountSession, session_id)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Warehouse quick scan session not found",
        )
    return session


def _ensure_warehouse_quick_scan_active(session: WarehouseStockCountSession) -> None:
    if session.status in {
        WarehouseQuickScanSessionStatus.COMPLETED.value,
        WarehouseQuickScanSessionStatus.CANCELLED.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This warehouse quick scan session is already closed",
        )


def _warehouse_quick_scan_product_name(
    product: WarehouseProduct | None,
    unit_row: InventoryUnitModel | None,
) -> str:
    if product is not None:
        return product.display_name or product.product_name
    if unit_row is not None and unit_row.item is not None:
        return unit_row.item.item_name
    return "Unknown product"


def _warehouse_quick_scan_pack_size(
    product: WarehouseProduct | None,
    unit_row: InventoryUnitModel | None,
) -> str | None:
    if product is not None:
        return f"{product.quantity_per_pack:g} {product.quantity_unit}"
    if unit_row is not None and unit_row.item is not None:
        return unit_row.item.pack_description
    return None


def _warehouse_quick_scan_target_status(
    reason: WarehouseQuickScanMissingReason | None,
) -> InventoryUnitStatus:
    if reason == WarehouseQuickScanMissingReason.CONSUMED:
        return InventoryUnitStatus.CONSUMED
    if reason == WarehouseQuickScanMissingReason.DAMAGED:
        return InventoryUnitStatus.DAMAGED
    return InventoryUnitStatus.RETIRED


def _warehouse_quick_scan_retired_reason(
    reason: WarehouseQuickScanMissingReason | None,
    note: str | None,
) -> str:
    reason_value = reason.value if reason else WarehouseQuickScanMissingReason.COUNT_CORRECTION.value
    if note:
        return f"Warehouse Quick Scan {reason_value}: {note}"
    return f"Warehouse Quick Scan {reason_value}"


def _append_unit_note(existing: str | None, addition: str) -> str:
    if not existing:
        return addition
    return f"{existing}\n{addition}"


def _write_warehouse_quick_scan_audit(
    db: Session,
    actor_user: User,
    session: WarehouseStockCountSession,
    summary_data: dict,
    reason: WarehouseQuickScanMissingReason | None,
    note: str | None,
    changed_units: list[WarehouseQuickScanChangedUnitRead],
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action="WAREHOUSE_QUICK_SCAN_COMPLETED",
            entity_type="warehouse_stock_count_session",
            entity_id=str(session.id),
            metadata_json={
                "session_id": str(session.id),
                "expected_units_count": summary_data["expected_units_count"],
                "matched_units_count": summary_data["matched_units_count"],
                "missing_units_count": len(summary_data["missing_units"]),
                "reason": reason.value if reason else None,
                "note": note,
                "affected_unit_count": len(changed_units),
                "affected_units": [
                    {
                        "stock_unit_id": str(unit.stock_unit_id),
                        "barcode": unit.barcode,
                        "warehouse_product_id": str(unit.warehouse_product_id) if unit.warehouse_product_id else None,
                        "product_name": unit.product_name,
                        "previous_status": unit.previous_status.value,
                        "new_status": unit.new_status.value,
                    }
                    for unit in changed_units[:200]
                ],
            },
        ),
    )


def _lowest_active_vendor_price_for_warehouse_product(
    db: Session,
    warehouse_product_id: UUID,
) -> InventoryVendorProductPrice | None:
    return db.scalar(
        select(InventoryVendorProductPrice)
        .join(InventoryVendor, InventoryVendor.id == InventoryVendorProductPrice.vendor_id)
        .where(
            InventoryVendorProductPrice.warehouse_product_id == warehouse_product_id,
            InventoryVendorProductPrice.is_active.is_(True),
            InventoryVendor.is_active.is_(True),
        )
        .options(joinedload(InventoryVendorProductPrice.vendor))
        .order_by(
            InventoryVendorProductPrice.unit_price.asc(),
            InventoryVendorProductPrice.updated_at.desc(),
        )
        .limit(1),
    )


def _warehouse_live_inventory_item_read(
    db: Session,
    product: WarehouseProduct,
    *,
    linked_vendors_count: int,
    lowest_price: tuple[Decimal, str] | None,
) -> WarehouseLiveInventoryItemRead:
    item, _link_path = _inventory_item_from_warehouse_product_link(db, product)
    available_packs = 0
    latest_received_at: datetime | None = None
    if item is not None:
        available_packs = int(
            db.scalar(
                select(func.count())
                .select_from(InventoryUnitModel)
                .where(
                    InventoryUnitModel.item_id == item.id,
                    InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
                    InventoryUnitModel.current_location == InventoryUnitLocation.WAREHOUSE.value,
                ),
            )
            or 0
        )
        latest_received_at = db.scalar(
            select(func.max(InventoryUnitModel.received_at))
            .where(
                InventoryUnitModel.item_id == item.id,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.WAREHOUSE.value,
            ),
        )
    pack_size_quantity = product.quantity_per_pack or Decimal("0")
    current_stock = Decimal(available_packs) * pack_size_quantity
    stock_status = _warehouse_live_stock_status(
        current_stock,
        product.min_stock,
        product.reorder_point,
        product.max_stock,
    )
    suggested_reorder_qty = _warehouse_suggested_reorder_qty(
        current_stock,
        product.reorder_point,
        product.max_stock,
    )
    return WarehouseLiveInventoryItemRead(
        warehouse_product_id=product.id,
        inventory_item_id=item.id if item else None,
        product_name=product.product_name,
        display_name=product.display_name,
        product_code=product.product_code,
        category=product.category,
        pack_type=product.pack_type,
        quantity_per_pack=product.quantity_per_pack,
        quantity_unit=InventoryUnit(product.quantity_unit),
        pack_size_quantity=pack_size_quantity,
        stock_unit=InventoryUnit(product.quantity_unit),
        current_stock=current_stock,
        current_stock_quantity=current_stock,
        available_packs=available_packs,
        available_packs_count=available_packs,
        latest_received_at=latest_received_at,
        min_stock=product.min_stock,
        reorder_point=product.reorder_point,
        max_stock=product.max_stock,
        stock_status=stock_status,
        suggested_reorder_qty=suggested_reorder_qty,
        linked_vendors_count=linked_vendors_count,
        lowest_vendor_price=lowest_price[0] if lowest_price else None,
        lowest_vendor_currency=lowest_price[1] if lowest_price else None,
    )


def _warehouse_live_stock_status(
    current_stock: Decimal,
    min_stock: Decimal | None,
    reorder_point: Decimal | None,
    max_stock: Decimal | None,
) -> WarehouseLiveStockStatus:
    if min_stock is None or reorder_point is None or max_stock is None:
        return WarehouseLiveStockStatus.LIMITS_MISSING
    if current_stock <= Decimal("0"):
        return WarehouseLiveStockStatus.NO_STOCK
    if current_stock < min_stock:
        return WarehouseLiveStockStatus.BELOW_MIN
    if current_stock <= reorder_point:
        return WarehouseLiveStockStatus.REORDER_NEEDED
    if current_stock > max_stock:
        return WarehouseLiveStockStatus.OVER_MAX
    return WarehouseLiveStockStatus.HEALTHY


def _warehouse_suggested_reorder_qty(
    current_stock: Decimal,
    reorder_point: Decimal | None,
    max_stock: Decimal | None,
) -> Decimal | None:
    if reorder_point is None or max_stock is None:
        return None
    if current_stock <= reorder_point:
        return max(Decimal("0"), max_stock - current_stock)
    return Decimal("0")


def _serialize_warehouse_procurement_cart(
    cart: WarehouseProcurementCart,
) -> WarehouseProcurementCartRead:
    grouped_items: dict[tuple[UUID, str], list[WarehouseProcurementCartItemRead]] = {}
    vendor_names: dict[tuple[UUID, str], str] = {}
    for item in sorted(
        cart.items,
        key=lambda row: (
            row.vendor.vendor_name if row.vendor else "",
            row.warehouse_product.display_name if row.warehouse_product else "",
        ),
    ):
        serialized_item = _serialize_warehouse_procurement_cart_item(item)
        group_key = (serialized_item.vendor_id, serialized_item.currency)
        grouped_items.setdefault(group_key, []).append(serialized_item)
        vendor_names[group_key] = serialized_item.vendor_name

    vendor_groups: list[WarehouseProcurementCartVendorGroupRead] = []
    grand_total = Decimal("0")
    total_quantity = 0
    total_items = 0
    for (vendor_id, currency), items in grouped_items.items():
        subtotal = sum((item.line_total for item in items), Decimal("0"))
        group_quantity = sum(item.quantity for item in items)
        grand_total += subtotal
        total_quantity += group_quantity
        total_items += len(items)
        vendor_groups.append(
            WarehouseProcurementCartVendorGroupRead(
                vendor_id=vendor_id,
                vendor_name=vendor_names[(vendor_id, currency)],
                currency=currency,
                items=items,
                subtotal=subtotal,
                total_quantity=group_quantity,
                item_count=len(items),
            ),
        )

    return WarehouseProcurementCartRead(
        id=cart.id,
        status=WarehouseProcurementCartStatus(cart.status),
        vendor_groups=vendor_groups,
        grand_total=grand_total,
        total_quantity=total_quantity,
        total_items=total_items,
        created_at=cart.created_at,
        updated_at=cart.updated_at,
    )


def _serialize_warehouse_procurement_cart_item(
    item: WarehouseProcurementCartItem,
) -> WarehouseProcurementCartItemRead:
    product = item.warehouse_product
    vendor = item.vendor
    return WarehouseProcurementCartItemRead(
        id=item.id,
        warehouse_product_id=item.warehouse_product_id,
        product_name=product.product_name if product else "Unknown product",
        display_name=product.display_name if product else "Unknown product",
        pack_type=product.pack_type if product else "",
        quantity_per_pack=product.quantity_per_pack if product else Decimal("0"),
        quantity_unit=product.quantity_unit if product else "UNITS",
        vendor_id=item.vendor_id,
        vendor_name=vendor.vendor_name if vendor else "Unknown vendor",
        vendor_price_id=item.vendor_price_id,
        quantity=item.quantity,
        unit_price=item.unit_price,
        currency=item.currency,
        line_total=item.line_total,
        notes=item.notes,
        source=WarehouseProcurementCartItemSource(item.source),
        generated_at=item.generated_at,
        image_url=product.image_url if product else None,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _serialize_warehouse_procurement_product(
    product: WarehouseProduct,
    vendor_id: UUID | None = None,
) -> WarehouseProcurementProductRead:
    active_vendor_prices = [
        price
        for price in product.vendor_prices
        if price.is_active
        and price.vendor
        and price.vendor.is_active
        and (vendor_id is None or price.vendor_id == vendor_id)
    ]
    active_vendor_prices.sort(key=lambda price: (price.vendor.vendor_name, price.unit_price))
    aliases = sorted(
        {
            alias.alias_name
            for alias in product.aliases
            if alias.is_active and alias.alias_name
        },
    )
    return WarehouseProcurementProductRead(
        warehouse_product_id=product.id,
        product_name=product.product_name,
        display_name=product.display_name,
        pack_type=product.pack_type,
        quantity_per_pack=product.quantity_per_pack,
        quantity_unit=product.quantity_unit,
        image_url=product.image_url,
        aliases=aliases,
        active_vendor_prices=[
            WarehouseProcurementVendorPriceRead(
                vendor_price_id=price.id,
                vendor_id=price.vendor_id,
                vendor_name=price.vendor.vendor_name,
                unit_price=price.unit_price,
                currency=price.currency,
                min_order_quantity=price.min_order_quantity,
                lead_time_days=price.lead_time_days,
            )
            for price in active_vendor_prices
        ],
    )


def _create_vendor_price_history(
    db: Session,
    price: InventoryVendorProductPrice,
    old_price: Decimal | None,
    new_price: Decimal,
    source: str,
    actor_user: User,
) -> InventoryVendorPriceHistory:
    if price.warehouse_product_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vendor price is not linked to a warehouse product.",
        )
    history = InventoryVendorPriceHistory(
        vendor_price_id=price.id,
        warehouse_product_id=price.warehouse_product_id,
        vendor_id=price.vendor_id,
        old_price=old_price,
        new_price=new_price,
        currency=price.currency,
        source=source,
        changed_by_id=actor_user.id,
        changed_at=_utc_now(),
    )
    db.add(history)
    return history


def _warehouse_product_display_name(payload: WarehouseSetupProductCreate) -> str:
    return _warehouse_product_display_name_from_values(
        product_name=payload.product_name,
        display_name=payload.display_name,
        pack_type=payload.pack_type,
        quantity_per_pack=payload.quantity_per_pack,
        quantity_unit=payload.quantity_unit.value,
    )


def _warehouse_product_display_name_from_values(
    product_name: str,
    display_name: str | None,
    pack_type: str,
    quantity_per_pack: Decimal | str,
    quantity_unit: str | InventoryUnit,
) -> str:
    cleaned_display = _clean_optional_text(display_name)
    if cleaned_display:
        return cleaned_display
    quantity = Decimal(str(quantity_per_pack))
    quantity_text = (
        str(int(quantity))
        if quantity == quantity.to_integral_value()
        else f"{quantity.normalize():f}".rstrip("0").rstrip(".")
    )
    unit_text = quantity_unit.value if hasattr(quantity_unit, "value") else quantity_unit
    return f"{product_name.strip()} - {quantity_text} {unit_text} {pack_type.strip().title()}"


def _ensure_unique_warehouse_product_display_name(
    db: Session,
    display_name: str,
    exclude_product_id: UUID | None = None,
) -> None:
    query = select(WarehouseProduct.id).where(WarehouseProduct.display_name == display_name)
    if exclude_product_id is not None:
        query = query.where(WarehouseProduct.id != exclude_product_id)
    if db.scalar(query) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Warehouse product display name already exists.",
        )


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _active_branch_count(db: Session) -> int:
    return db.scalar(
        select(func.count()).select_from(Branch).where(Branch.is_active.is_(True)),
    ) or 0


def _configured_branch_count(db: Session, item_id: UUID) -> int:
    return db.scalar(
        select(func.count())
        .select_from(BranchStockLimit)
        .join(Branch, Branch.id == BranchStockLimit.branch_id)
        .where(
            BranchStockLimit.item_id == item_id,
            BranchStockLimit.is_active.is_(True),
            Branch.is_active.is_(True),
        ),
    ) or 0


def _configured_branch_counts(
    db: Session,
    item_ids: list[UUID],
) -> dict[UUID, int]:
    if not item_ids:
        return {}
    rows = db.execute(
        select(BranchStockLimit.item_id, func.count(BranchStockLimit.id))
        .join(Branch, Branch.id == BranchStockLimit.branch_id)
        .where(
            BranchStockLimit.item_id.in_(item_ids),
            BranchStockLimit.is_active.is_(True),
            Branch.is_active.is_(True),
        )
        .group_by(BranchStockLimit.item_id),
    ).all()
    return {item_id: count for item_id, count in rows}


def _branch_limit_context_branch_id(
    db: Session,
    actor_user: User,
    branch_id: UUID | None,
) -> UUID | None:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        return None
    if branch_id is not None:
        _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)
        return branch_id

    assignment = db.scalar(
        select(UserBranchAssignment)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .where(
            UserBranchAssignment.user_id == actor_user.id,
            Branch.is_active.is_(True),
        )
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc()),
    )
    return assignment.branch_id if assignment else None


def _ensure_branch_manager_assigned_to_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Branch Managers can perform this inventory action",
        )
    assignment_id = db.scalar(
        select(UserBranchAssignment.id)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .where(
            UserBranchAssignment.user_id == actor_user.id,
            UserBranchAssignment.branch_id == branch_id,
            Branch.is_active.is_(True),
        ),
    )
    if assignment_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view inventory limits for this branch",
        )


def _ensure_can_initialize_empty_branch_inventory(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)


def _branch_limits_for_items(
    db: Session,
    item_ids: list[UUID],
    branch_id: UUID,
) -> dict[UUID, BranchStockLimit]:
    if not item_ids:
        return {}
    rows = db.scalars(
        select(BranchStockLimit).where(
            BranchStockLimit.item_id.in_(item_ids),
            BranchStockLimit.branch_id == branch_id,
            BranchStockLimit.is_active.is_(True),
        ),
    ).all()
    return {limit.item_id: limit for limit in rows}


def _active_inventory_item_count(db: Session) -> int:
    return db.scalar(
        select(func.count())
        .select_from(InventoryItem)
        .where(InventoryItem.is_active.is_(True)),
    ) or 0


def _distinct_scanned_item_count(db: Session, session_id: UUID) -> int:
    return db.scalar(
        select(func.count(func.distinct(StockScanUnit.item_id)))
        .select_from(StockScanUnit)
        .where(StockScanUnit.scan_session_id == session_id),
    ) or 0


def _unique_unit_scan_count(db: Session, session_id: UUID) -> int:
    return db.scalar(
        select(func.count())
        .select_from(StockScanUnit)
        .where(StockScanUnit.scan_session_id == session_id),
    ) or 0


def _unique_unit_scan_count_for_item(db: Session, session_id: UUID, item_id: UUID) -> int:
    return db.scalar(
        select(func.count())
        .select_from(StockScanUnit)
        .where(
            StockScanUnit.scan_session_id == session_id,
            StockScanUnit.item_id == item_id,
        ),
    ) or 0


def _branch_limit_for_item(
    db: Session,
    item_id: UUID,
    branch_id: UUID,
) -> BranchStockLimit | None:
    return db.scalar(
        select(BranchStockLimit).where(
            BranchStockLimit.item_id == item_id,
            BranchStockLimit.branch_id == branch_id,
            BranchStockLimit.is_active.is_(True),
        ),
    )


def _stock_levels_for_items(
    db: Session,
    item_ids: list[UUID],
    branch_id: UUID,
) -> dict[UUID, BranchStockLevel]:
    if not item_ids:
        return {}
    rows = db.scalars(
        select(BranchStockLevel)
        .where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id.in_(item_ids),
        )
        .options(joinedload(BranchStockLevel.last_scanned_by)),
    ).all()
    return {level.item_id: level for level in rows}


def calculate_replenishment_need(
    stock_level: BranchStockLevel | None,
    stock_limit: BranchStockLimit | None,
    item: InventoryItem,
    waiting_info: dict | None = None,
) -> dict | None:
    if stock_level is None or stock_limit is None:
        return None
    current_quantity = stock_level.current_quantity
    live_status = effective_branch_stock_status(stock_level, stock_limit)
    if current_quantity is None or live_status == BranchStockStatus.UNKNOWN:
        return None
    if stock_limit.reorder_point is None or stock_limit.max_stock is None:
        return None
    reorder_point = stock_limit.reorder_point
    max_stock = stock_limit.max_stock
    waiting_units = int((waiting_info or {}).get("waiting_units", 0) or 0)
    waiting_quantity = Decimal((waiting_info or {}).get("waiting_quantity", Decimal("0")) or Decimal("0"))
    effective_quantity = current_quantity + waiting_quantity
    if effective_quantity >= reorder_point:
        return None
    trigger_type = ReplenishmentTriggerType.REQUIRED

    required_quantity = max_stock - effective_quantity
    if required_quantity <= 0:
        return None
    suggested_units = _ceil_decimal(required_quantity / item.pack_size)
    if suggested_units <= 0:
        return None
    covered_quantity = Decimal(suggested_units) * item.pack_size
    return {
        "trigger_type": trigger_type,
        "stock_status": live_status.value,
        "current_quantity": current_quantity,
        "waiting_for_arrival_units": waiting_units,
        "waiting_for_arrival_quantity": waiting_quantity,
        "effective_quantity": effective_quantity,
        "waiting_order_refs": list((waiting_info or {}).get("po_numbers", []) or []),
        "min_stock": stock_limit.min_stock,
        "reorder_point": reorder_point,
        "max_stock": max_stock,
        "pack_size": item.pack_size,
        "unit": item.unit,
        "suggested_units": suggested_units,
        "manager_units": suggested_units,
        "covered_quantity": covered_quantity,
    }


WAITING_FOR_ARRIVAL_ORDER_STATUSES = {"SUBMITTED", "PACKING", "PACKED", "IN_TRANSIT"}


def get_waiting_for_arrival_quantities_for_branch(
    db: Session,
    branch_id: UUID,
) -> dict[UUID, dict]:
    rows = list(
        db.scalars(
            select(InventoryOrderItem)
            .join(InventoryOrder, InventoryOrder.id == InventoryOrderItem.order_id)
            .where(
                InventoryOrder.branch_id == branch_id,
                InventoryOrder.status.in_(WAITING_FOR_ARRIVAL_ORDER_STATUSES),
            )
            .options(
                joinedload(InventoryOrderItem.order),
                joinedload(InventoryOrderItem.item),
            ),
        ).all(),
    )
    waiting: dict[UUID, dict] = {}
    for row in rows:
        entry = waiting.setdefault(
            row.item_id,
            {
                "waiting_units": 0,
                "waiting_quantity": Decimal("0"),
                "po_numbers": [],
            },
        )
        entry["waiting_units"] += row.requested_units or 0
        entry["waiting_quantity"] += row.requested_quantity or Decimal("0")
        if row.order and row.order.order_number not in entry["po_numbers"]:
            entry["po_numbers"].append(row.order.order_number)

    direct_po_rows = list(
        db.scalars(
            select(WarehouseVendorPurchaseOrderItem)
            .join(
                WarehouseVendorPurchaseOrder,
                WarehouseVendorPurchaseOrder.id
                == WarehouseVendorPurchaseOrderItem.purchase_order_id,
            )
            .join(
                InventoryVendorProductPrice,
                InventoryVendorProductPrice.id
                == WarehouseVendorPurchaseOrderItem.vendor_price_id,
            )
            .where(
                WarehouseVendorPurchaseOrder.branch_id == branch_id,
                WarehouseVendorPurchaseOrder.status.in_(
                    {
                        WarehouseVendorPOStatus.SENT.value,
                        WarehouseVendorPOStatus.PARTIALLY_RECEIVED.value,
                    },
                ),
                InventoryVendorProductPrice.item_id.is_not(None),
            )
            .options(
                joinedload(WarehouseVendorPurchaseOrderItem.purchase_order),
                joinedload(WarehouseVendorPurchaseOrderItem.vendor_price),
            )
        ).all(),
    )
    for row in direct_po_rows:
        item_id = row.vendor_price.item_id if row.vendor_price else None
        if item_id is None:
            continue
        remaining_units = max(0, (row.quantity or 0) - (row.received_quantity or 0))
        if remaining_units <= 0:
            continue
        entry = waiting.setdefault(
            item_id,
            {
                "waiting_units": 0,
                "waiting_quantity": Decimal("0"),
                "po_numbers": [],
            },
        )
        entry["waiting_units"] += remaining_units
        entry["waiting_quantity"] += (
            Decimal(remaining_units) * row.quantity_per_pack_snapshot
        )
        po_number = row.purchase_order.po_number if row.purchase_order else None
        if po_number and po_number not in entry["po_numbers"]:
            entry["po_numbers"].append(po_number)
    return waiting


def _waiting_covered_items_for_branch(
    db: Session,
    branch_id: UUID,
) -> list[BranchReplenishmentWaitingCoveredItemRead]:
    items = list(
        db.scalars(
            select(InventoryItem)
            .where(
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            )
            .order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    item_ids = [item.id for item in items]
    limits = _branch_limits_for_items(db, item_ids, branch_id)
    stock_levels = _stock_levels_for_items(db, item_ids, branch_id)
    waiting_quantities = get_waiting_for_arrival_quantities_for_branch(db, branch_id)
    covered: list[BranchReplenishmentWaitingCoveredItemRead] = []
    for item in items:
        level = stock_levels.get(item.id)
        limit = limits.get(item.id)
        waiting_info = waiting_quantities.get(item.id)
        if level is None or limit is None or waiting_info is None:
            continue
        if level.current_quantity is None or limit.reorder_point is None:
            continue
        current_quantity = level.current_quantity
        waiting_quantity = Decimal(waiting_info.get("waiting_quantity") or Decimal("0"))
        if waiting_quantity <= 0:
            continue
        effective_quantity = current_quantity + waiting_quantity
        if current_quantity <= limit.reorder_point and effective_quantity >= limit.reorder_point:
            covered.append(
                BranchReplenishmentWaitingCoveredItemRead(
                    item_id=item.id,
                    item_name=item.item_name,
                    current_quantity=current_quantity,
                    waiting_for_arrival_quantity=waiting_quantity,
                    effective_quantity=effective_quantity,
                    reorder_point=limit.reorder_point,
                    max_stock=limit.max_stock,
                    unit=_inventory_unit_or_default(item.unit),
                    waiting_order_refs=list(waiting_info.get("po_numbers") or []),
                ),
            )
    return covered


def _ceil_decimal(value: Decimal) -> int:
    return int(value.to_integral_value(rounding=ROUND_CEILING))


def _calculated_stock_quantity(scanned_packs: Decimal, item: InventoryItem) -> Decimal:
    return scanned_packs * item.pack_size


def _repair_stock_level_from_last_scan(
    db: Session,
    level: BranchStockLevel,
    item: InventoryItem,
    limit: BranchStockLimit | None,
) -> bool:
    if level.last_scan_session_id is None:
        return False

    scan = db.scalar(
        select(StockScan)
        .join(StockScanSession, StockScanSession.id == StockScan.scan_session_id)
        .where(
            StockScan.scan_session_id == level.last_scan_session_id,
            StockScan.item_id == item.id,
            StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
        ),
    )
    if scan is None:
        return False

    calculated_quantity = _calculated_stock_quantity(scan.quantity_scanned, item)
    calculated_status = calculate_branch_stock_status(
        calculated_quantity,
        limit.min_stock if limit else None,
        limit.reorder_point if limit else None,
        limit.max_stock if limit else None,
    )
    changed = False
    if level.current_quantity != calculated_quantity:
        level.current_quantity = calculated_quantity
        changed = True
    if level.status != calculated_status.value:
        level.status = calculated_status.value
        changed = True
    if changed:
        level.updated_at = _utc_now()
        db.flush()
    return changed


def _upsert_branch_stock_level_from_count(
    db: Session,
    branch_id: UUID,
    item: InventoryItem,
    unit_count: int,
    limit: BranchStockLimit | None,
    scanned_at: datetime,
    actor_user: User,
    session: StockScanSession,
) -> BranchStockLevel:
    current_quantity = _calculated_stock_quantity(Decimal(unit_count), item)
    status_value = calculate_branch_stock_status(
        current_quantity,
        limit.min_stock if limit else None,
        limit.reorder_point if limit else None,
        limit.max_stock if limit else None,
    )
    level = db.scalar(
        select(BranchStockLevel).where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item.id,
        ),
    )
    if level is None:
        level = BranchStockLevel(
            branch_id=branch_id,
            item_id=item.id,
            current_quantity=current_quantity,
            last_scan_type=_normalize_scan_type_value(session.scan_type),
            last_scanned_at=scanned_at,
            last_scanned_by_id=actor_user.id,
            last_scan_session_id=session.id,
            status=status_value.value,
            updated_at=scanned_at,
        )
        db.add(level)
        db.flush()
        return level
    level.current_quantity = current_quantity
    level.last_scan_type = _normalize_scan_type_value(session.scan_type)
    level.last_scanned_at = scanned_at
    level.last_scanned_by_id = actor_user.id
    level.last_scan_session_id = session.id
    level.status = status_value.value
    level.updated_at = scanned_at
    db.flush()
    return level


def recalculate_branch_stock_level_from_units(
    db: Session,
    branch_id: UUID,
    item_id: UUID,
    scanned_at: datetime,
    actor_user: User,
    session: StockScanSession,
) -> BranchStockLevel:
    item = _get_item_or_404(db, item_id)
    active_unit_count = (
        db.scalar(
            select(func.count())
            .select_from(InventoryUnitModel)
            .where(
                InventoryUnitModel.branch_id == branch_id,
                InventoryUnitModel.item_id == item_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
                InventoryUnitModel.status.notin_(
                    [
                        InventoryUnitStatus.CONSUMED.value,
                        InventoryUnitStatus.DAMAGED.value,
                        InventoryUnitStatus.EXPIRED.value,
                        InventoryUnitStatus.RETIRED.value,
                    ],
                ),
            ),
        )
        or 0
    )
    return _upsert_branch_stock_level_from_count(
        db,
        branch_id,
        item,
        active_unit_count,
        _branch_limit_for_item(db, item_id, branch_id),
        scanned_at,
        actor_user,
        session,
    )


def recalculate_branch_stock_level_from_units_for_receiving(
    db: Session,
    branch_id: UUID,
    item_id: UUID,
    received_at: datetime,
    actor_user: User,
) -> BranchStockLevel:
    level, _ = recalculate_branch_stock_level_from_available_units(
        db,
        branch_id,
        item_id,
        updated_at=received_at,
        actor_user=actor_user,
        create_if_missing=True,
    )
    return level


def recalculate_branch_stock_level_from_available_units(
    db: Session,
    branch_id: UUID,
    item_id: UUID,
    updated_at: datetime,
    actor_user: User | None = None,
    create_if_missing: bool = False,
    force: bool = False,
) -> tuple[BranchStockLevel | None, bool]:
    if not force and is_quantity_stock_mode(db):
        # Quantity mode: the stock ledger owns BranchStockLevel. Counting barcode units here
        # would overwrite the ledger numbers with stale barcode stock.
        level = db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == branch_id,
                BranchStockLevel.item_id == item_id,
            ),
        )
        return level, False
    item = _get_item_or_404(db, item_id)
    available_unit_count = (
        db.scalar(
            select(func.count())
            .select_from(InventoryUnitModel)
            .where(
                InventoryUnitModel.branch_id == branch_id,
                InventoryUnitModel.item_id == item_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
            ),
        )
        or 0
    )
    current_quantity = _calculated_stock_quantity(Decimal(available_unit_count), item)
    limit = _branch_limit_for_item(db, item_id, branch_id)
    status_value = calculate_branch_stock_status(
        current_quantity,
        limit.min_stock if limit else None,
        limit.reorder_point if limit else None,
        limit.max_stock if limit else None,
    )
    level = db.scalar(
        select(BranchStockLevel).where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item.id,
        ),
    )
    if level is None:
        if not create_if_missing and available_unit_count <= 0:
            return None, False
        level = BranchStockLevel(
            branch_id=branch_id,
            item_id=item.id,
            current_quantity=current_quantity,
            last_scan_type=StockScanType.STOCK_ADD.value if actor_user is not None else None,
            last_scanned_at=updated_at if actor_user is not None else None,
            last_scanned_by_id=actor_user.id if actor_user is not None else None,
            last_scan_session_id=None,
            status=status_value.value,
            updated_at=updated_at,
        )
        db.add(level)
        db.flush()
        return level, True
    changed = False
    if level.current_quantity != current_quantity:
        level.current_quantity = current_quantity
        changed = True
    if level.status != status_value.value:
        level.status = status_value.value
        changed = True
    if actor_user is not None:
        if level.last_scan_type != StockScanType.STOCK_ADD.value:
            level.last_scan_type = StockScanType.STOCK_ADD.value
            changed = True
        if level.last_scanned_at != updated_at:
            level.last_scanned_at = updated_at
            changed = True
        if level.last_scanned_by_id != actor_user.id:
            level.last_scanned_by_id = actor_user.id
            changed = True
        if level.last_scan_session_id is not None:
            level.last_scan_session_id = None
            changed = True
    if changed:
        level.updated_at = updated_at
    db.flush()
    return level, changed


def _refresh_branch_stock_levels_from_available_units(
    db: Session,
    branch_id: UUID,
) -> bool:
    item_ids = set(
        db.scalars(
            select(InventoryItem.id).where(
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            ),
        ).all(),
    )
    configured_item_ids = set(
        db.scalars(
            select(BranchStockLimit.item_id).where(
                BranchStockLimit.branch_id == branch_id,
                BranchStockLimit.is_active.is_(True),
            ),
        ).all(),
    )
    existing_level_item_ids = set(
        db.scalars(
            select(BranchStockLevel.item_id).where(BranchStockLevel.branch_id == branch_id),
        ).all(),
    )
    available_unit_item_ids = set(
        db.scalars(
            select(InventoryUnitModel.item_id)
            .where(
                InventoryUnitModel.branch_id == branch_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
            )
            .distinct(),
        ).all(),
    )
    refresh_item_ids = item_ids & (
        configured_item_ids | existing_level_item_ids | available_unit_item_ids
    )
    now = _utc_now()
    changed = False
    for item_id in refresh_item_ids:
        _, item_changed = recalculate_branch_stock_level_from_available_units(
            db,
            branch_id,
            item_id,
            updated_at=now,
            actor_user=None,
            create_if_missing=item_id in existing_level_item_ids or item_id in available_unit_item_ids,
        )
        changed = changed or item_changed
    return changed


def _get_or_create_daily_ledger(
    db: Session,
    branch_id: UUID,
    business_date: date,
) -> BranchInventoryDailyLedger:
    ledger = db.scalar(
        select(BranchInventoryDailyLedger).where(
            BranchInventoryDailyLedger.branch_id == branch_id,
            BranchInventoryDailyLedger.business_date == business_date,
        ),
    )
    if ledger is not None:
        return ledger
    ledger = BranchInventoryDailyLedger(
        branch_id=branch_id,
        business_date=business_date,
    )
    db.add(ledger)
    db.flush()
    return ledger


def detect_scan_variances_for_session(
    db: Session,
    session: StockScanSession,
    item_by_id: dict[UUID, InventoryItem],
    now: datetime,
) -> list[InventoryScanVariance]:
    scan_type_value = _normalize_scan_type_value(session.scan_type)
    if scan_type_value not in {
        StockScanType.OPENING.value,
        StockScanType.QUICK_AUDIT.value,
        StockScanType.CLOSING.value,
    }:
        return []
    scanned_rows = list(
        db.scalars(
            select(StockScanUnit).where(StockScanUnit.scan_session_id == session.id),
        ).all(),
    )
    scanned_ids_by_item: dict[UUID, set[UUID]] = {}
    for scan in scanned_rows:
        scanned_ids_by_item.setdefault(scan.item_id, set()).add(scan.inventory_unit_id)

    available_units = list(
        db.scalars(
            select(InventoryUnitModel)
            .where(
                InventoryUnitModel.branch_id == session.branch_id,
                InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
                InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
            )
            .options(joinedload(InventoryUnitModel.item))
            .order_by(InventoryUnitModel.item_id.asc(), InventoryUnitModel.unit_barcode.asc()),
        ).all(),
    )
    available_by_item: dict[UUID, list[InventoryUnitModel]] = {}
    for unit_row in available_units:
        available_by_item.setdefault(unit_row.item_id, []).append(unit_row)

    variances: list[InventoryScanVariance] = []
    for item_id, item_units in available_by_item.items():
        available_ids = {unit_row.id for unit_row in item_units}
        scanned_ids = scanned_ids_by_item.get(item_id, set())
        missing_units = [unit_row for unit_row in item_units if unit_row.id not in scanned_ids]
        if not missing_units:
            continue
        existing = db.scalar(
            select(InventoryScanVariance)
            .where(
                InventoryScanVariance.scan_session_id == session.id,
                InventoryScanVariance.item_id == item_id,
            )
            .options(
                joinedload(InventoryScanVariance.item),
                selectinload(InventoryScanVariance.missing_unit_rows)
                .joinedload(InventoryScanVarianceMissingUnit.item),
            ),
        )
        if existing is not None:
            variances.append(existing)
            continue
        item = item_by_id.get(item_id) or item_units[0].item or _get_item_or_404(db, item_id)
        expected_units = len(available_ids)
        scanned_units = len(available_ids & scanned_ids)
        missing_count = len(missing_units)
        variance = InventoryScanVariance(
            branch_id=session.branch_id,
            scan_session_id=session.id,
            scan_type=scan_type_value,
            status=InventoryScanVarianceStatus.PENDING.value,
            item_id=item_id,
            expected_units=expected_units,
            scanned_units=scanned_units,
            missing_units=missing_count,
            expected_quantity=Decimal(expected_units) * item.pack_size,
            scanned_quantity=Decimal(scanned_units) * item.pack_size,
            missing_quantity=Decimal(missing_count) * item.pack_size,
        )
        db.add(variance)
        db.flush()
        for unit_row in missing_units:
            db.add(
                InventoryScanVarianceMissingUnit(
                    variance_id=variance.id,
                    branch_id=session.branch_id,
                    item_id=item_id,
                    inventory_unit_id=unit_row.id,
                    unit_barcode=unit_row.unit_barcode,
                    created_at=now,
                ),
            )
        db.flush()
        variances.append(variance)
    return _scan_variances_by_ids(db, [variance.id for variance in variances])


def _update_added_ledger_counts(
    db: Session,
    ledger: BranchInventoryDailyLedger,
    session: StockScanSession,
    unit_scans: list[StockScanUnit],
) -> None:
    session_ids = list(
        db.scalars(
            select(StockScanSession.id).where(
                StockScanSession.branch_id == session.branch_id,
                StockScanSession.business_date == ledger.business_date,
                StockScanSession.scan_type == StockScanType.STOCK_ADD.value,
                StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
            ),
        ).all(),
    )
    if session.id not in session_ids:
        session_ids.append(session.id)
    if not session_ids:
        ledger.total_added_units = 0
        return
    ledger.total_added_units = (
        db.scalar(
            select(func.count())
            .select_from(StockScanUnit)
            .where(StockScanUnit.scan_session_id.in_(session_ids)),
        )
        or len(unit_scans)
    )
    db.flush()


def detect_and_mark_consumed_units_for_day(
    db: Session,
    branch_id: UUID,
    business_date: date,
    closing_session: StockScanSession,
    actor_user: User,
) -> None:
    ledger = _get_or_create_daily_ledger(db, branch_id, business_date)
    opening_ids = _unit_ids_for_completed_scan_types(
        db,
        branch_id,
        business_date,
        [StockScanType.OPENING.value],
    )
    added_ids = _unit_ids_for_completed_scan_types(
        db,
        branch_id,
        business_date,
        [StockScanType.STOCK_ADD.value],
    )
    if not opening_ids:
        opening_ids = _unit_ids_for_completed_scan_types(
            db,
            branch_id,
            business_date,
            [StockScanType.INITIAL_LOAD.value],
        )
    closing_ids = set(
        db.scalars(
            select(StockScanUnit.inventory_unit_id).where(
                StockScanUnit.scan_session_id == closing_session.id,
            ),
        ).all(),
    )
    available_ids = opening_ids | added_ids
    consumed_ids = available_ids - closing_ids
    consumed_units = []
    if consumed_ids:
        consumed_units = list(
            db.scalars(
                select(InventoryUnitModel)
                .where(InventoryUnitModel.id.in_(consumed_ids))
                .options(joinedload(InventoryUnitModel.item)),
            ).all(),
        )
    now = _utc_now()
    countable_statuses = {
        InventoryUnitStatus.AVAILABLE.value,
        InventoryUnitStatus.DELIVERED.value,
        InventoryUnitStatus.IN_TRANSIT.value,
    }
    marked_consumed: list[InventoryUnitModel] = []
    for unit_row in consumed_units:
        if unit_row.status not in countable_statuses:
            continue
        unit_row.status = InventoryUnitStatus.CONSUMED.value
        unit_row.current_location = InventoryUnitLocation.CONSUMED.value
        unit_row.consumed_at = now
        unit_row.consumed_by_id = actor_user.id
        unit_row.branch_id = branch_id
        marked_consumed.append(unit_row)

    opening_counts = _unit_counts_by_item(db, opening_ids)
    added_counts = _unit_counts_by_item(db, added_ids)
    closing_counts = _unit_counts_by_item(db, closing_ids)
    consumed_counts = _unit_counts_by_item(db, {unit.id for unit in marked_consumed})
    item_ids = set(opening_counts) | set(added_counts) | set(closing_counts) | set(consumed_counts)
    items = {
        item.id: item
        for item in db.scalars(
            select(InventoryItem).where(InventoryItem.id.in_(item_ids)),
        ).all()
    } if item_ids else {}

    ledger.total_opening_units = sum(opening_counts.values())
    ledger.total_added_units = sum(added_counts.values())
    ledger.total_closing_units = sum(closing_counts.values())
    ledger.total_consumed_units = sum(consumed_counts.values())
    for item_id in item_ids:
        item = items.get(item_id)
        if item is None:
            continue
        usage = db.scalar(
            select(BranchInventoryDailyUsage).where(
                BranchInventoryDailyUsage.ledger_id == ledger.id,
                BranchInventoryDailyUsage.item_id == item_id,
            ),
        )
        if usage is None:
            usage = BranchInventoryDailyUsage(
                ledger_id=ledger.id,
                branch_id=branch_id,
                business_date=business_date,
                item_id=item_id,
                pack_size=item.pack_size,
                unit=item.unit,
            )
            db.add(usage)
        usage.opening_units = opening_counts.get(item_id, 0)
        usage.added_units = added_counts.get(item_id, 0)
        usage.closing_units = closing_counts.get(item_id, 0)
        usage.consumed_units = consumed_counts.get(item_id, 0)
        usage.pack_size = item.pack_size
        usage.unit = item.unit
        usage.opening_quantity = Decimal(usage.opening_units) * item.pack_size
        usage.added_quantity = Decimal(usage.added_units) * item.pack_size
        usage.closing_quantity = Decimal(usage.closing_units) * item.pack_size
        usage.consumed_quantity = Decimal(usage.consumed_units) * item.pack_size
    db.flush()


def _refresh_daily_usage_for_closing_session(
    db: Session,
    branch_id: UUID,
    closing_session: StockScanSession,
) -> None:
    branch = closing_session.branch or _get_branch_or_404(db, branch_id)
    business_date = closing_session.business_date or _branch_local_date(branch)
    ledger = _get_or_create_daily_ledger(db, branch_id, business_date)
    opening_ids = _unit_ids_for_completed_scan_types(
        db,
        branch_id,
        business_date,
        [StockScanType.OPENING.value],
    )
    added_ids = _unit_ids_for_completed_scan_types(
        db,
        branch_id,
        business_date,
        [StockScanType.STOCK_ADD.value],
    )
    if not opening_ids:
        opening_ids = _unit_ids_for_completed_scan_types(
            db,
            branch_id,
            business_date,
            [StockScanType.INITIAL_LOAD.value],
        )
    closing_ids = set(
        db.scalars(
            select(StockScanUnit.inventory_unit_id).where(
                StockScanUnit.scan_session_id == closing_session.id,
            ),
        ).all(),
    )
    consumed_rows = list(
        db.scalars(
            select(InventoryConsumedUnit).where(
                InventoryConsumedUnit.branch_id == branch_id,
                InventoryConsumedUnit.scan_session_id == closing_session.id,
            ),
        ).all(),
    )
    consumed_ids = {row.inventory_unit_id for row in consumed_rows}
    opening_counts = _unit_counts_by_item(db, opening_ids)
    added_counts = _unit_counts_by_item(db, added_ids)
    closing_counts = _unit_counts_by_item(db, closing_ids)
    consumed_counts = _unit_counts_by_item(db, consumed_ids)
    item_ids = set(opening_counts) | set(added_counts) | set(closing_counts) | set(consumed_counts)
    items = {
        item.id: item
        for item in db.scalars(
            select(InventoryItem).where(InventoryItem.id.in_(item_ids)),
        ).all()
    } if item_ids else {}

    ledger.closing_scan_session_id = closing_session.id
    ledger.total_opening_units = sum(opening_counts.values())
    ledger.total_added_units = sum(added_counts.values())
    ledger.total_closing_units = sum(closing_counts.values())
    ledger.total_consumed_units = sum(consumed_counts.values())
    for item_id in item_ids:
        item = items.get(item_id)
        if item is None:
            continue
        usage = db.scalar(
            select(BranchInventoryDailyUsage).where(
                BranchInventoryDailyUsage.ledger_id == ledger.id,
                BranchInventoryDailyUsage.item_id == item_id,
            ),
        )
        if usage is None:
            usage = BranchInventoryDailyUsage(
                ledger_id=ledger.id,
                branch_id=branch_id,
                business_date=business_date,
                item_id=item_id,
                pack_size=item.pack_size,
                unit=item.unit,
            )
            db.add(usage)
        usage.opening_units = opening_counts.get(item_id, 0)
        usage.added_units = added_counts.get(item_id, 0)
        usage.closing_units = closing_counts.get(item_id, 0)
        usage.consumed_units = consumed_counts.get(item_id, 0)
        usage.pack_size = item.pack_size
        usage.unit = item.unit
        usage.opening_quantity = Decimal(usage.opening_units) * item.pack_size
        usage.added_quantity = Decimal(usage.added_units) * item.pack_size
        usage.closing_quantity = Decimal(usage.closing_units) * item.pack_size
        usage.consumed_quantity = Decimal(usage.consumed_units) * item.pack_size
    db.flush()


def _unit_ids_for_completed_scan_types(
    db: Session,
    branch_id: UUID,
    business_date: date,
    scan_types: list[str],
) -> set[UUID]:
    return set(
        db.scalars(
            select(StockScanUnit.inventory_unit_id)
            .join(StockScanSession, StockScanSession.id == StockScanUnit.scan_session_id)
            .where(
                StockScanSession.branch_id == branch_id,
                StockScanSession.business_date == business_date,
                StockScanSession.scan_type.in_(scan_types),
                StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
            ),
        ).all(),
    )


def _unit_counts_by_item(db: Session, unit_ids: set[UUID]) -> dict[UUID, int]:
    if not unit_ids:
        return {}
    rows = db.execute(
        select(InventoryUnitModel.item_id, func.count())
        .where(InventoryUnitModel.id.in_(unit_ids))
        .group_by(InventoryUnitModel.item_id),
    ).all()
    return {item_id: int(count) for item_id, count in rows}


def _get_scan_session_or_404(db: Session, session_id: UUID) -> StockScanSession:
    session = db.scalar(
        select(StockScanSession)
        .where(StockScanSession.id == session_id)
        .options(
            joinedload(StockScanSession.branch),
            joinedload(StockScanSession.expected_item),
            joinedload(StockScanSession.onboarding),
            joinedload(StockScanSession.started_by),
            joinedload(StockScanSession.completed_by),
        ),
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock scan session not found",
        )
    return session


def _ensure_scan_actor_assigned(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role not in SCAN_ACCESS_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only assigned Branch Managers and Staff can scan branch inventory",
        )
    _ensure_user_assigned_to_branch(db, actor_user, branch_id)


def _ensure_can_view_scan_session(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    if actor_user.role in {UserRole.BRANCH_MANAGER, UserRole.STAFF}:
        _ensure_user_assigned_to_branch(db, actor_user, branch_id)
        return
    if actor_user.role in {UserRole.OPERATIONS_MANAGER, UserRole.STAKEHOLDER}:
        _ensure_user_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view this stock scan session",
    )


def _ensure_can_view_stock_levels(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role not in STOCK_LEVEL_READ_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view branch stock levels",
        )
    if actor_user.role in ADMIN_ROLES:
        return
    _ensure_user_assigned_to_branch(db, actor_user, branch_id)


def _ensure_user_assigned_to_branch(db: Session, actor_user: User, branch_id: UUID) -> None:
    assignment_id = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == actor_user.id,
            UserBranchAssignment.branch_id == branch_id,
        ),
    )
    if assignment_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this branch",
        )


def _scan_session_read(
    db: Session,
    session: StockScanSession,
    actor_user: User,
) -> StockScanSessionRead:
    unit_scans_by_item: dict[UUID, list[StockScanUnit]] = {}
    unit_scans = list(
        db.scalars(
            select(StockScanUnit)
            .where(StockScanUnit.scan_session_id == session.id)
            .options(
                joinedload(StockScanUnit.inventory_unit),
                joinedload(StockScanUnit.scanned_by),
            )
            .order_by(StockScanUnit.scanned_at.asc()),
        ).all(),
    )
    for unit_scan in unit_scans:
        unit_scans_by_item.setdefault(unit_scan.item_id, []).append(unit_scan)
    items = list(
        db.scalars(
            select(InventoryItem)
            .where(
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            )
            .order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    item_ids = [item.id for item in items]
    limits = _branch_limits_for_items(db, item_ids, session.branch_id)
    stock_levels = _stock_levels_for_items(db, item_ids, session.branch_id)
    return StockScanSessionRead(
        session_id=session.id,
        branch_id=session.branch_id,
        branch_name=session.branch.name if session.branch else "",
        scan_type=_stock_scan_type_or_default(session.scan_type),
        status=StockScanSessionStatus(session.status),
        started_by_name=session.started_by.full_name if session.started_by else "",
        started_at=session.started_at,
        completed_by_name=session.completed_by.full_name if session.completed_by else None,
        completed_at=session.completed_at,
        total_items_expected=session.total_items_expected,
        total_items_scanned=len(unit_scans_by_item),
        total_units_scanned=len(unit_scans),
        total_product_types_scanned=len(unit_scans_by_item),
        expected_item_id=session.expected_item_id,
        expected_item_name=session.expected_item.item_name if session.expected_item else None,
        onboarding_id=session.onboarding_id,
        items=[
            _scan_item_read(
                item,
                unit_scans_by_item.get(item.id, []),
                limits.get(item.id),
                stock_levels.get(item.id),
                actor_user.role in ADMIN_ROLES,
            )
            for item in items
        ],
    )


def _scan_item_read(
    item: InventoryItem,
    unit_scans: list[StockScanUnit],
    limit: BranchStockLimit | None,
    stock_level: BranchStockLevel | None,
    can_view_barcode: bool,
) -> StockScanItemRead:
    current_quantity = stock_level.current_quantity if stock_level else None
    units_scanned_count = len(unit_scans)
    calculated_stock_quantity = (
        _calculated_stock_quantity(Decimal(units_scanned_count), item)
        if unit_scans
        else None
    )
    latest_scan = max(unit_scans, key=lambda scan: scan.scanned_at) if unit_scans else None
    return StockScanItemRead(
        item_id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        barcode=item.barcode if can_view_barcode else None,
        is_scanned=bool(unit_scans),
        quantity_scanned=Decimal(units_scanned_count) if unit_scans else None,
        calculated_stock_quantity=calculated_stock_quantity,
        units_scanned_count=units_scanned_count,
        scanned_units=[
            StockScanUnitRead(
                inventory_unit_id=unit_scan.inventory_unit_id,
                unit_barcode=unit_scan.unit_barcode,
                sequence_number=(
                    unit_scan.inventory_unit.sequence_number
                    if unit_scan.inventory_unit
                    else 0
                ),
                scanned_at=unit_scan.scanned_at,
                scanned_by_name=unit_scan.scanned_by.full_name if unit_scan.scanned_by else "",
            )
            for unit_scan in unit_scans
        ],
        scanned_at=latest_scan.scanned_at if latest_scan else None,
        min_stock=limit.min_stock if limit else None,
        reorder_point=limit.reorder_point if limit else None,
        max_stock=limit.max_stock if limit else None,
        current_quantity=current_quantity,
        stock_status=calculate_branch_stock_status(
            calculated_stock_quantity if unit_scans else current_quantity,
            limit.min_stock if limit else None,
            limit.reorder_point if limit else None,
            limit.max_stock if limit else None,
        ),
    )


def _branch_stock_level_read(
    item: InventoryItem,
    level: BranchStockLevel | None,
    limit: BranchStockLimit | None,
) -> BranchStockLevelRead:
    # Always from the current stock and the current limits, never a stored copy: a status saved
    # before the limits existed said "Unknown" forever.
    status_value = effective_branch_stock_status(level, limit)
    return BranchStockLevelRead(
        item_id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        price_per_unit=item.price_per_unit,
        current_quantity=level.current_quantity if level else None,
        min_stock=limit.min_stock if limit else None,
        reorder_point=limit.reorder_point if limit else None,
        max_stock=limit.max_stock if limit else None,
        status=status_value,
        last_scanned_at=level.last_scanned_at if level else None,
        last_scan_type=_stock_scan_type_or_default(level.last_scan_type) if level and level.last_scan_type else None,
        last_scanned_by_name=level.last_scanned_by.full_name if level and level.last_scanned_by else None,
        limits_configured=bool(limit and limit.is_active),
    )


def _generate_replenishment_cart_for_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    scan_session_id: UUID | None = None,
    notify: bool = False,
    keep_removed: bool = True,
) -> BranchReplenishmentCart | None:
    """keep_removed=False (the manager pressing Generate / Regenerate) starts the suggestions
    over from current stock: items the manager removed earlier come back if they are still
    needed. Automatic refreshes keep the manager's removals."""
    branch = _get_branch_or_404(db, branch_id)
    _refresh_branch_stock_levels_from_available_units(db, branch_id)
    items = list(
        db.scalars(
            select(InventoryItem)
            .where(
                InventoryItem.is_active.is_(True),
                _branch_visible_inventory_item_filter(),
            )
            .order_by(InventoryItem.item_name.asc()),
        ).all(),
    )
    item_ids = [item.id for item in items]
    limits = _branch_limits_for_items(db, item_ids, branch_id)
    stock_levels = _stock_levels_for_items(db, item_ids, branch_id)
    waiting_quantities = get_waiting_for_arrival_quantities_for_branch(db, branch_id)
    needs = [
        (item, need)
        for item in items
        if (
            need := calculate_replenishment_need(
                stock_levels.get(item.id),
                limits.get(item.id),
                item,
                waiting_quantities.get(item.id),
            )
        )
        is not None
    ]
    existing_cart = _latest_editable_replenishment_cart(db, branch_id)
    now = _utc_now()

    preserved_items: list[BranchReplenishmentCartItem] = []
    removed_item_ids: set[UUID] = set()
    if existing_cart is not None:
        for existing_item in list(existing_cart.items):
            is_manual = existing_item.trigger_type == "MANUAL"
            is_user_edited = (
                existing_item.manager_units != existing_item.suggested_units
                or existing_item.selected_vendor_price_id is not None
                or existing_item.item_note
            )
            if existing_item.is_removed:
                if keep_removed:
                    removed_item_ids.add(existing_item.item_id)
                    preserved_items.append(existing_item)
            elif is_manual or is_user_edited:
                preserved_items.append(existing_item)

    preserved_item_ids = {pi.item_id for pi in preserved_items}

    if not needs and not preserved_items:
        if existing_cart is not None:
            existing_cart.status = ReplenishmentCartStatus.CLEARED.value
            existing_cart.cleared_by_id = actor_user.id
            existing_cart.cleared_at = now
        return None

    cart = existing_cart
    if cart is None:
        cart = BranchReplenishmentCart(
            branch_id=branch_id,
            status=ReplenishmentCartStatus.DRAFT.value,
            generated_from_scan_session_id=scan_session_id,
            generated_at=now,
        )
        db.add(cart)
        db.flush()
    else:
        cart.generated_from_scan_session_id = scan_session_id
        cart.generated_at = now
        cart.reviewed_by_id = None
        cart.reviewed_at = None
        for existing_item in list(cart.items):
            if existing_item not in preserved_items:
                db.delete(existing_item)
        db.flush()

    for item, need in needs:
        if item.id in removed_item_ids:
            continue
        if item.id in preserved_item_ids:
            continue
        db.add(
            BranchReplenishmentCartItem(
                cart_id=cart.id,
                branch_id=branch_id,
                item_id=item.id,
                trigger_type=need["trigger_type"].value,
                stock_status=need["stock_status"],
                current_quantity=need["current_quantity"],
                waiting_for_arrival_units=need["waiting_for_arrival_units"],
                waiting_for_arrival_quantity=need["waiting_for_arrival_quantity"],
                effective_quantity=need["effective_quantity"],
                waiting_order_refs=need["waiting_order_refs"],
                min_stock=need["min_stock"],
                reorder_point=need["reorder_point"],
                max_stock=need["max_stock"],
                pack_size=need["pack_size"],
                unit=need["unit"],
                suggested_units=need["suggested_units"],
                manager_units=need["manager_units"],
                covered_quantity=need["covered_quantity"],
            ),
        )
    db.flush()
    cart = _get_replenishment_cart_or_404(db, cart.id)
    if notify and _cart_active_item_count(cart) > 0:
        _notify_replenishment_cart_ready(db, branch, cart)
    return cart


def _notify_replenishment_cart_ready(
    db: Session,
    branch: Branch,
    cart: BranchReplenishmentCart,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, branch.id)
    if not recipient_ids:
        return
    active_items = [item for item in cart.items if not item.is_removed]
    required_count = sum(
        1
        for item in active_items
        if item.trigger_type == ReplenishmentTriggerType.REQUIRED.value
    )
    suggested_count = sum(
        1
        for item in active_items
        if item.trigger_type == ReplenishmentTriggerType.SUGGESTED.value
    )
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "REPLENISHMENT_CART_READY",
            "title": "Replenishment cart ready",
            "message": "Low stock items were found after the stock scan. Review the replenishment cart.",
            "severity": "WARNING",
            "target_url": "/branch-manager/inventory?tab=cart",
            "dedupe_key": f"REPLENISHMENT_CART_READY:{branch.id}:{cart.id}",
            "metadata": {
                "cart_id": str(cart.id),
                "branch_id": str(branch.id),
                "generated_from_scan_session_id": (
                    str(cart.generated_from_scan_session_id)
                    if cart.generated_from_scan_session_id
                    else None
                ),
                "active_items_count": len(active_items),
                "required_count": required_count,
                "suggested_count": suggested_count,
            },
        },
        recipient_ids,
    )


def _latest_replenishment_cart(
    db: Session,
    branch_id: UUID,
    cart_status: ReplenishmentCartStatus | None = None,
) -> BranchReplenishmentCart | None:
    filters = [BranchReplenishmentCart.branch_id == branch_id]
    if cart_status is not None:
        filters.append(BranchReplenishmentCart.status == cart_status.value)
    return db.scalar(
        select(BranchReplenishmentCart)
        .where(*filters)
        .options(
            joinedload(BranchReplenishmentCart.branch),
            joinedload(BranchReplenishmentCart.reviewed_by),
            selectinload(BranchReplenishmentCart.orders),
            selectinload(BranchReplenishmentCart.items)
            .joinedload(BranchReplenishmentCartItem.item),
        )
        .order_by(BranchReplenishmentCart.generated_at.desc()),
    )


def _latest_active_replenishment_cart(
    db: Session,
    branch_id: UUID,
) -> BranchReplenishmentCart | None:
    return db.scalar(
        select(BranchReplenishmentCart)
        .where(
            BranchReplenishmentCart.branch_id == branch_id,
            BranchReplenishmentCart.status.in_(
                [
                    ReplenishmentCartStatus.DRAFT.value,
                    ReplenishmentCartStatus.REVIEWED.value,
                ],
            ),
        )
        .options(
            joinedload(BranchReplenishmentCart.branch),
            joinedload(BranchReplenishmentCart.reviewed_by),
            selectinload(BranchReplenishmentCart.orders),
            selectinload(BranchReplenishmentCart.items)
            .joinedload(BranchReplenishmentCartItem.item),
        )
        .order_by(BranchReplenishmentCart.generated_at.desc()),
    )


def _latest_editable_replenishment_cart(
    db: Session,
    branch_id: UUID,
) -> BranchReplenishmentCart | None:
    return db.scalar(
        select(BranchReplenishmentCart)
        .where(
            BranchReplenishmentCart.branch_id == branch_id,
            BranchReplenishmentCart.status.in_(
                [
                    ReplenishmentCartStatus.DRAFT.value,
                    ReplenishmentCartStatus.REVIEWED.value,
                ],
            ),
        )
        .options(
            joinedload(BranchReplenishmentCart.branch),
            joinedload(BranchReplenishmentCart.reviewed_by),
            selectinload(BranchReplenishmentCart.orders),
            selectinload(BranchReplenishmentCart.items)
            .joinedload(BranchReplenishmentCartItem.item),
        )
        .order_by(BranchReplenishmentCart.generated_at.desc()),
    )


def _get_replenishment_cart_or_404(db: Session, cart_id: UUID) -> BranchReplenishmentCart:
    cart = db.scalar(
        select(BranchReplenishmentCart)
        .where(BranchReplenishmentCart.id == cart_id)
        .options(
            joinedload(BranchReplenishmentCart.branch),
            joinedload(BranchReplenishmentCart.reviewed_by),
            selectinload(BranchReplenishmentCart.orders),
            selectinload(BranchReplenishmentCart.items)
            .joinedload(BranchReplenishmentCartItem.item),
        ),
    )
    if cart is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Replenishment cart not found",
        )
    return cart


def _get_replenishment_cart_item_or_404(
    db: Session,
    cart_item_id: UUID,
) -> BranchReplenishmentCartItem:
    cart_item = db.scalar(
        select(BranchReplenishmentCartItem)
        .where(BranchReplenishmentCartItem.id == cart_item_id)
        .options(
            joinedload(BranchReplenishmentCartItem.item),
            joinedload(BranchReplenishmentCartItem.cart)
            .joinedload(BranchReplenishmentCart.reviewed_by),
            joinedload(BranchReplenishmentCartItem.cart)
            .joinedload(BranchReplenishmentCart.branch),
            joinedload(BranchReplenishmentCartItem.cart)
            .selectinload(BranchReplenishmentCart.items)
            .joinedload(BranchReplenishmentCartItem.item),
        ),
    )
    if cart_item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Replenishment cart item not found",
        )
    return cart_item


def _ensure_cart_is_editable(cart: BranchReplenishmentCart) -> None:
    if cart.status == ReplenishmentCartStatus.SUBMITTED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Submitted cart cannot be edited.",
        )
    if cart.status not in {
        ReplenishmentCartStatus.DRAFT.value,
        ReplenishmentCartStatus.REVIEWED.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only draft or reviewed replenishment carts can be changed.",
        )


def _ensure_can_view_replenishment_cart(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    if actor_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        _ensure_user_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view this replenishment cart",
    )


def _apply_cart_item_update(
    db: Session,
    cart_item: BranchReplenishmentCartItem,
    actor_user: User,
    payload: UpdateCartItemRequest,
) -> None:
    now = _utc_now()
    cart_item.manager_units = payload.manager_units
    cart_item.covered_quantity = Decimal(payload.manager_units) * cart_item.pack_size
    cart_item.item_note = payload.item_note
    should_remove = payload.is_removed if payload.is_removed is not None else payload.manager_units == 0
    if should_remove and not cart_item.is_removed:
        cart_item.is_removed = True
        cart_item.removed_by_id = actor_user.id
        cart_item.removed_at = now
    elif not should_remove and cart_item.is_removed:
        cart_item.is_removed = False
        cart_item.removed_by_id = None
        cart_item.removed_at = None
    db.flush()


def _replenishment_cart_read(cart: BranchReplenishmentCart) -> BranchReplenishmentCartRead:
    items = sorted(
        cart.items,
        key=lambda item: (
            bool(item.is_removed),
            item.trigger_type or "",
            item.item.item_name if item.item else "",
        ),
    )
    item_reads = [_replenishment_cart_item_read(item) for item in items]
    active_items = [item for item in item_reads if not item.is_removed]
    estimated_covered_quantity = sum(
        (item.covered_quantity for item in active_items),
        Decimal("0"),
    )
    submitted_order = _latest_order_for_cart(cart)
    return BranchReplenishmentCartRead(
        id=cart.id,
        branch_id=cart.branch_id,
        branch_name=cart.branch.name if cart.branch else "",
        status=_cart_status_or_default(cart.status),
        generated_from_scan_session_id=cart.generated_from_scan_session_id,
        generated_at=cart.generated_at,
        reviewed_by_name=cart.reviewed_by.full_name if cart.reviewed_by else None,
        reviewed_at=cart.reviewed_at,
        submitted_order_id=submitted_order.id if submitted_order else None,
        submitted_order_number=submitted_order.order_number if submitted_order else None,
        submitted_at=submitted_order.submitted_at if submitted_order else None,
        submitted_total_po_value=submitted_order.total_po_value if submitted_order else None,
        submitted_currency=submitted_order.currency if submitted_order else None,
        notes=cart.notes,
        items=item_reads,
        active_items_count=len(active_items),
        required_count=sum(
            1
            for item in active_items
            if item.trigger_type == ReplenishmentTriggerType.REQUIRED
        ),
        suggested_count=sum(
            1
            for item in active_items
            if item.trigger_type == ReplenishmentTriggerType.SUGGESTED
        ),
        removed_count=sum(1 for item in item_reads if item.is_removed),
        estimated_covered_quantity=estimated_covered_quantity,
    )


def _replenishment_cart_item_read(
    cart_item: BranchReplenishmentCartItem,
) -> BranchReplenishmentCartItemRead:
    item = cart_item.item
    selected_price = cart_item.selected_vendor_price
    recommended_price = (
        selected_price
        if selected_price and selected_price.is_active and selected_price.vendor and selected_price.vendor.is_active
        else _lowest_active_vendor_price(item)
    )
    return BranchReplenishmentCartItemRead(
        id=cart_item.id,
        item_id=cart_item.item_id,
        item_name=item.item_name if item and item.item_name else "Unknown item",
        pack_description=item.pack_description if item and item.pack_description else "",
        pack_size=cart_item.pack_size or Decimal("0"),
        unit=_inventory_unit_or_default(cart_item.unit or (item.unit if item else None)),
        trigger_type=_replenishment_trigger_or_default(cart_item.trigger_type),
        stock_status=_branch_stock_status_or_none(cart_item.stock_status),
        current_quantity=cart_item.current_quantity or Decimal("0"),
        waiting_for_arrival_units=cart_item.waiting_for_arrival_units or 0,
        waiting_for_arrival_quantity=cart_item.waiting_for_arrival_quantity or Decimal("0"),
        effective_quantity=cart_item.effective_quantity or cart_item.current_quantity or Decimal("0"),
        waiting_order_refs=list(cart_item.waiting_order_refs or []),
        min_stock=cart_item.min_stock,
        reorder_point=cart_item.reorder_point,
        max_stock=cart_item.max_stock,
        suggested_units=cart_item.suggested_units or 0,
        manager_units=cart_item.manager_units or 0,
        covered_quantity=cart_item.covered_quantity or Decimal("0"),
        item_note=cart_item.item_note,
        is_removed=bool(cart_item.is_removed),
        recommended_vendor_id=recommended_price.vendor_id if recommended_price else None,
        recommended_vendor_name=(
            recommended_price.vendor.vendor_name
            if recommended_price and recommended_price.vendor
            else None
        ),
        recommended_vendor_price_id=recommended_price.id if recommended_price else None,
        recommended_unit_price=recommended_price.unit_price if recommended_price else None,
        recommended_currency=recommended_price.currency if recommended_price else None,
    )


def _lowest_active_vendor_price(
    item: InventoryItem | None,
) -> InventoryVendorProductPrice | None:
    if item is None:
        return None
    prices = [
        price
        for price in item.vendor_prices
        if price.is_active
        and price.warehouse_product_id is not None
        and price.vendor
        and price.vendor.is_active
    ]
    if not prices:
        return None
    return min(prices, key=lambda price: (price.unit_price, str(price.id)))


def _latest_order_for_cart(cart: BranchReplenishmentCart) -> InventoryOrder | None:
    orders = list(getattr(cart, "orders", []) or [])
    if not orders:
        return None
    return sorted(orders, key=lambda order: order.submitted_at, reverse=True)[0]


def generate_inventory_order_number(db: Session, year: int | None = None) -> str:
    order_year = year or _utc_now().year
    prefix = f"INV-ORD-{order_year}-"
    latest_number = db.scalar(
        select(InventoryOrder.order_number)
        .where(InventoryOrder.order_number.like(f"{prefix}%"))
        .order_by(InventoryOrder.order_number.desc())
        .limit(1),
    )
    next_sequence = 1
    if latest_number:
        try:
            next_sequence = int(latest_number.rsplit("-", 1)[1]) + 1
        except (IndexError, ValueError):
            next_sequence = 1
    return f"{prefix}{next_sequence:04d}"


def _get_inventory_order_or_404(db: Session, order_id: UUID) -> InventoryOrder:
    order = db.scalar(
        select(InventoryOrder)
        .where(InventoryOrder.id == order_id)
        .options(
            joinedload(InventoryOrder.branch),
            joinedload(InventoryOrder.submitted_by),
            joinedload(InventoryOrder.packed_by),
            joinedload(InventoryOrder.dispatched_by),
            joinedload(InventoryOrder.received_by),
            joinedload(InventoryOrder.dispatch),
            joinedload(InventoryOrder.discrepancy_case),
            joinedload(InventoryOrder.source_cart),
            selectinload(InventoryOrder.packing_sessions),
            selectinload(InventoryOrder.items)
            .joinedload(InventoryOrderItem.item),
        ),
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory order not found",
        )
    return order


def _ensure_can_view_inventory_order_branch(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    if actor_user.role in {
        UserRole.SUPER_ADMIN,
        UserRole.IBC_ADMIN,
        UserRole.OPERATIONS_MANAGER,
    }:
        return
    if actor_user.role == UserRole.BRANCH_MANAGER:
        _ensure_user_assigned_to_branch(db, actor_user, branch_id)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view inventory orders",
    )


def _assigned_branch_ids(db: Session, actor_user: User) -> list[UUID]:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == actor_user.id,
            ),
        ).all(),
    )


def _inventory_order_read(
    order: InventoryOrder,
    include_items: bool = False,
) -> InventoryOrderRead:
    order_items = list(order.items or [])
    return InventoryOrderRead(
        id=order.id,
        order_number=order.order_number,
        po_number=order.order_number,
        branch_id=order.branch_id,
        branch_name=order.branch.name if order.branch else "",
        source_cart_id=order.source_cart_id,
        status=_inventory_order_status_or_default(order.status),
        submitted_by_name=order.submitted_by.full_name if order.submitted_by else "",
        submitted_at=order.submitted_at,
        notes=order.notes,
        items_count=len(order_items),
        total_requested_units=sum(item.requested_units or 0 for item in order_items),
        total_po_value=order.total_po_value or Decimal("0"),
        currency=order.currency or "EUR",
        packed_at=order.packed_at,
        packed_by_name=order.packed_by.full_name if order.packed_by else None,
        master_barcode=order.master_barcode,
        packing_shortage_reason=order.packing_shortage_reason,
        dispatch_id=order.dispatch_id,
        dispatched_at=order.dispatched_at,
        dispatched_by_name=order.dispatched_by.full_name if order.dispatched_by else None,
        delivery_person_name=order.delivery_person_name,
        expected_delivery_at=order.expected_delivery_at,
        dispatch_note=order.dispatch_note,
        dispatch_status=(
            _inventory_dispatch_status_or_none(order.dispatch.status)
            if order.dispatch
            else (
                InventoryDispatchStatus.IN_TRANSIT
                if order.status == InventoryOrderStatus.IN_TRANSIT.value
                else None
            )
        ),
        received_at=order.received_at,
        received_by_name=order.received_by.full_name if order.received_by else None,
        receiving_status=(
            InventoryReceivingSessionStatus.COMPLETED
            if order.status
            in {
                InventoryOrderStatus.RECEIVED.value,
                InventoryOrderStatus.RECEIVED_WITH_DISCREPANCY.value,
            }
            else (
                InventoryReceivingSessionStatus.IN_PROGRESS
                if order.status == InventoryOrderStatus.IN_TRANSIT.value
                else None
            )
        ),
        discrepancy_case_id=order.discrepancy_case_id,
        discrepancy_case_number=(
            order.discrepancy_case.case_number if order.discrepancy_case else None
        ),
        receiving_missing_reason=order.receiving_missing_reason,
        cancellation_reason=order.cancellation_reason,
        cancelled_at=order.cancelled_at,
        cancelled_by_name=order.cancelled_by.full_name if order.cancelled_by else None,
        created_at=order.created_at,
        items=(
            [_inventory_order_item_read(item) for item in sorted(
                order_items,
                key=lambda item: item.item_name_snapshot.lower(),
            )]
            if include_items
            else None
        ),
    )


def _inventory_order_item_read(order_item: InventoryOrderItem) -> InventoryOrderItemRead:
    return InventoryOrderItemRead(
        id=order_item.id,
        item_id=order_item.item_id,
        item_name=order_item.item_name_snapshot,
        pack_description=order_item.pack_description_snapshot,
        pack_size=order_item.pack_size,
        unit=_inventory_unit_or_default(order_item.unit),
        requested_units=order_item.requested_units,
        requested_quantity=order_item.requested_quantity,
        unit_price=order_item.unit_price,
        line_total=order_item.line_total or Decimal("0"),
        currency=order_item.currency or "EUR",
        current_branch_quantity=order_item.current_branch_quantity,
        reorder_point=order_item.reorder_point,
        max_stock=order_item.max_stock,
        trigger_type=_replenishment_trigger_or_none(order_item.trigger_type),
        item_note=order_item.item_note,
        status=_inventory_order_status_or_default(order_item.status),
        packed_units=order_item.packed_units or 0,
        packed_quantity=order_item.packed_quantity or Decimal("0"),
        shortage_units=order_item.shortage_units or 0,
        shortage_quantity=order_item.shortage_quantity or Decimal("0"),
        packing_status=_inventory_order_status_or_default(order_item.packing_status),
    )


def _get_packing_session_or_404(db: Session, session_id: UUID) -> InventoryPackingSession:
    session = db.scalar(
        select(InventoryPackingSession)
        .where(InventoryPackingSession.id == session_id)
        .options(
            joinedload(InventoryPackingSession.order)
            .joinedload(InventoryOrder.branch),
            joinedload(InventoryPackingSession.order)
            .joinedload(InventoryOrder.submitted_by),
            joinedload(InventoryPackingSession.order)
            .joinedload(InventoryOrder.packed_by),
            joinedload(InventoryPackingSession.branch),
            joinedload(InventoryPackingSession.started_by),
            joinedload(InventoryPackingSession.completed_by),
            joinedload(InventoryPackingSession.order)
            .selectinload(InventoryOrder.items)
            .joinedload(InventoryOrderItem.item),
            selectinload(InventoryPackingSession.packed_units)
            .joinedload(InventoryPackedUnit.item),
            selectinload(InventoryPackingSession.packed_units)
            .joinedload(InventoryPackedUnit.scanned_by),
        ),
    )
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Packing session not found.")
    return session


def _active_packing_session_for_order(db: Session, order_id: UUID) -> InventoryPackingSession | None:
    session_id = db.scalar(
        select(InventoryPackingSession.id)
        .where(
            InventoryPackingSession.order_id == order_id,
            InventoryPackingSession.status == PackingSessionStatus.IN_PROGRESS.value,
        )
        .order_by(InventoryPackingSession.started_at.desc())
        .limit(1),
    )
    return _get_packing_session_or_404(db, session_id) if session_id else None


def _latest_packing_session_for_order(db: Session, order_id: UUID) -> InventoryPackingSession | None:
    session_id = db.scalar(
        select(InventoryPackingSession.id)
        .where(InventoryPackingSession.order_id == order_id)
        .order_by(InventoryPackingSession.started_at.desc())
        .limit(1),
    )
    return _get_packing_session_or_404(db, session_id) if session_id else None


def _packing_session_read(
    session: InventoryPackingSession,
    include_units: bool = False,
) -> InventoryPackingSessionRead:
    order_items = sorted(
        list(session.order.items or []),
        key=lambda item: item.item_name_snapshot.lower(),
    )
    item_reads = [_packing_order_item_read(item) for item in order_items]
    requested_units_count = sum(item.requested_units for item in order_items)
    packed_units_count = sum(item.packed_units or 0 for item in order_items)
    completion = (
        (Decimal(packed_units_count) / Decimal(requested_units_count)) * Decimal("100")
        if requested_units_count
        else Decimal("0")
    )
    return InventoryPackingSessionRead(
        id=session.id,
        order_id=session.order_id,
        order_number=session.order.order_number,
        po_number=session.order.order_number,
        branch_id=session.branch_id,
        branch_name=session.branch.name if session.branch else "",
        status=PackingSessionStatus(session.status),
        started_by_name=session.started_by.full_name if session.started_by else "",
        started_at=session.started_at,
        completed_by_name=session.completed_by.full_name if session.completed_by else None,
        completed_at=session.completed_at,
        is_shortage_close=session.is_shortage_close,
        shortage_reason=session.shortage_reason,
        master_barcode=session.master_barcode,
        package_number=session.package_number,
        packed_units_count=packed_units_count,
        requested_units_count=requested_units_count,
        completion_percentage=completion.quantize(Decimal("0.01")),
        items=item_reads,
        packed_units=(
            [_packed_unit_read(unit) for unit in sorted(session.packed_units, key=lambda unit: unit.scanned_at, reverse=True)]
            if include_units
            else None
        ),
    )


def _packing_order_item_read(order_item: InventoryOrderItem) -> InventoryPackingOrderItemRead:
    packed_units = order_item.packed_units or 0
    shortage_units = order_item.shortage_units or 0
    remaining_units = max(0, order_item.requested_units - packed_units)
    return InventoryPackingOrderItemRead(
        order_item_id=order_item.id,
        item_id=order_item.item_id,
        item_name=order_item.item_name_snapshot,
        pack_description=order_item.pack_description_snapshot,
        pack_size=order_item.pack_size,
        unit=_inventory_unit_or_default(order_item.unit),
        requested_units=order_item.requested_units,
        packed_units=packed_units,
        remaining_units=remaining_units,
        shortage_units=shortage_units,
        requested_quantity=order_item.requested_quantity,
        packed_quantity=order_item.packed_quantity or (Decimal(packed_units) * order_item.pack_size),
        shortage_quantity=order_item.shortage_quantity or (Decimal(shortage_units) * order_item.pack_size),
        status=_inventory_order_status_or_default(order_item.packing_status or order_item.status),
    )


def _packed_unit_read(packed_unit: InventoryPackedUnit) -> InventoryPackedUnitRead:
    return InventoryPackedUnitRead(
        id=packed_unit.id,
        inventory_unit_id=packed_unit.inventory_unit_id,
        unit_barcode=packed_unit.unit_barcode,
        item_id=packed_unit.item_id,
        item_name=packed_unit.item.item_name if packed_unit.item else "",
        scanned_by_name=packed_unit.scanned_by.full_name if packed_unit.scanned_by else "",
        scanned_at=packed_unit.scanned_at,
    )


def _dispatch_for_order(db: Session, order_id: UUID) -> InventoryDispatch | None:
    dispatch_id = db.scalar(
        select(InventoryDispatch.id)
        .where(InventoryDispatch.order_id == order_id)
        .order_by(InventoryDispatch.dispatched_at.desc())
        .limit(1),
    )
    return _get_inventory_dispatch_or_404(db, dispatch_id) if dispatch_id else None


def _get_inventory_dispatch_or_404(db: Session, dispatch_id: UUID) -> InventoryDispatch:
    dispatch = db.scalar(
        select(InventoryDispatch)
        .where(InventoryDispatch.id == dispatch_id)
        .options(
            joinedload(InventoryDispatch.order),
            joinedload(InventoryDispatch.branch),
            joinedload(InventoryDispatch.packing_session),
            joinedload(InventoryDispatch.dispatched_by),
            joinedload(InventoryDispatch.received_by),
        ),
    )
    if dispatch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory dispatch not found.")
    return dispatch


def _inventory_dispatch_read(dispatch: InventoryDispatch) -> InventoryDispatchRead:
    return InventoryDispatchRead(
        id=dispatch.id,
        order_id=dispatch.order_id,
        po_number=dispatch.order.order_number if dispatch.order else "",
        branch_id=dispatch.branch_id,
        branch_name=dispatch.branch.name if dispatch.branch else "",
        master_barcode=dispatch.master_barcode,
        status=_inventory_dispatch_status_or_none(dispatch.status) or InventoryDispatchStatus.IN_TRANSIT,
        dispatched_by_name=dispatch.dispatched_by.full_name if dispatch.dispatched_by else "",
        dispatched_at=dispatch.dispatched_at,
        delivery_person_name=dispatch.delivery_person_name,
        expected_delivery_at=dispatch.expected_delivery_at,
        dispatch_note=dispatch.dispatch_note,
        received_by_name=dispatch.received_by.full_name if dispatch.received_by else None,
        received_at=dispatch.received_at,
    )


def _get_receiving_session_or_404(db: Session, session_id: UUID) -> InventoryReceivingSession:
    session = db.scalar(
        select(InventoryReceivingSession)
        .where(InventoryReceivingSession.id == session_id)
        .options(
            joinedload(InventoryReceivingSession.order)
            .joinedload(InventoryOrder.branch),
            joinedload(InventoryReceivingSession.order)
            .joinedload(InventoryOrder.submitted_by),
            joinedload(InventoryReceivingSession.order)
            .joinedload(InventoryOrder.received_by),
            joinedload(InventoryReceivingSession.order)
            .selectinload(InventoryOrder.items)
            .joinedload(InventoryOrderItem.item),
            joinedload(InventoryReceivingSession.dispatch),
            joinedload(InventoryReceivingSession.branch),
            joinedload(InventoryReceivingSession.started_by),
            joinedload(InventoryReceivingSession.completed_by),
            selectinload(InventoryReceivingSession.received_units)
            .joinedload(InventoryReceivedUnit.item),
            selectinload(InventoryReceivingSession.received_units)
            .joinedload(InventoryReceivedUnit.received_by),
        ),
    )
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receiving session not found.")
    return session


def _active_receiving_session_for_order(db: Session, order_id: UUID) -> InventoryReceivingSession | None:
    session_id = db.scalar(
        select(InventoryReceivingSession.id)
        .where(
            InventoryReceivingSession.order_id == order_id,
            InventoryReceivingSession.status == InventoryReceivingSessionStatus.IN_PROGRESS.value,
        )
        .order_by(InventoryReceivingSession.started_at.desc())
        .limit(1),
    )
    return _get_receiving_session_or_404(db, session_id) if session_id else None


def _latest_receiving_session_for_order(db: Session, order_id: UUID) -> InventoryReceivingSession | None:
    session_id = db.scalar(
        select(InventoryReceivingSession.id)
        .where(InventoryReceivingSession.order_id == order_id)
        .order_by(InventoryReceivingSession.started_at.desc())
        .limit(1),
    )
    return _get_receiving_session_or_404(db, session_id) if session_id else None


def _packed_units_for_order(db: Session, order_id: UUID) -> list[InventoryPackedUnit]:
    return list(
        db.scalars(
            select(InventoryPackedUnit)
            .where(InventoryPackedUnit.order_id == order_id)
            .options(
                joinedload(InventoryPackedUnit.item),
                joinedload(InventoryPackedUnit.order_item),
                joinedload(InventoryPackedUnit.inventory_unit),
            ),
        ).all(),
    )


def _receiving_session_read(
    db: Session,
    session: InventoryReceivingSession,
    include_units: bool = False,
) -> InventoryReceivingSessionRead:
    packed_units = _packed_units_for_order(db, session.order_id)
    received_unit_ids = {unit.inventory_unit_id for unit in session.received_units or []}
    expected_by_item: dict[UUID, dict] = {}
    for packed_unit in packed_units:
        order_item = packed_unit.order_item
        item = packed_unit.item
        entry = expected_by_item.setdefault(
            packed_unit.item_id,
            {
                "item_id": packed_unit.item_id,
                "item_name": item.item_name if item else order_item.item_name_snapshot if order_item else "",
                "pack_description": item.pack_description if item else order_item.pack_description_snapshot if order_item else None,
                "pack_size": item.pack_size if item else order_item.pack_size if order_item else Decimal("1"),
                "unit": item.unit if item else order_item.unit if order_item else InventoryUnit.UNITS.value,
                "expected_units": 0,
                "received_units": 0,
                "remaining_unit_barcodes": [],
            },
        )
        entry["expected_units"] += 1
        if packed_unit.inventory_unit_id not in received_unit_ids:
            entry["remaining_unit_barcodes"].append(packed_unit.unit_barcode)

    received_units = list(session.received_units or [])
    for received_unit in received_units:
        entry = expected_by_item.setdefault(
            received_unit.item_id,
            {
                "item_id": received_unit.item_id,
                "item_name": received_unit.item.item_name if received_unit.item else "",
                "pack_description": received_unit.item.pack_description if received_unit.item else None,
                "pack_size": received_unit.item.pack_size if received_unit.item else Decimal("1"),
                "unit": received_unit.item.unit if received_unit.item else InventoryUnit.UNITS.value,
                "expected_units": 0,
                "received_units": 0,
                "remaining_unit_barcodes": [],
            },
        )
        entry["received_units"] += 1

    item_reads: list[InventoryReceivingOrderItemRead] = []
    for entry in sorted(expected_by_item.values(), key=lambda row: str(row["item_name"]).lower()):
        expected_units = int(entry["expected_units"])
        received_count = int(entry["received_units"])
        remaining_units = max(0, expected_units - received_count)
        pack_size = Decimal(entry["pack_size"] or Decimal("1"))
        item_reads.append(
            InventoryReceivingOrderItemRead(
                item_id=entry["item_id"],
                item_name=entry["item_name"],
                pack_description=entry["pack_description"],
                pack_size=pack_size,
                unit=_inventory_unit_or_default(entry["unit"]),
                expected_units=expected_units,
                received_units=received_count,
                remaining_units=remaining_units,
                expected_quantity=Decimal(expected_units) * pack_size,
                received_quantity=Decimal(received_count) * pack_size,
                remaining_quantity=Decimal(remaining_units) * pack_size,
                remaining_unit_barcodes=sorted(entry["remaining_unit_barcodes"]),
            ),
        )

    expected_count = len(packed_units)
    received_count = len(received_units)
    remaining_count = max(0, expected_count - received_count)
    completion = (
        (Decimal(received_count) / Decimal(expected_count)) * Decimal("100")
        if expected_count
        else Decimal("0")
    )
    discrepancy_case = _discrepancy_case_for_session(db, session.id)
    missing_units = _missing_units_for_session(db, session.id)
    return InventoryReceivingSessionRead(
        id=session.id,
        order_id=session.order_id,
        po_number=session.order.order_number if session.order else "",
        dispatch_id=session.dispatch_id,
        branch_id=session.branch_id,
        branch_name=session.branch.name if session.branch else "",
        master_barcode=session.master_barcode,
        status=InventoryReceivingSessionStatus(session.status),
        started_by_name=session.started_by.full_name if session.started_by else "",
        started_at=session.started_at,
        completed_by_name=session.completed_by.full_name if session.completed_by else None,
        completed_at=session.completed_at,
        is_discrepancy_close=session.is_discrepancy_close,
        missing_reason=session.missing_reason,
        expected_units_count=expected_count,
        received_units_count=received_count,
        remaining_units_count=remaining_count,
        completion_percentage=completion.quantize(Decimal("0.01")),
        items=item_reads,
        received_units=(
            [_received_unit_read(unit) for unit in sorted(received_units, key=lambda unit: unit.received_at, reverse=True)]
            if include_units
            else []
        ),
        missing_units=[_missing_unit_read(unit) for unit in missing_units],
        discrepancy_case=_discrepancy_case_read(discrepancy_case) if discrepancy_case else None,
    )


def _received_unit_read(received_unit: InventoryReceivedUnit) -> InventoryReceivedUnitRead:
    return InventoryReceivedUnitRead(
        id=received_unit.id,
        inventory_unit_id=received_unit.inventory_unit_id,
        unit_barcode=received_unit.unit_barcode,
        item_id=received_unit.item_id,
        item_name=received_unit.item.item_name if received_unit.item else "",
        received_by_name=received_unit.received_by.full_name if received_unit.received_by else "",
        received_at=received_unit.received_at,
    )


def _missing_units_for_session(db: Session, session_id: UUID) -> list[InventoryReceivingMissingUnit]:
    return list(
        db.scalars(
            select(InventoryReceivingMissingUnit)
            .where(InventoryReceivingMissingUnit.receiving_session_id == session_id)
            .options(joinedload(InventoryReceivingMissingUnit.item))
            .order_by(InventoryReceivingMissingUnit.created_at.desc()),
        ).all(),
    )


def _missing_unit_read(missing_unit: InventoryReceivingMissingUnit) -> InventoryReceivingMissingUnitRead:
    return InventoryReceivingMissingUnitRead(
        id=missing_unit.id,
        inventory_unit_id=missing_unit.inventory_unit_id,
        unit_barcode=missing_unit.unit_barcode,
        item_id=missing_unit.item_id,
        item_name=missing_unit.item_name_snapshot or (missing_unit.item.item_name if missing_unit.item else ""),
        marked_missing_at=missing_unit.marked_missing_at,
        status=missing_unit.status,
        restored_at=missing_unit.restored_at,
        restored_by_name=missing_unit.restored_by.full_name if missing_unit.restored_by else None,
    )


def _discrepancy_case_for_session(
    db: Session,
    session_id: UUID,
) -> InventoryReceivingDiscrepancyCase | None:
    case_id = db.scalar(
        select(InventoryReceivingDiscrepancyCase.id)
        .where(InventoryReceivingDiscrepancyCase.receiving_session_id == session_id)
        .order_by(InventoryReceivingDiscrepancyCase.created_at.desc())
        .limit(1),
    )
    return _get_discrepancy_case_or_404(db, case_id) if case_id else None


def _discrepancy_case_for_order(
    db: Session,
    order_id: UUID,
) -> InventoryReceivingDiscrepancyCase | None:
    case_id = db.scalar(
        select(InventoryReceivingDiscrepancyCase.id)
        .where(InventoryReceivingDiscrepancyCase.order_id == order_id)
        .order_by(InventoryReceivingDiscrepancyCase.created_at.desc())
        .limit(1),
    )
    return _get_discrepancy_case_or_404(db, case_id) if case_id else None


def _get_discrepancy_case_or_404(
    db: Session,
    case_id: UUID,
) -> InventoryReceivingDiscrepancyCase:
    case = db.scalar(
        select(InventoryReceivingDiscrepancyCase)
        .where(InventoryReceivingDiscrepancyCase.id == case_id)
        .options(
            joinedload(InventoryReceivingDiscrepancyCase.order),
            joinedload(InventoryReceivingDiscrepancyCase.branch),
            joinedload(InventoryReceivingDiscrepancyCase.created_by),
            joinedload(InventoryReceivingDiscrepancyCase.resolved_by),
            joinedload(InventoryReceivingDiscrepancyCase.branch_scan_requested_by),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.item),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.inventory_unit),
            selectinload(InventoryReceivingDiscrepancyCase.missing_unit_rows).joinedload(InventoryReceivingMissingUnit.restored_by),
        ),
    )
    if case is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receiving discrepancy case not found.")
    return case


def _discrepancy_case_read(
    discrepancy_case: InventoryReceivingDiscrepancyCase,
) -> InventoryReceivingDiscrepancyCaseRead:
    return InventoryReceivingDiscrepancyCaseRead(
        id=discrepancy_case.id,
        case_number=discrepancy_case.case_number,
        order_id=discrepancy_case.order_id,
        po_number=discrepancy_case.order.order_number if discrepancy_case.order else "",
        branch_id=discrepancy_case.branch_id,
        branch_name=discrepancy_case.branch.name if discrepancy_case.branch else "",
        status=InventoryReceivingDiscrepancyStatus(discrepancy_case.status),
        reason=discrepancy_case.reason,
        expected_units=discrepancy_case.expected_units,
        received_units=discrepancy_case.received_units,
        missing_units=discrepancy_case.missing_units,
        created_by_name=discrepancy_case.created_by.full_name if discrepancy_case.created_by else "",
        created_at=discrepancy_case.created_at,
        resolved_by_name=discrepancy_case.resolved_by.full_name if discrepancy_case.resolved_by else None,
        resolved_at=discrepancy_case.resolved_at,
        resolution_note=discrepancy_case.resolution_note,
        branch_scan_requested_at=discrepancy_case.branch_scan_requested_at,
        branch_scan_requested_by_name=(
            discrepancy_case.branch_scan_requested_by.full_name if discrepancy_case.branch_scan_requested_by else None
        ),
        branch_scan_reason_type=(
            DiscrepancyBranchScanReasonType(discrepancy_case.branch_scan_reason_type)
            if discrepancy_case.branch_scan_reason_type
            else None
        ),
        branch_scan_reason_note=discrepancy_case.branch_scan_reason_note,
        missing_unit_barcodes=[
            row.unit_barcode
            for row in sorted(
                discrepancy_case.missing_unit_rows,
                key=lambda row: row.unit_barcode,
            )
        ],
        missing_units_list=[
            _missing_unit_read(row)
            for row in sorted(
                discrepancy_case.missing_unit_rows,
                key=lambda row: row.unit_barcode,
            )
        ],
    )


def _unresolved_receiving_missing_units(
    discrepancy_case: InventoryReceivingDiscrepancyCase,
) -> list[InventoryReceivingMissingUnit]:
    return [
        row
        for row in discrepancy_case.missing_unit_rows
        if row.status != "RESTORED" or row.restored_at is None
    ]


def _count_unresolved_receiving_missing_units(
    db: Session,
    discrepancy_case_id: UUID,
) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(InventoryReceivingMissingUnit)
            .where(
                InventoryReceivingMissingUnit.discrepancy_case_id == discrepancy_case_id,
                or_(
                    InventoryReceivingMissingUnit.status != "RESTORED",
                    InventoryReceivingMissingUnit.restored_at.is_(None),
                ),
            ),
        )
        or 0
    )


def _master_barcode_for_order(order: InventoryOrder, package_number: int = 1) -> str:
    return f"PKG-{order.order_number}-{package_number:03d}"


def _ensure_inventory_packing_actor(actor_user: User) -> None:
    if actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to pack inventory orders.",
        )


def _ensure_inventory_receiving_actor(db: Session, actor_user: User, order_id: UUID) -> None:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not allowed to receive this branch order.",
        )
    order = _get_inventory_order_or_404(db, order_id)
    _ensure_user_assigned_to_branch(db, actor_user, order.branch_id)


def _ensure_inventory_receiving_session_actor(
    db: Session,
    actor_user: User,
    session: InventoryReceivingSession,
) -> None:
    if actor_user.role != UserRole.BRANCH_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not allowed to receive this branch order.",
        )
    _ensure_user_assigned_to_branch(db, actor_user, session.branch_id)


def _inventory_order_status_or_default(value: str | None) -> InventoryOrderStatus:
    if value:
        try:
            return InventoryOrderStatus(value)
        except ValueError:
            pass
    return InventoryOrderStatus.SUBMITTED


def _inventory_dispatch_status_or_none(value: str | None) -> InventoryDispatchStatus | None:
    if value:
        try:
            return InventoryDispatchStatus(value)
        except ValueError:
            pass
    return None


def _replenishment_trigger_or_none(value: str | None) -> ReplenishmentTriggerType | None:
    if value:
        try:
            return ReplenishmentTriggerType(value)
        except ValueError:
            pass
    return None


def _notify_inventory_order_submitted(
    db: Session,
    order: InventoryOrder,
    actor_user: User,
) -> None:
    recipient_ids = [
        user_id
        for user_id in get_store_operation_recipients(db, order.branch_id)
        if user_id != actor_user.id
    ]
    if not recipient_ids:
        return
    branch_name = order.branch.name if order.branch else "A branch"
    create_notification_with_recipients(
        db,
        {
            "branch_id": order.branch_id,
            "type": "INVENTORY_ORDER_SUBMITTED",
            "title": "New inventory order submitted",
            "message": f"{branch_name} submitted inventory order {order.order_number}.",
            "severity": "INFO",
            "target_url": f"/super-admin/inventory/orders/{order.id}",
            "dedupe_key": f"INVENTORY_ORDER_SUBMITTED:{order.id}",
        },
        recipient_ids,
    )


def _notify_inventory_order_dispatched(
    db: Session,
    order: InventoryOrder,
    dispatch: InventoryDispatch,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, order.branch_id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": order.branch_id,
            "type": "INVENTORY_ORDER_DISPATCHED",
            "title": "Inventory order dispatched",
            "message": f"PO {order.order_number} has been dispatched to your branch.",
            "severity": "INFO",
            "target_url": f"/branch-manager/orders/{order.id}",
            "dedupe_key": f"INVENTORY_ORDER_DISPATCHED:{dispatch.id}",
            "metadata": {
                "order_id": str(order.id),
                "po_number": order.order_number,
                "branch_id": str(order.branch_id),
                "dispatch_id": str(dispatch.id),
                "master_barcode": dispatch.master_barcode,
            },
        },
        recipient_ids,
    )


def _notify_inventory_receiving_discrepancy(
    db: Session,
    order: InventoryOrder,
    discrepancy_case: InventoryReceivingDiscrepancyCase,
) -> None:
    recipient_ids = get_store_operation_recipients(db, order.branch_id)
    if not recipient_ids:
        return
    branch_name = order.branch.name if order.branch else "A branch"
    create_notification_with_recipients(
        db,
        {
            "branch_id": order.branch_id,
            "type": "INVENTORY_RECEIVING_DISCREPANCY",
            "title": "Inventory receiving discrepancy",
            "message": f"{branch_name} reported missing items for PO {order.order_number}.",
            "severity": "WARNING",
            "target_url": f"/super-admin/inventory/orders/{order.id}",
            "dedupe_key": f"INVENTORY_RECEIVING_DISCREPANCY:{discrepancy_case.id}",
            "metadata": {
                "order_id": str(order.id),
                "po_number": order.order_number,
                "branch_id": str(order.branch_id),
                "discrepancy_case_id": str(discrepancy_case.id),
                "case_number": discrepancy_case.case_number,
            },
        },
        recipient_ids,
    )


def _notify_discrepancy_branch_scan_requested(
    db: Session,
    discrepancy_case: InventoryReceivingDiscrepancyCase,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, discrepancy_case.branch_id)
    if not recipient_ids:
        return
    po_number = discrepancy_case.order.order_number if discrepancy_case.order else "this PO"
    create_notification_with_recipients(
        db,
        {
            "branch_id": discrepancy_case.branch_id,
            "type": "INVENTORY_DISCREPANCY_BRANCH_SCAN_REQUESTED",
            "title": "Missing item scan requested",
            "message": f"Operations has reopened PO {po_number} for missing item scan.",
            "severity": "WARNING",
            "target_url": f"/branch-manager/orders/{discrepancy_case.order_id}",
            "dedupe_key": f"INVENTORY_DISCREPANCY_BRANCH_SCAN_REQUESTED:{discrepancy_case.id}",
            "metadata": {
                "order_id": str(discrepancy_case.order_id),
                "po_number": po_number,
                "branch_id": str(discrepancy_case.branch_id),
                "discrepancy_case_id": str(discrepancy_case.id),
                "case_number": discrepancy_case.case_number,
            },
        },
        recipient_ids,
    )


def _notify_discrepancy_unit_restored(
    db: Session,
    discrepancy_case: InventoryReceivingDiscrepancyCase,
    unit_barcode: str,
) -> None:
    recipient_ids = get_store_operation_recipients(db, discrepancy_case.branch_id)
    if not recipient_ids:
        return
    po_number = discrepancy_case.order.order_number if discrepancy_case.order else "this PO"
    create_notification_with_recipients(
        db,
        {
            "branch_id": discrepancy_case.branch_id,
            "type": "INVENTORY_DISCREPANCY_UNIT_RESTORED",
            "title": "Missing inventory item restored",
            "message": f"{unit_barcode} was restored for PO {po_number}.",
            "severity": "INFO",
            "target_url": "/operations-manager/inventory",
            "dedupe_key": f"INVENTORY_DISCREPANCY_UNIT_RESTORED:{discrepancy_case.id}:{unit_barcode}",
            "metadata": {
                "order_id": str(discrepancy_case.order_id),
                "po_number": po_number,
                "branch_id": str(discrepancy_case.branch_id),
                "discrepancy_case_id": str(discrepancy_case.id),
                "case_number": discrepancy_case.case_number,
                "unit_barcode": unit_barcode,
            },
        },
        recipient_ids,
    )


def _cart_status_or_default(value: str | None) -> ReplenishmentCartStatus:
    if value:
        try:
            return ReplenishmentCartStatus(value)
        except ValueError:
            pass
    return ReplenishmentCartStatus.DRAFT


def _normalize_scan_type_value(value: str | None) -> str:
    if value == StockScanType.QUICK.value:
        return StockScanType.QUICK_AUDIT.value
    if value:
        try:
            return StockScanType(value).value
        except ValueError:
            pass
    return StockScanType.QUICK_AUDIT.value


def _stock_scan_type_or_default(value: str | None) -> StockScanType:
    normalized = _normalize_scan_type_value(value)
    try:
        return StockScanType(normalized)
    except ValueError:
        return StockScanType.QUICK_AUDIT


def _scan_type_label(value: str | None) -> str:
    scan_type = _stock_scan_type_or_default(value)
    labels = {
        StockScanType.INITIAL_LOAD: "Initial stock load",
        StockScanType.OPENING: "Opening scan",
        StockScanType.STOCK_ADD: "Stock add scan",
        StockScanType.QUICK_AUDIT: "Quick audit scan",
        StockScanType.QUICK: "Quick audit scan",
        StockScanType.CLOSING: "Closing scan",
    }
    return labels.get(scan_type, "Stock scan")


def _inventory_unit_or_default(value: str | None) -> InventoryUnit:
    if value:
        try:
            return InventoryUnit(value)
        except ValueError:
            pass
    return InventoryUnit.UNITS


def _replenishment_trigger_or_default(value: str | None) -> ReplenishmentTriggerType:
    if value:
        try:
            return ReplenishmentTriggerType(value)
        except ValueError:
            pass
    return ReplenishmentTriggerType.SUGGESTED


def _branch_stock_status_or_none(value: str | None) -> BranchStockStatus | None:
    if value:
        try:
            return BranchStockStatus(value)
        except ValueError:
            pass
    return None


def _cart_active_item_count(cart: BranchReplenishmentCart) -> int:
    return sum(1 for item in cart.items if not item.is_removed)


def _stock_summary(levels: list[BranchStockLevelRead]) -> BranchStockSummaryRead:
    counts = {status_value.value: 0 for status_value in BranchStockStatus}
    for level in levels:
        counts[level.status.value] += 1
    return BranchStockSummaryRead(
        good_count=counts[BranchStockStatus.GOOD.value],
        suggested_count=counts[BranchStockStatus.SUGGESTED.value],
        low_count=counts[BranchStockStatus.LOW.value],
        critical_count=counts[BranchStockStatus.CRITICAL.value],
        out_of_stock_count=counts[BranchStockStatus.OUT_OF_STOCK.value],
        unknown_count=counts[BranchStockStatus.UNKNOWN.value],
    )


def _scan_variance_read(variance: InventoryScanVariance) -> InventoryScanVarianceRead:
    missing_rows = list(variance.missing_unit_rows or [])
    missing_reads = [
        InventoryScanVarianceMissingUnitRead(
            id=row.id,
            item_id=row.item_id,
            item_name=row.item.item_name if row.item else (variance.item.item_name if variance.item else ""),
            unit_barcode=row.unit_barcode,
            inventory_unit_id=row.inventory_unit_id,
        )
        for row in missing_rows
    ]
    return InventoryScanVarianceRead(
        id=variance.id,
        branch_id=variance.branch_id,
        scan_session_id=variance.scan_session_id,
        scan_type=_stock_scan_type_or_default(variance.scan_type),
        status=InventoryScanVarianceStatus(variance.status),
        item_id=variance.item_id,
        item_name=variance.item.item_name if variance.item else "",
        expected_units=variance.expected_units,
        scanned_units=variance.scanned_units,
        missing_units=variance.missing_units,
        expected_quantity=variance.expected_quantity,
        scanned_quantity=variance.scanned_quantity,
        missing_quantity=variance.missing_quantity,
        confirmed_by_name=variance.confirmed_by.full_name if variance.confirmed_by else None,
        confirmed_at=variance.confirmed_at,
        reason=variance.reason,
        missing_unit_barcodes=[row.unit_barcode for row in missing_rows],
        missing_units_list=missing_reads,
    )


def _consumed_unit_read(record: InventoryConsumedUnit) -> InventoryConsumedUnitRead:
    return InventoryConsumedUnitRead(
        id=record.id,
        branch_id=record.branch_id,
        branch_name=record.branch.name if record.branch else None,
        item_id=record.item_id,
        item_name=record.item.item_name if record.item else "",
        inventory_unit_id=record.inventory_unit_id,
        unit_barcode=record.unit_barcode,
        scan_session_id=record.scan_session_id,
        scan_type=_stock_scan_type_or_default(record.scan_type),
        consumed_by_name=record.consumed_by.full_name if record.consumed_by else "",
        consumed_at=record.consumed_at,
        reason=record.reason,
        note=record.note,
        reversed_at=record.reversed_at,
        reversed_by_name=record.reversed_by.full_name if record.reversed_by else None,
        reversal_reason=record.reversal_reason,
    )


def _consumption_reversal_read(
    reversal: InventoryConsumptionReversal,
) -> ReversedConsumedUnitRead:
    consumed_row = reversal.consumed_unit
    return ReversedConsumedUnitRead(
        consumed_record_id=reversal.consumed_unit_id,
        inventory_unit_id=reversal.inventory_unit_id,
        unit_barcode=reversal.unit_barcode,
        from_branch_id=reversal.from_branch_id,
        from_branch_name=reversal.from_branch.name if reversal.from_branch else "",
        restored_branch_id=reversal.restored_branch_id,
        restored_branch_name=reversal.restored_branch.name if reversal.restored_branch else "",
        item_id=consumed_row.item_id,
        item_name=consumed_row.item.item_name if consumed_row and consumed_row.item else "",
        reversed_at=reversal.reversed_at,
        reversed_by_name=reversal.reversed_by.full_name if reversal.reversed_by else "",
        reason=reversal.reason,
    )


def _scan_variances_by_ids(db: Session, variance_ids: list[UUID]) -> list[InventoryScanVariance]:
    if not variance_ids:
        return []
    return list(
        db.scalars(
            select(InventoryScanVariance)
            .where(InventoryScanVariance.id.in_(variance_ids))
            .options(
                joinedload(InventoryScanVariance.item),
                joinedload(InventoryScanVariance.confirmed_by),
                selectinload(InventoryScanVariance.missing_unit_rows)
                .joinedload(InventoryScanVarianceMissingUnit.item),
            )
            .order_by(InventoryScanVariance.created_at.asc()),
        ).all(),
    )


def _consumed_units_by_ids(db: Session, consumed_ids: list[UUID]) -> list[InventoryConsumedUnit]:
    if not consumed_ids:
        return []
    return list(
        db.scalars(
            select(InventoryConsumedUnit)
            .where(InventoryConsumedUnit.id.in_(consumed_ids))
            .options(
                joinedload(InventoryConsumedUnit.item),
                joinedload(InventoryConsumedUnit.consumed_by),
            )
            .order_by(InventoryConsumedUnit.consumed_at.asc()),
        ).all(),
    )


def _ensure_can_manage_scan_variance(db: Session, actor_user: User, branch_id: UUID) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    _ensure_branch_manager_assigned_to_branch(db, actor_user, branch_id)


def _has_pending_scan_variance(db: Session, branch_id: UUID) -> bool:
    return bool(
        db.scalar(
            select(InventoryScanVariance.id)
            .where(
                InventoryScanVariance.branch_id == branch_id,
                InventoryScanVariance.status == InventoryScanVarianceStatus.PENDING.value,
            )
            .limit(1),
        ),
    )


def _scan_reminder_branches(
    db: Session,
    actor_user: User,
    branch_ids: list[UUID] | None,
) -> list[Branch]:
    query = select(Branch).where(Branch.is_active.is_(True))
    if branch_ids is not None:
        return list(
            db.scalars(
                query.where(Branch.id.in_(branch_ids)).order_by(Branch.name.asc()),
            ).all(),
        )
    if actor_user.role != UserRole.BRANCH_MANAGER:
        return []
    return list(
        db.scalars(
            query.join(UserBranchAssignment)
            .where(UserBranchAssignment.user_id == actor_user.id)
            .order_by(Branch.name.asc()),
        ).all(),
    )


def _branch_is_currently_open(db: Session, branch: Branch) -> bool:
    day_start, day_end = _branch_today_bounds(branch)
    last_log = db.scalar(
        select(StoreStatusLog)
        .where(
            StoreStatusLog.branch_id == branch.id,
            StoreStatusLog.action_time >= day_start,
            StoreStatusLog.action_time < day_end,
        )
        .order_by(StoreStatusLog.action_time.desc()),
    )
    return bool(last_log and last_log.action == StoreStatusAction.OPENED)


def _scan_completed_today(
    db: Session,
    branch: Branch,
    scan_type: StockScanType,
) -> bool:
    day_start, day_end = _branch_today_bounds(branch)
    completed_session_id = db.scalar(
        select(StockScanSession.id).where(
            StockScanSession.branch_id == branch.id,
            StockScanSession.scan_type == _normalize_scan_type_value(scan_type.value),
            StockScanSession.status == StockScanSessionStatus.COMPLETED.value,
            StockScanSession.completed_at >= day_start,
            StockScanSession.completed_at < day_end,
        ),
    )
    return completed_session_id is not None


def _is_closing_scan_reminder_due(branch: Branch) -> bool:
    branch_tz = _branch_zoneinfo(branch)
    now_local = _utc_now().astimezone(branch_tz)
    closing_time = _branch_closing_time_for_day(branch, now_local.date().weekday() + 1)
    if closing_time is None:
        return False
    closing_at = datetime.combine(now_local.date(), closing_time, tzinfo=branch_tz)
    reminder_starts_at = closing_at - timedelta(
        minutes=CLOSING_SCAN_REMINDER_WINDOW_MINUTES,
    )
    return reminder_starts_at <= now_local <= closing_at


def _branch_closing_time_for_day(branch: Branch, day_of_week: int) -> time | None:
    opening_hour = next(
        (hour for hour in branch.opening_hours if hour.day_of_week == day_of_week),
        None,
    )
    if opening_hour is None:
        return branch.closing_time
    if opening_hour.is_closed:
        return None
    return opening_hour.closing_time


def _branch_local_date(branch: Branch):
    return _utc_now().astimezone(_branch_zoneinfo(branch)).date()


def _today_scan_state(
    sessions: list[StockScanSession],
    scan_type: StockScanType,
) -> TodayScanStateRead:
    scan_type_value = _normalize_scan_type_value(scan_type.value)
    matching = [
        session
        for session in sessions
        if _normalize_scan_type_value(session.scan_type) == scan_type_value
    ]
    in_progress = next(
        (
            session
            for session in matching
            if session.status == StockScanSessionStatus.IN_PROGRESS.value
        ),
        None,
    )
    if in_progress:
        return TodayScanStateRead(
            completed=False,
            in_progress=True,
            session_id=in_progress.id,
        )
    completed = next(
        (
            session
            for session in matching
            if session.status == StockScanSessionStatus.COMPLETED.value
        ),
        None,
    )
    return TodayScanStateRead(
        completed=completed is not None,
        in_progress=False,
        session_id=completed.id if completed else None,
        completed_at=completed.completed_at if completed else None,
        completed_by_name=(
            completed.completed_by.full_name
            if completed and completed.completed_by
            else None
        ),
    )


def _today_quick_scan_state(sessions: list[StockScanSession]) -> TodayQuickScanStateRead:
    matching = [
        session
        for session in sessions
        if _normalize_scan_type_value(session.scan_type) == StockScanType.QUICK_AUDIT.value
    ]
    return _multi_scan_state_from_matching(matching)


def _today_multi_scan_state(
    sessions: list[StockScanSession],
    scan_type: StockScanType,
) -> TodayQuickScanStateRead:
    scan_type_value = _normalize_scan_type_value(scan_type.value)
    return _multi_scan_state_from_matching(
        [
            session
            for session in sessions
            if _normalize_scan_type_value(session.scan_type) == scan_type_value
        ],
    )


def _multi_scan_state_from_matching(
    matching: list[StockScanSession],
) -> TodayQuickScanStateRead:
    in_progress = next(
        (
            session
            for session in matching
            if session.status == StockScanSessionStatus.IN_PROGRESS.value
        ),
        None,
    )
    completed_sessions = [
        session
        for session in matching
        if session.status == StockScanSessionStatus.COMPLETED.value
    ]
    last_completed = completed_sessions[0] if completed_sessions else None
    return TodayQuickScanStateRead(
        count=len(completed_sessions),
        in_progress=in_progress is not None,
        session_id=in_progress.id if in_progress else None,
        last_completed_at=last_completed.completed_at if last_completed else None,
        last_completed_by_name=(
            last_completed.completed_by.full_name
            if last_completed and last_completed.completed_by
            else None
        ),
    )


def _stock_alert_for_item(
    item: InventoryItem,
    stock_status: BranchStockStatus,
) -> StockAlertRead | None:
    if stock_status not in {
        BranchStockStatus.OUT_OF_STOCK,
        BranchStockStatus.CRITICAL,
        BranchStockStatus.LOW,
    }:
        return None
    label = stock_status.value.replace("_", " ").title()
    return StockAlertRead(
        status=stock_status,
        message=f"{item.item_name} is now {label}.",
    )


def _branch_today_bounds(branch: Branch) -> tuple[datetime, datetime]:
    branch_tz = _branch_zoneinfo(branch)
    now_local = _utc_now().astimezone(branch_tz)
    start_local = datetime.combine(now_local.date(), time.min, tzinfo=branch_tz)
    end_local = datetime.combine(now_local.date(), time.max, tzinfo=branch_tz)
    return start_local.astimezone(timezone.utc), end_local.astimezone(timezone.utc)


def _branch_zoneinfo(branch: Branch) -> ZoneInfo:
    try:
        return ZoneInfo(branch.timezone or settings.APP_TIMEZONE)
    except ZoneInfoNotFoundError:
        return ZoneInfo(settings.APP_TIMEZONE)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _branch_limits_response(
    db: Session,
    item: InventoryItem,
) -> BranchStockLimitsResponse:
    branches = list(
        db.scalars(
            select(Branch)
            .where(Branch.is_active.is_(True))
            .order_by(Branch.name.asc()),
        ).all(),
    )
    existing_limits: dict[UUID, BranchStockLimit] = {}
    if branches:
        existing_limits = {
            limit.branch_id: limit
            for limit in db.scalars(
                select(BranchStockLimit).where(
                    BranchStockLimit.item_id == item.id,
                    BranchStockLimit.branch_id.in_([branch.id for branch in branches]),
                ),
            ).all()
        }
    limits = [
        _branch_limit_read(item, branch, existing_limits.get(branch.id))
        for branch in branches
    ]
    configured_count = sum(1 for limit in limits if limit.is_configured)
    return BranchStockLimitsResponse(
        item_id=item.id,
        item_name=item.item_name,
        pack_description=item.pack_description,
        unit=item.unit,
        total_branches=len(branches),
        configured_branches=configured_count,
        limits=limits,
    )


def _branch_limit_read(
    item: InventoryItem,
    branch: Branch,
    limit: BranchStockLimit | None,
) -> BranchStockLimitRead:
    return BranchStockLimitRead(
        branch_id=branch.id,
        branch_name=branch.name,
        branch_code=branch.code,
        city=branch.city,
        min_stock=limit.min_stock if limit else None,
        reorder_point=limit.reorder_point if limit else None,
        max_stock=limit.max_stock if limit else None,
        unit=item.unit,
        is_configured=bool(limit and limit.is_active),
        is_active=limit.is_active if limit else None,
        updated_at=limit.updated_at if limit else None,
    )


def _item_onboarding_read(
    onboarding: BranchInventoryItemOnboarding,
) -> BranchInventoryItemOnboardingRead:
    item = onboarding.item
    limit = onboarding.stock_limit
    return BranchInventoryItemOnboardingRead(
        onboarding_id=onboarding.id,
        branch_id=onboarding.branch_id,
        item_id=onboarding.item_id,
        item_name=item.item_name if item else "",
        pack_size=item.pack_size if item else Decimal("0"),
        unit=_inventory_unit_or_default(item.unit if item else None),
        min_stock=limit.min_stock if limit else None,
        reorder_point=limit.reorder_point if limit else None,
        max_stock=limit.max_stock if limit else None,
        status=BranchInventoryItemOnboardingStatus(onboarding.status),
        created_at=onboarding.created_at,
    )


def _ensure_zero_stock_level_for_new_branch_item(
    db: Session,
    branch_id: UUID,
    item: InventoryItem,
    limit: BranchStockLimit,
    actor_user: User,
) -> BranchStockLevel:
    now = _utc_now()
    status_value = calculate_branch_stock_status(
        Decimal("0"),
        limit.min_stock,
        limit.reorder_point,
        limit.max_stock,
    )
    level = db.scalar(
        select(BranchStockLevel).where(
            BranchStockLevel.branch_id == branch_id,
            BranchStockLevel.item_id == item.id,
        ),
    )
    if level is None:
        level = BranchStockLevel(
            branch_id=branch_id,
            item_id=item.id,
            current_quantity=Decimal("0"),
            last_scan_type=None,
            last_scanned_at=None,
            last_scanned_by_id=None,
            last_scan_session_id=None,
            status=status_value.value,
            updated_at=now,
        )
        db.add(level)
        db.flush()
        return level
    level.status = status_value.value if level.current_quantity == Decimal("0") else level.status
    level.updated_at = now
    db.flush()
    return level


def _ensure_pending_item_onboarding(
    db: Session,
    branch_id: UUID,
    item_id: UUID,
    stock_limit_id: UUID | None,
    actor_user: User,
) -> BranchInventoryItemOnboarding:
    existing = db.scalar(
        select(BranchInventoryItemOnboarding).where(
            BranchInventoryItemOnboarding.branch_id == branch_id,
            BranchInventoryItemOnboarding.item_id == item_id,
            BranchInventoryItemOnboarding.status == BranchInventoryItemOnboardingStatus.PENDING.value,
        ),
    )
    if existing is not None:
        return existing
    onboarding = BranchInventoryItemOnboarding(
        branch_id=branch_id,
        item_id=item_id,
        stock_limit_id=stock_limit_id,
        status=BranchInventoryItemOnboardingStatus.PENDING.value,
        created_by_id=actor_user.id,
        created_at=_utc_now(),
    )
    db.add(onboarding)
    db.flush()
    return onboarding


def _resolve_item_onboarding(
    db: Session,
    onboarding_id: UUID,
    actor_user: User,
    next_status: BranchInventoryItemOnboardingStatus,
    note: str,
    allow_empty: bool = True,
) -> None:
    onboarding = _get_onboarding_or_404(db, onboarding_id)
    if onboarding.status != BranchInventoryItemOnboardingStatus.PENDING.value:
        return
    onboarding.status = next_status.value
    onboarding.resolved_by_id = actor_user.id
    onboarding.resolved_at = _utc_now()
    onboarding.resolution_note = note
    db.flush()


def _notify_branch_item_onboarding(
    db: Session,
    branch: Branch,
    item: InventoryItem,
    onboarding: BranchInventoryItemOnboarding,
) -> None:
    recipient_ids = get_assigned_branch_manager_user_ids(db, branch.id)
    if not recipient_ids:
        return
    create_notification_with_recipients(
        db,
        {
            "branch_id": branch.id,
            "type": "INVENTORY",
            "title": "New inventory item added",
            "message": (
                f"{item.item_name} was added to your branch inventory. "
                "Load existing stock or add it to Replenishment Cart."
            ),
            "severity": "INFO",
            "target_url": "/branch-manager/inventory?tab=live",
            "dedupe_key": f"BRANCH_ITEM_ONBOARDING:{onboarding.id}",
            "metadata": {
                "branch_id": str(branch.id),
                "item_id": str(item.id),
                "onboarding_id": str(onboarding.id),
            },
        },
        recipient_ids,
    )


def _sync_branch_item_from_product(db: Session, actor_user: User, product: WarehouseProduct) -> None:
    """The product is the one record of an item's name, pack and unit: an edit reaches the branch
    inventory item every feature reads (Live Inventory, cart, catalogue, Alexa, stock log)."""
    if product.branch_inventory_item_id is None:
        return
    item = db.get(InventoryItem, product.branch_inventory_item_id)
    if item is None:
        return
    item.item_name = product.product_name
    item.pack_description = _warehouse_product_pack_description(product)
    item.pack_size = product.quantity_per_pack
    item.unit = product.quantity_unit
    item.is_active = product.is_active
    item.updated_by_id = actor_user.id


def _sync_branch_limits_from_product(db: Session, actor_user: User, product: WarehouseProduct) -> None:
    """A Branch Manager's product setup (warehouse mode off) gives the product's min / reorder /
    max: these are that branch's stock limits, which Live Inventory, low-stock status and the
    replenishment cart read from BranchStockLimit. Without this they stayed on the product only
    and Live Inventory said "Not set"."""
    if actor_user.role != UserRole.BRANCH_MANAGER or product.branch_inventory_item_id is None:
        return
    if product.min_stock is None or product.reorder_point is None or product.max_stock is None:
        return
    item = db.get(InventoryItem, product.branch_inventory_item_id)
    if item is None:
        return
    branch_ids = db.scalars(
        select(UserBranchAssignment.branch_id).where(UserBranchAssignment.user_id == actor_user.id)
    ).all()
    for branch_id in branch_ids:
        limit = db.scalar(
            select(BranchStockLimit).where(
                BranchStockLimit.item_id == item.id,
                BranchStockLimit.branch_id == branch_id,
            )
        )
        if limit is None:
            limit = BranchStockLimit(
                item_id=item.id,
                branch_id=branch_id,
                min_stock=product.min_stock,
                reorder_point=product.reorder_point,
                max_stock=product.max_stock,
                created_by_id=actor_user.id,
                updated_by_id=actor_user.id,
            )
            db.add(limit)
            db.flush()
            _ensure_zero_stock_level_for_new_branch_item(db, branch_id, item, limit, actor_user)
        else:
            limit.min_stock = product.min_stock
            limit.reorder_point = product.reorder_point
            limit.max_stock = product.max_stock
            limit.is_active = True
            limit.updated_by_id = actor_user.id
        db.flush()
        _refresh_branch_level_status(db, branch_id, item.id)


def _upsert_branch_limit(
    db: Session,
    actor_user: User,
    item: InventoryItem,
    payload: BranchStockLimitInput,
) -> BranchStockLimit:
    branch = _get_branch_or_404(db, payload.branch_id)
    if not branch.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Branch must be active to configure stock limits",
        )
    validate_branch_stock_limit(
        payload.min_stock,
        payload.reorder_point,
        payload.max_stock,
    )
    limit = db.scalar(
        select(BranchStockLimit).where(
            BranchStockLimit.item_id == item.id,
            BranchStockLimit.branch_id == branch.id,
        ),
    )
    if limit is None:
        limit = BranchStockLimit(
            item_id=item.id,
            branch_id=branch.id,
            min_stock=payload.min_stock,
            reorder_point=payload.reorder_point,
            max_stock=payload.max_stock,
            created_by_id=actor_user.id,
            updated_by_id=actor_user.id,
        )
        db.add(limit)
        db.flush()
        _ensure_zero_stock_level_for_new_branch_item(db, branch.id, item, limit, actor_user)
        onboarding = _ensure_pending_item_onboarding(db, branch.id, item.id, limit.id, actor_user)
        _notify_branch_item_onboarding(db, branch, item, onboarding)
        return limit

    was_inactive = not limit.is_active
    limit.min_stock = payload.min_stock
    limit.reorder_point = payload.reorder_point
    limit.max_stock = payload.max_stock
    limit.is_active = True
    limit.updated_by_id = actor_user.id
    if was_inactive:
        db.flush()
        _ensure_zero_stock_level_for_new_branch_item(db, branch.id, item, limit, actor_user)
        onboarding = _ensure_pending_item_onboarding(db, branch.id, item.id, limit.id, actor_user)
        _notify_branch_item_onboarding(db, branch, item, onboarding)
    db.flush()
    _refresh_branch_level_status(db, branch.id, item.id)
    return limit


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _get_onboarding_or_404(
    db: Session,
    onboarding_id: UUID,
) -> BranchInventoryItemOnboarding:
    onboarding = db.scalar(
        select(BranchInventoryItemOnboarding)
        .where(BranchInventoryItemOnboarding.id == onboarding_id)
        .options(
            joinedload(BranchInventoryItemOnboarding.branch),
            joinedload(BranchInventoryItemOnboarding.item),
            joinedload(BranchInventoryItemOnboarding.stock_limit),
        ),
    )
    if onboarding is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item onboarding not found.",
        )
    return onboarding


def _get_visible_item(
    db: Session,
    actor_user: User,
    item_id: UUID,
) -> InventoryItem:
    _require_read_access(actor_user)
    item = _get_item_or_404(db, item_id)
    if actor_user.role not in ADMIN_ROLES and not item.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item not found",
        )
    return item


def _get_item_or_404(db: Session, item_id: UUID) -> InventoryItem:
    item = db.get(InventoryItem, item_id)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item not found",
        )
    return item


def _get_item_for_update_or_404(db: Session, item_id: UUID) -> InventoryItem:
    item = db.scalar(
        select(InventoryItem)
        .where(InventoryItem.id == item_id)
        .with_for_update(),
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item not found",
        )
    return item


def _get_inventory_vendor_or_404(db: Session, vendor_id: UUID) -> InventoryVendor:
    vendor = db.get(InventoryVendor, vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory vendor not found",
        )
    return vendor


def _get_warehouse_product_or_404(db: Session, product_id: UUID) -> WarehouseProduct:
    product = db.get(WarehouseProduct, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Warehouse product not found",
        )
    return product


def _get_warehouse_product_alias_or_404(
    db: Session,
    alias_id: UUID,
) -> WarehouseProductAlias:
    alias = db.scalar(
        select(WarehouseProductAlias)
        .where(WarehouseProductAlias.id == alias_id)
        .options(joinedload(WarehouseProductAlias.product)),
    )
    if alias is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Warehouse product alias not found",
        )
    return alias


def _get_vendor_product_price_or_404(
    db: Session,
    price_id: UUID,
) -> InventoryVendorProductPrice:
    price = db.scalar(
        select(InventoryVendorProductPrice)
        .where(InventoryVendorProductPrice.id == price_id)
        .options(
            joinedload(InventoryVendorProductPrice.warehouse_product),
            joinedload(InventoryVendorProductPrice.vendor),
        ),
    )
    if price is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vendor product price not found",
        )
    return price


def _get_batch_or_404(db: Session, batch_id: UUID) -> InventoryBatch:
    batch = db.scalar(
        select(InventoryBatch)
        .where(InventoryBatch.id == batch_id)
        .options(
            joinedload(InventoryBatch.item),
            joinedload(InventoryBatch.received_by),
        ),
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory batch not found",
        )
    return batch


def _get_unit_by_barcode_or_404(db: Session, unit_barcode: str) -> InventoryUnitModel:
    unit_row = db.scalar(
        select(InventoryUnitModel)
        .where(InventoryUnitModel.unit_barcode == unit_barcode.strip())
        .options(
            joinedload(InventoryUnitModel.item),
            joinedload(InventoryUnitModel.batch),
            joinedload(InventoryUnitModel.branch),
            joinedload(InventoryUnitModel.received_by),
        ),
    )
    if unit_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory unit barcode not found",
        )
    return unit_row


def _batch_units(db: Session, batch_id: UUID) -> list[InventoryUnitModel]:
    return list(
        db.scalars(
            select(InventoryUnitModel)
            .where(InventoryUnitModel.batch_id == batch_id)
            .options(
                joinedload(InventoryUnitModel.item),
                joinedload(InventoryUnitModel.batch),
                joinedload(InventoryUnitModel.branch),
                joinedload(InventoryUnitModel.received_by),
            )
            .order_by(InventoryUnitModel.sequence_number.asc()),
        ).all(),
    )


def _inventory_batch_read(
    batch: InventoryBatch,
    units: list[InventoryUnitModel] | None = None,
) -> InventoryBatchRead:
    item = batch.item
    units_remaining = _units_remaining(units) if units is not None else None
    return InventoryBatchRead(
        id=batch.id,
        batch_number=batch.batch_number,
        item_id=batch.item_id,
        item_name=item.item_name,
        product_barcode=item.barcode,
        pack_description=item.pack_description,
        pack_size=item.pack_size,
        unit=item.unit,
        quantity_received=batch.quantity_received,
        unit_barcode_start=batch.unit_barcode_start,
        unit_barcode_end=batch.unit_barcode_end,
        sequence_start=batch.sequence_start,
        sequence_end=batch.sequence_end,
        received_date=batch.received_date,
        expiry_date=batch.expiry_date,
        received_by_name=batch.received_by.full_name,
        labels_printed=batch.labels_printed,
        labels_printed_at=batch.labels_printed_at,
        created_at=batch.created_at,
        units_remaining=units_remaining,
        units=[_inventory_unit_read(unit_row) for unit_row in units] if units is not None else None,
    )


def _inventory_unit_read(unit_row: InventoryUnitModel) -> InventoryUnitRead:
    return InventoryUnitRead(
        id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        product_barcode=unit_row.product_barcode,
        item_id=unit_row.item_id,
        item_name=unit_row.item.item_name,
        pack_description=unit_row.item.pack_description,
        pack_size=unit_row.item.pack_size,
        unit=unit_row.item.unit,
        sequence_number=unit_row.sequence_number,
        batch_id=unit_row.batch_id,
        batch_number=unit_row.batch.batch_number,
        status=InventoryUnitStatus(unit_row.status),
        current_location=InventoryUnitLocation(unit_row.current_location),
        branch_id=unit_row.branch_id,
        branch_name=unit_row.branch.name if unit_row.branch else None,
        received_at=unit_row.received_at,
        received_by_name=unit_row.received_by.full_name,
        expiry_date=unit_row.expiry_date,
        consumed_at=unit_row.consumed_at,
        retired_at=unit_row.retired_at,
        retired_reason=unit_row.retired_reason,
        notes=unit_row.notes,
    )


def _warehouse_moved_out_filters(
    *,
    search: str | None,
    item_id: UUID | None,
    unit_status: InventoryUnitStatus | None,
    branch_id: UUID | None,
    date_from: date | None,
    date_to: date | None,
) -> list:
    filters: list = [
        InventoryUnitModel.status != InventoryUnitStatus.PENDING_LABELS.value,
        or_(
            InventoryUnitModel.status != InventoryUnitStatus.AVAILABLE.value,
            InventoryUnitModel.current_location != InventoryUnitLocation.WAREHOUSE.value,
        ),
    ]
    if item_id:
        filters.append(InventoryUnitModel.item_id == item_id)
    if unit_status:
        filters.append(InventoryUnitModel.status == unit_status.value)
    if branch_id:
        filters.append(
            or_(
                InventoryUnitModel.branch_id == branch_id,
                exists(
                    select(InventoryPackedUnit.id).where(
                        InventoryPackedUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryPackedUnit.branch_id == branch_id,
                    ),
                ),
                exists(
                    select(InventoryReceivedUnit.id).where(
                        InventoryReceivedUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryReceivedUnit.branch_id == branch_id,
                    ),
                ),
                exists(
                    select(InventoryReceivingMissingUnit.id).where(
                        InventoryReceivingMissingUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryReceivingMissingUnit.branch_id == branch_id,
                    ),
                ),
                exists(
                    select(InventoryConsumedUnit.id).where(
                        InventoryConsumedUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryConsumedUnit.branch_id == branch_id,
                    ),
                ),
            ),
        )
    if date_from:
        filters.append(InventoryUnitModel.received_at >= datetime.combine(date_from, time.min, tzinfo=timezone.utc))
    if date_to:
        filters.append(InventoryUnitModel.received_at <= datetime.combine(date_to, time.max, tzinfo=timezone.utc))
    normalized_search = search.strip() if search else ""
    if normalized_search:
        like_value = f"%{normalized_search}%"
        filters.append(
            or_(
                InventoryUnitModel.unit_barcode.ilike(like_value),
                InventoryUnitModel.product_barcode.ilike(like_value),
                InventoryItem.item_name.ilike(like_value),
                InventoryItem.pack_description.ilike(like_value),
                Branch.name.ilike(like_value),
                exists(
                    select(InventoryPackedUnit.id)
                    .join(InventoryOrder, InventoryOrder.id == InventoryPackedUnit.order_id)
                    .where(
                        InventoryPackedUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryOrder.order_number.ilike(like_value),
                    ),
                ),
                exists(
                    select(InventoryReceivingDiscrepancyCase.id)
                    .join(
                        InventoryReceivingMissingUnit,
                        InventoryReceivingMissingUnit.discrepancy_case_id == InventoryReceivingDiscrepancyCase.id,
                    )
                    .where(
                        InventoryReceivingMissingUnit.inventory_unit_id == InventoryUnitModel.id,
                        InventoryReceivingDiscrepancyCase.case_number.ilike(like_value),
                    ),
                ),
            ),
        )
    return filters


def _warehouse_moved_out_context(
    db: Session,
    unit_ids: list[UUID],
) -> dict[str, dict[UUID, object]]:
    if not unit_ids:
        return {
            "packed": {},
            "dispatch": {},
            "received": {},
            "missing": {},
            "consumed": {},
        }

    packed_rows = list(
        db.scalars(
            select(InventoryPackedUnit)
            .where(InventoryPackedUnit.inventory_unit_id.in_(unit_ids))
            .options(
                joinedload(InventoryPackedUnit.scanned_by),
                joinedload(InventoryPackedUnit.branch),
                joinedload(InventoryPackedUnit.order).joinedload(InventoryOrder.branch),
                joinedload(InventoryPackedUnit.packing_session).joinedload(InventoryPackingSession.completed_by),
            )
            .order_by(InventoryPackedUnit.scanned_at.desc()),
        ).all(),
    )
    packed_by_unit = _latest_by_unit(packed_rows, "inventory_unit_id", "scanned_at")
    order_ids = [row.order_id for row in packed_by_unit.values() if isinstance(row, InventoryPackedUnit)]

    dispatch_rows = list(
        db.scalars(
            select(InventoryDispatch)
            .where(InventoryDispatch.order_id.in_(order_ids))
            .options(
                joinedload(InventoryDispatch.branch),
                joinedload(InventoryDispatch.dispatched_by),
                joinedload(InventoryDispatch.received_by),
            )
            .order_by(InventoryDispatch.dispatched_at.desc()),
        ).all(),
    ) if order_ids else []
    dispatch_by_order = _latest_by_unit(dispatch_rows, "order_id", "dispatched_at")

    received_rows = list(
        db.scalars(
            select(InventoryReceivedUnit)
            .where(InventoryReceivedUnit.inventory_unit_id.in_(unit_ids))
            .options(
                joinedload(InventoryReceivedUnit.received_by),
                joinedload(InventoryReceivedUnit.branch),
                joinedload(InventoryReceivedUnit.receiving_session).joinedload(InventoryReceivingSession.completed_by),
            )
            .order_by(InventoryReceivedUnit.received_at.desc()),
        ).all(),
    )
    received_by_unit = _latest_by_unit(received_rows, "inventory_unit_id", "received_at")

    missing_rows = list(
        db.scalars(
            select(InventoryReceivingMissingUnit)
            .where(InventoryReceivingMissingUnit.inventory_unit_id.in_(unit_ids))
            .options(
                joinedload(InventoryReceivingMissingUnit.discrepancy_case),
                joinedload(InventoryReceivingMissingUnit.branch),
                joinedload(InventoryReceivingMissingUnit.restored_by),
            )
            .order_by(InventoryReceivingMissingUnit.marked_missing_at.desc()),
        ).all(),
    )
    missing_by_unit = _latest_by_unit(missing_rows, "inventory_unit_id", "marked_missing_at")

    consumed_rows = list(
        db.scalars(
            select(InventoryConsumedUnit)
            .where(InventoryConsumedUnit.inventory_unit_id.in_(unit_ids))
            .options(
                joinedload(InventoryConsumedUnit.branch),
                joinedload(InventoryConsumedUnit.consumed_by),
                joinedload(InventoryConsumedUnit.reversed_by),
                joinedload(InventoryConsumedUnit.reversal).joinedload(InventoryConsumptionReversal.reversed_by),
            )
            .order_by(InventoryConsumedUnit.consumed_at.desc()),
        ).all(),
    )
    consumed_by_unit = _latest_by_unit(consumed_rows, "inventory_unit_id", "consumed_at")

    return {
        "packed": packed_by_unit,
        "dispatch": dispatch_by_order,
        "received": received_by_unit,
        "missing": missing_by_unit,
        "consumed": consumed_by_unit,
    }


def _latest_by_unit(rows: list[object], key_attr: str, date_attr: str) -> dict[UUID, object]:
    latest: dict[UUID, object] = {}
    for row in rows:
        key = getattr(row, key_attr, None)
        if key is None:
            continue
        existing = latest.get(key)
        if existing is None or (getattr(row, date_attr, None) or datetime.min) > (getattr(existing, date_attr, None) or datetime.min):
            latest[key] = row
    return latest


def _warehouse_moved_out_summary(
    db: Session,
    filters: list,
) -> WarehouseMovedOutSummary:
    def count_with(*extra_filters) -> int:
        return (
            db.scalar(
                select(func.count())
                .select_from(InventoryUnitModel)
                .join(InventoryItem, InventoryItem.id == InventoryUnitModel.item_id)
                .outerjoin(Branch, Branch.id == InventoryUnitModel.branch_id)
                .where(*filters, *extra_filters),
            )
            or 0
        )

    return WarehouseMovedOutSummary(
        total_moved_out=count_with(),
        packed_count=count_with(InventoryUnitModel.status == InventoryUnitStatus.PACKED.value),
        in_transit_count=count_with(
            or_(
                InventoryUnitModel.status == InventoryUnitStatus.IN_TRANSIT.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.IN_TRANSIT.value,
            ),
        ),
        at_branch_count=count_with(
            InventoryUnitModel.status == InventoryUnitStatus.AVAILABLE.value,
            InventoryUnitModel.current_location == InventoryUnitLocation.BRANCH.value,
        ),
        consumed_count=count_with(
            or_(
                InventoryUnitModel.status == InventoryUnitStatus.CONSUMED.value,
                InventoryUnitModel.current_location == InventoryUnitLocation.CONSUMED.value,
            ),
        ),
        issue_count=count_with(
            InventoryUnitModel.status.in_(
                [
                    InventoryUnitStatus.MISSING_IN_TRANSIT.value,
                    InventoryUnitStatus.DAMAGED.value,
                    InventoryUnitStatus.EXPIRED.value,
                    InventoryUnitStatus.RETIRED.value,
                ],
            ),
        ),
    )


def _warehouse_moved_out_unit_read(
    unit_row: InventoryUnitModel,
    context: dict[str, dict[UUID, object]],
) -> WarehouseMovedOutUnitRead:
    packed_row = context["packed"].get(unit_row.id)
    dispatch_row = context["dispatch"].get(packed_row.order_id) if isinstance(packed_row, InventoryPackedUnit) else None
    received_row = context["received"].get(unit_row.id)
    missing_row = context["missing"].get(unit_row.id)
    consumed_row = context["consumed"].get(unit_row.id)
    lifecycle_stage = _warehouse_lifecycle_stage(unit_row, consumed_row, missing_row)
    last_event_at = _latest_datetime(
        unit_row.received_at,
        unit_row.batch.labels_printed_at if unit_row.batch else None,
        packed_row.scanned_at if isinstance(packed_row, InventoryPackedUnit) else None,
        dispatch_row.dispatched_at if isinstance(dispatch_row, InventoryDispatch) else None,
        received_row.received_at if isinstance(received_row, InventoryReceivedUnit) else None,
        missing_row.marked_missing_at if isinstance(missing_row, InventoryReceivingMissingUnit) else None,
        missing_row.restored_at if isinstance(missing_row, InventoryReceivingMissingUnit) else None,
        consumed_row.consumed_at if isinstance(consumed_row, InventoryConsumedUnit) else None,
        consumed_row.reversed_at if isinstance(consumed_row, InventoryConsumedUnit) else None,
        unit_row.retired_at,
        unit_row.updated_at,
    )
    destination_branch = (
        dispatch_row.branch
        if isinstance(dispatch_row, InventoryDispatch) and dispatch_row.branch
        else packed_row.branch
        if isinstance(packed_row, InventoryPackedUnit) and packed_row.branch
        else received_row.branch
        if isinstance(received_row, InventoryReceivedUnit) and received_row.branch
        else unit_row.branch
    )
    return WarehouseMovedOutUnitRead(
        unit_id=unit_row.id,
        unit_barcode=unit_row.unit_barcode,
        item_id=unit_row.item_id,
        item_name=unit_row.item.item_name,
        display_name=None,
        pack_size=unit_row.item.pack_size,
        unit=_inventory_unit_or_default(unit_row.item.unit),
        pack_description=unit_row.item.pack_description,
        product_barcode=unit_row.product_barcode,
        batch_id=unit_row.batch_id,
        batch_number=unit_row.batch.batch_number if unit_row.batch else "",
        warehouse_received_at=unit_row.received_at,
        warehouse_received_by_name=unit_row.received_by.full_name if unit_row.received_by else "",
        labels_printed_at=unit_row.batch.labels_printed_at if unit_row.batch else None,
        expiry_date=unit_row.expiry_date,
        packed_at=packed_row.scanned_at if isinstance(packed_row, InventoryPackedUnit) else None,
        packed_by_name=packed_row.scanned_by.full_name if isinstance(packed_row, InventoryPackedUnit) and packed_row.scanned_by else None,
        packing_session_id=packed_row.packing_session_id if isinstance(packed_row, InventoryPackedUnit) else None,
        order_id=packed_row.order_id if isinstance(packed_row, InventoryPackedUnit) else None,
        order_number=packed_row.order.order_number if isinstance(packed_row, InventoryPackedUnit) and packed_row.order else None,
        dispatched_at=dispatch_row.dispatched_at if isinstance(dispatch_row, InventoryDispatch) else None,
        dispatched_by_name=(
            dispatch_row.dispatched_by.full_name
            if isinstance(dispatch_row, InventoryDispatch) and dispatch_row.dispatched_by
            else None
        ),
        delivery_person=dispatch_row.delivery_person_name if isinstance(dispatch_row, InventoryDispatch) else None,
        destination_branch_id=destination_branch.id if destination_branch else None,
        destination_branch_name=destination_branch.name if destination_branch else None,
        branch_received_at=received_row.received_at if isinstance(received_row, InventoryReceivedUnit) else None,
        branch_received_by_name=(
            received_row.received_by.full_name
            if isinstance(received_row, InventoryReceivedUnit) and received_row.received_by
            else None
        ),
        discrepancy_case_id=(
            missing_row.discrepancy_case_id if isinstance(missing_row, InventoryReceivingMissingUnit) else None
        ),
        discrepancy_case_number=(
            missing_row.discrepancy_case.case_number
            if isinstance(missing_row, InventoryReceivingMissingUnit) and missing_row.discrepancy_case
            else None
        ),
        missing_marked_at=missing_row.marked_missing_at if isinstance(missing_row, InventoryReceivingMissingUnit) else None,
        missing_restored_at=missing_row.restored_at if isinstance(missing_row, InventoryReceivingMissingUnit) else None,
        missing_restored_by_name=(
            missing_row.restored_by.full_name
            if isinstance(missing_row, InventoryReceivingMissingUnit) and missing_row.restored_by
            else None
        ),
        consumed_at=consumed_row.consumed_at if isinstance(consumed_row, InventoryConsumedUnit) else unit_row.consumed_at,
        consumed_by_name=(
            consumed_row.consumed_by.full_name
            if isinstance(consumed_row, InventoryConsumedUnit) and consumed_row.consumed_by
            else unit_row.consumed_by.full_name
            if unit_row.consumed_by
            else None
        ),
        consumption_reason=consumed_row.reason if isinstance(consumed_row, InventoryConsumedUnit) else None,
        consumption_scan_type=(
            _stock_scan_type_or_default(consumed_row.scan_type)
            if isinstance(consumed_row, InventoryConsumedUnit) and consumed_row.scan_type
            else None
        ),
        consumption_reversed=bool(isinstance(consumed_row, InventoryConsumedUnit) and consumed_row.reversed_at),
        reversal_reason=consumed_row.reversal_reason if isinstance(consumed_row, InventoryConsumedUnit) else None,
        reversed_at=consumed_row.reversed_at if isinstance(consumed_row, InventoryConsumedUnit) else None,
        reversed_by_name=(
            consumed_row.reversed_by.full_name
            if isinstance(consumed_row, InventoryConsumedUnit) and consumed_row.reversed_by
            else None
        ),
        current_status=InventoryUnitStatus(unit_row.status),
        current_location=InventoryUnitLocation(unit_row.current_location),
        current_branch_id=unit_row.branch_id,
        current_branch_name=unit_row.branch.name if unit_row.branch else None,
        lifecycle_stage=lifecycle_stage,
        last_event_at=last_event_at,
    )


def _warehouse_lifecycle_stage(
    unit_row: InventoryUnitModel,
    consumed_row: object | None,
    missing_row: object | None,
) -> str:
    if isinstance(consumed_row, InventoryConsumedUnit) and consumed_row.reversed_at:
        return "Reversed / Restored"
    if unit_row.status == InventoryUnitStatus.CONSUMED.value:
        return "Consumed"
    if unit_row.status == InventoryUnitStatus.PACKED.value:
        return "Packed"
    if unit_row.status == InventoryUnitStatus.IN_TRANSIT.value:
        return "In Transit"
    if unit_row.status == InventoryUnitStatus.MISSING_IN_TRANSIT.value:
        return "Missing"
    if unit_row.status == InventoryUnitStatus.DAMAGED.value:
        return "Damaged"
    if unit_row.status == InventoryUnitStatus.EXPIRED.value:
        return "Expired"
    if unit_row.status == InventoryUnitStatus.RETIRED.value:
        return "Retired"
    if (
        unit_row.status == InventoryUnitStatus.AVAILABLE.value
        and unit_row.current_location == InventoryUnitLocation.BRANCH.value
    ):
        return "At Branch"
    if isinstance(missing_row, InventoryReceivingMissingUnit) and missing_row.restored_at:
        return "Restored"
    return unit_row.status.replace("_", " ").title()


def _latest_datetime(*values: datetime | None) -> datetime:
    present_values = [value for value in values if value is not None]
    return max(present_values) if present_values else _utc_now()


def _units_remaining(units: list[InventoryUnitModel]) -> int:
    unavailable_statuses = {
        InventoryUnitStatus.CONSUMED.value,
        InventoryUnitStatus.EXPIRED.value,
        InventoryUnitStatus.DAMAGED.value,
        InventoryUnitStatus.RETIRED.value,
    }
    return sum(1 for unit_row in units if unit_row.status not in unavailable_statuses)


def _require_admin(actor_user: User) -> None:
    if actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin and Super User can manage inventory items",
        )


def _require_warehouse_setup_actor(db: Session, actor_user: User) -> None:
    if actor_user.role in ADMIN_ROLES:
        return
    if actor_user.role == UserRole.BRANCH_MANAGER and not is_warehouse_enabled(db):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Warehouse setup is available to Branch Managers only while warehouse mode is disabled.",
    )


def _require_read_access(actor_user: User) -> None:
    if actor_user.role not in READ_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view inventory items",
        )
