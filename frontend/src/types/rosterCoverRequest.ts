import type { DayOfWeek, RosterEntry, RosterRole } from "./roster";


export type RosterReplacementEntry = {
  id: string;
  branch_id: string;
  branch_name: string;
  week_start: string;
  day_of_week: DayOfWeek;
  role_name: string;
  current_staff_id: string;
  current_staff_name: string;
  shift_start: string;
  shift_end: string;
};

export type RosterReplacementCandidate = {
  staff_id: string;
  staff_name: string;
  email: string;
  role_label: string;
  branch_id?: string | null;
  branch_name?: string | null;
  home_branch_id?: string | null;
  home_branch_name?: string | null;
  trained_areas?: string[];
  trained_area?: string | null;
  employment_type?: string | null;
  availability_start: string;
  availability_end: string;
  already_scheduled: boolean;
  conflict_reason?: string | null;
  requires_request: boolean;
};

export type RosterReplacementCandidates = {
  entry: RosterReplacementEntry;
  same_branch_candidates: RosterReplacementCandidate[];
  other_branch_candidates: RosterReplacementCandidate[];
};

export type RosterCrossBranchCandidates = {
  candidates: RosterReplacementCandidate[];
};

export type RosterCrossBranchRequestCreateResponse = {
  cover_request: RosterCoverRequest;
  pending_roster_entry: RosterEntry;
};

export type RosterCrossBranchRequestPayload = {
  requested_staff_id: string;
  week_start: string;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  shift_start: string;
  shift_end: string;
  reason?: string | null;
};

export type CoverRequestDecision = "APPROVED" | "REJECTED";

export type RosterCoverRequest = {
  id: string;
  source_branch_id: string;
  source_branch_name: string;
  target_branch_id: string;
  target_branch_name: string;
  roster_entry_id: string;
  requested_staff_id: string;
  requested_staff_name: string;
  requested_staff_role_label?: string | null;
  requested_staff_is_home_manager?: boolean;
  original_staff_id: string;
  original_staff_name: string;
  role_name: string;
  week_start: string;
  day_of_week: DayOfWeek;
  shift_start: string;
  shift_end: string;
  reason?: string | null;
  requested_by_id: string;
  requested_by_name: string;
  status: string;
  staff_decision?: CoverRequestDecision | null;
  staff_decision_at?: string | null;
  staff_decision_note?: string | null;
  home_manager_decision?: CoverRequestDecision | null;
  home_manager_decision_by?: string | null;
  home_manager_decision_by_name?: string | null;
  home_manager_decision_at?: string | null;
  home_manager_decision_note?: string | null;
  ops_decision?: CoverRequestDecision | null;
  ops_decision_by?: string | null;
  ops_decision_by_name?: string | null;
  ops_decision_at?: string | null;
  ops_decision_note?: string | null;
  applied_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type RosterCoverRequestList = {
  items: RosterCoverRequest[];
};
