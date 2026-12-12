import { getToken } from "./authService";
import type {
  OperationsHistoryBranch,
  OperationsHistoryCalendarResponse,
  OperationsHistoryDayResponse,
  OperationsHistoryNote,
  OperationsHistoryNoteUpsert,
} from "../types/operationsHistory";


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
    const message = errorBody?.detail ?? "Operations history request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export async function getOperationsHistoryBranches(): Promise<OperationsHistoryBranch[]> {
  return request<OperationsHistoryBranch[]>("/api/operations-history/branches");
}


export async function getOperationsHistoryCalendar(
  branchId: string,
  year: number,
  month: number,
): Promise<OperationsHistoryCalendarResponse> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  return request<OperationsHistoryCalendarResponse>(
    `/api/operations-history/calendar/${branchId}?${params}`,
  );
}


export async function getOperationsHistoryDay(
  branchId: string,
  date: string,
): Promise<OperationsHistoryDayResponse> {
  const params = new URLSearchParams({ date });
  return request<OperationsHistoryDayResponse>(
    `/api/operations-history/day/${branchId}?${params}`,
  );
}


export async function saveOperationsHistoryNote(
  branchId: string,
  payload: OperationsHistoryNoteUpsert,
): Promise<OperationsHistoryNote> {
  return request<OperationsHistoryNote>(`/api/operations-history/note/${branchId}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
