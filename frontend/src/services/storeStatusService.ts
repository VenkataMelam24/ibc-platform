import { getToken } from "./authService";
import type {
  BranchCurrentStoreStatus,
  StoreStatusCloseRequest,
  StoreStatusLog,
} from "../types/storeStatus";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export class StoreStatusRequestError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "StoreStatusRequestError";
    this.status = status;
    this.code = code;
  }
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}


function errorMessageFromBody(errorBody: unknown): {
  code?: string;
  message: string;
} {
  if (!isRecord(errorBody)) {
    return { message: "Store status request failed" };
  }

  const detail = errorBody.detail;
  if (typeof detail === "string") {
    return { message: detail };
  }
  if (isRecord(detail)) {
    return {
      code: typeof detail.code === "string" ? detail.code : undefined,
      message:
        typeof detail.message === "string"
          ? detail.message
          : "Store status request failed",
    };
  }
  if (typeof errorBody.message === "string") {
    return { message: errorBody.message };
  }
  if (Array.isArray(detail)) {
    return { message: "Store status request validation failed" };
  }
  return { message: "Store status request failed" };
}


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch (caughtError) {
    if (caughtError instanceof TypeError) {
      throw new StoreStatusRequestError(
        "Could not reach backend. Please make sure the backend server is running.",
        0,
      );
    }
    throw caughtError;
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const parsedError = errorMessageFromBody(errorBody);
    throw new StoreStatusRequestError(
      parsedError.message,
      response.status,
      parsedError.code,
    );
  }

  return response.json() as Promise<T>;
}


export function getBranchManagerBranches(): Promise<BranchCurrentStoreStatus[]> {
  return request<BranchCurrentStoreStatus[]>("/api/branch-manager/branches");
}


export function markStoreOpen(
  branchId: string,
  notes: string | null,
): Promise<BranchCurrentStoreStatus> {
  return request<BranchCurrentStoreStatus>("/api/store-status/open", {
    method: "POST",
    body: JSON.stringify({ branch_id: branchId, notes }),
  });
}


export function markStoreClosed(
  branchId: string,
  notes: string | null,
  options: { confirmEarlyClose?: boolean; reason?: string | null } = {},
): Promise<BranchCurrentStoreStatus> {
  const payload: StoreStatusCloseRequest = {
    branch_id: branchId,
    notes,
    confirm_early_close: options.confirmEarlyClose ?? false,
    reason: options.reason ?? null,
  };

  return request<BranchCurrentStoreStatus>("/api/store-status/close", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getStoreStatusLogs(
  branchId: string,
  date?: string,
): Promise<StoreStatusLog[]> {
  const query = new URLSearchParams({ branch_id: branchId });
  if (date) {
    query.set("date", date);
  }
  return request<StoreStatusLog[]>(`/api/store-status/logs?${query.toString()}`);
}
