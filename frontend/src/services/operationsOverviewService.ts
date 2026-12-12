import { getToken } from "./authService";
import type { TodaysOperationsOverview } from "../types/operationsOverview";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export async function getTodaysOperations(): Promise<TodaysOperationsOverview> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}/api/operations/today`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "Unable to load today's operations";
    throw new Error(message);
  }

  return response.json() as Promise<TodaysOperationsOverview>;
}
