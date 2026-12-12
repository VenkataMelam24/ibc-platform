import { getToken } from "./authService";
import type { AuditLogFilters, AuditLogListResponse } from "../types/auditLog";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export async function listAuditLogs(
  filters: AuditLogFilters = {},
): Promise<AuditLogListResponse> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  });

  const query = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/audit-logs${query ? `?${query}` : ""}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "Unable to load audit logs";
    throw new Error(message);
  }

  return response.json() as Promise<AuditLogListResponse>;
}
