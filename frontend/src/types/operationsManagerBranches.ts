import type { BranchAuditRead, BranchAuditScoreLabel } from "./branchAudit";
import type { OperationsManagerBranch } from "./operationsManager";


export type OperationsBranchAlertFlag =
  | "NOT_OPENED_TODAY"
  | "OPENED_LATE"
  | "AUDIT_OVERDUE";

export type OperationsBranchDisplayStatus =
  | "OPEN"
  | "CLOSED"
  | "NOT_OPENED_TODAY"
  | "SCHEDULED"
  | "SCHEDULE_NOT_CONNECTED";


export type OperationsManagerBranchOverview = OperationsManagerBranch & {
  display_status: OperationsBranchDisplayStatus;
  last_audit: BranchAuditRead | null;
  last_audit_date: string | null;
  last_audit_score: string | null;
  last_audit_label: BranchAuditScoreLabel | null;
  audit_overdue: boolean;
  days_since_last_audit: number | null;
  staff_on_duty_now: number | null;
  staff_scheduled_today: number | null;
  attendance_connected: boolean;
  today_sales: number | null;
  sales_connected: boolean;
  open_incidents_count: number | null;
  incidents_connected: boolean;
  inventory_alerts_count: number | null;
  inventory_out_of_stock_count: number | null;
  inventory_below_min_count: number | null;
  inventory_reorder_needed_count: number | null;
  inventory_connected: boolean;
  alert_flags: OperationsBranchAlertFlag[];
};

export type OperationsManagerStaffStatus = "ACTIVE" | "INACTIVE";

export type OperationsManagerBranchAllStaffItem = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: "STAFF" | "BRANCH_MANAGER" | string;
  profile_image_url?: string | null;
  trained_area?: string | null;
  employment_type?: string | null;
  status: OperationsManagerStaffStatus;
  joined_date?: string | null;
  avatar_initials: string;
};

export type OperationsManagerBranchAllStaffResponse = {
  items: OperationsManagerBranchAllStaffItem[];
  total: number;
  active_count: number;
  inactive_count: number;
};

export type OperationsManagerAttendanceStatus =
  | "ON_TIME"
  | "LATE"
  | "ABSENT"
  | "UPCOMING"
  | "SIGNED_OUT"
  | "SIGNED_IN_NO_ROSTER";

export type OperationsManagerBranchCurrentStaffItem = {
  id: string;
  full_name: string;
  email: string;
  profile_image_url?: string | null;
  role?: string | null;
  trained_area?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  shift_start_datetime?: string | null;
  shift_end_datetime?: string | null;
  sign_in_time?: string | null;
  sign_out_time?: string | null;
  sign_in_method?: string | null;
  attendance_status: OperationsManagerAttendanceStatus;
  late_by_minutes?: number | null;
  hours_worked_today: number;
  hours_worked_this_week: number;
};

export type OperationsManagerBranchCurrentStaffSummary = {
  total_scheduled: number;
  signed_in: number;
  on_time: number;
  late: number;
  absent: number;
  upcoming: number;
  signed_out: number;
  signed_in_no_roster: number;
};

export type OperationsManagerBranchCurrentStaffResponse = {
  items: OperationsManagerBranchCurrentStaffItem[];
  summary: OperationsManagerBranchCurrentStaffSummary;
  roster_connected: boolean;
  attendance_connected: boolean;
};
