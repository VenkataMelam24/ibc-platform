export type HireRequestStatus =
  | "PENDING_OPS_APPROVAL"
  | "APPROVED_BY_OPS"
  | "REJECTED_BY_OPS"
  | "ACCOUNT_CREATED";

export type HireRequestSource = "BRANCH_REQUEST" | "DIRECT";


export type HireRequestItem = {
  id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  branch_manager_id: string | null;
  branch_manager_name: string | null;
  source: HireRequestSource;
  created_by_id: string | null;
  created_by_name: string | null;
  created_by_role: string | null;
  candidate_name: string;
  candidate_email: string;
  candidate_phone: string | null;
  status: HireRequestStatus;
  ops_manager_id: string | null;
  ops_manager_name: string | null;
  ops_decision_note: string | null;
  ops_reviewed_at: string | null;
  admin_actioned_by: string | null;
  admin_actioned_by_name: string | null;
  admin_actioned_at: string | null;
  created_user_id: string | null;
  created_at: string;
  updated_at: string;
};


export type HireRequestListResponse = {
  items: HireRequestItem[];
  total: number;
  limit: number;
  offset: number;
};


export type HireRequestCreatePayload = {
  branch_id?: string;
  candidate_name: string;
  candidate_email: string;
  candidate_phone?: string | null;
};


export type HireRequestListFilters = {
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
  status?: HireRequestStatus | "ALL";
  source?: HireRequestSource | "ALL";
};


export type OpsDecisionPayload = {
  decision: "APPROVED" | "REJECTED";
  note?: string | null;
};


export type CreateAccountResponse = {
  message: string;
  hire_request: HireRequestItem;
  invite_link: string | null;
  otp: string | null;
  created_user_id: string | null;
  email_sent: boolean;
};
