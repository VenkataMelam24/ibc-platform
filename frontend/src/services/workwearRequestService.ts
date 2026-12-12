import { getToken } from "./authService";
import type {
  BranchWorkwearRequestFilters,
  WorkwearRequestCreatePayload,
  WorkwearRequestItem,
  WorkwearRequestListResponse,
  WorkwearReviewPayload,
} from "../types/workwearRequest";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message =
      errorBody?.detail?.message ??
      errorBody?.detail ??
      errorBody?.message ??
      "Workwear request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listMyWorkwearRequests(): Promise<WorkwearRequestListResponse> {
  return request<WorkwearRequestListResponse>("/api/staff/me/workwear");
}


export function createWorkwearRequest(
  payload: WorkwearRequestCreatePayload,
): Promise<WorkwearRequestItem> {
  return request<WorkwearRequestItem>("/api/staff/me/workwear", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function listBranchWorkwearRequests(
  filters: BranchWorkwearRequestFilters = {},
): Promise<WorkwearRequestListResponse> {
  const query = new URLSearchParams();
  if (filters.branchId) {
    query.set("branch_id", filters.branchId);
  }
  if (filters.status && filters.status !== "ALL") {
    query.set("status", filters.status);
  }
  if (filters.limit) {
    query.set("limit", String(filters.limit));
  }
  if (filters.offset) {
    query.set("offset", String(filters.offset));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<WorkwearRequestListResponse>(
    `/api/branch-manager/workwear-requests${suffix}`,
  );
}


export function reviewWorkwearRequest(
  requestId: string,
  payload: WorkwearReviewPayload,
): Promise<WorkwearRequestItem> {
  return request<WorkwearRequestItem>(
    `/api/branch-manager/workwear-requests/${requestId}/review`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}
