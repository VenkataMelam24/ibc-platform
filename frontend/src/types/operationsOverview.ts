export type OperationsSummary = {
  total_branches: number;
  open_now: number;
  not_opened_today: number;
  closed_today: number;
  opened_late: number;
  missing_availability: number;
  missing_roster: number;
  incidents_today: number;
  pending_user_invites: number;
  pending_inventory_requests: number;
};

export type OperationsBranchStatus =
  | "OPEN"
  | "CLOSED"
  | "NOT_OPENED_TODAY";

export type AvailabilityStatus =
  | "COMPLETE"
  | "MISSING"
  | "PARTIAL"
  | "NO_STAFF";

export type OperationsBranch = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  city: string;
  branch_timezone?: string | null;
  scheduled_open_time: string | null;
  scheduled_close_time: string | null;
  current_status: OperationsBranchStatus;
  opened_today_at: string | null;
  closed_today_at: string | null;
  last_action: "OPENED" | "CLOSED" | null;
  last_action_by: string | null;
  is_opened_late: boolean;
  late_by_minutes: number | null;
  availability_status: AvailabilityStatus;
  roster_status: "NOT_BUILT_YET";
  incidents_today: number;
  pending_inventory_requests: number;
  alerts: string[];
  last_audit_date?: string | null;
  last_audit_score_percentage?: string | null;
  last_audit_score_label?: string | null;
  days_since_last_audit?: number | null;
};

export type PendingInvite = {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  invite_expires_at: string | null;
};

export type TodaysOperationsOverview = {
  date: string;
  timezone: string;
  summary: OperationsSummary;
  branches: OperationsBranch[];
  pending_invites?: PendingInvite[] | null;
};
