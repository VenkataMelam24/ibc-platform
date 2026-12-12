import { getToken } from "./authService";
import type { OperationsManagerBranch } from "../types/operationsManager";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export async function getOperationsManagerBranches(): Promise<
  OperationsManagerBranch[]
> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}/api/operations-manager/branches`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message =
      errorBody?.detail ?? "Unable to load operations manager branches";
    throw new Error(message);
  }

  return response.json() as Promise<OperationsManagerBranch[]>;
}
