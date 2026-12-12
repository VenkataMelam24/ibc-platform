import { getToken } from "./authService";
import type {
  CreateAccountResponse,
  HireRequestCreatePayload,
  HireRequestItem,
  HireRequestListFilters,
  HireRequestListResponse,
  OpsDecisionPayload,
} from "../types/hireRequest";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


function parseErrorMessage(errorBody: unknown, fallback: string) {
  if (!errorBody || typeof errorBody !== "object") {
    return fallback;
  }
  const record = errorBody as Record<string, unknown>;
  if (typeof record.message === "string") {
    return record.message;
  }
  const detail = record.detail;
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object") {
    const detailRecord = detail as Record<string, unknown>;
    if (typeof detailRecord.message === "string") {
      return detailRecord.message;
    }
  }
  return fallback;
}


async function request<T>(
  path: string,
  options: RequestInit = {},
  fallbackError = "Hire request failed",
): Promise<T> {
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
      throw new Error(
        "Could not reach backend. Please make sure the backend server is running.",
      );
    }
    throw caughtError;
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    throw new Error(parseErrorMessage(errorBody, fallbackError));
  }

  return response.json() as Promise<T>;
}


export function createHireRequest(
  payload: HireRequestCreatePayload,
): Promise<HireRequestItem> {
  return request<HireRequestItem>(
    "/api/hire-requests",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    "Unable to submit hire request",
  );
}


export function listHireRequests(
  filters: HireRequestListFilters = {},
): Promise<HireRequestListResponse> {
  const params = new URLSearchParams({
    limit: String(filters.limit ?? 50),
    offset: String(filters.offset ?? 0),
  });
  if (filters.status && filters.status !== "ALL") {
    params.set("status", filters.status);
  }
  if (filters.source && filters.source !== "ALL") {
    params.set("source", filters.source);
  }
  if (filters.branchId) {
    params.set("branch_id", filters.branchId);
  }
  if (filters.dateFrom) {
    params.set("date_from", filters.dateFrom);
  }
  if (filters.dateTo) {
    params.set("date_to", filters.dateTo);
  }

  return request<HireRequestListResponse>(
    `/api/hire-requests?${params.toString()}`,
    {},
    "Unable to load hire requests",
  );
}


export function submitOpsDecision(
  id: string,
  payload: OpsDecisionPayload,
): Promise<HireRequestItem> {
  return request<HireRequestItem>(
    `/api/hire-requests/${id}/ops-decision`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    "Unable to update hire request",
  );
}


export function createAccountFromHireRequest(
  id: string,
): Promise<CreateAccountResponse> {
  return request<CreateAccountResponse>(
    `/api/hire-requests/${id}/create-account`,
    {
      method: "POST",
    },
    "Unable to create staff account",
  );
}
