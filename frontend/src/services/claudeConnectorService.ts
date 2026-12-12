import { getToken } from "./authService";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export type ConsentInfo = {
  client_name: string;
  redirect_host: string;
  user_email: string;
  user_name: string;
  allowed: boolean;
  expires_at: string;
};

export type ConnectedApp = {
  client_id: string;
  name: string;
  connected_at: string;
  last_used_at: string | null;
};

export type ConnectorInfo = {
  mcp_url: string;
  available: boolean;
  allowed: boolean;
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
    throw new Error(body?.detail ?? "Claude connector request failed");
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function getConsent(requestId: string): Promise<ConsentInfo> {
  return request<ConsentInfo>(`/api/oauth/consent/${encodeURIComponent(requestId)}`);
}

export function decideConsent(requestId: string, approve: boolean): Promise<{ redirect_url: string }> {
  return request(`/api/oauth/consent/${encodeURIComponent(requestId)}`, {
    method: "POST",
    body: JSON.stringify({ approve }),
  });
}

export function getConnectorInfo(): Promise<ConnectorInfo> {
  return request<ConnectorInfo>("/api/oauth/connector");
}

export function listConnectedApps(): Promise<ConnectedApp[]> {
  return request<ConnectedApp[]>("/api/oauth/connections");
}

export function disconnectApp(clientId: string): Promise<void> {
  return request<void>(`/api/oauth/connections/${encodeURIComponent(clientId)}`, { method: "DELETE" });
}
