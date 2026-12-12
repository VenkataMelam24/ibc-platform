import { getToken } from "./authService";
import type {
  BarcodePrintData,
  AddOnboardingItemToCartResponse,
  BranchInventoryItemOnboarding,
  BranchInventoryItemOnboardingListResponse,
  BranchInventoryInitializeEmptyResponse,
  BranchItemUnitTraceResponse,
  BranchReplenishmentCart,
  BranchReplenishmentCartResponse,
  BranchStockLevelsResponse,
  BranchStockLimitInput,
  BranchStockLimitRead,
  BranchStockLimitsResponse,
  BranchStockLimitUpdate,
  AdminConsumedUnitsParams,
  BulkUpdateCartRequest,
  ConfirmScanVarianceConsumptionRequest,
  ConfirmScanVarianceConsumptionResponse,
  CompleteStockScanResponse,
  CompletePackingResponse,
  CompleteReceivingResponse,
  BranchScanFoundDiscrepancyUnitRequest,
  BranchScanFoundDiscrepancyUnitResponse,
  CreateWarehouseVendorPOFromCartInput,
  CreateWarehouseVendorPOFromCartResponse,
  ReceiveVendorPORequest,
  ReceiveVendorPOResponse,
  WarehouseVendorReceivingSessionRead,
  MarkVendorSessionLabelsPrintedResponse,
  DispatchInventoryOrderRequest,
  DispatchInventoryOrderResponse,
  GenerateCartResponse,
  GenerateInventoryUnitsRequest,
  GenerateInventoryUnitsResponse,
  ConsumedUnitsResponse,
  InventoryBatch,
  InventoryDispatch,
  InventoryReceivingDiscrepancyCase,
  InventoryReceivingDiscrepancyCaseListResponse,
  InventoryReceivingDiscrepancyStatus,
  InventoryReceivingSession,
  InventoryItem,
  InventoryItemCreateInput,
  InventoryOrder,
  InventoryScanVariance,
  InventoryPackingSession,
  InventoryOrderListParams,
  InventoryOrderListResponse,
  InventoryItemsListResponse,
  InventoryItemStatusUpdateInput,
  InventoryItemUpdateInput,
  InventoryListParams,
  InventoryUnitsListResponse,
  InventoryUnitRecord,
  InventoryUnitStatus,
  InventoryVendor,
  InventoryVendorInput,
  InventoryVendorListResponse,
  InventoryVendorProductPrice,
  InventoryVendorProductPriceInput,
  InventoryVendorProductPriceListResponse,
  InventoryVendorPriceHistoryListResponse,
  LabelDataResponse,
  ReceivingSessionLabelDataResponse,
  LinkableBranchInventoryItemsResponse,
  MasterBarcodeData,
  RecordStockScanResponse,
  RecordPackingScanResponse,
  RecordReceivingScanResponse,
  ReverseConsumedUnitsRequest,
  ReverseConsumedUnitsResponse,
  RequestDiscrepancyBranchScanRequest,
  StartPackingResponse,
  StartReceivingRequest,
  StartReceivingResponse,
  StartScanSessionResponse,
  StockScanSession,
  StockScanType,
  SubmitReplenishmentCartRequest,
  SubmitReplenishmentCartResponse,
  TodayScanStatusResponse,
  UpdateReceivingDiscrepancyStatusRequest,
  UpdateCartItemRequest,
  AddWarehouseProcurementCartItemInput,
  UpdateWarehouseProcurementCartItemInput,
  WarehouseProcurementCart,
  WarehouseProcurementProductsResponse,
  RegenerateWarehouseProcurementCartResponse,
  WarehouseReorderSuggestionsResponse,
  WarehouseMovedOutUnitsParams,
  WarehouseMovedOutUnitsResponse,
  WarehouseMadeProductsResponse,
  WarehouseVendorPO,
  WarehouseVendorPOListParams,
  WarehouseVendorPOListResponse,
  WarehouseVendorInvoice,
  WarehouseVendorInvoiceLineResolution,
  WarehouseVendorInvoiceListResponse,
  WarehouseLiveInventoryResponse,
  WarehouseQuickScanConfirmRequest,
  WarehouseQuickScanConfirmResponse,
  WarehouseQuickScanResult,
  WarehouseQuickScanSession,
  WarehouseQuickScanSummary,
  WarehouseSetupProduct,
  WarehouseSetupProductInput,
  WarehouseSetupProductListResponse,
  WarehouseProductAlias,
  WarehouseProductAliasInput,
  WarehouseProductAliasListResponse,
  BranchProcurementProductsResponse,
} from "../types/inventory";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export class InventoryRequestError extends Error {
  status?: number;
  endpoint?: string;
  detail?: string;
  isNetworkError: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      endpoint?: string;
      detail?: string;
      isNetworkError?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "InventoryRequestError";
    this.status = options.status;
    this.endpoint = options.endpoint;
    this.detail = options.detail;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const token = getToken();
  if (!token) {
    throw new InventoryRequestError("Session expired or not authenticated.", {
      status: 401,
      endpoint: url,
    });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch {
    throw new InventoryRequestError(
      `Network/CORS request failed for ${url}. Check that the backend is running and that this frontend origin is allowed by CORS.`,
      {
        endpoint: url,
        isNetworkError: true,
      },
    );
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    let message: string;
    if (response.status === 401) {
      message = "Session expired or not authenticated.";
    } else if (response.status === 403) {
      message = detail || "You do not have permission to view this cart.";
    } else if (response.status >= 500) {
      message = `Inventory API error ${response.status}: ${detail || response.statusText || "Server error"}`;
    } else {
      message = `Inventory API error ${response.status}: ${detail || response.statusText || "Inventory request failed"}`;
    }
    throw new InventoryRequestError(message, {
      status: response.status,
      endpoint: url,
      detail,
    });
  }

  return response.json() as Promise<T>;
}


function isInventoryRequestError(error: unknown): error is InventoryRequestError {
  return error instanceof InventoryRequestError;
}


async function readErrorDetail(response: Response): Promise<string | undefined> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const errorBody = await response.json().catch(() => null);
    return normalizeErrorDetail(errorBody?.detail ?? errorBody?.message);
  }

  const text = await response.text().catch(() => "");
  return text.trim() || undefined;
}


