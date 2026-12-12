export type UserRole =
  | "SUPER_ADMIN"
  | "IBC_ADMIN"
  | "OPERATIONS_MANAGER"
  | "BRANCH_MANAGER"
  | "STAKEHOLDER"
  | "STAFF";

export type AuthUser = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  profile_image_url?: string | null;
  role: UserRole;
};

export type LoginResponse = {
  access_token: string;
  token_type: "bearer";
  user: AuthUser;
};

export type ForgotPasswordResponse = {
  message: string;
  reset_token?: string | null;
  otp?: string | null;
  reset_link?: string | null;
};

export type VerifyResetOtpResponse = {
  reset_allowed: boolean;
  message: string;
};

export type ResetPasswordResponse = {
  message: string;
};
