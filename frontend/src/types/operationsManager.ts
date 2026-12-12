import type { OperationsBranchStatus } from "./operationsOverview";


export type OperationsManagerBranch = {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  city: string;
  address: string | null;
  branch_timezone?: string | null;
  current_status: OperationsBranchStatus;
  opened_today_at: string | null;
  closed_today_at: string | null;
  last_action: "OPENED" | "CLOSED" | null;
  last_action_by: string | null;
  scheduled_open_time: string | null;
  scheduled_close_time: string | null;
  alerts: string[];
};
