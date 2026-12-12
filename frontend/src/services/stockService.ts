import { getToken } from "./authService";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const BASE = `${API_BASE_URL}/api/stock`;

export type StockLocationType = "WAREHOUSE" | "BRANCH";
export type UsageKind = "USED" | "WASTE";
export type StockMovementType =
  | "OPENING"
  | "VENDOR_RECEIPT"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "USED"
  | "WASTE"
  | "RECON_ADJUST"
  | "UNDO";

export interface StockLocation {
  locationType: StockLocationType;
  branchId?: string | null;
}

export interface StockMovement {
  id: string;
  location_type: StockLocationType;
  branch_id: string | null;
  item_id: string;
  item_name: string;
  unit: string;
  quantity: string;
  movement_type: StockMovementType;
  source: "APP" | "ALEXA" | "CLAUDE" | "SYSTEM";
  actor_name: string | null;
  device_name: string | null;
  spoken_text: string | null;
  note: string | null;
  expiry_date: string | null;
  created_at: string;
  reverses_movement_id: string | null;
  undone_by_movement_id: string | null;
  can_undo: boolean;
}

export interface StockBalance {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: string;
  quantity: string;
  last_counted_at: string | null;
  last_movement_at: string | null;
}

export interface StockBalanceList {
  location_type: StockLocationType;
  branch_id: string | null;
  stock_mode: "BARCODE" | "QUANTITY";
  items: StockBalance[];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") message = body.detail;
      else if (body.detail?.message) message = body.detail.message;
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) message = body.detail[0].msg;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

function locationParams(location: StockLocation): URLSearchParams {
  const params = new URLSearchParams({ location_type: location.locationType });
  if (location.branchId) params.set("branch_id", location.branchId);
  return params;
}

