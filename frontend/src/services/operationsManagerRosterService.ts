import { getToken } from "./authService";
import type {
  OpsRosterBranch,
  OpsRosterDetail,
} from "../types/operationsManagerRoster";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message =
      errorBody?.detail?.message ??
      errorBody?.detail ??
      errorBody?.message ??
      "Unable to load roster data";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listOpsRosterBranches(weekStart: string): Promise<OpsRosterBranch[]> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<OpsRosterBranch[]>(`/api/ops/roster/branches?${query}`);
}


export function getOpsRosterDetail(
  branchId: string,
  weekStart: string,
): Promise<OpsRosterDetail> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<OpsRosterDetail>(`/api/ops/roster/${branchId}?${query}`);
}
