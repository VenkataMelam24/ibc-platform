import type { UserRole } from "./auth";


export type StaffProfile = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  profile_image_url?: string | null;
  address?: string | null;
  role: UserRole;
  status: string;
  branch_id?: string | null;
  branch_name?: string | null;
  branch_code?: string | null;
  employment_type?: string | null;
  trained_area?: string | null;
  bank_name?: string | null;
  account_holder_name?: string | null;
  account_number?: string | null;
  sort_code?: string | null;
  iban?: string | null;
};

export type StaffProfileUpdatePayload = {
  full_name?: string;
  phone?: string | null;
  address?: string | null;
};

export type StaffBankDetailsUpdatePayload = {
  bank_name?: string | null;
  account_holder_name?: string | null;
  account_number?: string | null;
  sort_code?: string | null;
  iban?: string | null;
};
