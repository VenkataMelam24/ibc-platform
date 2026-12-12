import { getToken } from "./authService";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export type SuperAdminSummary = {
  total_branches: number;
  active_branches: number;
  inactive_branches: number;
  total_users: number;
  active_users: number;
  invited_users: number;
  active_staff: number;
  todays_sales: number;
  open_incidents: number;
};


export async function getSuperAdminSummary(): Promise<SuperAdminSummary> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}/api/dashboard/super-admin/summary`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "Unable to load dashboard summary";
    throw new Error(message);
  }

  return response.json() as Promise<SuperAdminSummary>;
}
