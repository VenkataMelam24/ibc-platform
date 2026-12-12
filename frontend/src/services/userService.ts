import { getToken } from "./authService";
import type {
  InviteSetPasswordPayload,
  InviteVerifyPayload,
  InviteVerifyResponse,
  UserDetail,
  UserInvitePayload,
  UserInviteResponse,
  UserListItem,
  UserRoleAssignmentPayload,
  UserStatus,
  UserUpdatePayload,
} from "../types/user";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(
  path: string,
  options: RequestInit = {},
  requiresAuth = true,
): Promise<T> {
  const token = getToken();
  if (requiresAuth && !token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(requiresAuth && token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "User request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function listUsers(): Promise<UserListItem[]> {
  return request<UserListItem[]>("/api/users");
}


export function inviteUser(payload: UserInvitePayload): Promise<UserInviteResponse> {
  return request<UserInviteResponse>("/api/users/invite", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export function getUser(id: string): Promise<UserDetail> {
  return request<UserDetail>(`/api/users/${id}`);
}


export function updateUser(
  id: string,
  payload: UserUpdatePayload,
): Promise<UserDetail> {
  return request<UserDetail>(`/api/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}


export function updateUserMcpAccess(id: string, enabled: boolean): Promise<UserDetail> {
  return request<UserDetail>(`/api/users/${id}/mcp-access`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export function updateUserStatus(
  id: string,
  status: UserStatus,
): Promise<UserDetail> {
  return request<UserDetail>(`/api/users/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}


export function resendInvite(id: string): Promise<UserInviteResponse> {
  return request<UserInviteResponse>(`/api/users/${id}/resend-invite`, {
    method: "POST",
  });
}


export function updateUserRoleAssignment(
  id: string,
  payload: UserRoleAssignmentPayload,
): Promise<UserDetail> {
  return request<UserDetail>(`/api/users/${id}/role-assignment`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}


export function verifyInvite(
  payload: InviteVerifyPayload,
): Promise<InviteVerifyResponse> {
  return request<InviteVerifyResponse>(
    "/api/users/invite/verify",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    false,
  );
}


export function setInvitePassword(
  payload: InviteSetPasswordPayload,
): Promise<UserDetail> {
  return request<UserDetail>(
    "/api/users/invite/set-password",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    false,
  );
}
