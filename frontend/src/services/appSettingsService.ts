import { getToken } from "./authService";

export type StockMode = "BARCODE" | "QUANTITY";

export interface AppSettings {
  warehouse_enabled: boolean;
  stock_mode?: StockMode;
  /** false = coming in the next version: shown locked, the API refuses it. */
  warehouse_available?: boolean;
  barcode_available?: boolean;
}

export const NEXT_VERSION_LABEL = "Next version";

/** Warehouse mode (central stock, packing, procurement) is switched off in this release. */
export function isWarehouseLocked(settings: AppSettings | null): boolean {
  return Boolean(settings && settings.warehouse_available === false && !settings.warehouse_enabled);
}

/** Admin pages that belong to warehouse mode or barcode stock, locked until the next version. */
export function lockedAdminPaths(settings: AppSettings | null): string[] {
  if (!settings) return [];
  const locked: string[] = [];
  if (isWarehouseLocked(settings)) {
    locked.push("/super-admin/inventory/receive", "/super-admin/inventory/orders", "/super-admin/stock-log");
  }
  if (settings.barcode_available === false && settings.stock_mode === "QUANTITY") {
    locked.push("/super-admin/inventory/consumption-reversal");
  }
  return locked;
}

export function isLockedPath(pathname: string, locked: string[]): boolean {
  const path = pathname.replace(/^\/admin\//, "/super-admin/");
  return locked.some((lockedPath) => path === lockedPath || path.startsWith(`${lockedPath}/`));
}

export async function updateStockMode(mode: StockMode): Promise<AppSettings> {
  const res = await fetch(BASE, {
    method: "PATCH",
    headers: await authHeaders(),
    body: JSON.stringify({ stock_mode: mode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail = data.detail;
    const message =
      typeof detail === "string" ? detail : detail?.message ?? "Failed to change stock tracking.";
    throw new Error(message);
  }
  return res.json();
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const BASE = `${API_BASE_URL}/api/app-settings`;

async function authHeaders() {
  const token = await getToken();
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export async function getAppSettings(): Promise<AppSettings> {
  const res = await fetch(BASE, { headers: await authHeaders() });
  if (!res.ok) throw new Error("Failed to load app settings.");
  return res.json();
}

export interface OpenPODetail {
  po_number: string;
  branch: string;
}

export class WarehouseToggleBlockedError extends Error {
  openPos: OpenPODetail[];
  constructor(message: string, openPos: OpenPODetail[]) {
    super(message);
    this.openPos = openPos;
  }
}

export async function updateWarehouseEnabled(enabled: boolean): Promise<AppSettings> {
  const res = await fetch(BASE, {
    method: "PATCH",
    headers: await authHeaders(),
    body: JSON.stringify({ warehouse_enabled: enabled }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail = data.detail;
    if (detail && typeof detail === "object" && detail.open_pos) {
      throw new WarehouseToggleBlockedError(detail.message, detail.open_pos);
    }
    throw new Error(typeof detail === "string" ? detail : "Failed to update settings.");
  }
  return res.json();
}
