import { getToken } from "./authService";
import type {
  MarkVendorSessionLabelsPrintedResponse,
  ReceiveVendorPORequest,
  ReceiveVendorPOResponse,
  ReceivingSessionLabelDataResponse,
  WarehouseVendorInvoice,
  WarehouseVendorInvoiceLineResolution,
  WarehouseVendorPO,
  WarehouseVendorReceivingSessionRead,
} from "../types/inventory";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

// ─── Types ───────────────────────────────────────────────────────────────────

export type DirectPOStatus =
  | "DRAFT"
  | "SENT"
  | "INVOICED"
  | "PARTIALLY_RECEIVED"
  | "RECEIVED"
  | "CANCELLED"
  | "CLOSED";

export type InvoiceStatus =
  | "PENDING"
  | "UPLOADED"
  | "OCR_PROCESSED"
  | "MATCHED"
  | "PARTIALLY_MATCHED"
  | "MISMATCH_FOUND"
  | "MANUAL_REVIEW"
  | "VALIDATED"
  | "REJECTED";

export interface DirectPOSummary {
  id: string;
  po_number: string;
  vendor_name: string;
  status: DirectPOStatus;
  total_value: number | null;
  currency: string;
  created_at: string;
  updated_at?: string;
  closed_at?: string | null;
  vendor_emailed_at?: string | null;
  vendor_emailed_to?: string | null;
  receiving_events?: Array<{
    received_at: string;
  }>;
  items_count: number;
}

type DirectPOListApiResponse = {
  items: Array<Omit<DirectPOSummary, "items_count"> & { item_count: number }>;
  total: number;
  page: number;
  limit: number;
};

export interface DirectPOLineItem {
  id: string;
  product_name: string;
  display_name?: string | null;
  pack_type: string;
  quantity_per_pack: number;
  quantity_unit: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  currency: string;
  line_total: number | null;
  received_quantity: number;
  note?: string | null;
}

export interface DirectPODetail {
  id: string;
  po_number: string;
  vendor_name: string;
  vendor_id: string;
  status: DirectPOStatus;
  total_value: number | null;
  total_quantity: number;
  item_count: number;
  currency: string;
  created_by_name: string;
  created_at: string;
  notes?: string | null;
  items: DirectPOLineItem[];
}

export interface DirectInvoiceSummary {
  id: string;
  invoice_number?: string | null;
  file_name?: string;
  status: InvoiceStatus;
  uploaded_at: string;
  notes?: string | null;
  subtotal?: number | string | null;
  tax_total?: number | string | null;
  grand_total?: number | string | null;
  tax_breakdown?: Array<{
    rate: number | string;
    taxable_amount?: number | string | null;
    tax_amount: number | string;
    gross_amount?: number | string | null;
  }>;
  currency?: string | null;
}

type DirectPODetailApiResponse = Omit<DirectPODetail, "items"> & {
  items: Array<
    Omit<DirectPOLineItem, "unit" | "note"> & {
      notes?: string | null;
    }
  > | null;
};

type DirectInvoiceApiResponse = Omit<DirectInvoiceSummary, "uploaded_at"> & {
  created_at: string;
};

type DirectInvoiceListApiResponse = {
  items: DirectInvoiceApiResponse[];
  total: number;
};

export interface DirectInvoiceLineMatched {
  id: string;
  detected_name: string;
  product_name: string;
  quantity_received: number;
  unit_price: number | null;
  currency: string;
  is_matched: true;
}

export interface DirectInvoiceLineUnmatched {
  id: string;
  detected_name: string;
  quantity_received: number;
  unit_price: number | null;
  currency: string;
  is_matched: false;
}

export type DirectInvoiceLine =
  | DirectInvoiceLineMatched
  | DirectInvoiceLineUnmatched;

export interface DirectInvoiceDetail {
  id: string;
  invoice_number?: string | null;
  status: InvoiceStatus;
  uploaded_at: string;
  notes?: string | null;
  matched_lines: DirectInvoiceLineMatched[];
  unmatched_lines: DirectInvoiceLineUnmatched[];
}

export interface LineResolution {
  invoice_line_id: string;
  action: "LINK_ALIAS" | "SKIP";
  warehouse_product_id?: string;
  alias_name?: string;
}

export interface ResolveInvoiceRequest {
  line_resolutions: LineResolution[];
}

export interface ValidateInvoiceRequest {
  decision: "APPROVED" | "REJECTED";
  notes?: string;
}

export interface ReceivePORequest {
  session_notes?: string;
}

export interface ReceivePOResponse {
  session_id: string;
  batch_id?: string;
  message?: string;
}

