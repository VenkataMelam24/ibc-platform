export type WorkwearRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "FULFILLED";

export type WorkwearRequestItem = {
  id: string;
  staff_user_id: string;
  staff_name: string;
  branch_id?: string | null;
  branch_name?: string | null;
  item_type: string;
  size?: string | null;
  notes?: string | null;
  status: WorkwearRequestStatus;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  fulfilled_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkwearRequestListResponse = {
  items: WorkwearRequestItem[];
  total: number;
  limit: number;
  offset: number;
};

export type WorkwearRequestCreatePayload = {
  item_type: string;
  size?: string | null;
  notes?: string | null;
};

export type WorkwearReviewDecision = "APPROVED" | "REJECTED";

export type WorkwearReviewPayload = {
  decision: WorkwearReviewDecision;
  note?: string | null;
};

export type BranchWorkwearRequestFilters = {
  branchId?: string;
  status?: WorkwearRequestStatus | "ALL";
  limit?: number;
  offset?: number;
};
