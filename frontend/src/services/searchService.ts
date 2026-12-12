import { getToken } from "./authService";
import type { SearchResponse } from "../types/search";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


export async function globalSearch(query: string): Promise<SearchResponse> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const params = new URLSearchParams({ q: query });
  const response = await fetch(`${API_BASE_URL}/api/search?${params}`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "Search request failed";
    throw new Error(message);
  }

  return response.json() as Promise<SearchResponse>;
}
