import { getToken } from "./authService";
import type {
  RosterAvailability,
  RosterCrossBranchEntryInput,
  RosterDeleteResponse,
  RosterEntryInput,
  RosterAttendanceResponse,
  RosterPublishedUpdateResponse,
  RosterPublishResponse,
  RosterSaveUpdateDraftResponse,
  RosterStaff,
  RosterWeek,
  StaffRosterWeek,
  ShiftConfigItem,
  ShiftConfigUpdateItem,
} from "../types/roster";


const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Unable to reach the server. Please try again.");
  }

  const rawBody = await response.text();
  let parsedBody: unknown = null;
  if (rawBody) {
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    const errorBody = parsedBody as
      | { detail?: { message?: string } | string; message?: string }
      | null;
    const detail = errorBody?.detail;
    const detailMessage =
      typeof detail === "string" ? detail : detail?.message;
    const textBody = rawBody.trim();
    const message =
      detailMessage ??
      errorBody?.message ??
      (textBody && !textBody.startsWith("<") ? textBody : undefined) ??
      "Roster request failed";
    throw new Error(message);
  }

  if (parsedBody === null) {
    throw new Error("Roster request returned an invalid response.");
  }
  return parsedBody as T;
}


export function getShiftConfig(branchId: string): Promise<ShiftConfigItem[]> {
  return request<ShiftConfigItem[]>(`/api/roster/shift-config/${branchId}`);
}


export function saveShiftConfig(
  branchId: string,
  items: ShiftConfigUpdateItem[],
): Promise<ShiftConfigItem[]> {
  return request<ShiftConfigItem[]>(`/api/roster/shift-config/${branchId}`, {
    method: "PUT",
    body: JSON.stringify({ items }),
  });
}


export function getRoster(
  branchId: string,
  weekStart: string,
): Promise<RosterWeek> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<RosterWeek>(`/api/roster/${branchId}?${query}`);
}


export function saveDraftRoster(
  branchId: string,
  weekStart: string,
  entries: RosterEntryInput[],
  crossBranchEntries: RosterCrossBranchEntryInput[] = [],
): Promise<RosterWeek> {
  return request<RosterWeek>(`/api/roster/${branchId}`, {
    method: "POST",
    body: JSON.stringify({
      week_start: weekStart,
      entries,
      cross_branch_entries: crossBranchEntries,
    }),
  });
}


export function publishRoster(
  branchId: string,
  weekStart: string,
  confirmWarnings = false,
): Promise<RosterPublishResponse> {
  return request<RosterPublishResponse>(`/api/roster/${branchId}/publish`, {
    method: "POST",
    body: JSON.stringify({
      week_start: weekStart,
      confirm_warnings: confirmWarnings,
    }),
  });
}


export function updatePublishedRoster(
  branchId: string,
  weekStart: string,
  entries: RosterEntryInput[],
  crossBranchEntries: RosterCrossBranchEntryInput[] = [],
  confirmWarnings = false,
  changeReason = "",
): Promise<RosterPublishedUpdateResponse> {
  return request<RosterPublishedUpdateResponse>(`/api/roster/${branchId}/published`, {
    method: "PUT",
    body: JSON.stringify({
      week_start: weekStart,
      entries,
      cross_branch_entries: crossBranchEntries,
      confirm_warnings: confirmWarnings,
      change_reason: changeReason.trim() || null,
    }),
  });
}


export function savePublishedUpdateDraft(
  branchId: string,
  weekStart: string,
  entries: RosterEntryInput[],
  crossBranchEntries: RosterCrossBranchEntryInput[] = [],
  changeReason = "",
): Promise<RosterSaveUpdateDraftResponse> {
  return request<RosterSaveUpdateDraftResponse>(
    `/api/roster/${branchId}/published/update-draft`,
    {
      method: "POST",
      body: JSON.stringify({
        week_start: weekStart,
        entries,
        cross_branch_entries: crossBranchEntries,
        change_reason: changeReason.trim() || null,
      }),
    },
  );
}


export function publishPublishedUpdateDraft(
  branchId: string,
  weekStart: string,
  confirmWarnings = false,
  changeReason = "",
): Promise<RosterPublishedUpdateResponse> {
  return request<RosterPublishedUpdateResponse>(`/api/roster/${branchId}/published`, {
    method: "PUT",
    body: JSON.stringify({
      week_start: weekStart,
      use_update_draft: true,
      confirm_warnings: confirmWarnings,
      change_reason: changeReason.trim() || null,
    }),
  });
}


export function discardPublishedUpdateDraft(
  branchId: string,
  weekStart: string,
): Promise<RosterWeek> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<RosterWeek>(
    `/api/roster/${branchId}/published/update-draft?${query}`,
    { method: "DELETE" },
  );
}


export function deleteRoster(
  branchId: string,
  weekStart: string,
  confirm = false,
  reason = "",
): Promise<RosterDeleteResponse> {
  const query = new URLSearchParams({
    week_start: weekStart,
    confirm: String(confirm),
  });
  if (reason.trim()) {
    query.set("reason", reason.trim());
  }
  return request<RosterDeleteResponse>(`/api/roster/${branchId}?${query}`, {
    method: "DELETE",
  });
}


export function getRosterAvailability(
  branchId: string,
  weekStart: string,
): Promise<RosterAvailability[]> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<RosterAvailability[]>(
    `/api/roster/${branchId}/availability?${query}`,
  );
}


export function getRosterStaff(branchId: string): Promise<RosterStaff[]> {
  return request<RosterStaff[]>(`/api/roster/staff/${branchId}`);
}


export function getMyPublishedRoster(weekStart: string): Promise<StaffRosterWeek> {
  const query = new URLSearchParams({ week_start: weekStart });
  return request<StaffRosterWeek>(`/api/staff/me/roster?${query}`);
}


export function getBranchRosterAttendance(
  branchId: string,
  date?: string,
): Promise<RosterAttendanceResponse> {
  const query = new URLSearchParams();
  if (date) {
    query.set("date", date);
  }
  const suffix = query.toString() ? `?${query}` : "";
  return request<RosterAttendanceResponse>(
    `/api/roster/${branchId}/attendance${suffix}`,
  );
}
