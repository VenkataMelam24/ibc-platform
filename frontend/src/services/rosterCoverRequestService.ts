import { getToken } from "./authService";
import type { RosterWeek } from "../types/roster";
import type {
  CoverRequestDecision,
  RosterCrossBranchCandidates,
  RosterCrossBranchRequestCreateResponse,
  RosterCrossBranchRequestPayload,
  RosterCoverRequest,
  RosterCoverRequestList,
  RosterReplacementCandidates,
} from "../types/rosterCoverRequest";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message =
      errorBody?.detail?.message ??
      errorBody?.detail ??
      errorBody?.message ??
      "Roster cover request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export function getReplacementCandidates(
  branchId: string,
  entryId: string,
): Promise<RosterReplacementCandidates> {
  return request<RosterReplacementCandidates>(
    `/api/roster/${branchId}/entries/${entryId}/replacement-candidates`,
  );
}


export function getCrossBranchCandidates(
  branchId: string,
  params: {
    weekStart: string;
    dayOfWeek: string;
    roleName: string;
    shiftStart: string;
    shiftEnd: string;
  },
): Promise<RosterCrossBranchCandidates> {
  const query = new URLSearchParams({
    week_start: params.weekStart,
    day_of_week: params.dayOfWeek,
    role_name: params.roleName,
    shift_start: params.shiftStart,
    shift_end: params.shiftEnd,
  });
  return request<RosterCrossBranchCandidates>(
    `/api/roster/${branchId}/cross-branch-candidates?${query}`,
  );
}


export function replaceRosterEntry(
  branchId: string,
  entryId: string,
  replacementStaffId: string,
  reason: string,
): Promise<RosterWeek> {
  return request<RosterWeek>(`/api/roster/${branchId}/entries/${entryId}/replace`, {
    method: "POST",
    body: JSON.stringify({
      replacement_staff_id: replacementStaffId,
      reason,
    }),
  });
}


export function createCoverRequest(
  branchId: string,
  entryId: string,
  requestedStaffId: string,
  reason: string,
): Promise<RosterCoverRequest> {
  return request<RosterCoverRequest>(
    `/api/roster/${branchId}/entries/${entryId}/cover-requests`,
    {
      method: "POST",
      body: JSON.stringify({
        requested_staff_id: requestedStaffId,
        reason,
      }),
    },
  );
}


export function createCrossBranchRequest(
  branchId: string,
  payload: RosterCrossBranchRequestPayload,
): Promise<RosterCrossBranchRequestCreateResponse> {
  return request<RosterCrossBranchRequestCreateResponse>(
    `/api/roster/${branchId}/cross-branch-requests`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}


export function listCoverRequests(): Promise<RosterCoverRequestList> {
  return request<RosterCoverRequestList>("/api/roster/cover-requests");
}


export function respondCoverRequest(
  requestId: string,
  decision: CoverRequestDecision,
  note = "",
): Promise<RosterCoverRequest> {
  return request<RosterCoverRequest>(
    `/api/roster/cover-requests/${requestId}/respond`,
    {
      method: "POST",
      body: JSON.stringify({ decision, note: note.trim() || null }),
    },
  );
}