export interface ReceivingSessionDetail {
  id: string;
  po_number: string;
  vendor_name: string;
  received_at: string;
  received_by_name?: string | null;
  session_notes?: string | null;
  units_created: number;
  batch_id?: string | null;
  batch_code?: string | null;
}

export interface LabelData {
  session_id: string;
  labels: Array<{
    unit_id: string;
    barcode: string;
    product_name: string;
    batch_code?: string | null;
  }>;
}

export interface WarehouseProduct {
  id: string;
  name: string;
}

// ─── Error class ─────────────────────────────────────────────────────────────

export class DirectProcurementError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "DirectProcurementError";
    this.status = status;
  }
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const token = getToken();
  if (!token) {
    throw new DirectProcurementError("Session expired or not authenticated.", 401);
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
    throw new DirectProcurementError(
      `Network request failed for ${url}. Check that the backend is running.`,
    );
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? "";
    } catch {
      detail = response.statusText;
    }
    throw new DirectProcurementError(
      detail || `Request failed (${response.status})`,
      response.status,
    );
  }

  return response.json() as Promise<T>;
}

async function requestBlob(path: string): Promise<Blob> {
  const url = `${API_BASE_URL}${path}`;
  const token = getToken();
  if (!token) {
    throw new DirectProcurementError("Session expired or not authenticated.", 401);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new DirectProcurementError(`Network request failed for ${url}.`);
  }

  if (!response.ok) {
    throw new DirectProcurementError(
      `Request failed (${response.status})`,
      response.status,
    );
  }

  return response.blob();
}

function base(branchId: string) {
  return `/api/inventory/branch-procurement/${branchId}`;
}

// ─── PO endpoints ─────────────────────────────────────────────────────────────

export async function listDirectPOs(branchId: string): Promise<DirectPOSummary[]> {
  const response = await request<DirectPOListApiResponse>(
    `${base(branchId)}/purchase-orders`,
  );
  return response.items.map((purchaseOrder) => ({
    ...purchaseOrder,
    items_count: purchaseOrder.item_count,
  }));
}

export async function getDirectPO(branchId: string, poId: string): Promise<DirectPODetail> {
  const response = await request<DirectPODetailApiResponse>(
    `${base(branchId)}/purchase-orders/${poId}`,
  );
  return {
    ...response,
    items: (response.items ?? []).map((item) => ({
      ...item,
      unit: item.quantity_unit,
      note: item.notes,
    })),
  };
}

export function getBranchVendorPurchaseOrder(
  branchId: string,
  poId: string,
): Promise<WarehouseVendorPO> {
  return request<WarehouseVendorPO>(`${base(branchId)}/purchase-orders/${poId}`);
}

export async function downloadDirectPOPdf(branchId: string, poId: string): Promise<Blob> {
  return requestBlob(`${base(branchId)}/purchase-orders/${poId}/pdf`);
}

export async function uploadInvoice(
  branchId: string,
  poId: string,
  file: File,
  notes?: string,
): Promise<DirectInvoiceSummary> {
  const url = `${API_BASE_URL}${base(branchId)}/purchase-orders/${poId}/invoice/upload`;
  const token = getToken();
  if (!token) {
    throw new DirectProcurementError("Session expired or not authenticated.", 401);
  }

  const formData = new FormData();
  formData.append("file", file);
  if (notes) formData.append("notes", notes);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch {
    throw new DirectProcurementError(`Network request failed for ${url}.`);
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? "";
    } catch {
      detail = response.statusText;
    }
    throw new DirectProcurementError(
      detail || `Upload failed (${response.status})`,
      response.status,
    );
  }

  const invoice = (await response.json()) as DirectInvoiceApiResponse;
  return {
    ...invoice,
    uploaded_at: invoice.created_at,
  };
}

export async function uploadBranchVendorInvoice(
  branchId: string,
  poId: string,
  invoiceFile: File,
): Promise<WarehouseVendorInvoice> {
  const url = `${API_BASE_URL}${base(branchId)}/purchase-orders/${poId}/invoice/upload`;
  const token = getToken();
  if (!token) {
    throw new DirectProcurementError("Session expired or not authenticated.", 401);
  }
  const formData = new FormData();
  formData.append("file", invoiceFile);
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!response.ok) {
    let detail = "Unable to upload invoice.";
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? detail;
    } catch {
      // Keep the fallback message.
    }
    throw new DirectProcurementError(detail, response.status);
  }
  return response.json() as Promise<WarehouseVendorInvoice>;
}

export function resolveBranchVendorInvoice(
  branchId: string,
  invoiceId: string,
  lines: WarehouseVendorInvoiceLineResolution[],
): Promise<WarehouseVendorInvoice> {
  return request<WarehouseVendorInvoice>(`${base(branchId)}/invoices/${invoiceId}/resolve`, {
    method: "POST",
    body: JSON.stringify({ lines }),
  });
}

