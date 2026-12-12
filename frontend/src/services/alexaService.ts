import { getToken } from "./authService";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export type AlexaDevice = {
  id: string;
  name: string | null;
  linked_at: string | null;
  last_used_at: string | null;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) throw new Error("No active session");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...options.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? "Alexa request failed");
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function listMyAlexaDevices(): Promise<AlexaDevice[]> {
  return request<AlexaDevice[]>("/api/alexa/devices");
}

export function pairAlexaDevice(code: string, name: string): Promise<AlexaDevice> {
  return request<AlexaDevice>("/api/alexa/pair", { method: "POST", body: JSON.stringify({ code, name }) });
}

export function unlinkAlexaDevice(id: string): Promise<void> {
  return request<void>(`/api/alexa/devices/${id}`, { method: "DELETE" });
}
