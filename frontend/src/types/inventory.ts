export type InventoryUnit =
  | "KG"
  | "L"
  | "G"
  | "ML"
  | "UNITS"
  | "PIECES"
  | "TINS"
  | "BOXES"
  | "BAGS";

export type InventoryItem = {
  id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  price_per_unit: string;
  currency: string;
  barcode?: string | null;
  barcode_type?: string | null;
  is_active: boolean;
  is_branch_visible?: boolean;
  is_warehouse_only?: boolean;
  last_sequence_number?: number | null;
  created_at: string;
  updated_at: string;
  branches_configured?: number;
  total_branches?: number;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  limits_configured?: boolean | null;
};

export type InventoryItemsListResponse = {
  items: InventoryItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  active_count: number;
  inactive_count: number;
};

export type InventoryItemCreateInput = {
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  price_per_unit: string;
};

export type InventoryItemUpdateInput = Partial<InventoryItemCreateInput>;

export type InventoryItemStatusUpdateInput = {
  is_active: boolean;
};

export type WarehouseSetupProduct = {
  id: string;
  product_name: string;
  display_name: string;
  product_code?: string | null;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  category?: string | null;
  image_url?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  limits_configured: boolean;
  is_active: boolean;
  create_in_branch_inventory: boolean;
  branch_inventory_item_id?: string | null;
  branch_inventory_item_name?: string | null;
  branch_inventory_item_code?: string | null;
  is_branch_linked: boolean;
  aliases_count: number;
  linked_vendors_count: number;
  lowest_vendor_price?: string | null;
  lowest_vendor_currency?: string | null;
  created_at: string;
  updated_at: string;
};

export type WarehouseSetupProductListResponse = {
  items: WarehouseSetupProduct[];
  total: number;
  active_count: number;
  inactive_count: number;
};

export type WarehouseLiveStockStatus =
  | "NO_STOCK"
  | "BELOW_MIN"
  | "REORDER_NEEDED"
  | "HEALTHY"
  | "OVER_MAX"
  | "LIMITS_MISSING";

export type WarehouseLiveInventoryItem = {
  warehouse_product_id: string;
  inventory_item_id?: string | null;
  product_name: string;
  display_name: string;
  product_code?: string | null;
  category?: string | null;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  pack_size_quantity: string;
  stock_unit: InventoryUnit;
  current_stock: string;
  current_stock_quantity: string;
  available_packs: number;
  available_packs_count: number;
  latest_received_at?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  stock_status: WarehouseLiveStockStatus;
  suggested_reorder_qty?: string | null;
  linked_vendors_count: number;
  lowest_vendor_price?: string | null;
  lowest_vendor_currency?: string | null;
};

export type WarehouseLiveInventoryResponse = {
  items: WarehouseLiveInventoryItem[];
  total: number;
  in_stock_count: number;
  no_stock_count: number;
  reorder_needed_count: number;
  below_min_count: number;
  limits_missing_count: number;
};

export type WarehouseQuickScanSessionStatus =
  | "IN_PROGRESS"
  | "REVIEW"
  | "COMPLETED"
  | "CANCELLED";

export type WarehouseQuickScanStatus =
  | "MATCHED"
  | "DUPLICATE"
  | "UNKNOWN"
  | "NOT_AVAILABLE"
  | "WRONG_SCOPE";

export type WarehouseQuickScanMissingReason =
  | "CONSUMED"
  | "MISSING"
  | "DAMAGED"
  | "COUNT_CORRECTION"
  | "OTHER";

export type WarehouseQuickScanSession = {
  session_id: string;
  status: WarehouseQuickScanSessionStatus;
  started_at: string;
  expected_units_count: number;
  expected_products_count: number;
};

export type WarehouseQuickScanResult = {
  session_id: string;
  scan_status: WarehouseQuickScanStatus;
  message: string;
  product_name?: string | null;
  warehouse_product_id?: string | null;
  stock_unit_id?: string | null;
  barcode: string;
  pack_size?: string | null;
  batch?: string | null;
  expiry_date?: string | null;
  scanned_count: number;
  expected_count: number;
  remaining_count: number;
};

export type WarehouseQuickScanMissingUnit = {
  stock_unit_id: string;
  barcode: string;
  batch?: string | null;
  expiry_date?: string | null;
};

export type WarehouseQuickScanProductSummary = {
  warehouse_product_id?: string | null;
  product_name: string;
  expected_count: number;
  scanned_count: number;
  missing_count: number;
  status: "MATCHED" | "MISSING" | string;
  missing_units: WarehouseQuickScanMissingUnit[];
};

export type WarehouseQuickScanRecentScan = {
  id: string;
  barcode: string;
  scan_status: WarehouseQuickScanStatus;
  message?: string | null;
  product_name?: string | null;
  scanned_at: string;
  scanned_by_name?: string | null;
};

export type WarehouseQuickScanSummary = {
  session_id: string;
  status: WarehouseQuickScanSessionStatus;
  expected_units_count: number;
  matched_units_count: number;
  missing_units_count: number;
  unknown_scans_count: number;
  duplicate_scans_count: number;
  not_available_scans_count: number;
  products: WarehouseQuickScanProductSummary[];
  recent_scans: WarehouseQuickScanRecentScan[];
};

export type WarehouseQuickScanConfirmRequest = {
  reason?: WarehouseQuickScanMissingReason | null;
  note?: string | null;
};

export type WarehouseQuickScanChangedUnit = {
  stock_unit_id: string;
  barcode: string;
  warehouse_product_id?: string | null;
  product_name: string;
  previous_status: InventoryUnitStatus;
  new_status: InventoryUnitStatus;
};

export type WarehouseQuickScanConfirmResponse = {
  session_id: string;
  status: WarehouseQuickScanSessionStatus;
  message: string;
  reason?: WarehouseQuickScanMissingReason | null;
  expected_units_count: number;
  matched_units_count: number;
  missing_units_count: number;
  changed_units_count: number;
  changed_units: WarehouseQuickScanChangedUnit[];
};