export function validateBranchVendorInvoice(
  branchId: string,
  invoiceId: string,
  markReview = false,
): Promise<WarehouseVendorInvoice> {
  return request<WarehouseVendorInvoice>(`${base(branchId)}/invoices/${invoiceId}/validate`, {
    method: "POST",
    body: JSON.stringify({ mark_review: markReview }),
  });
}

export function receiveBranchVendorPurchaseOrder(
  branchId: string,
  poId: string,
  payload: ReceiveVendorPORequest,
): Promise<ReceiveVendorPOResponse> {
  return request<ReceiveVendorPOResponse>(`${base(branchId)}/purchase-orders/${poId}/receive`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getBranchVendorReceivingSession(
  branchId: string,
  sessionId: string,
): Promise<WarehouseVendorReceivingSessionRead> {
  return request<WarehouseVendorReceivingSessionRead>(
    `${base(branchId)}/receiving-sessions/${sessionId}`,
  );
}

export function getBranchVendorReceivingLabelData(
  branchId: string,
  sessionId: string,
): Promise<ReceivingSessionLabelDataResponse> {
  return request<ReceivingSessionLabelDataResponse>(
    `${base(branchId)}/receiving-sessions/${sessionId}/label-data`,
  );
}

export function markBranchVendorLabelsPrinted(
  branchId: string,
  sessionId: string,
): Promise<MarkVendorSessionLabelsPrintedResponse> {
  return request<MarkVendorSessionLabelsPrintedResponse>(
    `${base(branchId)}/receiving-sessions/${sessionId}/labels-printed`,
    { method: "POST" },
  );
}

export async function listPOInvoices(
  branchId: string,
  poId: string,
): Promise<DirectInvoiceSummary[]> {
  const response = await request<DirectInvoiceListApiResponse>(
    `${base(branchId)}/purchase-orders/${poId}/invoices`,
  );
  return response.items.map((invoice: Record<string, unknown> & DirectInvoiceApiResponse) => ({
    ...invoice,
    uploaded_at: invoice.created_at,
    subtotal: invoice.subtotal as number | string | null | undefined,
    tax_total: invoice.tax_total as number | string | null | undefined,
    grand_total: invoice.grand_total as number | string | null | undefined,
    tax_breakdown: invoice.tax_breakdown,
    currency: invoice.currency as string | null | undefined,
  }));
}

// ─── Invoice endpoints ────────────────────────────────────────────────────────

export async function getInvoice(
  branchId: string,
  invoiceId: string,
): Promise<DirectInvoiceDetail> {
  return request<DirectInvoiceDetail>(`${base(branchId)}/invoices/${invoiceId}`);
}

export async function resolveInvoiceLines(
  branchId: string,
  invoiceId: string,
  body: ResolveInvoiceRequest,
): Promise<DirectInvoiceDetail> {
  return request<DirectInvoiceDetail>(`${base(branchId)}/invoices/${invoiceId}/resolve`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function validateInvoice(
  branchId: string,
  invoiceId: string,
  body: ValidateInvoiceRequest,
): Promise<DirectInvoiceDetail> {
  return request<DirectInvoiceDetail>(`${base(branchId)}/invoices/${invoiceId}/validate`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// ─── Receiving endpoints ──────────────────────────────────────────────────────

export async function receivePO(
  branchId: string,
  poId: string,
  body: ReceivePORequest,
): Promise<ReceivePOResponse> {
  return request<ReceivePOResponse>(`${base(branchId)}/purchase-orders/${poId}/receive`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getReceivingSession(
  branchId: string,
  sessionId: string,
): Promise<ReceivingSessionDetail> {
  return request<ReceivingSessionDetail>(
    `${base(branchId)}/receiving-sessions/${sessionId}`,
  );
}

export async function getReceivingSessionLabelData(
  branchId: string,
  sessionId: string,
): Promise<LabelData> {
  return request<LabelData>(
    `${base(branchId)}/receiving-sessions/${sessionId}/label-data`,
  );
}

export async function markSessionLabelsPrinted(
  branchId: string,
  sessionId: string,
): Promise<{ message: string }> {
  return request<{ message: string }>(
    `${base(branchId)}/receiving-sessions/${sessionId}/labels-printed`,
    { method: "POST" },
  );
}

/** Email (or re-email) the PO with its PDF to the vendor; the branch manager gets a copy. */
export async function emailDirectPOToVendor(
  branchId: string,
  poId: string,
): Promise<{ vendor_emailed: boolean; vendor_email_note: string | null }> {
  return request(`${base(branchId)}/purchase-orders/${poId}/email`, { method: "POST" });
}
