import { getToken } from "./authService";
import type { NotificationListResponse } from "../types/notification";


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
    const message = errorBody?.detail ?? "Notification request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listNotifications(
  isRead?: boolean,
  limit = 20,
  offset = 0,
): Promise<NotificationListResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (typeof isRead === "boolean") {
    params.set("is_read", String(isRead));
  }

  return request<NotificationListResponse>(`/api/notifications?${params}`);
}


export async function getUnreadCount(): Promise<number> {
  const response = await request<{ unread_count: number }>(
    "/api/notifications/unread-count",
  );
  return response.unread_count;
}


export async function markNotificationsRead(
  notificationIds: string[],
): Promise<number> {
  const response = await request<{ marked_read: number; unread_count: number }>(
    "/api/notifications/mark-read",
    {
      method: "POST",
      body: JSON.stringify({ notification_ids: notificationIds }),
    },
  );
  return response.unread_count;
}


export async function markAllNotificationsRead(): Promise<number> {
  const response = await request<{ marked_read: number; unread_count: number }>(
    "/api/notifications/mark-read",
    {
      method: "POST",
      body: JSON.stringify({ mark_all: true }),
    },
  );
  return response.unread_count;
}
