import { getToken } from "./authService";
import type {
  BranchDetail,
  BranchListItem,
  BranchOpeningHour,
  BranchPayload,
} from "../types/branch";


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
    const message = errorBody?.detail ?? "Branch request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listBranches(): Promise<BranchListItem[]> {
  return request<BranchListItem[]>("/api/branches");
}


export function getBranch(id: string): Promise<BranchDetail> {
  return request<BranchDetail>(`/api/branches/${id}`);
}


export function createBranch(payload: BranchPayload): Promise<BranchDetail> {
  return request<BranchDetail>("/api/branches", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function updateBranch(
  id: string,
  payload: BranchPayload,
): Promise<BranchDetail> {
  return request<BranchDetail>(`/api/branches/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}


export function updateOpeningHours(
  id: string,
  openingHours: BranchOpeningHour[],
): Promise<BranchDetail> {
  return request<BranchDetail>(`/api/branches/${id}/opening-hours`, {
    method: "PATCH",
    body: JSON.stringify(openingHours),
  });
}


export function updateBranchStatus(
  id: string,
  isActive: boolean,
): Promise<BranchDetail> {
  return request<BranchDetail>(`/api/branches/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ is_active: isActive }),
  });
}
