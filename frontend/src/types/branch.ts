import type { UserRole } from "./auth";
import type { UserStatus } from "./user";


export type BranchOpeningHour = {
  id?: string;
  day_of_week: number;
  is_closed: boolean;
  opening_time: string | null;
  closing_time: string | null;
};

export type BranchListItem = {
  id: string;
  name: string;
  code: string;
  city: string;
  timezone?: string | null;
  is_active: boolean;
};

export type AssignedBranchUser = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  role: UserRole;
  ownership_percentage: string | null;
};

export type BranchDetail = BranchListItem & {
  address: string | null;
  country: string;
  phone: string | null;
  email: string | null;
  google_maps_url: string | null;
  opening_date: string | null;
  monthly_rent: string | null;
  monthly_fixed_cost_estimate: string | null;
  branch_type: string;
  internal_notes: string | null;
  opening_hours: BranchOpeningHour[];
  assigned_users: Record<string, AssignedBranchUser[]>;
  branch_managers: AssignedBranchUser[];
  operations_managers: AssignedBranchUser[];
  stakeholders: AssignedBranchUser[];
  staff: AssignedBranchUser[];
  staff_count: number;
};

export type BranchPayload = {
  name: string;
  code: string;
  address: string | null;
  city: string;
  country: string;
  timezone?: string | null;
  phone: string | null;
  email: string | null;
  google_maps_url: string | null;
  opening_date: string | null;
  monthly_rent: string | null;
  monthly_fixed_cost_estimate: string | null;
  branch_type: string;
  internal_notes: string | null;
  opening_hours: BranchOpeningHour[];
};