export type WarehouseSetupProductInput = {
  product_name: string;
  display_name?: string | null;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  category?: string | null;
  image_url?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  is_active?: boolean;
  create_in_branch_inventory?: boolean;
  aliases?: string[];
};

export type LinkableBranchInventoryItem = {
  id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  barcode: string;
  is_active: boolean;
};

export type LinkableBranchInventoryItemsResponse = {
  items: LinkableBranchInventoryItem[];
  total: number;
};

export type WarehouseMadeProduct = {
  inventory_item_id: string;
  item_name: string;
  display_name: string;
  pack_type: string;
  quantity_per_pack: string;
  unit: InventoryUnit;
  product_barcode: string;
  last_sequence_number: number;
};

export type WarehouseMadeProductsResponse = {
  items: WarehouseMadeProduct[];
  total: number;
};

export type WarehouseProductAlias = {
  id: string;
  product_id: string;
  product_display_name: string;
  alias_name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type WarehouseProductAliasListResponse = {
  items: WarehouseProductAlias[];
  total: number;
  active_count: number;
  inactive_count: number;
};

export type WarehouseProductAliasInput = {
  product_id: string;
  alias_name: string;
  is_active: boolean;
};

export type InventoryVendor = {
  id: string;
  vendor_name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  tax_number?: string | null;
  is_active: boolean;
  notes?: string | null;
  linked_products_count: number;
  created_at: string;
  updated_at: string;
};

export type InventoryVendorListResponse = {
  items: InventoryVendor[];
  total: number;
  active_count: number;
  inactive_count: number;
};

export type InventoryVendorInput = {
  vendor_name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  tax_number?: string | null;
  is_active: boolean;
  notes?: string | null;
};

export type InventoryVendorProductPrice = {
  id: string;
  warehouse_product_id: string;
  product_name: string;
  display_name: string;
  vendor_id: string;
  vendor_name: string;
  unit_price: string;
  currency: string;
  min_order_quantity?: string | null;
  lead_time_days?: number | null;
  effective_from?: string | null;
  is_active: boolean;
  notes?: string | null;
  created_at: string;
  updated_at: string;
};

export type InventoryVendorProductPriceListResponse = {
  items: InventoryVendorProductPrice[];
  total: number;
  active_count: number;
  inactive_count: number;
};

export type InventoryVendorProductPriceInput = {
  warehouse_product_id: string;
  vendor_id: string;
  unit_price: string;
  currency: string;
  min_order_quantity?: string | null;
  lead_time_days?: number | null;
  effective_from?: string | null;
  is_active: boolean;
  notes?: string | null;
};

export type InventoryVendorPriceHistory = {
  id: string;
  vendor_price_id?: string | null;
  warehouse_product_id: string;
  product_name: string;
  display_name: string;
  vendor_id: string;
  vendor_name: string;
  old_price?: string | null;
  new_price: string;
  currency: string;
  source: string;
  changed_by_name?: string | null;
  changed_at: string;
};

export type InventoryVendorPriceHistoryListResponse = {
  items: InventoryVendorPriceHistory[];
  total: number;
};

export type WarehouseProcurementVendorPrice = {
  vendor_price_id: string;
  vendor_id: string;
  vendor_name: string;
  unit_price: string;
  currency: string;
  min_order_quantity?: string | null;
  lead_time_days?: number | null;
};

export type WarehouseProcurementProduct = {
  warehouse_product_id: string;
  product_name: string;
  display_name: string;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  image_url?: string | null;
  aliases: string[];
  active_vendor_prices: WarehouseProcurementVendorPrice[];
};

export type WarehouseProcurementProductsResponse = {
  items: WarehouseProcurementProduct[];
  total: number;
};

export type AddWarehouseProcurementCartItemInput = {
  vendor_price_id: string;
  quantity: number;
  notes?: string | null;
};

export type UpdateWarehouseProcurementCartItemInput = {
  quantity: number;
  notes?: string | null;
};

export type WarehouseProcurementCartItem = {
  id: string;
  warehouse_product_id: string;
  product_name: string;
  display_name: string;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  vendor_id: string;
  vendor_name: string;
  vendor_price_id: string;
  quantity: number;
  unit_price: string;
  currency: string;
  line_total: string;
  notes?: string | null;
  source?: "manual" | "warehouse_auto_reorder";
  generated_at?: string | null;
  image_url?: string | null;
  created_at: string;
  updated_at: string;
};

export type WarehouseProcurementCartVendorGroup = {
  vendor_id: string;
  vendor_name: string;
  currency: string;
  items: WarehouseProcurementCartItem[];
  subtotal: string;
  total_quantity: number;
  item_count: number;
};

export type WarehouseProcurementCart = {
  id: string;
  status: "ACTIVE" | "CLEARED" | "SUBMITTED";
  vendor_groups: WarehouseProcurementCartVendorGroup[];
  grand_total: string;
  total_quantity: number;
  total_items: number;
  created_at: string;
  updated_at: string;
};

export type WarehouseReorderStockStatus =
  | "NO_STOCK"
  | "BELOW_MIN"
  | "REORDER_NEEDED"
  | "HEALTHY"
  | "OVER_MAX"
  | "LIMITS_MISSING";

export type WarehouseReorderIssue = "limits_missing" | "no_vendor_price";

export type WarehouseReorderSuggestion = {
  warehouse_product_id: string;
  product_name: string;
  display_name: string;
  product_code?: string | null;
  pack_size_quantity: string;
  available_packs_count: number;
  current_stock: string;
  current_stock_quantity: string;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  suggested_qty: number;
  suggested_packs: number;
  quantity_unit: InventoryUnit;
  stock_status: WarehouseReorderStockStatus;
  default_vendor_id?: string | null;
  default_vendor_name?: string | null;
  default_vendor_price_id?: string | null;
  default_unit_price?: string | null;
  currency?: string | null;
  estimated_total?: string | null;
  issue?: WarehouseReorderIssue | null;
};

export type WarehouseReorderSuggestionsResponse = {
  items: WarehouseReorderSuggestion[];
  total: number;
  reorder_needed_count: number;
  limits_missing_count: number;
  no_vendor_price_count: number;
};

export type RegenerateWarehouseProcurementCartResponse = {
  message: string;
  cart: WarehouseProcurementCart;
  created_count: number;
  skipped_limits_missing_count: number;
  skipped_no_vendor_count: number;
  total_suggested_qty: number;
};

export type WarehouseVendorPOStatus =
  | "DRAFT"
  | "SENT"
  | "PARTIALLY_RECEIVED"
  | "RECEIVED"
  | "CANCELLED"
  | "CLOSED";

export type CreateWarehouseVendorPOFromCartInput = {
  vendor_id: string;
  notes?: string | null;
};

export type WarehouseVendorPOItem = {
  id: string;
  warehouse_product_id: string;
  vendor_price_id?: string | null;
  product_name: string;
  display_name?: string | null;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  quantity: number;
  unit_price: string;
  currency: string;
  line_total: string;
  received_quantity: number;
  notes?: string | null;
};

export type WarehouseVendorPO = {
  id: string;
  po_number: string;
  vendor_id: string;
  vendor_name: string;
  status: WarehouseVendorPOStatus;
  currency: string;
  total_value: string;
  total_quantity: number;
  item_count: number;
  notes?: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  submitted_at?: string | null;
  closed_at?: string | null;
  vendor_emailed_at?: string | null;
  vendor_emailed_to?: string | null;
  receiving_work_status?: string | null;
  next_action?: "receive_delivery" | "receive_remaining" | "resolve_issues" | "confirm_labels" | "view_only" | string | null;
  has_pending_labels?: boolean;
  has_remaining_quantity?: boolean;
  has_unresolved_issues?: boolean;
  remaining_quantity?: number;
  latest_receiving_session_id?: string | null;
  receiving_events?: Array<{
    receiving_session_id: string;
    received_by_name: string;
    received_at: string;
    status: VendorReceivingSessionStatus;
    received_quantity: number;
  }>;
  items?: WarehouseVendorPOItem[] | null;
};

export type WarehouseVendorPOListParams = {
  search?: string;
  vendorId?: string;
  status?: WarehouseVendorPOStatus;
  bucket?: "pending" | "history";
  page?: number;
  limit?: number;
};

export type WarehouseVendorPOListResponse = {
  items: WarehouseVendorPO[];
  total: number;
  page: number;
  limit: number;
};

export type CreateWarehouseVendorPOFromCartResponse = {
  message: string;
  purchase_order: WarehouseVendorPO;
  cart: WarehouseProcurementCart;
};

// --- Phase 3D: Vendor PO Receiving ---

export type VendorReceivingSessionStatus =
  | "PENDING_LABELS"
  | "LABELS_PRINTED"
  | "QUANTITY_CONFIRMED"
  | "CANCELLED";

export type ReceiveVendorPOLineRequest = {
  purchase_order_item_id: string;
  quantity_received: number;
  expiry_date?: string | null;
  batch_note?: string | null;
  rejected_quantity?: number;
  rejection_reason?: string | null;
  rejection_note?: string | null;
  allow_over_receive?: boolean;
};

export type ReceiveVendorPORequest = {
  invoice_id?: string | null;
  notes?: string | null;
  lines: ReceiveVendorPOLineRequest[];
};

export type WarehouseVendorReceivingLineRead = {
  id: string;
  receiving_session_id: string;
  purchase_order_item_id: string;
  warehouse_product_id: string;
  product_name: string;
  display_name?: string | null;
  pack_type: string;
  quantity_per_pack: string;
  quantity_unit: InventoryUnit;
  quantity_received: number;
  rejected_quantity?: number;
  rejection_reason?: string | null;
  rejection_note?: string | null;
  expiry_date?: string | null;
  batch_id?: string | null;
  batch_number?: string | null;
};

export type WarehouseVendorReceivingSessionRead = {
  id: string;
  purchase_order_id: string;
  vendor_id: string;
  vendor_name: string;
  po_number: string;
  invoice_id?: string | null;
  status: VendorReceivingSessionStatus;
  received_at: string;
  notes?: string | null;
  lines: WarehouseVendorReceivingLineRead[];
  created_units_count: number;
  batch_ids: string[];
  purchase_order: WarehouseVendorPO;
};

export type ReceiveVendorPOResponse = {
  receiving_session: WarehouseVendorReceivingSessionRead;
  purchase_order: WarehouseVendorPO;
  created_units_count: number;
  batch_ids: string[];
};

export type MarkVendorSessionLabelsPrintedResponse = {
  receiving_session: WarehouseVendorReceivingSessionRead;
  purchase_order: WarehouseVendorPO;
};

export type WarehouseVendorInvoiceStatus =
  | "UPLOADED"
  | "OCR_PROCESSED"
  | "MATCHED"
  | "MISMATCH_FOUND"
  | "MANUAL_REVIEW"
  | "VALIDATED"
  | "REJECTED";

export type WarehouseVendorInvoiceLineStatus =
  | "MATCHED"
  | "PRODUCT_MISMATCH"
  | "QUANTITY_MISMATCH"
  | "PRICE_MISMATCH"
  | "LINE_TOTAL_MISMATCH"
  | "MULTIPLE_MISMATCH"
  | "UNMATCHED"
  | "RESOLVED"
  | "MANUAL_REVIEW";

export type WarehouseVendorInvoiceLine = {
  id: string;
  invoice_id: string;
  purchase_order_item_id?: string | null;
  warehouse_product_id?: string | null;
  invoice_product_name: string;
  matched_product_name?: string | null;
  quantity?: string | null;
  unit_price?: string | null;
  line_total?: string | null;
  currency: string;
  match_status: WarehouseVendorInvoiceLineStatus;
  mismatch_reasons: string[];
  manual_resolution?: Record<string, unknown> | null;
  po_quantity?: number | null;
  po_received_quantity?: number | null;
  po_unit_price?: string | null;
  po_line_total?: string | null;
  created_at: string;
  updated_at: string;
};

export type WarehouseVendorInvoice = {
  id: string;
  purchase_order_id: string;
  po_number: string;
  vendor_id: string;
  vendor_name: string;
  uploaded_by_name: string;
  file_name: string;
  file_path?: string | null;
  mime_type?: string | null;
  status: WarehouseVendorInvoiceStatus;
  invoice_number?: string | null;
  invoice_date?: string | null;
  supplier_name?: string | null;
  subtotal?: string | null;
  tax_total?: string | null;
  grand_total?: string | null;
  tax_breakdown: Array<{
    rate: string;
    taxable_amount?: string | null;
    tax_amount: string;
    gross_amount?: string | null;
  }>;
  currency: string;
  validation_summary?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  validated_at?: string | null;
  validated_by_name?: string | null;
  lines: WarehouseVendorInvoiceLine[];
};

export type WarehouseVendorInvoiceListResponse = {
  items: WarehouseVendorInvoice[];
  total: number;
};

export type WarehouseVendorInvoiceLineResolution = {
  invoice_line_id: string;
  purchase_order_item_id?: string | null;
  save_alias?: boolean;
  product_decision?: "not_ordered" | null;
  quantity_decision?: string | null;
  effective_received_quantity?: number | string | null;
  shortage_quantity?: number | string | null;
  extra_quantity_accepted?: number | string | null;
  extra_quantity_rejected?: number | string | null;
  price_decision?: string | null;
  effective_unit_price?: number | string | null;
  total_difference_reviewed?: boolean | null;
  mark_unresolved?: boolean;
};

export type BarcodePrintData = {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  price_per_unit: string;
  currency: string;
  barcode: string;
  barcode_type: string;
};

export type InventoryListParams = {
  search?: string;
  isActive?: boolean | "ALL";
  page?: number;
  limit?: number;
  branchId?: string;
  branchVisibleOnly?: boolean;
};

export type BranchStockLimitInput = {
  branch_id: string;
  min_stock: string;
  reorder_point: string;
  max_stock: string;
};

export type BranchStockLimitUpdate = {
  min_stock: string;
  reorder_point: string;
  max_stock: string;
};

export type BranchStockLimitRead = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  city?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  unit: InventoryUnit;
  is_configured: boolean;
  is_active?: boolean | null;
  updated_at?: string | null;
};

