export type StaffTrainedArea =
  | "KITCHEN_CHEF"
  | "KITCHEN_HELPER"
  | "FRONT_OF_HOUSE"
  | "RUNNER";

export type StaffEmploymentType =
  | "FULL_TIME"
  | "PART_TIME"
  | "STUDENT"
  | "MINI_JOB";

export type BranchManagerStaff = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  profile_image_url?: string | null;
  role: "STAFF" | "BRANCH_MANAGER";
  branch_id: string;
  branch_name: string;
  trained_areas: StaffTrainedArea[];
  trained_area?: string | null;
  employment_type?: StaffEmploymentType | null;
  is_active: boolean;
};

export type BranchManagerStaffListResponse = {
  items: BranchManagerStaff[];
};

export type BranchManagerStaffProfileUpdatePayload = {
  trained_areas?: StaffTrainedArea[];
  employment_type?: StaffEmploymentType | null;
  phone?: string | null;
};
