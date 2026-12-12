import { getToken } from "./authService";
import type { AuthUser } from "../types/auth";
import type {
  StaffBankDetailsUpdatePayload,
  StaffProfile,
  StaffProfileUpdatePayload,
} from "../types/staffMe";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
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


export function getStaffProfile(): Promise<StaffProfile> {
  return request<StaffProfile>("/api/staff/me/profile");
}


export function updateStaffProfile(
  payload: StaffProfileUpdatePayload,
): Promise<StaffProfile> {
  return request<StaffProfile>("/api/staff/me/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}


export function updateStaffBankDetails(
  payload: StaffBankDetailsUpdatePayload,
): Promise<StaffProfile> {
  return request<StaffProfile>("/api/staff/me/bank-details", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function uploadMyProfileImage(file: File): Promise<AuthUser> {
  const form = new FormData();
  form.append("file", file);
  return request<AuthUser>("/api/users/me/profile-image", {
    method: "POST",
    body: form,
  });
}
