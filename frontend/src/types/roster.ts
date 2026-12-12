export type RosterRole =
  | "Kitchen Chef"
  | "Kitchen Helper"
  | "Front of House"
  | "Runner";

export type RosterDayType = "WEEKDAY" | "WEEKEND";
export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
export type RosterStatus = "NOT_STARTED" | "DRAFT" | "PUBLISHED";

export type ShiftConfigItem = {
  id?: string | null;
  branch_id: string;
  role_name: RosterRole;
  day_type: RosterDayType;
  default_start_time: string;
  default_end_time: string;
  is_active: boolean;
};

export type ShiftConfigUpdateItem = {
  role_name: RosterRole;
  day_type: RosterDayType;
  default_start_time: string;
  default_end_time: string;
  is_active: boolean;
};

export type RosterEntry = {
  id: string;
  branch_id: string;
  week_start: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  staff_id: string;
  staff_name: string;
  shift_start: string;
  shift_end: string;
  hours: number;
  status:
    | "DRAFT"
    | "PUBLISHED"
    | "UPDATE_DRAFT"
    | "CROSS_BRANCH_PENDING"
    | "CROSS_BRANCH_CONFIRMED"
    | "CROSS_BRANCH_REJECTED";
  cross_branch_request_id?: string | null;
  cross_branch_status?: string | null;
  cross_branch_home_branch_id?: string | null;
  cross_branch_home_branch_name?: string | null;
  cross_branch_staff_decision?: string | null;
  cross_branch_home_manager_decision?: string | null;
};

export type RosterEntryInput = {
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  staff_id: string;
  shift_start: string;
  shift_end: string;
};

export type RosterCrossBranchEntryInput = {
  requested_staff_id: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  shift_start: string;
  shift_end: string;
  reason?: string | null;
  cross_branch_request_id?: string | null;
};

export type RosterWeek = {
  branch_id: string;
  week_start: string;
  status: RosterStatus;
  entries: RosterEntry[];
  shift_config: ShiftConfigItem[];
  has_update_draft?: boolean;
  update_draft_entries?: RosterEntry[];
};

export type RosterStaff = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  trained_areas?: string[];
  trained_area?: string | null;
  employment_type?: string | null;
  role_label?: string | null;
};

export type RosterAvailability = {
  staff_id: string;
  staff_name: string;
  day_of_week: DayOfWeek;
  available: boolean;
  start_time?: string | null;
  end_time?: string | null;
  note?: string | null;
  submitted: boolean;
  bookings?: RosterBooking[];
};

export type RosterBooking = {
  entry_id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  status: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  shift_start: string;
  shift_end: string;
};

export type RosterValidationIssue = {
  level: "ERROR" | "WARNING" | "INFO";
  code: string;
  message: string;
};

export type StaffRosterStatus = "PUBLISHED" | "NOT_PUBLISHED";

export type StaffRosterEntry = {
  id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  day_of_week: DayOfWeek;
  date: string;
  role_name: RosterRole;
  shift_start: string;
  shift_end: string;
  hours: number;
};

export type StaffRosterWeek = {
  week_start: string;
  week_end: string;
  status: StaffRosterStatus;
  entries: StaffRosterEntry[];
  total_hours: number;
  days_working: number;
};

export type RosterAttendanceStatus =
  | "ON_TIME"
  | "LATE"
  | "ABSENT"
  | "UPCOMING"
  | "SIGNED_OUT"
  | "SIGNED_IN_NO_ROSTER";

export type RosterAttendanceSummary = {
  total_scheduled: number;
  signed_in: number;
  on_time: number;
  late: number;
  absent: number;
  upcoming: number;
  signed_out: number;
  signed_in_no_roster: number;
};

export type RosterAttendanceItem = {
  staff_id: string;
  staff_name: string;
  email: string;
  home_branch_id?: string | null;
  home_branch_name?: string | null;
  is_cross_branch?: boolean;
  trained_area?: string | null;
  role_name?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  shift_start_datetime?: string | null;
  shift_end_datetime?: string | null;
  sign_in_time?: string | null;
  sign_out_time?: string | null;
  sign_in_method?: string | null;
  attendance_status: RosterAttendanceStatus;
  late_by_minutes?: number | null;
  hours_worked_today: number;
  hours_worked_this_week: number;
};

export type RosterAttendanceResponse = {
  branch_id: string;
  date: string;
  roster_connected: boolean;
  attendance_connected: boolean;
  summary: RosterAttendanceSummary;
  items: RosterAttendanceItem[];
};

export type RosterPublishResponse = {
  status: RosterStatus | "DRAFT" | "PUBLISHED";
  entries: RosterEntry[];
  validation_issues: RosterValidationIssue[];
  notifications_sent?: number | null;
};

export type RosterShiftSnapshot = {
  staff_id: string;
  staff_name: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  shift_start: string;
  shift_end: string;
};

export type RosterPublishedChange = {
  type: "ADDED" | "REMOVED" | "UPDATED" | "REPLACED";
  staff_id: string;
  staff_name: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  old_shift?: RosterShiftSnapshot | null;
  new_shift?: RosterShiftSnapshot | null;
};

export type RosterPublishedUpdateResponse = {
  status: "PUBLISHED";
  entries: RosterEntry[];
  validation_issues: RosterValidationIssue[];
  changes: RosterPublishedChange[];
  notifications_sent?: number | null;
};

export type RosterSaveUpdateDraftResponse = {
  status: "UPDATE_DRAFT";
  entries: RosterEntry[];
  validation_issues: RosterValidationIssue[];
};

export type RosterDeleteResponse = {
  status: string;
  message: string;
  deleted_entries: number;
  cancelled_cover_requests: number;
  notifications_sent: number;
};