export type BranchStockLimitsResponse = {
  item_id: string;
  item_name: string;
  pack_description: string;
  unit: InventoryUnit;
  total_branches: number;
  configured_branches: number;
  limits: BranchStockLimitRead[];
};

export type StockScanType =
  | "INITIAL_LOAD"
  | "OPENING"
  | "STOCK_ADD"
  | "QUICK_AUDIT"
  | "QUICK"
  | "CLOSING";

export type StockScanSessionStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type BranchInventoryItemOnboardingStatus =
  | "PENDING"
  | "STOCK_LOADED"
  | "ADDED_TO_CART"
  | "DISMISSED";

export type BranchStockStatus =
  | "GOOD"
  | "SUGGESTED"
  | "LOW"
  | "CRITICAL"
  | "OUT_OF_STOCK"
  | "UNKNOWN";

export type StartScanSessionResponse = {
  session_id: string;
  branch_id: string;
  scan_type: StockScanType;
  status: StockScanSessionStatus;
  started_at: string;
  total_items_expected: number;
  total_items_scanned: number;
  total_units_scanned: number;
  total_product_types_scanned: number;
  expected_item_id?: string | null;
  expected_item_name?: string | null;
  onboarding_id?: string | null;
};

export type StockScanUnit = {
  inventory_unit_id: string;
  unit_barcode: string;
  sequence_number: number;
  scanned_at: string;
  scanned_by_name: string;
};

