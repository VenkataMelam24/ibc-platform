export type ManualSigninStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type StaffSigninStatus = {
  signed_in: boolean;
  sign_in_time?: string | null;
  sign_in_method?: string | null;
  pending_manual_request: boolean;
  pending_request_id?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
};

export type BranchAttendanceQR = {
  branch_id: string;
  branch_name: string;
  qr_token: string;
  scan_url: string;
  generated_at?: string | null;
  rotated_at?: string | null;
  enabled: boolean;
};

export type AttendanceQRScanPayload = {
  token: string;
  action?: "auto" | "sign_in" | "sign_out";
  client_time?: string | null;
  note?: string | null;
  confirm_early_sign_in?: boolean;
  confirm_early_sign_out?: boolean;
};

export type AttendanceQRScanResponse = {
  status: string;
  message: string;
  branch_id?: string | null;
  branch_name?: string | null;
  scheduled_branch_id?: string | null;
  scheduled_branch_name?: string | null;
  roster_entry_id?: string | null;
  role_name?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  sign_in_time?: string | null;
  sign_out_time?: string | null;
  attendance_status?: string | null;
  early_sign_in?: boolean;
  early_sign_out?: boolean;
  worked_minutes?: number | null;
  confirmation_required?: boolean;
  confirmation_type?: "early_sign_in" | "early_sign_out" | string | null;
  manual_request_allowed: boolean;
};

export type AttendanceQRManualRequestPayload = {
  token: string;
  note: string;
  requested_at?: string | null;
};

export type AttendanceQRManualRequestResponse = {
  message: string;
  request: ManualSigninRequestItem;
};

export type MyAttendanceStatus =
  | "NOT_SCHEDULED"
  | "NOT_SIGNED_IN"
  | "SIGNED_IN"
  | "SIGNED_OUT";

export type MyAttendanceStatusResponse = {
  scheduled_today: boolean;
  branch_id?: string | null;
  branch_name?: string | null;
  roster_entry_id?: string | null;
  shift_role?: string | null;
  shift_start?: string | null;
  shift_end?: string | null;
  attendance_status: MyAttendanceStatus | string;
  sign_in_time?: string | null;
  sign_out_time?: string | null;
  sign_in_method?: string | null;
  sign_out_method?: string | null;
  early_sign_in?: boolean;
  early_sign_out?: boolean;
  worked_minutes?: number | null;
  can_scan_qr: boolean;
  message: string;
};

export type ManualSigninRequestItem = {
  id: string;
  staff_user_id: string;
  staff_name: string;
  branch_id: string;
  branch_name: string;
  requested_at: string;
  roster_entry_id?: string | null;
  request_type: string;
  note?: string | null;
  status: ManualSigninStatus;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  created_attendance_id?: string | null;
};

export type ManualSigninRequestCreatePayload = {
  branch_id?: string | null;
  note?: string | null;
};

export type ManualSigninReviewPayload = {
  decision: "APPROVED" | "REJECTED";
  note?: string | null;
};

export type BranchManagerManualSigninListResponse = {
  items: ManualSigninRequestItem[];
  total: number;
  limit: number;
  offset: number;
};

export type BranchManualSigninFilters = {
  status?: ManualSigninStatus | "ALL";
  branchId?: string;
  limit?: number;
  offset?: number;
};

export type StaffPerformanceSummary = {
  period_start: string;
  period_end: string;
  shifts_scheduled: number;
  shifts_attended: number;
  attendance_percentage: number;
  scheduled_hours: number;
  completed_hours: number;
  late_arrivals: number;
};
