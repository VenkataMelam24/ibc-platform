import { getToken } from "./authService";
import type {
  BranchManagerStaff,
  BranchManagerStaffListResponse,
  BranchManagerStaffProfileUpdatePayload,
} from "../types/branchManagerStaff";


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
      "Staff profile request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listBranchManagerStaff(
  branchId: string,
): Promise<BranchManagerStaffListResponse> {
  const query = new URLSearchParams({ branch_id: branchId });
  return request<BranchManagerStaffListResponse>(`/api/branch-manager/staff?${query}`);
}


export function updateBranchManagerStaffProfile(
  staffId: string,
  payload: BranchManagerStaffProfileUpdatePayload,
): Promise<BranchManagerStaff> {
  return request<BranchManagerStaff>(`/api/branch-manager/staff/${staffId}/profile`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