export type StockScanItem = {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  barcode?: string | null;
  is_scanned: boolean;
  quantity_scanned?: string | null;
  calculated_stock_quantity?: string | null;
  units_scanned_count: number;
  scanned_units: StockScanUnit[];
  scanned_at?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  current_quantity?: string | null;
  stock_status: BranchStockStatus;
};

export type StockScanSession = {
  session_id: string;
  branch_id: string;
  branch_name: string;
  scan_type: StockScanType;
  status: StockScanSessionStatus;
  started_by_name: string;
  started_at: string;
  completed_by_name?: string | null;
  completed_at?: string | null;
  total_items_expected: number;
  total_items_scanned: number;
  total_units_scanned: number;
  total_product_types_scanned: number;
  expected_item_id?: string | null;
  expected_item_name?: string | null;
  onboarding_id?: string | null;
  items: StockScanItem[];
};

export type RecordStockScanResponse = {
  inventory_unit_id: string;
  unit_barcode: string;
  product_barcode: string;
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  sequence_number: number;
  quantity_scanned: string;
  scanned_units_count_for_item: number;
  calculated_stock_quantity: string;
  calculated_stock_quantity_for_item: string;
  total_items_scanned: number;
  total_unique_units_scanned: number;
  items_remaining: number;
  message: string;
  stock_alert?: {
    status: BranchStockStatus;
    message: string;
  } | null;
};

export type CompleteStockScanResponse = {
  session_id: string;
  status: StockScanSessionStatus;
  completed_at: string;
  updated_stock_count: number;
  critical_items: number;
  low_items: number;
  suggested_items: number;
  cart_ready?: boolean;
  replenishment_cart_id?: string | null;
  replenishment_items_count?: number;
  variances?: InventoryScanVariance[];
  has_pending_variance?: boolean;
};

export type InventoryScanVarianceStatus = "PENDING" | "CONFIRMED_CONSUMED" | "IGNORED";

