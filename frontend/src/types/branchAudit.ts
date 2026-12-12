export type AuditResult = "PASS" | "FAIL" | "NEEDS_ATTENTION" | "NOT_CHECKED";

export type BranchAuditScoreLabel =
  | "EXCELLENT"
  | "GOOD"
  | "NEEDS_IMPROVEMENT"
  | "CRITICAL_ATTENTION";

export type BranchAuditStatus =
  | "SUBMITTED"
  | "REVIEWED"
  | "ACTION_REQUIRED"
  | "RESOLVED";

export type AuditAnswerInput = {
  section_key: string;
  section_title: string;
  item_key: string;
  item_label: string;
  result: AuditResult;
};

export type AuditSectionNoteInput = {
  section_key: string;
  section_title: string;
  note?: string | null;
};

export type BranchAuditCreateRequest = {
  branch_id: string;
  audit_date: string;
  audit_time: string;
  overall_notes?: string | null;
  answers: AuditAnswerInput[];
  section_notes?: AuditSectionNoteInput[];
};

export type BranchAuditAnswerRead = AuditAnswerInput & {
  id: string;
  created_at: string;
};

export type BranchAuditSectionNoteRead = Required<AuditSectionNoteInput> & {
  id: string;
  created_at: string;
};

export type BranchAuditRead = {
  id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  submitted_by_user_id: string;
  submitted_by_name: string;
  audit_date: string;
  audit_time: string;
  overall_notes?: string | null;
  total_items: number;
  passed_items: number;
  failed_items: number;
  needs_attention_items: number;
  not_checked_items: number;
  score_percentage: string;
  score_label: BranchAuditScoreLabel;
  status: BranchAuditStatus;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_notes?: string | null;
  created_at: string;
};

export type BranchAuditDetail = BranchAuditRead & {
  answers: BranchAuditAnswerRead[];
  section_notes: BranchAuditSectionNoteRead[];
};

export type BranchAuditListResponse = {
  items: BranchAuditRead[];
  total: number;
  limit: number;
  offset: number;
};

export type BranchAuditFilters = {
  branch_id?: string;
  status?: BranchAuditStatus;
  score_label?: BranchAuditScoreLabel;
  date_from?: string;
  date_to?: string;
  limit?: number;
  offset?: number;
};

export type BranchAuditStatusUpdateRequest = {
  status: BranchAuditStatus;
  review_notes?: string | null;
};
