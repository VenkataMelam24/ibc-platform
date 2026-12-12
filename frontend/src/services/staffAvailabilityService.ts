import { getToken } from "./authService";
import type {
  BranchAvailabilitySummary,
  StaffAvailabilityPrevious,
  StaffAvailabilityReminderPayload,
  StaffAvailabilityReminderResponse,
  StaffAvailabilitySubmitRequest,
  StaffAvailabilityWeekRead,
  StaffBranch,
} from "../types/staffAvailability";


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
      "Staff availability request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function getStaffBranches(): Promise<StaffBranch[]> {
  return request<StaffBranch[]>("/api/staff/branches");
}


export function getMyAvailability(
  branchId: string,
  weekStartDate: string,
): Promise<StaffAvailabilityWeekRead> {
  const query = new URLSearchParams({
    branch_id: branchId,
    week_start_date: weekStartDate,
  });
  return request<StaffAvailabilityWeekRead>(`/api/staff/availability?${query}`);
}


export function getPreviousAvailability(
  branchId: string,
  weekStartDate: string,
): Promise<StaffAvailabilityPrevious> {
  const query = new URLSearchParams({
    branch_id: branchId,
    week_start_date: weekStartDate,
  });
  return request<StaffAvailabilityPrevious>(
    `/api/staff/availability/previous?${query}`,
  );
}


export function submitAvailability(
  payload: StaffAvailabilitySubmitRequest,
): Promise<StaffAvailabilityWeekRead> {
  return request<StaffAvailabilityWeekRead>("/api/staff/availability", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getBranchAvailability(
  branchId: string,
  weekStartDate: string,
): Promise<BranchAvailabilitySummary> {
  const query = new URLSearchParams({
    branch_id: branchId,
    week_start_date: weekStartDate,
  });
  return request<BranchAvailabilitySummary>(
    `/api/branch-manager/availability?${query}`,
  );
}


export function sendAvailabilityReminder(
  payload: StaffAvailabilityReminderPayload,
): Promise<StaffAvailabilityReminderResponse> {
  return request<StaffAvailabilityReminderResponse>(
    "/api/branch-manager/availability/remind",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
