import type { UserRole } from "./auth";


export type MyProfileBranch = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  is_primary: boolean;
};


export type MyProfile = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  status: string;
  is_active: boolean;
  profile_image_url?: string | null;
  address?: string | null;
  employment_type?: string | null;
  trained_area?: string | null;
  trained_areas?: string[];
  branch_id?: string | null;
  branch_name?: string | null;
  branch_code?: string | null;
  assigned_branches?: MyProfileBranch[];
  last_login_at?: string | null;
  joined_at?: string | null;
};


export type MyProfileUpdatePayload = {
  full_name?: string;
  phone?: string | null;
  address?: string | null;
};
