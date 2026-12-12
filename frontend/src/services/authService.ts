import type {
  AuthUser,
  ForgotPasswordResponse,
  LoginResponse,
  ResetPasswordResponse,
  VerifyResetOtpResponse,
} from "../types/auth";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const TOKEN_STORAGE_KEY = "ibc_access_token";


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message = errorBody?.detail ?? "Request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export async function login(
  email: string,
  password: string,
): Promise<LoginResponse> {
  return request<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}


export async function getCurrentUser(): Promise<AuthUser> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  return request<AuthUser>("/api/auth/me", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}


export function forgotPassword(email: string): Promise<ForgotPasswordResponse> {
  return request<ForgotPasswordResponse>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}


export function verifyResetOtp(
  email: string,
  otp: string,
): Promise<VerifyResetOtpResponse> {
  return request<VerifyResetOtpResponse>("/api/auth/verify-reset-otp", {
    method: "POST",
    body: JSON.stringify({ email, otp }),
  });
}


export function resetPassword(
  email: string,
  otp: string,
  newPassword: string,
  confirmPassword: string,
): Promise<ResetPasswordResponse> {
  return request<ResetPasswordResponse>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({
      email,
      otp,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  });
}


export function saveToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}


export function getToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}


export function logout(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}