export type InventoryConsumedUnit = {
  id: string;
  branch_id: string;
  branch_name?: string | null;
  item_id: string;
  item_name: string;
  inventory_unit_id: string;
  unit_barcode: string;
  scan_session_id?: string | null;
  scan_type: StockScanType;
  consumed_by_name: string;
  consumed_at: string;
  reason?: string | null;
  note?: string | null;
  reversed_at?: string | null;
  reversed_by_name?: string | null;
  reversal_reason?: string | null;
};

export type InventoryScanVarianceMissingUnit = {
  id: string;
  item_id: string;
  item_name: string;
  unit_barcode: string;
  inventory_unit_id: string;
};

export type InventoryScanVariance = {
  id: string;
  branch_id: string;
  scan_session_id: string;
  scan_type: StockScanType;
  status: InventoryScanVarianceStatus;
  item_id: string;
  item_name: string;
  expected_units: number;
  scanned_units: number;
  missing_units: number;
  expected_quantity: string;
  scanned_quantity: string;
  missing_quantity: string;
  confirmed_by_name?: string | null;
  confirmed_at?: string | null;
  reason?: string | null;
  missing_unit_barcodes: string[];
  missing_units_list: InventoryScanVarianceMissingUnit[];
};

export type ConfirmScanVarianceConsumptionRequest = {
  variance_ids?: string[] | null;
  consume_all?: boolean;
  reason_type?: "CONSUMED" | "MISSING" | "OTHER";
  reason_note?: string | null;
  reason?: string;
};

export type ConfirmScanVarianceConsumptionResponse = {
  message: string;
  consumed_units: InventoryConsumedUnit[];
  variances: InventoryScanVariance[];
};

export type ConsumedUnitsResponse = {
  items: InventoryConsumedUnit[];
  total_count: number;
  page?: number | null;
  limit?: number | null;
};

export type AdminConsumedUnitsParams = {
  search?: string;
  branchId?: string;
  itemId?: string;
  includeReversed?: boolean;
  page?: number;
  limit?: number;
};

export type ReverseConsumedUnitsRequest = {
  consumed_record_ids: string[];
  restore_branch_id: string;
  reason: string;
};

export type ReversedConsumedUnit = {
  consumed_record_id: string;
  inventory_unit_id: string;
  unit_barcode: string;
  from_branch_id: string;
  from_branch_name: string;
  restored_branch_id: string;
  restored_branch_name: string;
  item_id: string;
  item_name: string;
  reversed_at: string;
  reversed_by_name: string;
  reason: string;
};

export type ReverseConsumedUnitsResponse = {
  message: string;
  reversed_count: number;
  restored_branch_id: string;
  restored_branch_name: string;
  affected_items: string[];
  reversed_units: ReversedConsumedUnit[];
};

export type BranchStockLevel = {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  price_per_unit: string;
  current_quantity?: string | null;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  status: BranchStockStatus;
  last_scanned_at?: string | null;
  last_scan_type?: StockScanType | null;
  last_scanned_by_name?: string | null;
  limits_configured: boolean;
};

export type BranchStockLevelsResponse = {
  branch_id: string;
  branch_name: string;
  levels: BranchStockLevel[];
  summary: {
    good_count: number;
    suggested_count: number;
    low_count: number;
    critical_count: number;
    out_of_stock_count: number;
    unknown_count: number;
  };
};

export type BranchItemUnitTrace = {
  inventory_unit_id: string;
  unit_barcode: string;
  item_id: string;
  item_name: string;
  pack_size: string;
  unit: InventoryUnit;
  status: InventoryUnitStatus;
  current_location: InventoryUnitLocation;
  expiry_date?: string | null;
  days_to_expiry?: number | null;
  batch_id?: string | null;
  batch_number?: string | null;
  warehouse_received_at?: string | null;
  received_at_branch?: string | null;
  received_by_name?: string | null;
  receiving_session_id?: string | null;
  order_id?: string | null;
  po_number?: string | null;
  package_code?: string | null;
  packed_at?: string | null;
  packed_by_name?: string | null;
  dispatched_at?: string | null;
  delivery_person_name?: string | null;
  last_seen_scan_at?: string | null;
  last_seen_scan_type?: StockScanType | null;
};

export type BranchItemUnitTraceResponse = {
  branch_id: string;
  item_id: string;
  item_name: string;
  pack_size: string;
  unit: InventoryUnit;
  current_quantity: string;
  available_units_count: number;
  expiring_soon_count: number;
  oldest_received_at?: string | null;
  last_updated?: string | null;
  units: BranchItemUnitTrace[];
};

export type ReplenishmentCartStatus = "DRAFT" | "REVIEWED" | "SUBMITTED" | "CLEARED";

export type ReplenishmentTriggerType = "REQUIRED" | "SUGGESTED" | "MANUAL";

export type InventoryOrderStatus =
  | "SUBMITTED"
  | "PACKING"
  | "PACKED"
  | "PARTIALLY_PACKED"
  | "IN_TRANSIT"
  | "RECEIVED"
  | "RECEIVED_WITH_DISCREPANCY"
  | "SHORTAGE"
  | "CANCELLED";

export type PackingSessionStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type InventoryReceivingSessionStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type InventoryReceivingDiscrepancyStatus =
  | "OPEN"
  | "UNDER_REVIEW"
  | "WAITING_BRANCH_SCAN"
  | "RESOLVED"
  | "CANCELLED";
export type DiscrepancyBranchScanReasonType =
  | "ITEM_FOUND"
  | "RECHECK_REQUIRED"
  | "OTHER";
export type InventoryDispatchStatus =
  | "IN_TRANSIT"
  | "RECEIVED"
  | "RECEIVED_WITH_DISCREPANCY"
  | "CANCELLED";

