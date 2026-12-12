import { getToken } from "./authService";
import type {
  BranchAuditCreateRequest,
  BranchAuditDetail,
  BranchAuditFilters,
  BranchAuditListResponse,
  BranchAuditStatusUpdateRequest,
} from "../types/branchAudit";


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
      "Branch audit request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function createBranchAudit(
  payload: BranchAuditCreateRequest,
): Promise<BranchAuditDetail> {
  return request<BranchAuditDetail>("/api/branch-audits", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function listBranchAudits(
  filters: BranchAuditFilters = {},
): Promise<BranchAuditListResponse> {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, String(value));
    }
  });

  const suffix = query.toString() ? `?${query.toString()}` : "";
  return request<BranchAuditListResponse>(`/api/branch-audits${suffix}`);
}


export function getBranchAudit(id: string): Promise<BranchAuditDetail> {
  return request<BranchAuditDetail>(`/api/branch-audits/${id}`);
}


export function updateBranchAuditStatus(
  id: string,
  payload: BranchAuditStatusUpdateRequest,
): Promise<BranchAuditDetail> {
  return request<BranchAuditDetail>(`/api/branch-audits/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
