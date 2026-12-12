import { getToken } from "./authService";
import type {
  AttendanceQRManualRequestPayload,
  AttendanceQRManualRequestResponse,
  AttendanceQRScanPayload,
  AttendanceQRScanResponse,
  BranchAttendanceQR,
  BranchManagerManualSigninListResponse,
  BranchManualSigninFilters,
  ManualSigninRequestCreatePayload,
  ManualSigninRequestItem,
  ManualSigninReviewPayload,
  MyAttendanceStatusResponse,
  StaffSigninStatus,
} from "../types/staffAttendance";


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
      "Staff attendance request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function getMySigninStatus(): Promise<StaffSigninStatus> {
  return request<StaffSigninStatus>("/api/staff/me/signin/status");
}


export function getMyAttendanceStatus(): Promise<MyAttendanceStatusResponse> {
  return request<MyAttendanceStatusResponse>("/api/attendance/me/status");
}


export function getBranchAttendanceQR(branchId: string): Promise<BranchAttendanceQR> {
  return request<BranchAttendanceQR>(`/api/attendance/branches/${branchId}/qr`);
}


export function regenerateBranchAttendanceQR(
  branchId: string,
): Promise<BranchAttendanceQR> {
  return request<BranchAttendanceQR>(
    `/api/attendance/branches/${branchId}/qr/regenerate`,
    { method: "POST" },
  );
}


export function scanAttendanceQR(
  payload: AttendanceQRScanPayload,
): Promise<AttendanceQRScanResponse> {
  return request<AttendanceQRScanResponse>("/api/attendance/qr/scan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function requestQRManualAttendance(
  payload: AttendanceQRManualRequestPayload,
): Promise<AttendanceQRManualRequestResponse> {
  return request<AttendanceQRManualRequestResponse>(
    "/api/attendance/qr/manual-request",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function requestManualSignin(
  payload: ManualSigninRequestCreatePayload,
): Promise<ManualSigninRequestItem> {
  return request<ManualSigninRequestItem>("/api/staff/me/signin/manual-request", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function listBranchManualSigninRequests(
  filters: BranchManualSigninFilters = {},
): Promise<BranchManagerManualSigninListResponse> {
  const query = new URLSearchParams();
  if (filters.status) {
    query.set("status", filters.status);
  }
  if (filters.branchId) {
    query.set("branch_id", filters.branchId);
  }
  if (filters.limit) {
    query.set("limit", String(filters.limit));
  }
  if (filters.offset) {
    query.set("offset", String(filters.offset));
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<BranchManagerManualSigninListResponse>(
    `/api/branch-manager/manual-signin-requests${suffix}`,
  );
}


export function getMyPerformanceSummary(): Promise<import("../types/staffAttendance").StaffPerformanceSummary> {
  return request<import("../types/staffAttendance").StaffPerformanceSummary>(
    "/api/staff/me/performance-summary",
  );
}

export function reviewManualSigninRequest(
  id: string,
  payload: ManualSigninReviewPayload,
): Promise<ManualSigninRequestItem> {
  return request<ManualSigninRequestItem>(
    `/api/branch-manager/manual-signin-requests/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}