export type BranchReplenishmentCartItem = {
  id: string;
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  trigger_type: ReplenishmentTriggerType;
  stock_status?: BranchStockStatus | null;
  current_quantity: string;
  waiting_for_arrival_units: number;
  waiting_for_arrival_quantity: string;
  effective_quantity: string;
  waiting_order_refs: string[];
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  suggested_units: number;
  manager_units: number;
  covered_quantity: string;
  item_note?: string | null;
  is_removed: boolean;
  recommended_vendor_id?: string | null;
  recommended_vendor_name?: string | null;
  recommended_vendor_price_id?: string | null;
  recommended_unit_price?: string | null;
  recommended_currency?: string | null;
};

export type BranchReplenishmentWaitingCoveredItem = {
  item_id: string;
  item_name: string;
  current_quantity: string;
  waiting_for_arrival_quantity: string;
  effective_quantity: string;
  reorder_point?: string | null;
  max_stock?: string | null;
  unit: InventoryUnit;
  waiting_order_refs: string[];
};

export type BranchReplenishmentCart = {
  id: string;
  branch_id: string;
  branch_name: string;
  status: ReplenishmentCartStatus;
  generated_from_scan_session_id?: string | null;
  generated_at: string;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  submitted_order_id?: string | null;
  submitted_order_number?: string | null;
  submitted_at?: string | null;
  submitted_total_po_value?: string | null;
  submitted_currency?: string | null;
  notes?: string | null;
  items: BranchReplenishmentCartItem[];
  active_items_count: number;
  required_count: number;
  suggested_count: number;
  removed_count: number;
  estimated_covered_quantity?: string | null;
  waiting_covered_items?: BranchReplenishmentWaitingCoveredItem[];
};

export type BranchReplenishmentCartResponse = {
  cart?: BranchReplenishmentCart | null;
  message: string;
  waiting_covered_items?: BranchReplenishmentWaitingCoveredItem[];
};

export type BranchInventoryInitializeEmptyResponse = {
  message: string;
  cart?: BranchReplenishmentCart | null;
  waiting_covered_items?: BranchReplenishmentWaitingCoveredItem[];
};

export type BranchInventoryItemOnboarding = {
  onboarding_id: string;
  branch_id: string;
  item_id: string;
  item_name: string;
  pack_size: string;
  unit: InventoryUnit;
  min_stock?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  status: BranchInventoryItemOnboardingStatus;
  created_at: string;
};

export type BranchInventoryItemOnboardingListResponse = {
  items: BranchInventoryItemOnboarding[];
};

export type AddOnboardingItemToCartResponse = {
  cart?: BranchReplenishmentCart | null;
  waiting_covered_items?: BranchReplenishmentWaitingCoveredItem[];
  message: string;
};

export type GenerateCartResponse = {
  cart?: BranchReplenishmentCart | null;
  generated_count: number;
  required_count: number;
  suggested_count: number;
  message: string;
  waiting_covered_items?: BranchReplenishmentWaitingCoveredItem[];
};

export type UpdateCartItemRequest = {
  manager_units: number;
  item_note?: string | null;
  is_removed?: boolean | null;
};

export type BulkUpdateCartRequest = {
  items: Array<{
    cart_item_id: string;
    manager_units: number;
    item_note?: string | null;
    is_removed?: boolean | null;
  }>;
};

export type InventoryOrderItem = {
  id: string;
  item_id: string;
  item_name: string;
  pack_description?: string | null;
  pack_size: string;
  unit: InventoryUnit;
  requested_units: number;
  requested_quantity: string;
  unit_price?: string | null;
  line_total: string;
  currency: string;
  current_branch_quantity?: string | null;
  reorder_point?: string | null;
  max_stock?: string | null;
  trigger_type?: ReplenishmentTriggerType | null;
  item_note?: string | null;
  status: InventoryOrderStatus;
  packed_units: number;
  packed_quantity: string;
  shortage_units: number;
  shortage_quantity: string;
  packing_status?: InventoryOrderStatus | null;
};

export type InventoryOrder = {
  id: string;
  order_number: string;
  po_number?: string | null;
  branch_id: string;
  branch_name: string;
  source_cart_id: string;
  status: InventoryOrderStatus;
  submitted_by_name: string;
  submitted_at: string;
  notes?: string | null;
  items_count: number;
  total_requested_units: number;
  total_po_value: string;
  currency: string;
  packed_at?: string | null;
  packed_by_name?: string | null;
  master_barcode?: string | null;
  packing_shortage_reason?: string | null;
  dispatch_id?: string | null;
  dispatched_at?: string | null;
  dispatched_by_name?: string | null;
  delivery_person_name?: string | null;
  expected_delivery_at?: string | null;
  dispatch_note?: string | null;
  dispatch_status?: InventoryDispatchStatus | null;
  received_at?: string | null;
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
  received_by_name?: string | null;
  receiving_status?: InventoryReceivingSessionStatus | null;
  discrepancy_case_id?: string | null;
  discrepancy_case_number?: string | null;
  receiving_missing_reason?: string | null;
  created_at: string;
  items?: InventoryOrderItem[] | null;
};

export type InventoryDispatch = {
  id: string;
  order_id: string;
  po_number: string;
  branch_id: string;
  branch_name: string;
  master_barcode: string;
  status: InventoryDispatchStatus;
  dispatched_by_name: string;
  dispatched_at: string;
  delivery_person_name?: string | null;
  expected_delivery_at?: string | null;
  dispatch_note?: string | null;
  received_by_name?: string | null;
  received_at?: string | null;
};

export type DispatchInventoryOrderRequest = {
  delivery_person_name?: string | null;
  expected_delivery_at?: string | null;
  dispatch_note?: string | null;
};

export type DispatchInventoryOrderResponse = {
  order: InventoryOrder;
  dispatch: InventoryDispatch;
  message: string;
};

export type StartReceivingRequest = {
  master_barcode: string;
};

export type InventoryReceivingOrderItem = {
  item_id: string;
  item_name: string;
  pack_description?: string | null;
  pack_size: string;
  unit: InventoryUnit;
  expected_units: number;
  received_units: number;
  remaining_units: number;
  expected_quantity: string;
  received_quantity: string;
  remaining_quantity: string;
  remaining_unit_barcodes?: string[];
};

