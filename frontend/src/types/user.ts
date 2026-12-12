import type { UserRole } from "./auth";


export type UserStatus = "INVITED" | "ACTIVE" | "INACTIVE";

export type UserBranchAssignment = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  ownership_percentage: string | null;
  is_primary: boolean;
};

export type UserBranchAssignmentInput = {
  branch_id: string;
  ownership_percentage?: string | null;
  is_primary?: boolean;
};

export type UserListItem = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  profile_image_url?: string | null;
  role: UserRole;
  status: UserStatus;
  is_active: boolean;
  /** Claude / Alexa (MCP): always on for super admins, otherwise turned on by a super admin. */
  mcp_access?: boolean;
  assigned_branches: UserBranchAssignment[];
};

export type UserDetail = UserListItem & {
  invited_by_user_id: string | null;
  invite_expires_at: string | null;
  invite_accepted_at: string | null;
  last_login_at: string | null;
};

export type UserInvitePayload = {
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  branch_assignments: UserBranchAssignmentInput[];
};

export type UserUpdatePayload = {
  full_name: string;
  phone: string | null;
  role: UserRole;
  branch_assignments: UserBranchAssignmentInput[];
};

export type UserRoleAssignmentPayload = {
  role: UserRole;
  branch_ids: string[];
  primary_branch_id: string | null;
  effective_from: string | null;
  reason: string | null;
};

export type UserInviteResponse = {
  user: UserDetail;
  invite_link: string | null;
  otp: string | null;
  invite_expires_at: string;
  email_sent: boolean;
};

export type InviteVerifyPayload = {
  email?: string | null;
  token?: string | null;
  otp: string;
};

export type InviteVerifyResponse = {
  password_setup_allowed: boolean;
  email: string;
  full_name: string;
};

export type InviteSetPasswordPayload = InviteVerifyPayload & {
  password: string;
  confirm_password: string;
};