function normalizeErrorDetail(detail: unknown): string | undefined {
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object" && "message" in detail) {
    const message = (detail as { message?: unknown }).message;
    return typeof message === "string" ? message : undefined;
  }
  if (Array.isArray(detail)) {
    return "Inventory request validation failed.";
  }
  return undefined;
}


export function getInventoryItems(
  params: InventoryListParams = {},
): Promise<InventoryItemsListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.isActive !== undefined && params.isActive !== "ALL") {
    query.set("is_active", String(params.isActive));
  }
  if (params.page) {
    query.set("page", String(params.page));
  }
  if (params.limit) {
    query.set("limit", String(params.limit));
  }
  if (params.branchId) {
    query.set("branch_id", params.branchId);
  }
  if (params.branchVisibleOnly) {
    query.set("branch_visible_only", "true");
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryItemsListResponse>(`/api/inventory/items${suffix}`);
}


export function createInventoryItem(
  input: InventoryItemCreateInput,
): Promise<InventoryItem> {
  return request<InventoryItem>("/api/inventory/items", {
    method: "POST",
    body: JSON.stringify(input),
  });
}


export function getInventoryItem(itemId: string): Promise<InventoryItem> {
  return request<InventoryItem>(`/api/inventory/items/${itemId}`);
}


export function updateInventoryItem(
  itemId: string,
  input: InventoryItemUpdateInput,
): Promise<InventoryItem> {
  return request<InventoryItem>(`/api/inventory/items/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}


export function updateInventoryItemStatus(
  itemId: string,
  input: InventoryItemStatusUpdateInput,
): Promise<InventoryItem> {
  return request<InventoryItem>(`/api/inventory/items/${itemId}/status`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}


export function getWarehouseSetupProducts(params: {
  search?: string;
  isActive?: boolean | "ALL";
} = {}): Promise<WarehouseSetupProductListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.isActive !== undefined && params.isActive !== "ALL") {
    query.set("is_active", String(params.isActive));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseSetupProductListResponse>(
    `/api/inventory/warehouse-setup/products${suffix}`,
  );
}


export function getWarehouseLiveInventory(params: {
  search?: string;
} = {}): Promise<WarehouseLiveInventoryResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseLiveInventoryResponse>(
    `/api/inventory/warehouse/live-inventory${suffix}`,
  );
}


export function startWarehouseQuickScanSession(): Promise<WarehouseQuickScanSession> {
  return request<WarehouseQuickScanSession>("/api/inventory/warehouse/quick-scan/sessions", {
    method: "POST",
  });
}


export function scanWarehouseQuickScanBarcode(
  sessionId: string,
  barcode: string,
): Promise<WarehouseQuickScanResult> {
  return request<WarehouseQuickScanResult>(
    `/api/inventory/warehouse/quick-scan/sessions/${sessionId}/scan`,
    {
      method: "POST",
      body: JSON.stringify({ barcode }),
    },
  );
}


export function getWarehouseQuickScanSummary(
  sessionId: string,
): Promise<WarehouseQuickScanSummary> {
  return request<WarehouseQuickScanSummary>(
    `/api/inventory/warehouse/quick-scan/sessions/${sessionId}/summary`,
  );
}


export function confirmWarehouseQuickScanMissing(
  sessionId: string,
  input: WarehouseQuickScanConfirmRequest,
): Promise<WarehouseQuickScanConfirmResponse> {
  return request<WarehouseQuickScanConfirmResponse>(
    `/api/inventory/warehouse/quick-scan/sessions/${sessionId}/confirm-missing`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}


export function cancelWarehouseQuickScanSession(
  sessionId: string,
): Promise<WarehouseQuickScanSession> {
  return request<WarehouseQuickScanSession>(
    `/api/inventory/warehouse/quick-scan/sessions/${sessionId}/cancel`,
    {
      method: "POST",
    },
  );
}


export function createWarehouseSetupProduct(
  input: WarehouseSetupProductInput,
): Promise<WarehouseSetupProduct> {
  return request<WarehouseSetupProduct>("/api/inventory/warehouse-setup/products", {
    method: "POST",
    body: JSON.stringify(serializeWarehouseProductInput(input)),
  });
}


export function updateWarehouseSetupProduct(
  itemId: string,
  input: Partial<WarehouseSetupProductInput>,
): Promise<WarehouseSetupProduct> {
  return request<WarehouseSetupProduct>(
    `/api/inventory/warehouse-setup/products/${itemId}`,
    {
      method: "PATCH",
      body: JSON.stringify(serializeWarehouseProductInput(input)),
    },
  );
}


export function getLinkableBranchInventoryItems(params: {
  search?: string;
} = {}): Promise<LinkableBranchInventoryItemsResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<LinkableBranchInventoryItemsResponse>(
    `/api/inventory/warehouse-setup/branch-products/linkable${suffix}`,
  );
}


export function linkWarehouseProductToBranchProduct(
  productId: string,
  branchInventoryItemId: string,
): Promise<WarehouseSetupProduct> {
  return request<WarehouseSetupProduct>(
    `/api/inventory/warehouse-setup/products/${productId}/link-branch-product`,
    {
      method: "POST",
      body: JSON.stringify({ branch_inventory_item_id: branchInventoryItemId }),
    },
  );
}


export function getWarehouseMadeProducts(params: {
  search?: string;
} = {}): Promise<WarehouseMadeProductsResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseMadeProductsResponse>(`/api/inventory/warehouse-made/products${suffix}`);
}


export async function uploadWarehouseSetupProductImage(
  productId: string,
  imageFile: File,
): Promise<WarehouseSetupProduct> {
  const token = getToken();
  if (!token) {
    throw new InventoryRequestError("Session expired or not authenticated.", {
      status: 401,
      endpoint: `${API_BASE_URL}/api/inventory/warehouse-setup/products/${productId}/image`,
    });
  }
  const formData = new FormData();
  formData.append("image", imageFile);
  const endpoint = `${API_BASE_URL}/api/inventory/warehouse-setup/products/${productId}/image`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
  } catch {
    throw new InventoryRequestError(
      `Network/CORS request failed for ${endpoint}. Check that the backend is running and that this frontend origin is allowed by CORS.`,
      {
        endpoint,
        isNetworkError: true,
      },
    );
  }
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new InventoryRequestError(
      `Inventory API error ${response.status}: ${detail || response.statusText || "Image upload failed"}`,
      {
        status: response.status,
        endpoint,
        detail,
      },
    );
  }
  return response.json() as Promise<WarehouseSetupProduct>;
}


export function removeWarehouseSetupProductImage(productId: string): Promise<WarehouseSetupProduct> {
  return request<WarehouseSetupProduct>(
    `/api/inventory/warehouse-setup/products/${productId}/image`,
    {
      method: "DELETE",
    },
  );
}


export function resolveInventoryAssetUrl(imageUrl?: string | null): string | null {
  if (!imageUrl) return null;
  if (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith("data:") || imageUrl.startsWith("blob:")) {
    return imageUrl;
  }
  return `${API_BASE_URL}${imageUrl.startsWith("/") ? imageUrl : `/${imageUrl}`}`;
}


function serializeWarehouseProductInput(
  input: Partial<WarehouseSetupProductInput>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...input };
  if (input.quantity_per_pack !== undefined) {
    const quantity = Number(input.quantity_per_pack);
    payload.quantity_per_pack = Number.isFinite(quantity) ? quantity : input.quantity_per_pack;
  }
  for (const field of ["min_stock", "reorder_point", "max_stock"] as const) {
    if (input[field] !== undefined) {
      const rawValue = input[field];
      if (rawValue === "" || rawValue === null) {
        payload[field] = null;
      } else {
        const numericValue = Number(rawValue);
        payload[field] = Number.isFinite(numericValue) ? numericValue : rawValue;
      }
    }
  }
  if (input.image_url === "") {
    payload.image_url = null;
  }
  return payload;
}


export function getWarehouseProductAliases(params: {
  search?: string;
  isActive?: boolean | "ALL";
  productId?: string;
} = {}): Promise<WarehouseProductAliasListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.isActive !== undefined && params.isActive !== "ALL") {
    query.set("is_active", String(params.isActive));
  }
  if (params.productId) {
    query.set("product_id", params.productId);
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseProductAliasListResponse>(
    `/api/inventory/warehouse-setup/product-aliases${suffix}`,
  );
}


export function createWarehouseProductAlias(
  input: WarehouseProductAliasInput,
): Promise<WarehouseProductAlias> {
  return request<WarehouseProductAlias>(
    "/api/inventory/warehouse-setup/product-aliases",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}


export function updateWarehouseProductAlias(
  aliasId: string,
  input: Partial<WarehouseProductAliasInput>,
): Promise<WarehouseProductAlias> {
  return request<WarehouseProductAlias>(
    `/api/inventory/warehouse-setup/product-aliases/${aliasId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}


export function getInventoryVendors(params: {
  search?: string;
  isActive?: boolean | "ALL";
} = {}): Promise<InventoryVendorListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.isActive !== undefined && params.isActive !== "ALL") {
    query.set("is_active", String(params.isActive));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryVendorListResponse>(
    `/api/inventory/warehouse-setup/vendors${suffix}`,
  );
}


export function createInventoryVendor(
  input: InventoryVendorInput,
): Promise<InventoryVendor> {
  return request<InventoryVendor>("/api/inventory/warehouse-setup/vendors", {
    method: "POST",
    body: JSON.stringify(input),
  });
}


export function updateInventoryVendor(
  vendorId: string,
  input: Partial<InventoryVendorInput>,
): Promise<InventoryVendor> {
  return request<InventoryVendor>(
    `/api/inventory/warehouse-setup/vendors/${vendorId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}


export function getInventoryVendorProductPrices(params: {
  search?: string;
  isActive?: boolean | "ALL";
  warehouseProductId?: string;
  vendorId?: string;
} = {}): Promise<InventoryVendorProductPriceListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.isActive !== undefined && params.isActive !== "ALL") {
    query.set("is_active", String(params.isActive));
  }
  if (params.warehouseProductId) {
    query.set("warehouse_product_id", params.warehouseProductId);
  }
  if (params.vendorId) {
    query.set("vendor_id", params.vendorId);
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryVendorProductPriceListResponse>(
    `/api/inventory/warehouse-setup/vendor-prices${suffix}`,
  );
}


export function getInventoryVendorPriceHistory(params: {
  search?: string;
  warehouseProductId?: string;
  vendorId?: string;
} = {}): Promise<InventoryVendorPriceHistoryListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.warehouseProductId) {
    query.set("warehouse_product_id", params.warehouseProductId);
  }
  if (params.vendorId) {
    query.set("vendor_id", params.vendorId);
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryVendorPriceHistoryListResponse>(
    `/api/inventory/warehouse-setup/price-history${suffix}`,
  );
}


export function createInventoryVendorProductPrice(
  input: InventoryVendorProductPriceInput,
): Promise<InventoryVendorProductPrice> {
  return request<InventoryVendorProductPrice>(
    "/api/inventory/warehouse-setup/vendor-prices",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}


export function updateInventoryVendorProductPrice(
  priceId: string,
  input: Partial<InventoryVendorProductPriceInput>,
): Promise<InventoryVendorProductPrice> {
  return request<InventoryVendorProductPrice>(
    `/api/inventory/warehouse-setup/vendor-prices/${priceId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}


export function getWarehouseProcurementProducts(params: {
  search?: string;
  vendorId?: string;
} = {}): Promise<WarehouseProcurementProductsResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.vendorId) {
    query.set("vendor_id", params.vendorId);
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseProcurementProductsResponse>(
    `/api/inventory/warehouse-procurement/products${suffix}`,
  );
}


export function getWarehouseProcurementCart(): Promise<WarehouseProcurementCart> {
  return request<WarehouseProcurementCart>("/api/inventory/warehouse-procurement/cart");
}


export function getWarehouseReorderSuggestions(): Promise<WarehouseReorderSuggestionsResponse> {
  return request<WarehouseReorderSuggestionsResponse>(
    "/api/inventory/warehouse-procurement/reorder-suggestions",
  );
}


export function regenerateWarehouseProcurementCart(): Promise<RegenerateWarehouseProcurementCartResponse> {
  return request<RegenerateWarehouseProcurementCartResponse>(
    "/api/inventory/warehouse-procurement/cart/regenerate",
    { method: "POST" },
  );
}


export function addWarehouseProcurementCartItem(
  input: AddWarehouseProcurementCartItemInput,
): Promise<WarehouseProcurementCart> {
  return request<WarehouseProcurementCart>("/api/inventory/warehouse-procurement/cart/items", {
    method: "POST",
    body: JSON.stringify(input),
  });
}


export function updateWarehouseProcurementCartItem(
  cartItemId: string,
  input: UpdateWarehouseProcurementCartItemInput,
): Promise<WarehouseProcurementCart> {
  return request<WarehouseProcurementCart>(
    `/api/inventory/warehouse-procurement/cart/items/${cartItemId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}


export function removeWarehouseProcurementCartItem(
  cartItemId: string,
): Promise<WarehouseProcurementCart> {
  return request<WarehouseProcurementCart>(
    `/api/inventory/warehouse-procurement/cart/items/${cartItemId}`,
    {
      method: "DELETE",
    },
  );
}


export function clearWarehouseProcurementCart(): Promise<WarehouseProcurementCart> {
  return request<WarehouseProcurementCart>("/api/inventory/warehouse-procurement/cart/clear", {
    method: "POST",
  });
}


export function createWarehouseVendorPOFromCart(
  vendorId: string,
  input: CreateWarehouseVendorPOFromCartInput,
): Promise<CreateWarehouseVendorPOFromCartResponse> {
  return request<CreateWarehouseVendorPOFromCartResponse>(
    `/api/inventory/warehouse-procurement/cart/vendors/${vendorId}/create-po`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}


export function getWarehouseVendorPurchaseOrders(
  params: WarehouseVendorPOListParams = {},
): Promise<WarehouseVendorPOListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.vendorId) query.set("vendor_id", params.vendorId);
  if (params.status) query.set("status", params.status);
  if (params.bucket) query.set("bucket", params.bucket);
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseVendorPOListResponse>(
    `/api/inventory/warehouse-procurement/purchase-orders${suffix}`,
  );
}


export function getWarehouseVendorPurchaseOrder(
  poId: string,
): Promise<WarehouseVendorPO> {
  return request<WarehouseVendorPO>(
    `/api/inventory/warehouse-procurement/purchase-orders/${poId}`,
  );
}


export async function downloadWarehouseVendorPurchaseOrderPdf(
  poId: string,
  poNumber: string,
): Promise<void> {
  const url = `${API_BASE_URL}/api/inventory/warehouse-procurement/purchase-orders/${poId}/pdf`;
  const token = getToken();
  if (!token) throw new Error("No auth token");

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new Error("Failed to download PDF");
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = `${poNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(blobUrl);
}


export function receiveWarehouseVendorPurchaseOrder(
  poId: string,
  payload: ReceiveVendorPORequest,
): Promise<ReceiveVendorPOResponse> {
  return request<ReceiveVendorPOResponse>(
    `/api/inventory/warehouse-procurement/purchase-orders/${poId}/receive`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function getWarehouseVendorReceivingSession(
  sessionId: string,
): Promise<WarehouseVendorReceivingSessionRead> {
  return request<WarehouseVendorReceivingSessionRead>(
    `/api/inventory/warehouse-procurement/receiving-sessions/${sessionId}`,
  );
}


export function markWarehouseVendorReceivingSessionLabelsPrinted(
  sessionId: string,
): Promise<MarkVendorSessionLabelsPrintedResponse> {
  return request<MarkVendorSessionLabelsPrintedResponse>(
    `/api/inventory/warehouse-procurement/receiving-sessions/${sessionId}/mark-labels-printed`,
    {
      method: "POST",
    },
  );
}


export function getWarehouseVendorReceivingSessionLabelData(
  sessionId: string,
): Promise<ReceivingSessionLabelDataResponse> {
  return request<ReceivingSessionLabelDataResponse>(
    `/api/inventory/warehouse-procurement/receiving-sessions/${sessionId}/label-data`,
  );
}


export async function uploadWarehouseVendorInvoice(
  poId: string,
  invoiceFile: File,
): Promise<WarehouseVendorInvoice> {
  const token = getToken();
  if (!token) throw new InventoryRequestError("Session expired or not authenticated.", { status: 401 });
  const formData = new FormData();
  formData.append("file", invoiceFile);
  const response = await fetch(
    `${API_BASE_URL}/api/inventory/warehouse-procurement/purchase-orders/${poId}/invoice/upload`,
    {
      body: formData,
      headers: { Authorization: `Bearer ${token}` },
      method: "POST",
    },
  );
  if (!response.ok) {
    let detail = "Unable to upload invoice.";
    try {
      const payload = await response.json();
      detail = payload.detail ?? detail;
    } catch {
      // ignore parse errors
    }
    throw new InventoryRequestError(detail, { status: response.status });
  }
  return response.json() as Promise<WarehouseVendorInvoice>;
}


export function getWarehouseVendorInvoices(poId: string): Promise<WarehouseVendorInvoiceListResponse> {
  return request<WarehouseVendorInvoiceListResponse>(
    `/api/inventory/warehouse-procurement/purchase-orders/${poId}/invoices`,
  );
}


export function getWarehouseVendorInvoice(invoiceId: string): Promise<WarehouseVendorInvoice> {
  return request<WarehouseVendorInvoice>(
    `/api/inventory/warehouse-procurement/invoices/${invoiceId}`,
  );
}


export function resolveWarehouseVendorInvoice(
  invoiceId: string,
  lines: WarehouseVendorInvoiceLineResolution[],
): Promise<WarehouseVendorInvoice> {
  return request<WarehouseVendorInvoice>(
    `/api/inventory/warehouse-procurement/invoices/${invoiceId}/resolve`,
    {
      body: JSON.stringify({ lines }),
      method: "POST",
    },
  );
}


export function validateWarehouseVendorInvoice(
  invoiceId: string,
  markReview = false,
): Promise<WarehouseVendorInvoice> {
  return request<WarehouseVendorInvoice>(
    `/api/inventory/warehouse-procurement/invoices/${invoiceId}/validate`,
    {
      body: JSON.stringify({ mark_review: markReview }),
      method: "POST",
    },
  );
}


export function getInventoryItemBarcode(
  itemId: string,
): Promise<BarcodePrintData> {
  return request<BarcodePrintData>(`/api/inventory/items/${itemId}/barcode`);
}


export function getInventoryItemBranchLimits(
  itemId: string,
): Promise<BranchStockLimitsResponse> {
  return request<BranchStockLimitsResponse>(
    `/api/inventory/items/${itemId}/branch-limits`,
  );
}


export function saveInventoryItemBranchLimits(
  itemId: string,
  limits: BranchStockLimitInput[],
): Promise<BranchStockLimitsResponse> {
  return request<BranchStockLimitsResponse>(
    `/api/inventory/items/${itemId}/branch-limits`,
    {
      method: "POST",
      body: JSON.stringify({ limits }),
    },
  );
}


export function updateInventoryItemBranchLimit(
  itemId: string,
  branchId: string,
  payload: BranchStockLimitUpdate,
): Promise<BranchStockLimitsResponse> {
  return request<BranchStockLimitRead>(
    `/api/inventory/items/${itemId}/branch-limits/${branchId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  ).then(() => getInventoryItemBranchLimits(itemId));
}


export function startStockScanSession(
  branchId: string,
  scanType: StockScanType,
  options: { expectedItemId?: string | null; onboardingId?: string | null } = {},
): Promise<StartScanSessionResponse> {
  return request<StartScanSessionResponse>("/api/inventory/scan/session/start", {
    method: "POST",
    body: JSON.stringify({
      branch_id: branchId,
      scan_type: scanType,
      expected_item_id: options.expectedItemId ?? null,
      onboarding_id: options.onboardingId ?? null,
    }),
  });
}


export function getStockScanSession(sessionId: string): Promise<StockScanSession> {
  return request<StockScanSession>(`/api/inventory/scan/session/${sessionId}`);
}


export function recordStockScan(
  sessionId: string,
  barcode: string,
): Promise<RecordStockScanResponse> {
  return request<RecordStockScanResponse>(
    `/api/inventory/scan/session/${sessionId}/scan`,
    {
      method: "POST",
      body: JSON.stringify({ barcode }),
    },
  );
}


export function completeStockScanSession(
  sessionId: string,
): Promise<CompleteStockScanResponse> {
  return request<CompleteStockScanResponse>(
    `/api/inventory/scan/session/${sessionId}/complete`,
    { method: "POST" },
  );
}


export function cancelStockScanSession(
  sessionId: string,
): Promise<StartScanSessionResponse> {
  return request<StartScanSessionResponse>(
    `/api/inventory/scan/session/${sessionId}/cancel`,
    { method: "POST" },
  );
}


export function getPendingScanVariances(
  branchId: string,
): Promise<InventoryScanVariance[]> {
  return request<InventoryScanVariance[]>(
    `/api/inventory/branches/${branchId}/scan-variances/pending`,
  );
}


export function confirmScanVarianceConsumed(
  branchId: string,
  payload: ConfirmScanVarianceConsumptionRequest,
): Promise<ConfirmScanVarianceConsumptionResponse> {
  return request<ConfirmScanVarianceConsumptionResponse>(
    `/api/inventory/branches/${branchId}/scan-variances/confirm-consumed`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function getConsumedUnits(
  branchId: string,
  filters: { itemId?: string; scanType?: StockScanType | "ALL" } = {},
): Promise<ConsumedUnitsResponse> {
  const params = new URLSearchParams();
  if (filters.itemId) params.set("item_id", filters.itemId);
  if (filters.scanType && filters.scanType !== "ALL") params.set("scan_type", filters.scanType);
  const query = params.toString();
  return request<ConsumedUnitsResponse>(
    `/api/inventory/branches/${branchId}/consumed-units${query ? `?${query}` : ""}`,
  );
}


export function getAdminConsumedUnits(
  params: AdminConsumedUnitsParams = {},
): Promise<ConsumedUnitsResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.branchId) query.set("branch_id", params.branchId);
  if (params.itemId) query.set("item_id", params.itemId);
  if (params.includeReversed) query.set("include_reversed", "true");
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query}` : "";
  return request<ConsumedUnitsResponse>(`/api/inventory/consumed-units${suffix}`);
}


export function reverseConsumedUnits(
  payload: ReverseConsumedUnitsRequest,
): Promise<ReverseConsumedUnitsResponse> {
  return request<ReverseConsumedUnitsResponse>("/api/inventory/consumed-units/reverse", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getBranchStockLevels(
  branchId: string,
): Promise<BranchStockLevelsResponse> {
  return request<BranchStockLevelsResponse>(
    `/api/inventory/stock-levels/${branchId}`,
  );
}


export function getBranchItemUnitTrace(
  branchId: string,
  itemId: string,
): Promise<BranchItemUnitTraceResponse> {
  return request<BranchItemUnitTraceResponse>(
    `/api/inventory/branches/${branchId}/items/${itemId}/units`,
  );
}


export function initializeBranchInventoryEmpty(
  branchId: string,
): Promise<BranchInventoryInitializeEmptyResponse> {
  return request<BranchInventoryInitializeEmptyResponse>(
    `/api/inventory/branches/${branchId}/initialize-empty`,
    { method: "POST" },
  );
}


export function getPendingItemOnboarding(
  branchId: string,
): Promise<BranchInventoryItemOnboardingListResponse> {
  return request<BranchInventoryItemOnboardingListResponse>(
    `/api/inventory/branches/${branchId}/item-onboarding/pending`,
  );
}


export function addOnboardingItemToCart(
  onboardingId: string,
): Promise<AddOnboardingItemToCartResponse> {
  return request<AddOnboardingItemToCartResponse>(
    `/api/inventory/item-onboarding/${onboardingId}/add-to-cart`,
    { method: "POST" },
  );
}


export function markOnboardingStockLoaded(
  onboardingId: string,
): Promise<BranchInventoryItemOnboarding> {
  return request<BranchInventoryItemOnboarding>(
    `/api/inventory/item-onboarding/${onboardingId}/mark-stock-loaded`,
    { method: "POST" },
  );
}


export function getTodayScanStatus(
  branchId: string,
): Promise<TodayScanStatusResponse> {
  return request<TodayScanStatusResponse>(`/api/inventory/scan/today/${branchId}`);
}


export function generateReplenishmentCart(
  branchId: string,
): Promise<GenerateCartResponse> {
  return request<GenerateCartResponse>(
    `/api/inventory/replenishment-cart/${branchId}/generate`,
    { method: "POST" },
  );
}


export function getReplenishmentCart(
  branchId: string,
): Promise<BranchReplenishmentCartResponse> {
  return request<BranchReplenishmentCartResponse | BranchReplenishmentCart>(
    `/api/inventory/replenishment-cart/${branchId}`,
  )
    .then(normalizeReplenishmentCartResponse)
    .catch((error: unknown) => {
      if (isInventoryRequestError(error) && error.status === 404) {
        return {
          cart: null,
          message: "No replenishment cart available",
        };
      }
      throw error;
    });
}


export function updateReplenishmentCartItem(
  cartItemId: string,
  payload: UpdateCartItemRequest,
): Promise<BranchReplenishmentCart> {
  return request<BranchReplenishmentCart>(
    `/api/inventory/replenishment-cart/items/${cartItemId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}


export function bulkUpdateReplenishmentCart(
  cartId: string,
  payload: BulkUpdateCartRequest,
): Promise<BranchReplenishmentCart> {
  return request<BranchReplenishmentCart>(
    `/api/inventory/replenishment-cart/${cartId}/bulk`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}


export function clearReplenishmentCart(
  cartId: string,
): Promise<BranchReplenishmentCart> {
  return request<BranchReplenishmentCart>(
    `/api/inventory/replenishment-cart/${cartId}/clear`,
    { method: "POST" },
  );
}


export function markReplenishmentCartReviewed(
  cartId: string,
): Promise<BranchReplenishmentCart> {
  return request<BranchReplenishmentCart>(
    `/api/inventory/replenishment-cart/${cartId}/reviewed`,
    { method: "POST" },
  );
}


export function submitReplenishmentCart(
  cartId: string,
  payload: SubmitReplenishmentCartRequest,
): Promise<SubmitReplenishmentCartResponse> {
  return request<SubmitReplenishmentCartResponse>(
    `/api/inventory/replenishment-cart/${cartId}/submit`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function getInventoryOrders(
  params: InventoryOrderListParams = {},
): Promise<InventoryOrderListResponse> {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  if (params.branchId) {
    query.set("branch_id", params.branchId);
  }
  if (params.page) {
    query.set("page", String(params.page));
  }
  if (params.limit) {
    query.set("limit", String(params.limit));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryOrderListResponse>(`/api/inventory/orders${suffix}`);
}


export function getBranchInventoryOrders(
  branchId: string,
  params: Omit<InventoryOrderListParams, "branchId"> = {},
): Promise<InventoryOrderListResponse> {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  if (params.page) {
    query.set("page", String(params.page));
  }
  if (params.limit) {
    query.set("limit", String(params.limit));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryOrderListResponse>(
    `/api/inventory/orders/branch/${branchId}${suffix}`,
  );
}


export function getInventoryOrder(orderId: string): Promise<InventoryOrder> {
  return request<InventoryOrder>(`/api/inventory/orders/${orderId}`);
}

export function cancelInventoryOrder(orderId: string, reason: string): Promise<InventoryOrder> {
  return request<InventoryOrder>(`/api/inventory/orders/${orderId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function dispatchInventoryOrder(
  orderId: string,
  payload: DispatchInventoryOrderRequest,
): Promise<DispatchInventoryOrderResponse> {
  return request<DispatchInventoryOrderResponse>(`/api/inventory/orders/${orderId}/dispatch`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getInventoryOrderDispatch(orderId: string): Promise<InventoryDispatch | null> {
  return request<InventoryDispatch | null>(`/api/inventory/orders/${orderId}/dispatch`);
}


export function startInventoryReceiving(
  orderId: string,
  masterBarcode: string,
): Promise<StartReceivingResponse> {
  const payload: StartReceivingRequest = { master_barcode: masterBarcode };
  return request<StartReceivingResponse>(`/api/inventory/orders/${orderId}/receiving/start`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getOrderReceivingSession(
  orderId: string,
): Promise<InventoryReceivingSession | null> {
  return request<InventoryReceivingSession | null>(`/api/inventory/orders/${orderId}/receiving`);
}


export function getReceivingSession(sessionId: string): Promise<InventoryReceivingSession> {
  return request<InventoryReceivingSession>(`/api/inventory/receiving/${sessionId}`);
}


export function recordReceivingScan(
  sessionId: string,
  barcode: string,
): Promise<RecordReceivingScanResponse> {
  return request<RecordReceivingScanResponse>(`/api/inventory/receiving/${sessionId}/scan`, {
    method: "POST",
    body: JSON.stringify({ barcode }),
  });
}


export function completeReceivingSession(
  sessionId: string,
  payload: { close_with_missing?: boolean; missing_reason?: string | null },
): Promise<CompleteReceivingResponse> {
  return request<CompleteReceivingResponse>(`/api/inventory/receiving/${sessionId}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getOrderReceivingDiscrepancy(
  orderId: string,
): Promise<InventoryReceivingDiscrepancyCase | null> {
  return request<InventoryReceivingDiscrepancyCase | null>(
    `/api/inventory/orders/${orderId}/discrepancy`,
  );
}


export function getReceivingDiscrepancyCases(
  params: { branchId?: string; status?: InventoryReceivingDiscrepancyStatus | "ALL"; search?: string } = {},
): Promise<InventoryReceivingDiscrepancyCaseListResponse> {
  const query = new URLSearchParams();
  if (params.branchId) query.set("branch_id", params.branchId);
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.search?.trim()) query.set("search", params.search.trim());
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryReceivingDiscrepancyCaseListResponse>(
    `/api/inventory/receiving-discrepancies${suffix}`,
  );
}


export function updateReceivingDiscrepancyStatus(
  caseId: string,
  payload: UpdateReceivingDiscrepancyStatusRequest,
): Promise<InventoryReceivingDiscrepancyCase> {
  return request<InventoryReceivingDiscrepancyCase>(
    `/api/inventory/receiving-discrepancies/${caseId}/status`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}


export function requestDiscrepancyBranchScan(
  caseId: string,
  payload: RequestDiscrepancyBranchScanRequest,
): Promise<InventoryReceivingDiscrepancyCase> {
  return request<InventoryReceivingDiscrepancyCase>(
    `/api/inventory/discrepancies/${caseId}/request-branch-scan`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function branchScanFoundDiscrepancyUnit(
  caseId: string,
  payload: BranchScanFoundDiscrepancyUnitRequest,
): Promise<BranchScanFoundDiscrepancyUnitResponse> {
  return request<BranchScanFoundDiscrepancyUnitResponse>(
    `/api/inventory/discrepancies/${caseId}/branch-scan-found-unit`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function startInventoryPacking(orderId: string): Promise<StartPackingResponse> {
  return request<StartPackingResponse>(`/api/inventory/orders/${orderId}/packing/start`, {
    method: "POST",
  });
}


export function getOrderPackingSession(
  orderId: string,
): Promise<InventoryPackingSession | null> {
  return request<InventoryPackingSession | null>(`/api/inventory/orders/${orderId}/packing`);
}


export function getPackingSession(sessionId: string): Promise<InventoryPackingSession> {
  return request<InventoryPackingSession>(`/api/inventory/packing/${sessionId}`);
}


export function recordPackingScan(
  sessionId: string,
  barcode: string,
): Promise<RecordPackingScanResponse> {
  return request<RecordPackingScanResponse>(`/api/inventory/packing/${sessionId}/scan`, {
    method: "POST",
    body: JSON.stringify({ barcode }),
  });
}


export function completePackingSession(
  sessionId: string,
  payload: { shortage_reason?: string | null } = {},
): Promise<CompletePackingResponse> {
  return request<CompletePackingResponse>(`/api/inventory/packing/${sessionId}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getPackingMasterBarcode(sessionId: string): Promise<MasterBarcodeData> {
  return request<MasterBarcodeData>(`/api/inventory/packing/${sessionId}/master-barcode`);
}


function normalizeReplenishmentCartResponse(
  response: BranchReplenishmentCartResponse | BranchReplenishmentCart,
): BranchReplenishmentCartResponse {
  return "id" in response
    ? {
        cart: response,
        message: "Replenishment cart ready for review.",
      }
    : response;
}


export function generateInventoryUnits(
  payload: GenerateInventoryUnitsRequest,
): Promise<GenerateInventoryUnitsResponse> {
  return request<GenerateInventoryUnitsResponse>("/api/inventory/units/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getInventoryBatch(batchId: string): Promise<InventoryBatch> {
  return request<InventoryBatch>(`/api/inventory/units/batch/${batchId}`);
}


export function markInventoryBatchLabelsPrinted(
  batchId: string,
): Promise<InventoryBatch> {
  return request<InventoryBatch>(
    `/api/inventory/units/batch/${batchId}/mark-labels-printed`,
    { method: "POST" },
  );
}


export function getInventoryLabelData(
  batchId: string,
): Promise<LabelDataResponse> {
  return request<LabelDataResponse>(`/api/inventory/units/label-data/${batchId}`);
}


export function getItemBatches(itemId: string): Promise<InventoryBatch[]> {
  return request<InventoryBatch[]>(`/api/inventory/batches/item/${itemId}`);
}


export function getItemUnits(
  itemId: string,
  params: {
    status?: InventoryUnitStatus;
    branchId?: string;
    batchId?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<InventoryUnitsListResponse> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.branchId) query.set("branch_id", params.branchId);
  if (params.batchId) query.set("batch_id", params.batchId);
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query}` : "";
  return request<InventoryUnitsListResponse>(
    `/api/inventory/units/item/${itemId}${suffix}`,
  );
}


export function getAvailableItemUnits(
  itemId: string,
): Promise<InventoryUnitRecord[]> {
  return request<InventoryUnitRecord[]>(
    `/api/inventory/units/item/${itemId}/available`,
  );
}


export function getWarehouseMovedOutUnits(
  params: WarehouseMovedOutUnitsParams = {},
): Promise<WarehouseMovedOutUnitsResponse> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.itemId) query.set("item_id", params.itemId);
  if (params.status) query.set("status", params.status);
  if (params.branchId) query.set("branch_id", params.branchId);
  if (params.dateFrom) query.set("date_from", params.dateFrom);
  if (params.dateTo) query.set("date_to", params.dateTo);
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  const suffix = query.toString() ? `?${query}` : "";
  return request<WarehouseMovedOutUnitsResponse>(
    `/api/inventory/warehouse/units/moved-out${suffix}`,
  );
}


// ─── Branch Direct Procurement ────────────────────────────────────────────


export async function getBranchProcurementProducts(
  branchId: string,
  search?: string,
): Promise<BranchProcurementProductsResponse> {
  const query = new URLSearchParams();
  if (search) query.set("search", search);
  const suffix = query.toString() ? `?${query}` : "";
  return request<BranchProcurementProductsResponse>(
    `/api/inventory/branch-procurement/${branchId}/products${suffix}`,
  );
}


export async function addItemToBranchProcurementCart(
  branchId: string,
  itemId: string,
  quantity: number,
  vendorPriceId?: string,
): Promise<BranchReplenishmentCartResponse> {
  return request<BranchReplenishmentCartResponse>(
    `/api/inventory/branch-procurement/${branchId}/cart/add-item`,
    {
      method: "POST",
      body: JSON.stringify({ item_id: itemId, quantity, vendor_price_id: vendorPriceId }),
    },
  );
}
