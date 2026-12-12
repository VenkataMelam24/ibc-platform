export type OpsRosterStatus = "PUBLISHED" | "DRAFT" | "NOT_STARTED";

export type OpsRosterBranch = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  city: string;
  timezone: string;
  week_start: string;
  roster_status: OpsRosterStatus;
};

export type OpsRosterBranchInfo = {
  id: string;
  name: string;
  branch_code: string;
  city: string;
  timezone: string;
};

export type OpsRosterShiftConfig = {
  role_name: string;
  role_label: string;
  day_type: "WEEKDAY" | "WEEKEND";
  start_time: string;
  end_time: string;
  is_active: boolean;
};

export type OpsRosterEntry = {
  entry_id: string;
  day_of_week: string;
  date: string;
  role_name: string;
  role_label: string;
  staff_id: string;
  staff_name: string;
  staff_initials: string;
  profile_image_url?: string | null;
  shift_start: string;
  shift_end: string;
  hours: number;
  is_cross_branch: boolean;
  home_branch_name?: string | null;
  status: string;
  changed_from_previous: boolean;
};

export type OpsRosterSummary = {
  staff_id: string;
  staff_name: string;
  staff_initials: string;
  profile_image_url?: string | null;
  hours_by_day: Record<string, number>;
  total_hours: number;
  is_cross_branch: boolean;
  home_branch_name?: string | null;
};

export type OpsRosterChange = {
  type: string;
  day_of_week: string;
  role_name: string;
  role_label: string;
  previous_staff_name?: string | null;
  new_staff_name?: string | null;
  previous_time?: string | null;
  new_time?: string | null;
};

export type OpsRosterDetail = {
  branch: OpsRosterBranchInfo;
  week_start: string;
  week_end: string;
  roster_status: OpsRosterStatus;
  shift_config: OpsRosterShiftConfig[];
  weekday_roster: OpsRosterEntry[];
  weekend_roster: OpsRosterEntry[];
  summary: OpsRosterSummary[];
  has_changes_from_previous: boolean;
  changed_entries: string[];
  changes: OpsRosterChange[];
};