export type InventoryReceivedUnit = {
  id: string;
  inventory_unit_id: string;
  unit_barcode: string;
  item_id: string;
  item_name: string;
  received_by_name: string;
  received_at: string;
};

export type InventoryReceivingMissingUnit = {
  id: string;
  inventory_unit_id: string;
  unit_barcode: string;
  item_id: string;
  item_name: string;
  marked_missing_at: string;
  status?: "MISSING" | "RESTORED" | string;
  restored_at?: string | null;
  restored_by_name?: string | null;
};

export type InventoryReceivingDiscrepancyCase = {
  id: string;
  case_number: string;
  order_id: string;
  po_number: string;
  branch_id: string;
  branch_name: string;
  status: InventoryReceivingDiscrepancyStatus;
  reason: string;
  expected_units: number;
  received_units: number;
  missing_units: number;
  created_by_name: string;
  created_at: string;
  resolved_by_name?: string | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
  branch_scan_requested_at?: string | null;
  branch_scan_requested_by_name?: string | null;
  branch_scan_reason_type?: DiscrepancyBranchScanReasonType | null;
  branch_scan_reason_note?: string | null;
  missing_unit_barcodes: string[];
  missing_units_list?: InventoryReceivingMissingUnit[];
};

export type InventoryReceivingDiscrepancyCaseListResponse = {
  items: InventoryReceivingDiscrepancyCase[];
  total_count: number;
};

export type UpdateReceivingDiscrepancyStatusRequest = {
  status: InventoryReceivingDiscrepancyStatus;
  resolution_note?: string | null;
};

export type RequestDiscrepancyBranchScanRequest = {
  reason_type: DiscrepancyBranchScanReasonType;
  reason_note?: string | null;
};

export type BranchScanFoundDiscrepancyUnitRequest = {
  unit_barcode: string;
};

export type BranchScanFoundDiscrepancyUnitResponse = {
  case: InventoryReceivingDiscrepancyCase;
  restored_unit: InventoryReceivingMissingUnit;
  message: string;
};

export type InventoryReceivingSession = {
  id: string;
  order_id: string;
  po_number: string;
  dispatch_id: string;
  branch_id: string;
  branch_name: string;
  master_barcode: string;
  status: InventoryReceivingSessionStatus;
  started_by_name: string;
  started_at: string;
  completed_by_name?: string | null;
  completed_at?: string | null;
  is_discrepancy_close: boolean;
  missing_reason?: string | null;
  expected_units_count: number;
  received_units_count: number;
  remaining_units_count: number;
  completion_percentage: string;
  items: InventoryReceivingOrderItem[];
  received_units: InventoryReceivedUnit[];
  missing_units?: InventoryReceivingMissingUnit[];
  discrepancy_case?: InventoryReceivingDiscrepancyCase | null;
};

export type StartReceivingResponse = {
  session: InventoryReceivingSession;
  message: string;
};

export type RecordReceivingScanResponse = {
  session: InventoryReceivingSession;
  accepted: boolean;
  message: string;
  received_unit?: InventoryReceivedUnit | null;
};

export type CompleteReceivingResponse = {
  order: InventoryOrder;
  session: InventoryReceivingSession;
  discrepancy_case?: InventoryReceivingDiscrepancyCase | null;
  message: string;
};

export type InventoryPackingOrderItem = {
  order_item_id: string;
  item_id: string;
  item_name: string;
  pack_description?: string | null;
  pack_size: string;
  unit: InventoryUnit;
  requested_units: number;
  packed_units: number;
  remaining_units: number;
  shortage_units: number;
  requested_quantity: string;
  packed_quantity: string;
  shortage_quantity: string;
  status: InventoryOrderStatus;
};

export type InventoryPackedUnit = {
  id: string;
  inventory_unit_id: string;
  unit_barcode: string;
  item_id: string;
  item_name: string;
  scanned_by_name: string;
  scanned_at: string;
};

export type InventoryPackingSession = {
  id: string;
  order_id: string;
  order_number: string;
  po_number: string;
  branch_id: string;
  branch_name: string;
  status: PackingSessionStatus;
  started_by_name: string;
  started_at: string;
  completed_by_name?: string | null;
  completed_at?: string | null;
  is_shortage_close: boolean;
  shortage_reason?: string | null;
  master_barcode?: string | null;
  package_number: number;
  packed_units_count: number;
  requested_units_count: number;
  completion_percentage: string;
  items: InventoryPackingOrderItem[];
  packed_units?: InventoryPackedUnit[] | null;
};

export type StartPackingResponse = {
  session: InventoryPackingSession;
  message: string;
};

export type RecordPackingScanResponse = {
  session: InventoryPackingSession;
  accepted: boolean;
  message: string;
  scanned_unit?: InventoryPackedUnit | null;
};

export type CompletePackingResponse = {
  order: InventoryOrder;
  session: InventoryPackingSession;
  master_barcode: string;
  message: string;
};

export type MasterBarcodeData = {
  master_barcode: string;
  po_number: string;
  branch_name: string;
  packed_at?: string | null;
  packed_by_name?: string | null;
  total_packed_units: number;
  package_number: number;
  items: InventoryPackingOrderItem[];
};

export type SubmitReplenishmentCartRequest = {
  notes?: string | null;
};

export type SubmitReplenishmentCartResponse = {
  order?: InventoryOrder | null;
  direct_purchase_orders?: WarehouseVendorPO[];
  cart: BranchReplenishmentCart;
  message: string;
  /** Orders that could not be emailed to their vendor, and why. */
  vendor_email_notes?: string[];
};

export type InventoryOrderListParams = {
  status?: InventoryOrderStatus | "ALL";
  branchId?: string;
  page?: number;
  limit?: number;
};

