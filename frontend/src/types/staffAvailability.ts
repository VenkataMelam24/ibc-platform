import type { BranchListItem } from "./branch";


export type StaffAvailabilityDayInput = {
  day_of_week: number;
  is_available: boolean;
  preferred_start_time: string | null;
  preferred_end_time: string | null;
  is_day_off_requested: boolean;
  note: string | null;
};

export type StaffAvailabilitySubmitRequest = {
  branch_id: string;
  week_start_date: string;
  days: StaffAvailabilityDayInput[];
};

export type StaffAvailabilityReminderPayload = {
  branch_id: string;
  week_start_date: string;
  staff_user_ids?: string[];
  remind_all_pending?: boolean;
};

export type StaffAvailabilityReminderResponse = {
  sent_count: number;
  skipped_count: number;
  message: string;
};

export type StaffAvailabilityDayRead = StaffAvailabilityDayInput & {
  id: string | null;
  staff_user_id: string;
  staff_name: string;
  branch_id: string;
  branch_name: string;
  week_start_date: string;
  submitted_at: string | null;
};

export type StaffAvailabilityWeekRead = {
  branch_id: string;
  branch_name: string;
  week_start_date: string;
  staff_user_id: string;
  staff_name: string;
  role_label?: string | null;
  availability_conflict_with_published_roster?: boolean;
  message?: string | null;
  days: StaffAvailabilityDayRead[];
};

export type StaffAvailabilityPreviousDay = {
  day_of_week: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
  available: boolean;
  start_time: string | null;
  end_time: string | null;
  is_day_off_requested?: boolean;
  note: string | null;
};

export type StaffAvailabilityPrevious = {
  found: boolean;
  source_week_start_date: string | null;
  days: StaffAvailabilityPreviousDay[];
};

export type AvailabilityStaffMissing = {
  staff_user_id: string;
  staff_name: string;
  email: string;
  role_label?: string | null;
};

export type BranchAvailabilitySummary = {
  branch_id: string;
  branch_name: string;
  week_start_date: string;
  staff: StaffAvailabilityWeekRead[];
  not_submitted_staff: AvailabilityStaffMissing[];
};

export type StaffBranch = BranchListItem;
