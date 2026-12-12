export type StoreStatusAction = "OPENED" | "CLOSED";
export type CurrentStoreStatus = "OPEN" | "CLOSED" | "NOT_OPENED_TODAY";

export type BranchCurrentStoreStatus = {
  branch_id: string;
  branch_name: string;
  branch_code?: string | null;
  branchCode?: string | null;
  code?: string | null;
  branch_timezone?: string | null;
  current_status: CurrentStoreStatus;
  last_action: StoreStatusAction | null;
  last_action_time: string | null;
  last_action_by: string | null;
  opened_today_at: string | null;
  closed_today_at: string | null;
};

export type StoreStatusLog = {
  id: string;
  branch_id: string;
  branch_name: string;
  branch_timezone?: string | null;
  action: StoreStatusAction;
  action_time: string;
  performed_by_user_id: string;
  performed_by_name: string;
  notes: string | null;
};

export type StoreStatusCloseRequest = {
  branch_id: string;
  notes?: string | null;
  confirm_early_close?: boolean;
  reason?: string | null;
};