export type InventoryOrderListResponse = {
  items: InventoryOrder[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
};

export type TodayScanState = {
  completed: boolean;
  in_progress: boolean;
  session_id?: string | null;
  completed_at?: string | null;
  completed_by_name?: string | null;
};

export type TodayQuickScanState = {
  count: number;
  in_progress: boolean;
  session_id?: string | null;
  last_completed_at?: string | null;
  last_completed_by_name?: string | null;
};

export type TodayScanStatusResponse = {
  branch_id: string;
  branch_name: string;
  initial_load_scan?: TodayScanState | null;
  opening_scan: TodayScanState;
  quick_scans: TodayQuickScanState;
  stock_adds?: TodayQuickScanState | null;
  closing_scan: TodayScanState;
  has_stock_levels?: boolean;
  has_completed_scan_history?: boolean;
  has_branch_units?: boolean;
  can_initial_load?: boolean;
  branch_inventory_initialized?: boolean;
  needs_initial_setup?: boolean;
};

export type InventoryUnitStatus =
  | "PENDING_LABELS"
  | "AVAILABLE"
  | "ASSIGNED"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "PACKED"
  | "MISSING_IN_TRANSIT"
  | "CONSUMED"
  | "EXPIRED"
  | "DAMAGED"
  | "RETIRED";

export type InventoryUnitLocation =
  | "WAREHOUSE"
  | "IN_TRANSIT"
  | "BRANCH"
  | "CONSUMED"
  | "RETIRED";

export type GenerateInventoryUnitsRequest = {
  item_id: string;
  quantity: number;
  received_date?: string;
  expiry_date?: string;
  notes?: string;
};

export type InventoryUnitRecord = {
  id: string;
  unit_barcode: string;
  product_barcode: string;
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  sequence_number: number;
  batch_id: string;
  batch_number: string;
  status: InventoryUnitStatus;
  current_location: InventoryUnitLocation;
  branch_id?: string | null;
  branch_name?: string | null;
  received_at: string;
  received_by_name: string;
  expiry_date?: string | null;
  consumed_at?: string | null;
  retired_at?: string | null;
  retired_reason?: string | null;
  notes?: string | null;
};

export type InventoryBatch = {
  id: string;
  batch_number: string;
  item_id: string;
  item_name: string;
  product_barcode: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  quantity_received: number;
  unit_barcode_start: string;
  unit_barcode_end: string;
  sequence_start: number;
  sequence_end: number;
  received_date: string;
  expiry_date?: string | null;
  received_by_name: string;
  labels_printed: boolean;
  labels_printed_at?: string | null;
  created_at: string;
  units_remaining?: number | null;
  units?: InventoryUnitRecord[] | null;
};

export type GenerateInventoryUnitsResponse = {
  batch: InventoryBatch;
  generated_units: InventoryUnitRecord[];
  sequence_start: number;
  sequence_end: number;
  unit_barcode_start: string;
  unit_barcode_end: string;
};

export type LabelDataUnit = {
  unit_id?: string | null;
  unit_barcode: string;
  product_barcode: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  quantity_represented?: number;
  received_date: string;
  expiry_date?: string | null;
  batch_id?: string | null;
  batch_number: string;
  receiving_session_id?: string | null;
  po_number?: string | null;
  vendor_name?: string | null;
  status?: InventoryUnitStatus | null;
  current_location?: InventoryUnitLocation | null;
};

export type LabelDataResponse = {
  batch_id: string;
  batch_number: string;
  item_name: string;
  product_barcode: string;
  quantity: number;
  labels: LabelDataUnit[];
};

export type ReceivingSessionLabelDataResponse = {
  receiving_session_id: string;
  po_number: string;
  vendor_name: string;
  total_labels: number;
  labels: LabelDataUnit[];
};

export type InventoryUnitsListResponse = {
  items: InventoryUnitRecord[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
};

export type WarehouseMovedOutSummary = {
  total_moved_out: number;
  packed_count: number;
  in_transit_count: number;
  at_branch_count: number;
  consumed_count: number;
  issue_count: number;
};

export type WarehouseMovedOutUnit = {
  unit_id: string;
  unit_barcode: string;
  item_id: string;
  item_name: string;
  display_name?: string | null;
  pack_size: string;
  unit: InventoryUnit;
  pack_description?: string | null;
  product_barcode: string;
  batch_id: string;
  batch_number: string;
  warehouse_received_at: string;
  warehouse_received_by_name: string;
  labels_printed_at?: string | null;
  expiry_date?: string | null;
  packed_at?: string | null;
  packed_by_name?: string | null;
  packing_session_id?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  dispatched_at?: string | null;
  dispatched_by_name?: string | null;
  delivery_person?: string | null;
  destination_branch_id?: string | null;
  destination_branch_name?: string | null;
  branch_received_at?: string | null;
  branch_received_by_name?: string | null;
  discrepancy_case_id?: string | null;
  discrepancy_case_number?: string | null;
  missing_marked_at?: string | null;
  missing_restored_at?: string | null;
  missing_restored_by_name?: string | null;
  consumed_at?: string | null;
  consumed_by_name?: string | null;
  consumption_reason?: string | null;
  consumption_scan_type?: StockScanType | null;
  consumption_reversed: boolean;
  reversal_reason?: string | null;
  reversed_at?: string | null;
  reversed_by_name?: string | null;
  current_status: InventoryUnitStatus;
  current_location: InventoryUnitLocation;
  current_branch_id?: string | null;
  current_branch_name?: string | null;
  lifecycle_stage: string;
  last_event_at: string;
};

export type WarehouseMovedOutUnitsParams = {
  search?: string;
  itemId?: string;
  status?: InventoryUnitStatus;
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
};

export type WarehouseMovedOutUnitsResponse = {
  items: WarehouseMovedOutUnit[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  summary: WarehouseMovedOutSummary;
};


// ─── Branch Direct Procurement ────────────────────────────────────────────

export type BranchProcurementProduct = {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: InventoryUnit;
  price_per_unit: string;
  currency: string;
  active_vendor_prices: WarehouseProcurementVendorPrice[];
};

export type BranchProcurementProductsResponse = {
  items: BranchProcurementProduct[];
  total: number;
};