export async function listStockMovements(
  location: StockLocation,
  options: {
    itemId?: string;
    movementTypes?: StockMovementType[];
    source?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<{ items: StockMovement[]; total: number }> {
  const params = locationParams(location);
  if (options.itemId) params.set("item_id", options.itemId);
  for (const type of options.movementTypes ?? []) params.append("movement_type", type);
  if (options.source) params.set("source", options.source);
  params.set("limit", String(options.limit ?? 50));
  params.set("offset", String(options.offset ?? 0));
  return request(`/movements?${params.toString()}`);
}

export async function listStockBalances(
  location: StockLocation,
  search?: string,
): Promise<StockBalanceList> {
  const params = locationParams(location);
  if (search) params.set("search", search);
  return request(`/balances?${params.toString()}`);
}

export async function recordStockUsage(
  location: StockLocation,
  body: {
    itemId: string;
    kind: UsageKind;
    quantity?: number;
    packs?: number;
    note?: string;
  },
): Promise<StockMovement> {
  return request("/usage", {
    method: "POST",
    body: JSON.stringify({
      location_type: location.locationType,
      branch_id: location.branchId ?? null,
      item_id: body.itemId,
      kind: body.kind,
      quantity: body.quantity ?? null,
      packs: body.packs ?? null,
      note: body.note || null,
    }),
  });
}

export async function undoStockMovement(movementId: string): Promise<StockMovement> {
  return request(`/movements/${movementId}/undo`, { method: "POST", body: "{}" });
}

// --- vendor deliveries (quantity mode) ---------------------------------------------

export interface PendingDeliveryLine {
  purchase_order_item_id: string;
  item_id: string;
  item_name: string;
  unit: string;
  pack_size: string;
  expected_packs: string;
  expected_amount: string;
}

export interface PendingDelivery {
  invoice_id: string;
  purchase_order_id: string;
  po_number: string;
  vendor_name: string;
  invoice_number: string | null;
  invoice_date: string | null;
  location_type: StockLocationType;
  branch_id: string | null;
  branch_name: string | null;
  validated_at: string | null;
  lines: PendingDeliveryLine[];
  unlinked_products: string[];
}

export interface ConfirmedDelivery {
  receiving_session_id: string;
  po_number: string;
  vendor_name: string;
  purchase_order_status: string;
  lines: Array<{
    item_id: string;
    item_name: string;
    unit: string;
    expected_amount: string;
    received_amount: string;
    short_amount: string;
    expiry_date: string | null;
  }>;
}

export async function listPendingDeliveries(
  location: StockLocation,
): Promise<{ stock_mode: string; items: PendingDelivery[] }> {
  return request(`/deliveries/pending?${locationParams(location).toString()}`);
}

export async function confirmDelivery(
  invoiceId: string,
  lines: Array<{
    purchaseOrderItemId: string;
    receivedQuantity?: number;
    expiryDate?: string;
    note?: string;
  }>,
): Promise<ConfirmedDelivery> {
  return request(`/deliveries/${invoiceId}/confirm`, {
    method: "POST",
    body: JSON.stringify({
      lines: lines.map((line) => ({
        purchase_order_item_id: line.purchaseOrderItemId,
        received_quantity: line.receivedQuantity ?? null,
        expiry_date: line.expiryDate || null,
        note: line.note || null,
      })),
    }),
  });
}

// --- warehouse -> branch orders (quantity mode) ------------------------------------

export interface TransferOrderLine {
  order_item_id: string;
  item_id: string;
  item_name: string;
  unit: string;
  pack_size: string;
  requested_quantity: string;
  packed_quantity: string;
  received_quantity: string | null;
  warehouse_stock: string | null;
}

export interface TransferOrder {
  order_id: string;
  order_number: string;
  branch_id: string;
  branch_name: string | null;
  status: string;
  submitted_at: string | null;
  packed_at: string | null;
  dispatched_at: string | null;
  packing_shortage_reason: string | null;
  delivery_person_name: string | null;
  lines: TransferOrderLine[];
}

export interface ShortageLine {
  item_id: string;
  item_name: string;
  unit: string;
  expected: string;
  received: string;
  missing: string;
}

export interface TransferShortage {
  case_id: string;
  case_number: string;
  order_id: string;
  order_number: string;
  branch_id: string;
  branch_name: string | null;
  status: string;
  reason: string;
  created_at: string;
  lines: ShortageLine[];
}

export type ShortageResolution = "FOUND_AT_BRANCH" | "BACK_AT_WAREHOUSE" | "TRANSIT_LOSS";

export async function listWarehouseOrders(): Promise<{ stock_mode: string; items: TransferOrder[] }> {
  return request("/orders/warehouse");
}

export async function packOrder(
  orderId: string,
  lines: Array<{ orderItemId: string; packedQuantity: number }>,
  shortageReason?: string,
): Promise<TransferOrder> {
  return request(`/orders/${orderId}/pack`, {
    method: "POST",
    body: JSON.stringify({
      lines: lines.map((line) => ({ order_item_id: line.orderItemId, packed_quantity: line.packedQuantity })),
      shortage_reason: shortageReason || null,
    }),
  });
}

export async function dispatchOrder(
  orderId: string,
  body: { deliveryPersonName?: string; dispatchNote?: string },
): Promise<TransferOrder> {
  return request(`/orders/${orderId}/dispatch`, {
    method: "POST",
    body: JSON.stringify({
      delivery_person_name: body.deliveryPersonName || null,
      dispatch_note: body.dispatchNote || null,
    }),
  });
}

export async function listIncomingOrders(
  location: StockLocation,
): Promise<{ stock_mode: string; items: TransferOrder[] }> {
  return request(`/orders/incoming?${locationParams(location).toString()}`);
}

export async function receiveOrder(
  orderId: string,
  lines: Array<{ orderItemId: string; receivedQuantity: number }>,
  notes?: string,
): Promise<{ order: TransferOrder; shortage: TransferShortage | null }> {
  return request(`/orders/${orderId}/receive`, {
    method: "POST",
    body: JSON.stringify({
      lines: lines.map((line) => ({ order_item_id: line.orderItemId, received_quantity: line.receivedQuantity })),
      notes: notes || null,
    }),
  });
}

export async function listOpenShortages(): Promise<{ items: TransferShortage[] }> {
  return request("/shortages");
}

export async function resolveShortage(
  caseId: string,
  resolution: ShortageResolution,
  note?: string,
): Promise<TransferShortage> {
  return request(`/shortages/${caseId}/resolve`, {
    method: "POST",
    body: JSON.stringify({ resolution, note: note || null }),
  });
}

// --- closing a vendor PO whose rest is not coming ---------------------------------------

export interface ClosedPurchaseOrder {
  purchase_order_id: string;
  po_number: string;
  status: string;
  closed_at: string;
  closed_by_name: string | null;
  reason: string;
}

/** Close a sent or partly received vendor PO (branch manager or admin). A reason is required. */
export async function closePurchaseOrder(poId: string, reason: string): Promise<ClosedPurchaseOrder> {
  return request(`/purchase-orders/${poId}/close`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

// --- recon (counting stock when staff are free) -----------------------------------------

export interface ReconItem {
  item_id: string;
  item_name: string;
  pack_description: string;
  pack_size: string;
  unit: string;
  expected_quantity: string;
  last_counted_at: string | null;
  count_due: boolean;
  used_since_count: string;
  reasons: string[];
}

export interface ReconItemList {
  location_type: StockLocationType;
  branch_id: string | null;
  alert_percent: number;
  count_due_total: number;
  items: ReconItem[];
}

export interface StockCount {
  id: string;
  location_type: StockLocationType;
  branch_id: string | null;
  item_id: string;
  item_name: string;
  unit: string;
  expected_quantity: string;
  counted_quantity: string;
  difference: string;
  difference_percent: string | null;
  alerted: boolean;
  source: "APP" | "ALEXA" | "CLAUDE";
  counted_by_name: string | null;
  device_name: string | null;
  note: string | null;
  created_at: string;
}

export async function listReconItems(location: StockLocation, count = 5): Promise<ReconItemList> {
  const params = locationParams(location);
  params.set("count", String(count));
  return request(`/recon/items?${params.toString()}`);
}

export async function submitStockCount(
  location: StockLocation,
  itemId: string,
  countedQuantity: number,
  note?: string,
): Promise<StockCount> {
  return request(`/recon/counts`, {
    method: "POST",
    body: JSON.stringify({
      location_type: location.locationType,
      branch_id: location.branchId,
      item_id: itemId,
      counted_quantity: countedQuantity,
      note: note || undefined,
    }),
  });
}

export async function listStockCounts(
  location: StockLocation,
  options: { onlyDifferences?: boolean; limit?: number } = {},
): Promise<{ alert_percent: number; items: StockCount[] }> {
  const params = locationParams(location);
  if (options.onlyDifferences) params.set("only_differences", "true");
  params.set("limit", String(options.limit ?? 10));
  return request(`/recon/counts?${params.toString()}`);
}

// --- opening stock: a new branch registers what it already has (first-time setup) ---------------

export interface OpeningStockItem {
  item_id: string;
  item_name: string;
  category: string | null;
  pack_description: string;
  pack_size: string;
  unit: string;
  registered: boolean;
  quantity: string;
}

export interface OpeningStockList {
  location_type: StockLocationType;
  branch_id: string | null;
  total: number;
  registered: number;
  items: OpeningStockItem[];
}

export async function listOpeningStock(location: StockLocation): Promise<OpeningStockList> {
  return request(`/opening?${locationParams(location).toString()}`);
}

export async function registerOpeningStock(
  location: StockLocation,
  lines: { item_id: string; quantity: string }[],
): Promise<{ registered: number }> {
  return request("/opening", {
    method: "POST",
    body: JSON.stringify({
      location_type: location.locationType,
      branch_id: location.branchId ?? null,
      lines,
    }),
  });
}
