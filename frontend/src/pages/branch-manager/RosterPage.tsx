import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  deleteRoster,
  discardPublishedUpdateDraft,
  getRoster,
  getRosterAvailability,
  getRosterStaff,
  getShiftConfig,
  publishPublishedUpdateDraft,
  publishRoster,
  savePublishedUpdateDraft,
  saveDraftRoster,
  saveShiftConfig,
  updatePublishedRoster,
} from "../../services/rosterService";
import {
  createCoverRequest,
  getCrossBranchCandidates,
  getReplacementCandidates,
  replaceRosterEntry,
} from "../../services/rosterCoverRequestService";
import type {
  RosterReplacementCandidate,
  RosterReplacementCandidates,
} from "../../types/rosterCoverRequest";
import type {
  DayOfWeek,
  RosterAvailability,
  RosterCrossBranchEntryInput,
  RosterEntry,
  RosterEntryInput,
  RosterRole,
  RosterStaff,
  RosterStatus,
  RosterValidationIssue,
  RosterWeek,
  ShiftConfigItem,
  ShiftConfigUpdateItem,
} from "../../types/roster";
import { formatBerlinDateOnly, formatBerlinWeekRange, getBerlinToday, getBerlinWeekStartMonday } from "../../utils/dateTime";


const DAYS: Array<{ key: DayOfWeek; label: string; short: string }> = [
  { key: "MON", label: "Monday", short: "Mon" },
  { key: "TUE", label: "Tuesday", short: "Tue" },
  { key: "WED", label: "Wednesday", short: "Wed" },
  { key: "THU", label: "Thursday", short: "Thu" },
  { key: "FRI", label: "Friday", short: "Fri" },
  { key: "SAT", label: "Saturday", short: "Sat" },
  { key: "SUN", label: "Sunday", short: "Sun" },
];
const ROLES: RosterRole[] = [
  "Kitchen Chef",
  "Kitchen Helper",
  "Front of House",
  "Runner",
];
const TABLE_ROLES: RosterRole[] = [
  "Kitchen Chef",
  "Kitchen Helper",
  "Front of House",
  "Runner",
];
const MANDATORY_ROLES: RosterRole[] = [
  "Kitchen Chef",
  "Kitchen Helper",
  "Front of House",
];

type AssignmentRow = {
  localId: string;
  entry_id?: string;
  status?: RosterEntry["status"];
  cross_branch_request_id?: string | null;
  cross_branch_status?: string | null;
  cross_branch_home_branch_name?: string | null;
  cross_branch_staff_decision?: string | null;
  cross_branch_home_manager_decision?: string | null;
  day_of_week: DayOfWeek;
  role_name: RosterRole;
  staff_id: string;
  staff_name?: string;
  shift_start: string;
  shift_end: string;
};

type AssignmentAvailabilityStatus =
  | "VALID"
  | "NOT_SUBMITTED"
  | "UNAVAILABLE"
  | "PARTIAL_TIME"
  | "UNKNOWN";

type AssignmentAvailabilityResult = {
  status: AssignmentAvailabilityStatus;
  message: string;
};

type CrossBranchSearch = {
  day: DayOfWeek;
  entryId?: string;
  role: RosterRole;
  shiftStart: string;
  shiftEnd: string;
};

type CrossBranchSelection = {
  candidate: RosterReplacementCandidate;
  reason: string | null;
};


export default function RosterPage() {
  const {
    assignedBranches,
    branchError,
    isLoadingBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [searchParams] = useSearchParams();
  const [weekStart, setWeekStart] = useState(nextRosterWeekStartIso());
  const [shiftConfig, setShiftConfig] = useState<ShiftConfigItem[]>([]);
  const [rosterWeek, setRosterWeek] = useState<RosterWeek | null>(null);
  const [staff, setStaff] = useState<RosterStaff[]>([]);
  const [availability, setAvailability] = useState<RosterAvailability[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [activeRosterTab, setActiveRosterTab] = useState<"builder" | "view">(
    () => getRequestedRosterTab(searchParams) ?? "view",
  );
  const [isRosterActionsOpen, setIsRosterActionsOpen] = useState(false);
  const [isShiftConfigOpen, setIsShiftConfigOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [backendIssues, setBackendIssues] = useState<RosterValidationIssue[]>([]);
  const [pendingPublishConfirm, setPendingPublishConfirm] = useState(false);
  const [pendingPublishedUpdateConfirm, setPendingPublishedUpdateConfirm] =
    useState(false);
  const [pendingPublishedDraftConfirm, setPendingPublishedDraftConfirm] =
    useState(false);
  const [showUnavailableStaff, setShowUnavailableStaff] = useState(false);
  const [replacementEntryId, setReplacementEntryId] = useState<string | null>(null);
  const [crossBranchSearch, setCrossBranchSearch] =
    useState<CrossBranchSearch | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isEditingPublished, setIsEditingPublished] = useState(false);
  const [originalPublishedEntries, setOriginalPublishedEntries] = useState<RosterEntry[]>(
    [],
  );
  const [publishedEditReason, setPublishedEditReason] = useState("");
  const rosterActionsRef = useRef<HTMLDivElement | null>(null);

  const selectedBranchName = selectedBranch?.branch_name ?? "Selected branch";
  const isPublished = rosterWeek?.status === "PUBLISHED";
  const updateDraftEntries = rosterWeek?.update_draft_entries ?? [];
  const hasUpdateDraft = Boolean(rosterWeek?.has_update_draft && updateDraftEntries.length);
  const hasAnyRosterEntries = Boolean(
    rosterWeek?.entries.length || rosterWeek?.update_draft_entries?.length,
  );
  const hasRosterHeaderActions = Boolean(selectedBranchId);
  const isRosterLocked = isPublished && !isEditingPublished;
  const activeRolesByDay = useMemo(
    () => activeRolesForConfig(shiftConfig),
    [shiftConfig],
  );
  const clientIssues = useMemo(
    () => validateClientRoster(assignments, staff, availability, activeRolesByDay),
    [activeRolesByDay, assignments, availability, staff],
  );
  const visibleIssues = backendIssues.length ? backendIssues : clientIssues;
  const hasClientErrors = clientIssues.some((issue) => issue.level === "ERROR");
  const hasClientWarnings = clientIssues.some((issue) => issue.level === "WARNING");
  const summary = useMemo(() => buildWeeklySummary(assignments, staff), [assignments, staff]);
  const hasAssignments = assignments.some((row) => row.staff_id);
  const changedRowIds = useMemo(
    () =>
      isEditingPublished
        ? changedAssignmentRowIds(assignments, originalPublishedEntries)
        : new Set<string>(),
    [assignments, isEditingPublished, originalPublishedEntries],
  );
  const publishedChangeSummary = useMemo(
    () => buildPublishedChangeSummary(originalPublishedEntries, assignments),
    [assignments, originalPublishedEntries],
  );
  const publishedDraftChangeSummary = useMemo(
    () => buildPublishedChangeSummary(
      originalPublishedEntries,
      rowsFromEntries(updateDraftEntries),
    ),
    [originalPublishedEntries, updateDraftEntries],
  );

  useEffect(() => {
    const queryBranchId = searchParams.get("branchId");
    if (
      queryBranchId &&
      assignedBranches.some((branch) => branch.branch_id === queryBranchId)
    ) {
      setSelectedBranchId(queryBranchId);
    }

    const queryWeekStart = searchParams.get("week_start");
    if (queryWeekStart) {
      setWeekStart((current) => {
        const normalized = getMondayIso(queryWeekStart);
        return current === normalized ? current : normalized;
      });
    }

    const requestedTab = getRequestedRosterTab(searchParams);
    if (requestedTab) {
      setActiveRosterTab(requestedTab);
    }
  }, [assignedBranches, searchParams, setSelectedBranchId]);

  useEffect(() => {
    if (!selectedBranchId) return;
    void loadRosterData();
  }, [selectedBranchId, weekStart]);

  useEffect(() => {
    if (!isRosterActionsOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (
        rosterActionsRef.current &&
        event.target instanceof Node &&
        !rosterActionsRef.current.contains(event.target)
      ) {
        setIsRosterActionsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isRosterActionsOpen]);

  async function loadRosterData() {
    if (!selectedBranchId) return;
    const apiWeekStart = getMondayIso(weekStart);
    if (apiWeekStart !== weekStart) {
      setWeekStart(apiWeekStart);
      return;
    }
    setIsLoading(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const [configResponse, rosterResponse, staffResponse, availabilityResponse] =
        await Promise.all([
          getShiftConfig(selectedBranchId),
          getRoster(selectedBranchId, apiWeekStart),
          getRosterStaff(selectedBranchId),
          getRosterAvailability(selectedBranchId, apiWeekStart),
        ]);
      const completeConfig = ensureShiftConfig(configResponse);
      setShiftConfig(completeConfig);
      setRosterWeek(rosterResponse);
      setOriginalPublishedEntries(
        rosterResponse.status === "PUBLISHED" ? rosterResponse.entries : [],
      );
      setIsEditingPublished(false);
      setPublishedEditReason("");
      setPendingPublishedUpdateConfirm(false);
      setPendingPublishedDraftConfirm(false);
      setStaff(staffResponse);
      setAvailability(availabilityResponse);
      setAssignments(
        rosterResponse.entries.length
          ? mergeRowsWithConfig(rowsFromEntries(rosterResponse.entries), completeConfig)
          : scaffoldRows(completeConfig),
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load roster.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSaveShiftConfig() {
    if (!selectedBranchId || isPublished) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const payload: ShiftConfigUpdateItem[] = ensureShiftConfig(shiftConfig).map((item) => ({
        role_name: item.role_name,
        day_type: item.day_type,
        default_start_time: toInputTime(item.default_start_time),
        default_end_time: toInputTime(item.default_end_time),
        is_active: item.is_active,
      }));
      const nextConfig = await saveShiftConfig(selectedBranchId, payload);
      const completeConfig = ensureShiftConfig(nextConfig);
      setShiftConfig(completeConfig);
      setAssignments((current) => mergeRowsWithConfig(current, completeConfig));
      setIsShiftConfigOpen(false);
      setMessage("Shift times saved.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save shift times.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveDraft() {
    if (!selectedBranchId || isPublished) return;
    const apiWeekStart = getMondayIso(weekStart);
    setIsSaving(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await saveDraftRoster(
        selectedBranchId,
        apiWeekStart,
        entriesFromRows(assignments),
        crossBranchEntriesFromRows(assignments),
      );
      setRosterWeek(response);
      setAssignments(
        response.entries.length
          ? mergeRowsWithConfig(rowsFromEntries(response.entries), shiftConfig)
          : scaffoldRows(shiftConfig),
      );
      setMessage("Draft roster saved.");
    } catch (caughtError) {
      const fallbackMessage = "Failed to save draft. Please try again.";
      setError(
        caughtError instanceof Error
          ? caughtError.message || fallbackMessage
          : fallbackMessage,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handlePublish(confirmWarnings = false) {
    if (!selectedBranchId || isPublished || hasClientErrors) return;
    if (!confirmWarnings && hasClientWarnings) {
      setPendingPublishConfirm(true);
      return;
    }
    setIsPublishing(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await publishRoster(
        selectedBranchId,
        getMondayIso(weekStart),
        confirmWarnings,
      );
      if (response.validation_issues.length && response.status !== "PUBLISHED") {
        setBackendIssues(response.validation_issues);
        if (
          response.validation_issues.some((issue) => issue.level === "WARNING") &&
          !response.validation_issues.some((issue) => issue.level === "ERROR")
        ) {
          setPendingPublishConfirm(true);
        }
        return;
      }
      setRosterWeek((current) =>
        current
          ? {
              ...current,
              status: "PUBLISHED",
              entries: response.entries,
            }
          : current,
      );
      setAssignments(rowsFromEntries(response.entries));
      setMessage("Roster published. Staff have been notified.");
      setPendingPublishConfirm(false);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to publish roster.",
      );
    } finally {
      setIsPublishing(false);
    }
  }

  function startEditingPublishedRoster() {
    if (!rosterWeek || rosterWeek.status !== "PUBLISHED") return;
    setOriginalPublishedEntries(rosterWeek.entries);
    if (rosterWeek.update_draft_entries?.length) {
      setAssignments(rowsFromEntries(rosterWeek.update_draft_entries));
    } else {
      setAssignments(rowsFromEntries(rosterWeek.entries));
    }
    setIsEditingPublished(true);
    setPublishedEditReason("");
    setMessage("");
    setError("");
    setBackendIssues([]);
  }

  async function cancelPublishedEditing() {
    const changedRows = changedAssignmentRowIds(assignments, originalPublishedEntries);
    if (
      changedRows.size &&
      !window.confirm(
        "Leave edit mode and discard unsaved local changes? Saved draft changes will remain available.",
      )
    ) {
      return;
    }
    setIsEditingPublished(false);
    setPublishedEditReason("");
    setPendingPublishedUpdateConfirm(false);
    setBackendIssues([]);
    if (originalPublishedEntries.length) {
      setAssignments(rowsFromEntries(originalPublishedEntries));
    } else {
      await loadRosterData();
    }
  }

  async function handleSavePublishedDraftChanges() {
    if (!selectedBranchId || !isPublished || !isEditingPublished) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await savePublishedUpdateDraft(
        selectedBranchId,
        getMondayIso(weekStart),
        entriesFromRows(assignments),
        crossBranchEntriesFromRows(assignments),
        publishedEditReason,
      );
      setBackendIssues(response.validation_issues);
      if (response.validation_issues.some((issue) => issue.level === "ERROR")) {
        return;
      }
      setRosterWeek((current) =>
        current
          ? {
              ...current,
              has_update_draft: true,
              update_draft_entries: response.entries,
            }
          : current,
      );
      setAssignments(rowsFromEntries(response.entries));
      setMessage("Draft changes saved. Staff were not notified.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save draft changes.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handlePublishUpdates(confirmWarnings = false, confirmed = false) {
    if (!selectedBranchId || !isPublished || !isEditingPublished || hasClientErrors) return;
    if (!confirmed) {
      setPendingPublishedUpdateConfirm(true);
      return;
    }
    if (!confirmWarnings && hasClientWarnings) {
      setPendingPublishedUpdateConfirm(true);
      return;
    }
    setIsPublishing(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await updatePublishedRoster(
        selectedBranchId,
        getMondayIso(weekStart),
        entriesFromRows(assignments),
        crossBranchEntriesFromRows(assignments),
        confirmWarnings,
        publishedEditReason,
      );
      if (response.validation_issues.length) {
        setBackendIssues(response.validation_issues);
        if (
          response.validation_issues.some((issue) => issue.level === "WARNING") &&
          !response.validation_issues.some((issue) => issue.level === "ERROR")
        ) {
          setPendingPublishedUpdateConfirm(true);
        }
        return;
      }
      setRosterWeek((current) =>
        current
          ? {
              ...current,
              status: "PUBLISHED",
              entries: response.entries,
              has_update_draft: false,
              update_draft_entries: [],
            }
          : current,
      );
      setAssignments(rowsFromEntries(response.entries));
      setOriginalPublishedEntries(response.entries);
      setIsEditingPublished(false);
      setPublishedEditReason("");
      setPendingPublishedUpdateConfirm(false);
      setMessage(`Roster updated. ${response.notifications_sent ?? 0} staff notified.`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update published roster.",
      );
    } finally {
      setIsPublishing(false);
    }
  }

  async function handlePublishSavedDraft(confirmWarnings = false, confirmed = false) {
    if (!selectedBranchId || !isPublished || !hasUpdateDraft) return;
    if (!confirmed) {
      setPendingPublishedDraftConfirm(true);
      return;
    }
    setIsPublishing(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await publishPublishedUpdateDraft(
        selectedBranchId,
        getMondayIso(weekStart),
        confirmWarnings,
        publishedEditReason,
      );
      if (response.validation_issues.length) {
        setBackendIssues(response.validation_issues);
        if (
          response.validation_issues.some((issue) => issue.level === "WARNING") &&
          !response.validation_issues.some((issue) => issue.level === "ERROR")
        ) {
          setPendingPublishedDraftConfirm(true);
        }
        return;
      }
      setRosterWeek((current) =>
        current
          ? {
              ...current,
              status: "PUBLISHED",
              entries: response.entries,
              has_update_draft: false,
              update_draft_entries: [],
            }
          : current,
      );
      setAssignments(rowsFromEntries(response.entries));
      setOriginalPublishedEntries(response.entries);
      setIsEditingPublished(false);
      setPublishedEditReason("");
      setPendingPublishedDraftConfirm(false);
      setMessage(`Roster updated. ${response.notifications_sent ?? 0} staff notified.`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to publish draft changes.",
      );
    } finally {
      setIsPublishing(false);
    }
  }

  async function handleDiscardPublishedDraft() {
    if (!selectedBranchId || !hasUpdateDraft) return;
    if (!window.confirm("Discard unpublished roster changes?")) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await discardPublishedUpdateDraft(
        selectedBranchId,
        getMondayIso(weekStart),
      );
      setRosterWeek(response);
      setAssignments(rowsFromEntries(response.entries));
      setOriginalPublishedEntries(response.entries);
      setIsEditingPublished(false);
      setPublishedEditReason("");
      setPendingPublishedDraftConfirm(false);
      setMessage("Draft changes discarded.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to discard draft changes.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteRoster(confirm: boolean, reason: string) {
    if (!selectedBranchId) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    setBackendIssues([]);
    try {
      const response = await deleteRoster(
        selectedBranchId,
        getMondayIso(weekStart),
        confirm,
        reason,
      );
      setIsDeleteModalOpen(false);
      setIsEditingPublished(false);
      setPendingPublishConfirm(false);
      setPendingPublishedUpdateConfirm(false);
      setPendingPublishedDraftConfirm(false);
      await loadRosterData();
      setMessage(response.message || "Roster deleted.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to delete roster.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleCrossBranchCandidateSelected(
    selection: CrossBranchSelection,
    successMessage: string,
  ) {
    if (!crossBranchSearch) return;
    const pendingRow: AssignmentRow = {
      localId: crypto.randomUUID(),
      day_of_week: crossBranchSearch.day,
      role_name: crossBranchSearch.role,
      staff_id: selection.candidate.staff_id,
      staff_name: selection.candidate.staff_name,
      shift_start: toInputTime(crossBranchSearch.shiftStart),
      shift_end: toInputTime(crossBranchSearch.shiftEnd),
      status: "CROSS_BRANCH_PENDING",
      cross_branch_request_id: null,
      cross_branch_status: "PENDING",
      cross_branch_home_branch_name:
        selection.candidate.home_branch_name ??
        selection.candidate.branch_name ??
        null,
      cross_branch_staff_decision: null,
      cross_branch_home_manager_decision: null,
    };
    setAssignments((current) => {
      let replacedEmptyCell = false;
      const nextRows = current.map((row) => {
        if (
          !replacedEmptyCell &&
          !row.staff_id &&
          row.day_of_week === pendingRow.day_of_week &&
          row.role_name === pendingRow.role_name &&
          toInputTime(row.shift_start) === toInputTime(pendingRow.shift_start) &&
          toInputTime(row.shift_end) === toInputTime(pendingRow.shift_end)
        ) {
          replacedEmptyCell = true;
          return pendingRow;
        }
        return row;
      });
      return replacedEmptyCell ? nextRows : [...nextRows, pendingRow];
    });
    setCrossBranchSearch(null);
    setBackendIssues([]);
    setMessage(successMessage);
  }

  function updateAssignment(localId: string, patch: Partial<AssignmentRow>) {
    setAssignments((current) =>
      current.map((row) => (row.localId === localId ? { ...row, ...patch } : row)),
    );
    setBackendIssues([]);
  }

  function handleShiftConfigChange(items: ShiftConfigItem[]) {
    const completeConfig = ensureShiftConfig(items);
    setShiftConfig(completeConfig);
    setAssignments((current) => mergeRowsWithConfig(current, completeConfig));
  }

  function addAssignment(day: DayOfWeek, role: RosterRole) {
    const config = configForRoleDay(shiftConfig, day, role);
    setAssignments((current) => [
      ...current,
      {
        localId: crypto.randomUUID(),
        day_of_week: day,
        role_name: role,
        staff_id: "",
        shift_start: toInputTime(config?.default_start_time ?? "15:00"),
        shift_end: toInputTime(config?.default_end_time ?? "22:00"),
      },
    ]);
  }

  function removeAssignment(localId: string) {
    setAssignments((current) => {
      const targetRow = current.find((row) => row.localId === localId);
      if (!targetRow) return current;

      const siblingRows = current.filter(
        (row) =>
          row.day_of_week === targetRow.day_of_week &&
          row.role_name === targetRow.role_name,
      );

      if (siblingRows.length <= 1) {
        return current.map((row) =>
          row.localId !== localId
            ? row
            : {
                ...row,
                entry_id: undefined,
                status: undefined,
                cross_branch_request_id: null,
                cross_branch_status: null,
                cross_branch_home_branch_name: null,
                cross_branch_staff_decision: null,
                cross_branch_home_manager_decision: null,
                staff_id: "",
                staff_name: undefined,
              },
        );
      }

      return current.filter((row) => row.localId !== localId);
    });
    setBackendIssues([]);
  }

  async function handleReplacementApplied(nextRoster: RosterWeek, successMessage: string) {
    setRosterWeek(nextRoster);
    setAssignments(rowsFromEntries(nextRoster.entries));
    setMessage(successMessage);
    setReplacementEntryId(null);
    await loadRosterData();
  }

  function shiftWeek(delta: number) {
    const date = parseIsoDate(getMondayIso(weekStart));
    date.setDate(date.getDate() + delta * 7);
    setWeekStart(getMondayIso(date));
  }

  if (isLoadingBranches) {
    return <PageSkeleton />;
  }

  if (!assignedBranches.length) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-black text-gray-900">No branch assigned yet.</h1>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          {branchError || "Please contact IBC Admin."}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_auto] lg:items-center sm:p-6">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
              ROSTER
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-black tracking-tight text-[#111827]">
                Weekly Roster
              </h1>
              <StatusPill status={rosterWeek?.status ?? "NOT_STARTED"} />
            </div>
            <p className="mt-2 text-sm font-semibold text-gray-500">
              {selectedBranchName}
            </p>
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              <div className="flex items-center rounded-full border border-black/[0.08] bg-white p-1 shadow-sm">
                <button
                  aria-label="Previous week"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-600 transition hover:bg-[#F8F9FA] hover:text-[#C0392B]"
                  type="button"
                  onClick={() => shiftWeek(-1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span className="min-w-[210px] px-4 text-center text-sm font-black text-[#111827]">
                  {formatWeekRange(weekStart)}
                </span>
                <button
                  aria-label="Next week"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-600 transition hover:bg-[#F8F9FA] hover:text-[#C0392B]"
                  type="button"
                  onClick={() => shiftWeek(1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              {assignedBranches.length > 1 ? (
                <select
                  className="h-11 rounded-xl border border-black/[0.08] bg-white px-3 text-sm font-bold text-gray-900 outline-none transition focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
                  value={selectedBranchId}
                  onChange={(event) => setSelectedBranchId(event.target.value)}
                >
                  {assignedBranches.map((branch) => (
                    <option key={branch.branch_id} value={branch.branch_id}>
                      {branch.branch_name}
                    </option>
                  ))}
                </select>
              ) : null}
              {hasRosterHeaderActions ? (
                <div className="relative" ref={rosterActionsRef}>
                  <button
                    aria-expanded={isRosterActionsOpen}
                    aria-label="Roster actions"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-gray-600 shadow-sm transition hover:bg-[#F8F9FA] hover:text-[#111827]"
                    type="button"
                    onClick={() => setIsRosterActionsOpen((current) => !current)}
                  >
                    <MoreHorizontal size={19} />
                  </button>
                  {isRosterActionsOpen ? (
                    <div className="absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-xl border border-black/[0.08] bg-white py-1 shadow-lg">
                      <button
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-black text-[#111827] hover:bg-[#F8F9FA] disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={isLoading}
                        type="button"
                        onClick={() => {
                          setIsRosterActionsOpen(false);
                          setIsShiftConfigOpen(true);
                        }}
                      >
                        <Clock size={15} />
                        Configure Shift Times
                      </button>
                      {isPublished && !isEditingPublished ? (
                        <button
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-black text-[#111827] hover:bg-[#F8F9FA] disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={isLoading}
                          type="button"
                          onClick={() => {
                            setIsRosterActionsOpen(false);
                            startEditingPublishedRoster();
                          }}
                        >
                          <Pencil size={15} />
                          Edit Roster
                        </button>
                      ) : null}
                      {hasAnyRosterEntries ? (
                        <button
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-black text-[#C0392B] hover:bg-[#E74C3C]/10 disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={isLoading || isSaving || isPublishing}
                          type="button"
                          onClick={() => {
                            setIsRosterActionsOpen(false);
                            setIsDeleteModalOpen(true);
                          }}
                        >
                          <Trash2 size={15} />
                          Delete Roster
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
            {!isPublished || isEditingPublished ? (
              <div className="flex flex-wrap gap-2 lg:justify-end">
                {isPublished ? (
                  <>
                    <button
                      className="inline-flex h-12 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isPublishing || isSaving}
                      type="button"
                      onClick={cancelPublishedEditing}
                    >
                      Cancel Editing
                    </button>
                    <button
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isPublishing || isSaving || isLoading || hasClientErrors}
                      type="button"
                      onClick={handleSavePublishedDraftChanges}
                    >
                      <Save size={17} />
                      Save Draft Changes
                    </button>
                    <button
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isPublishing || isSaving || isLoading || hasClientErrors}
                      type="button"
                      onClick={() => handlePublishUpdates(false, false)}
                    >
                      <Send size={17} />
                      Publish Updates
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isSaving || isLoading}
                      type="button"
                      onClick={handleSaveDraft}
                    >
                      <Save size={17} />
                      Save Draft
                    </button>
                    <button
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isPublishing || isLoading || hasClientErrors}
                      type="button"
                      onClick={() => handlePublish(false)}
                    >
                      <Send size={17} />
                      Publish Roster
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <div className="border-t border-black/[0.06] bg-[#F8F9FA] px-5 py-3 sm:px-6">
          <div className="inline-flex rounded-full border border-black/[0.08] bg-white p-1 shadow-sm">
            <button
              aria-pressed={activeRosterTab === "view"}
              className={[
                "h-10 rounded-full px-5 text-sm font-black transition",
                activeRosterTab === "view"
                  ? "bg-[#C0392B] text-white shadow-sm"
                  : "text-gray-700 hover:bg-[#F8F9FA]",
              ].join(" ")}
              type="button"
              onClick={() => setActiveRosterTab("view")}
            >
              Roster View
            </button>
            <button
              aria-pressed={activeRosterTab === "builder"}
              className={[
                "h-10 rounded-full px-5 text-sm font-black transition",
                activeRosterTab === "builder"
                  ? "bg-[#C0392B] text-white shadow-sm"
                  : "text-gray-700 hover:bg-[#F8F9FA]",
              ].join(" ")}
              type="button"
              onClick={() => setActiveRosterTab("builder")}
            >
              Roster Builder
            </button>
          </div>
        </div>
      </header>

      {message ? (
        <p className="rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-black text-[#1F7A43]">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-black text-[#C0392B]">
          {error}
        </p>
      ) : null}
      {isPublished && hasUpdateDraft && !isEditingPublished ? (
        <section className="rounded-2xl border border-[#F39C12]/30 bg-[#F39C12]/10 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-black text-[#8A5A12]">
                You have unpublished roster changes.
              </p>
              <p className="mt-1 text-xs font-bold text-[#8A5A12]/80">
                Staff still see the current published roster until updates are published.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-black text-gray-700 hover:bg-gray-50"
                type="button"
                onClick={startEditingPublishedRoster}
              >
                Continue Editing
              </button>
              <button
                className="min-h-10 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-3 text-xs font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:opacity-50"
                disabled={isPublishing}
                type="button"
                onClick={() => handlePublishSavedDraft(false, false)}
              >
                Publish Draft
              </button>
              <button
                className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-black text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                disabled={isSaving}
                type="button"
                onClick={handleDiscardPublishedDraft}
              >
                Discard Draft
              </button>
            </div>
          </div>
        </section>
      ) : null}
      {isEditingPublished ? (
        <section className="rounded-2xl border border-[#F39C12]/30 bg-[#F39C12]/10 p-4">
          <p className="text-sm font-black text-[#8A5A12]">
            You are editing a published roster. Saving draft will not notify staff.
            Publishing updates will notify affected staff.
          </p>
          <label className="mt-3 block">
            <span className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-[#8A5A12]">
              Reason for update
            </span>
            <input
              className="h-11 w-full rounded-xl border border-[#F39C12]/25 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#C0392B]"
              placeholder="Example: Staff availability changed after publish"
              value={publishedEditReason}
              onChange={(event) => setPublishedEditReason(event.target.value)}
            />
          </label>
        </section>
      ) : null}

      {isLoading ? (
        <PageSkeleton />
      ) : activeRosterTab === "builder" ? (
        <>
          <RosterBuilder
            activeRolesByDay={activeRolesByDay}
            assignments={assignments}
            availability={availability}
            changedRowIds={changedRowIds}
            disabled={isRosterLocked}
            staff={staff}
            shiftConfig={shiftConfig}
            showUnavailableStaff={showUnavailableStaff}
            weekStart={weekStart}
            onShowUnavailableStaffChange={setShowUnavailableStaff}
            onAdd={addAssignment}
            onCrossBranchSearch={setCrossBranchSearch}
            onFindReplacement={setReplacementEntryId}
            onRemove={removeAssignment}
            onUpdate={updateAssignment}
          />
          <WeeklySummary summary={summary} />
          <ValidationPanel hasAssignments={hasAssignments} issues={visibleIssues} />
        </>
      ) : (
        <RosterReadOnlyView
          activeRolesByDay={activeRolesByDay}
          assignments={assignments}
          rosterStatus={rosterWeek?.status ?? "NOT_STARTED"}
          shiftConfig={shiftConfig}
          staff={staff}
          weekStart={weekStart}
        />
      )}

      {pendingPublishConfirm ? (
        <PublishConfirmModal
          isPublishing={isPublishing}
          warningCount={visibleIssues.filter((issue) => issue.level === "WARNING").length}
          onCancel={() => setPendingPublishConfirm(false)}
          onConfirm={() => handlePublish(true)}
        />
      ) : null}
      {pendingPublishedUpdateConfirm ? (
        <PublishedUpdateConfirmModal
          changeSummary={publishedChangeSummary}
          isPublishing={isPublishing}
          warningCount={visibleIssues.filter((issue) => issue.level === "WARNING").length}
          onCancel={() => setPendingPublishedUpdateConfirm(false)}
          onConfirm={() =>
            handlePublishUpdates(
              visibleIssues.some((issue) => issue.level === "WARNING"),
              true,
            )
          }
        />
      ) : null}
      {pendingPublishedDraftConfirm ? (
        <PublishedUpdateConfirmModal
          changeSummary={publishedDraftChangeSummary}
          isPublishing={isPublishing}
          warningCount={visibleIssues.filter((issue) => issue.level === "WARNING").length}
          onCancel={() => setPendingPublishedDraftConfirm(false)}
          onConfirm={() =>
            handlePublishSavedDraft(
              visibleIssues.some((issue) => issue.level === "WARNING"),
              true,
            )
          }
        />
      ) : null}
      {replacementEntryId && selectedBranchId ? (
        <ReplacementModal
          branchId={selectedBranchId}
          entryId={replacementEntryId}
          onClose={() => setReplacementEntryId(null)}
          onRosterUpdated={handleReplacementApplied}
          onSuccess={(successMessage) => {
            setMessage(successMessage);
            setReplacementEntryId(null);
          }}
        />
      ) : null}
      {crossBranchSearch && selectedBranchId ? (
        <CrossBranchCandidatesModal
          assignments={assignments}
          branchId={selectedBranchId}
          search={crossBranchSearch}
          weekStart={getMondayIso(weekStart)}
          onClose={() => setCrossBranchSearch(null)}
          onSelected={handleCrossBranchCandidateSelected}
        />
      ) : null}
      {isDeleteModalOpen ? (
        <DeleteRosterModal
          isDeleting={isSaving}
          isPublished={isPublished}
          weekRange={formatWeekRange(weekStart)}
          onCancel={() => setIsDeleteModalOpen(false)}
          onConfirm={handleDeleteRoster}
        />
      ) : null}
      <ShiftTimesSection
        config={shiftConfig}
        disabled={isPublished || isSaving}
        isOpen={isShiftConfigOpen}
        onConfigChange={handleShiftConfigChange}
        onSave={handleSaveShiftConfig}
        onToggle={() => setIsShiftConfigOpen(false)}
      />
    </div>
  );
}


function ShiftTimesSection({
  config,
  disabled,
  isOpen,
  onConfigChange,
  onSave,
  onToggle,
}: {
  config: ShiftConfigItem[];
  disabled: boolean;
  isOpen: boolean;
  onConfigChange: (items: ShiftConfigItem[]) => void;
  onSave: () => void;
  onToggle: () => void;
}) {
  function updateItem(
    role: RosterRole,
    dayType: "WEEKDAY" | "WEEKEND",
    patch: Partial<ShiftConfigItem>,
  ) {
    onConfigChange(
      config.map((item) =>
        item.role_name === role && item.day_type === dayType
          ? { ...item, ...patch }
          : item,
      ),
    );
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <section className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-2xl">
        <div className="flex flex-col gap-3 border-b border-black/[0.08] p-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#C0392B]/10 text-[#C0392B]">
              <Clock size={21} />
            </span>
            <div className="min-w-0">
              <h2 className="text-xl font-black text-[#111827]">
                Configure Shift Times
              </h2>
              <p className="mt-1 text-sm font-semibold text-[#6B7280]">
                Set default role shift times for this weekly roster.
              </p>
            </div>
          </div>
          <button
            className="inline-flex h-10 items-center justify-center rounded-xl border border-black/[0.08] bg-white px-4 text-sm font-black text-gray-700 hover:bg-[#F8F9FA]"
            type="button"
            onClick={onToggle}
          >
            Cancel
          </button>
        </div>
        <div className="max-h-[calc(90vh-96px)] overflow-y-auto bg-[#F8F9FA] p-5">
          <div className="grid gap-5 xl:grid-cols-2">
            {(["WEEKDAY", "WEEKEND"] as const).map((dayType) => (
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4 shadow-sm" key={dayType}>
                <h3 className="text-xs font-black uppercase tracking-[0.12em] text-[#111827]">
                  {dayType === "WEEKDAY" ? "Weekday Shifts" : "Weekend Shifts"}
                </h3>
                <div className="mt-4 space-y-3">
                  {ROLES.map((role) => {
                    const item = config.find(
                      (row) => row.role_name === role && row.day_type === dayType,
                    );
                    if (!item) return null;
                    return (
                      <div
                        className="grid gap-3 rounded-xl border border-black/[0.08] bg-[#F8F9FA] p-3 sm:grid-cols-[1fr_120px_120px_auto] sm:items-center"
                        key={`${dayType}-${role}`}
                      >
                        <p className="text-sm font-black text-[#111827]">{role}</p>
                        <input
                          className="h-10 rounded-lg border border-black/[0.08] bg-white px-2 text-sm font-bold text-gray-900 outline-none focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
                          disabled={disabled}
                          type="time"
                          value={toInputTime(item.default_start_time)}
                          onChange={(event) =>
                            updateItem(role, dayType, {
                              default_start_time: event.target.value,
                            })
                          }
                        />
                        <input
                          className="h-10 rounded-lg border border-black/[0.08] bg-white px-2 text-sm font-bold text-gray-900 outline-none focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
                          disabled={disabled}
                          type="time"
                          value={toInputTime(item.default_end_time)}
                          onChange={(event) =>
                            updateItem(role, dayType, {
                              default_end_time: event.target.value,
                            })
                          }
                        />
                        {role === "Runner" ? (
                          <label className="inline-flex items-center gap-2 text-xs font-black text-gray-600">
                            <input
                              checked={item.is_active}
                              className="h-4 w-4 accent-[#C0392B]"
                              disabled={disabled}
                              type="checkbox"
                              onChange={(event) =>
                                updateItem(role, dayType, {
                                  is_active: event.target.checked,
                                })
                              }
                            />
                            Include
                          </label>
                        ) : (
                          <span className="text-xs font-bold text-gray-400">Required</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <button
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl border border-[#C0392B]/25 bg-[#C0392B] px-4 text-sm font-black text-white shadow-sm hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={disabled}
            type="button"
            onClick={onSave}
          >
            <Save size={16} />
            Save Shift Times
          </button>
        </div>
      </section>
    </div>
  );
}


function RosterBuilder({
  activeRolesByDay,
  assignments,
  availability,
  changedRowIds,
  disabled,
  staff,
  shiftConfig,
  showUnavailableStaff,
  weekStart,
  onShowUnavailableStaffChange,
  onAdd,
  onCrossBranchSearch,
  onFindReplacement,
  onRemove,
  onUpdate,
}: {
  activeRolesByDay: Map<DayOfWeek, RosterRole[]>;
  assignments: AssignmentRow[];
  availability: RosterAvailability[];
  changedRowIds: Set<string>;
  disabled: boolean;
  staff: RosterStaff[];
  shiftConfig: ShiftConfigItem[];
  showUnavailableStaff: boolean;
  weekStart: string;
  onShowUnavailableStaffChange: (value: boolean) => void;
  onAdd: (day: DayOfWeek, role: RosterRole) => void;
  onCrossBranchSearch: (search: CrossBranchSearch) => void;
  onFindReplacement: (entryId: string) => void;
  onRemove: (localId: string) => void;
  onUpdate: (localId: string, patch: Partial<AssignmentRow>) => void;
}) {
  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-xl font-black text-[#111827]">Roster Builder</h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">
            Assign real branch staff using their submitted availability.
          </p>
        </div>
        <label className="group relative inline-flex cursor-pointer items-center gap-3 rounded-full border border-black/[0.08] bg-white px-4 py-2 shadow-sm">
          <span className="text-sm font-black text-[#111827]">
            Show unavailable staff for emergency overrides
          </span>
          <Info className="text-[#6B7280]" size={15} />
          <span
            className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden max-w-[320px] whitespace-normal rounded-xl border border-gray-200 bg-white px-3 py-3 text-left text-[13px] font-bold leading-5 text-[#111827] shadow-xl group-hover:block"
            role="tooltip"
          >
            By default, only staff available for each shift are shown. Enable this only for emergency overrides. Staff already booked in another branch for the same time are hidden.
          </span>
          <input
            checked={showUnavailableStaff}
            className="sr-only"
            type="checkbox"
            onChange={(event) => onShowUnavailableStaffChange(event.target.checked)}
          />
          <span
            className={[
              "relative h-6 w-11 rounded-full transition",
              showUnavailableStaff ? "bg-[#C0392B]" : "bg-gray-200",
            ].join(" ")}
          >
            <span
              className={[
                "absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition",
                showUnavailableStaff ? "translate-x-5" : "translate-x-0",
              ].join(" ")}
            />
          </span>
        </label>
      </div>
      <RosterTable
        activeRolesByDay={activeRolesByDay}
        assignments={assignments}
        availability={availability}
        changedRowIds={changedRowIds}
        days={DAYS.slice(0, 5)}
        disabled={disabled}
        staff={staff}
        shiftConfig={shiftConfig}
        showUnavailableStaff={showUnavailableStaff}
        title="Weekday · Mon — Fri"
        weekStart={weekStart}
        onAdd={onAdd}
        onCrossBranchSearch={onCrossBranchSearch}
        onFindReplacement={onFindReplacement}
        onRemove={onRemove}
        onUpdate={onUpdate}
      />
      <RosterTable
        activeRolesByDay={activeRolesByDay}
        assignments={assignments}
        availability={availability}
        changedRowIds={changedRowIds}
        days={DAYS.slice(5)}
        disabled={disabled}
        staff={staff}
        shiftConfig={shiftConfig}
        showUnavailableStaff={showUnavailableStaff}
        title="Weekend · Sat — Sun"
        weekStart={weekStart}
        onAdd={onAdd}
        onCrossBranchSearch={onCrossBranchSearch}
        onFindReplacement={onFindReplacement}
        onRemove={onRemove}
        onUpdate={onUpdate}
      />
    </section>
  );
}


function RosterTable({
  activeRolesByDay,
  assignments,
  availability,
  changedRowIds,
  days,
  disabled,
  staff,
  shiftConfig,
  showUnavailableStaff,
  title,
  weekStart,
  onAdd,
  onCrossBranchSearch,
  onFindReplacement,
  onRemove,
  onUpdate,
}: {
  activeRolesByDay: Map<DayOfWeek, RosterRole[]>;
  assignments: AssignmentRow[];
  availability: RosterAvailability[];
  changedRowIds: Set<string>;
  days: typeof DAYS;
  disabled: boolean;
  staff: RosterStaff[];
  shiftConfig: ShiftConfigItem[];
  showUnavailableStaff: boolean;
  title: string;
  weekStart: string;
  onAdd: (day: DayOfWeek, role: RosterRole) => void;
  onCrossBranchSearch: (search: CrossBranchSearch) => void;
  onFindReplacement: (entryId: string) => void;
  onRemove: (localId: string) => void;
  onUpdate: (localId: string, patch: Partial<AssignmentRow>) => void;
}) {
  const roles = TABLE_ROLES.filter((role) =>
    days.some((day) => activeRolesByDay.get(day.key)?.includes(role)),
  );
  const sectionDateRange = formatRosterDateRange(weekStart, days);

  return (
    <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
      <div className="flex flex-col gap-1 border-b border-black/[0.08] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[15px] font-black text-[#111827]">{title}</h3>
          <p className="mt-1 text-xs font-semibold text-[#6B7280]">
            Build assignments by role and day.
          </p>
        </div>
        <p className="text-xs font-black uppercase tracking-[0.12em] text-[#6B7280]">
          {sectionDateRange}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[1180px] border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 h-14 w-[120px] border-b border-r border-black/[0.08] bg-[#F8F9FA] px-4 py-4 text-[11px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
                Day
              </th>
              {roles.map((role) => {
                const config = configForRoleDay(shiftConfig, days[0].key, role);
                return (
                  <th
                    className="h-14 min-w-[250px] border-b border-r border-black/[0.08] bg-[#F8F9FA] px-4 py-4 align-middle"
                    key={role}
                  >
                    <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#111827]">{role}</p>
                    <p className="mt-1 text-[11px] font-black text-[#C0392B]">
                      {formatShiftTime(config)}
                    </p>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const isToday = isRosterDayToday(weekStart, day.key);
              return (
                <tr className="group min-h-[72px]" key={day.key}>
                  <th
                    className={[
                      "sticky left-0 z-10 border-b border-r border-black/[0.08] bg-white py-4 pl-4 pr-3 align-top transition group-hover:bg-[#FAFAFA]",
                      isToday ? "border-l-4 border-l-[#E8B96A]" : "border-l-4 border-l-transparent",
                    ].join(" ")}
                  >
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-black text-[#111827]">{day.label}</p>
                      <p className="text-xs font-bold text-[#6B7280]">
                        {formatRosterDate(weekStart, day.key)}
                      </p>
                      {isToday ? (
                        <span className="mt-1 inline-flex w-fit rounded-full border border-[#E8B96A]/40 bg-[#E8B96A]/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#8A5A12]">
                          Today
                        </span>
                      ) : null}
                    </div>
                  </th>
                  {roles.map((role) => {
                    const isActive = activeRolesByDay.get(day.key)?.includes(role);
                    const rows = assignments.filter(
                      (row) => row.day_of_week === day.key && row.role_name === role,
                    );
                    return (
                      <td
                        className="min-h-[72px] border-b border-r border-black/[0.05] bg-white px-3 py-3 align-top transition group-hover:bg-[#FAFAFA]"
                        key={`${day.key}-${role}`}
                      >
                        {isActive ? (
                          <RosterRoleCell
                            availability={availability}
                            assignments={assignments}
                            changedRowIds={changedRowIds}
                            day={day.key}
                            disabled={disabled}
                            role={role}
                            rows={rows}
                            shiftConfig={shiftConfig}
                            showUnavailableStaff={showUnavailableStaff}
                            staff={staff}
                            onAdd={() => onAdd(day.key, role)}
                            onCrossBranchSearch={onCrossBranchSearch}
                            onFindReplacement={onFindReplacement}
                            onRemove={onRemove}
                            onUpdate={onUpdate}
                          />
                        ) : (
                          <span className="text-xs font-bold text-gray-400">Inactive</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}


function RosterReadOnlyView({
  activeRolesByDay,
  assignments,
  rosterStatus,
  shiftConfig,
  staff,
  weekStart,
}: {
  activeRolesByDay: Map<DayOfWeek, RosterRole[]>;
  assignments: AssignmentRow[];
  rosterStatus: RosterStatus;
  shiftConfig: ShiftConfigItem[];
  staff: RosterStaff[];
  weekStart: string;
}) {
  const hasPreviewAssignments = assignments.some(isPreviewAssignment);
  return (
    <section className="space-y-5">
      {rosterStatus === "DRAFT" ? (
        <div className="rounded-2xl border border-[#F39C12]/30 bg-[#FFF7E5] px-4 py-3 text-sm font-black text-[#8A5A12]">
          Previewing draft roster. Publish to notify staff.
        </div>
      ) : null}

      {!hasPreviewAssignments ? (
        <div className="rounded-2xl border border-black/[0.08] bg-white px-6 py-10 text-center shadow-sm">
          <CalendarDays className="mx-auto text-[#C0392B]" size={38} />
          <h2 className="mt-4 text-lg font-black text-[#111827]">
            No roster to preview for this week.
          </h2>
          <p className="mt-2 text-sm font-semibold text-[#6B7280]">
            Build a roster first, then return to Roster View.
          </p>
        </div>
      ) : (
        <>
          <RosterReadOnlySection
            activeRolesByDay={activeRolesByDay}
            assignments={assignments}
            days={DAYS.slice(0, 5)}
            shiftConfig={shiftConfig}
            staff={staff}
            subtitle={`Mon — Fri · ${formatRosterDateRange(weekStart, DAYS.slice(0, 5))}`}
            title="Weekday Schedule"
            weekStart={weekStart}
          />
          <RosterReadOnlySection
            activeRolesByDay={activeRolesByDay}
            assignments={assignments}
            days={DAYS.slice(5)}
            shiftConfig={shiftConfig}
            staff={staff}
            subtitle={`Sat — Sun · ${formatRosterDateRange(weekStart, DAYS.slice(5))}`}
            title="Weekend Schedule"
            weekStart={weekStart}
          />
        </>
      )}
    </section>
  );
}


function RosterReadOnlySection({
  activeRolesByDay,
  assignments,
  days,
  shiftConfig,
  staff,
  subtitle,
  title,
  weekStart,
}: {
  activeRolesByDay: Map<DayOfWeek, RosterRole[]>;
  assignments: AssignmentRow[];
  days: typeof DAYS;
  shiftConfig: ShiftConfigItem[];
  staff: RosterStaff[];
  subtitle: string;
  title: string;
  weekStart: string;
}) {
  const roles = TABLE_ROLES.filter((role) =>
    days.some((day) => activeRolesByDay.get(day.key)?.includes(role)),
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
      <div className="flex flex-col gap-1 border-b border-black/[0.08] bg-white px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-black text-[#111827]">{title}</h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">{subtitle}</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[1120px] border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr className="h-12 bg-[#111827] text-[#F9FAFB]">
              <th className="w-[150px] border-r border-white/[0.12] px-4 py-3 text-[11px] font-extrabold uppercase tracking-[0.16em]">
                Day
              </th>
              <th className="w-[130px] border-r border-white/[0.12] px-4 py-3 text-[11px] font-extrabold uppercase tracking-[0.16em]">
                Opening
              </th>
              {roles.map((role) => (
                <th
                  className="min-w-[210px] border-r border-white/[0.12] px-4 py-3 text-[11px] font-extrabold uppercase tracking-[0.16em]"
                  key={role}
                >
                  {role}
                </th>
              ))}
            </tr>
            <tr className="bg-[#374151] text-[11px] font-black text-[#E8B96A]">
              <th className="border-r border-white/[0.12] px-4 py-2" />
              <th className="border-r border-white/[0.12] px-4 py-2" />
              {roles.map((role) => {
                const config = configForRoleDay(shiftConfig, days[0].key, role);
                return (
                  <th className="border-r border-white/[0.12] px-4 py-2" key={role}>
                    {formatShiftTime(config)}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr
                className={[
                  "min-h-16 border-b border-black/[0.06]",
                  index % 2 === 0 ? "bg-white" : "bg-[#FAFAFA]",
                ].join(" ")}
                key={day.key}
              >
                <th className="border-b border-r border-black/[0.06] px-4 py-4 align-top">
                  <p className="text-sm font-black text-[#111827]">{day.label}</p>
                  <p className="mt-1 text-xs font-bold text-[#6B7280]">
                    {formatRosterDate(weekStart, day.key)}
                  </p>
                </th>
                <td className="border-b border-r border-black/[0.06] px-4 py-4 align-top text-sm font-black text-[#9CA3AF]">
                  —
                </td>
                {roles.map((role) => {
                  const rows = assignments.filter(
                    (row) =>
                      row.day_of_week === day.key &&
                      row.role_name === role &&
                      isPreviewAssignment(row),
                  );
                  return (
                    <td
                      className="border-b border-r border-black/[0.06] px-4 py-4 align-top"
                      key={`${day.key}-${role}`}
                    >
                      <RosterViewRoleCell role={role} rows={rows} staff={staff} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


function RosterViewRoleCell({
  role,
  rows,
  staff,
}: {
  role: RosterRole;
  rows: AssignmentRow[];
  staff: RosterStaff[];
}) {
  if (!rows.length) {
    return (
      <span className="inline-flex rounded-full border border-dashed border-[#C0392B]/35 bg-[#C0392B]/5 px-3 py-1 text-xs font-black text-[#C0392B]">
        Unfilled
      </span>
    );
  }

  return (
    <div className="space-y-2">
      {rows.map((row) => {
        const staffName =
          row.staff_name ??
          staff.find((item) => item.id === row.staff_id)?.full_name ??
          "Assigned staff";
        const tone = rosterViewRoleTone(role);
        return (
          <div key={row.localId}>
            <span
              className={`inline-flex max-w-full rounded-full px-3 py-1 text-xs font-black ${tone}`}
            >
              <span className="truncate">{staffName}</span>
            </span>
            <p className="mt-1 text-[11px] font-bold text-[#4B5563]">
              {toInputTime(row.shift_start)} — {toInputTime(row.shift_end)}
            </p>
            {row.cross_branch_home_branch_name ? (
              <p className="mt-1 inline-flex rounded-full border border-[#E8B96A]/35 bg-[#E8B96A]/15 px-2 py-0.5 text-[10px] font-black text-[#8A5A12]">
                From {row.cross_branch_home_branch_name}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}


function RosterRoleCell({
  availability,
  assignments,
  changedRowIds,
  day,
  disabled,
  role,
  rows,
  shiftConfig,
  showUnavailableStaff,
  staff,
  onAdd,
  onCrossBranchSearch,
  onFindReplacement,
  onRemove,
  onUpdate,
}: {
  availability: RosterAvailability[];
  assignments: AssignmentRow[];
  changedRowIds: Set<string>;
  day: DayOfWeek;
  disabled: boolean;
  role: RosterRole;
  rows: AssignmentRow[];
  shiftConfig: ShiftConfigItem[];
  showUnavailableStaff: boolean;
  staff: RosterStaff[];
  onAdd: () => void;
  onCrossBranchSearch: (search: CrossBranchSearch) => void;
  onFindReplacement: (entryId: string) => void;
  onRemove: (localId: string) => void;
  onUpdate: (localId: string, patch: Partial<AssignmentRow>) => void;
}) {
  const config = configForRoleDay(shiftConfig, day, role);
  const defaultStart = toInputTime(config?.default_start_time ?? "15:00");
  const defaultEnd = toInputTime(config?.default_end_time ?? "22:00");
  const crossBranchSearchRow = rows.find((row) => row.staff_id) ?? rows[0];
  const crossBranchShiftStart = crossBranchSearchRow?.shift_start ?? defaultStart;
  const crossBranchShiftEnd = crossBranchSearchRow?.shift_end ?? defaultEnd;
  const crossBranchEntryId = crossBranchSearchRow?.entry_id;
  return (
    <div className="min-w-0 space-y-3">
      {rows.map((row) => {
        const selectedStaff = staff.find((item) => item.id === row.staff_id);
        const selectedAvailabilityStatus = row.staff_id
          ? getAssignmentAvailabilityStatus(
              row.staff_id,
              row.day_of_week,
              row.shift_start,
              row.shift_end,
              availability,
              staff,
            )
          : null;
        const hasCustomTime =
          row.shift_start !== defaultStart || row.shift_end !== defaultEnd;
        const hasPublishedConflict =
          disabled &&
          row.entry_id &&
          selectedAvailabilityStatus &&
          selectedAvailabilityStatus.status !== "VALID";
        const isChanged = changedRowIds.has(row.localId);
        const overlappingAssignment = row.staff_id
          ? findOverlappingAssignment(
              assignments,
              row.staff_id,
              row.day_of_week,
              row.shift_start,
              row.shift_end,
              row.localId,
            )
          : null;
        const crossBranchBooking = row.staff_id
          ? findCrossBranchBooking(
              availability,
              row.staff_id,
              row.day_of_week,
              row.shift_start,
              row.shift_end,
            )
          : null;
        const crossBranchRow = isCrossBranchDisplayRow(row);
        const crossBranchPending = row.status === "CROSS_BRANCH_PENDING";
        const crossBranchConfirmed = isCrossBranchConfirmed(row);
        const hasAssignedStaff = Boolean(row.staff_id) || crossBranchRow;
        const staffOptions = staff
          .map((item) => {
            const overlap = findOverlappingAssignment(
              assignments,
              item.id,
              day,
              row.shift_start,
              row.shift_end,
              row.localId,
            );
            const booking = findCrossBranchBooking(
              availability,
              item.id,
              day,
              row.shift_start,
              row.shift_end,
            );
            return {
              booking,
              item,
              overlap,
              status: getAssignmentAvailabilityStatus(
                item.id,
                day,
                row.shift_start,
                row.shift_end,
                availability,
                staff,
              ),
            };
          })
          .filter(
            (option) =>
              option.item.id === row.staff_id ||
              (!option.overlap &&
                !option.booking &&
                (showUnavailableStaff || option.status.status === "VALID")),
          );

        return (
          <div
            className={[
              "group/assignment rounded-xl border p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition",
              crossBranchPending
                ? "border-[#2980B9]/35 bg-[#2980B9]/10"
                : crossBranchConfirmed
                  ? "border-[#27AE60]/30 bg-[#27AE60]/10"
                  : hasAssignedStaff
                    ? "border-black/[0.08] bg-[#F8F9FA]"
                    : disabled
                      ? "border-black/[0.08] bg-white"
                      : "border-dashed border-black/[0.14] bg-white hover:border-[#C0392B]/40",
            ].join(" ")}
            key={row.localId}
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                {crossBranchRow ? (
                  <CrossBranchAssignmentState row={row} />
                ) : (
                  <select
                    className={[
                      "w-full rounded-lg border bg-white px-3 font-bold text-[#111827] outline-none transition focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10",
                      hasAssignedStaff
                        ? "h-9 border-black/[0.08] text-xs"
                        : "h-10 border-dashed border-black/[0.14] text-sm text-[#6B7280]",
                    ].join(" ")}
                    disabled={disabled}
                    value={row.staff_id}
                    onChange={(event) =>
                      onUpdate(row.localId, {
                        staff_id: event.target.value,
                        shift_start: row.staff_id ? row.shift_start : defaultStart,
                        shift_end: row.staff_id ? row.shift_end : defaultEnd,
                      })
                    }
                  >
                    <option value="">+ Assign staff</option>
                    {staffOptions.length === 0 ? (
                      <option disabled value="__none">
                        No available staff for this shift
                      </option>
                    ) : null}
                    {staffOptions.map(({ item, status }) => (
                      <option key={item.id} value={item.id}>
                        {item.full_name}
                        {item.role_label ? ` · ${item.role_label}` : ""} ·{" "}
                        {assignmentStatusLabel(status.status)}
                      </option>
                    ))}
                  </select>
                )}
                {!crossBranchRow && selectedStaff ? (
                  <SelectedStaffState
                    availabilityStatus={selectedAvailabilityStatus}
                    isPublished={disabled}
                    shiftEnd={row.shift_end}
                    shiftStart={row.shift_start}
                    staffName={selectedStaff.full_name}
                  />
                ) : null}
                {hasPublishedConflict ? (
                  <button
                    className="mt-2 inline-flex min-h-8 items-center rounded-lg border border-[#F39C12]/30 bg-[#F39C12]/10 px-3 text-xs font-black text-[#8A5A12] hover:bg-[#F39C12]/15"
                    type="button"
                    onClick={() => onFindReplacement(row.entry_id!)}
                  >
                    Find Replacement
                  </button>
                ) : null}
                {isChanged ? (
                  <p className="mt-2 inline-flex rounded-full border border-[#F39C12]/30 bg-[#F39C12]/10 px-2 py-1 text-[11px] font-black text-[#8A5A12]">
                    Changed
                  </p>
                ) : null}
                {overlappingAssignment ? (
                  <p className="mt-2 rounded-lg border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-2 py-1.5 text-xs font-black text-[#C0392B]">
                    Already assigned at this time
                  </p>
                ) : null}
                {crossBranchBooking ? (
                  <p className="mt-2 rounded-lg border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-2 py-1.5 text-xs font-black text-[#C0392B]">
                    Planned in {crossBranchBooking.branch_name}{" "}
                    {formatBookingStatus(crossBranchBooking.status)}{" "}
                    {toInputTime(crossBranchBooking.shift_start)}-
                    {toInputTime(crossBranchBooking.shift_end)}
                  </p>
                ) : null}
              </div>
              {!disabled ? (
                <button
                  aria-label="Remove assignment"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 opacity-80 transition hover:bg-[#E74C3C]/10 hover:text-[#E74C3C] group-hover/assignment:opacity-100 disabled:cursor-not-allowed disabled:opacity-30"
                  disabled={rows.length === 1 && !hasAssignedStaff}
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onRemove(row.localId);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              ) : null}
            </div>
            {hasCustomTime ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                  className="h-9 rounded-lg border border-black/[0.08] bg-white px-2 text-xs font-bold text-gray-900 outline-none focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
                  disabled={disabled}
                  type="time"
                  value={row.shift_start}
                  onChange={(event) =>
                    onUpdate(row.localId, { shift_start: event.target.value })
                  }
                />
                <input
                  className="h-9 rounded-lg border border-black/[0.08] bg-white px-2 text-xs font-bold text-gray-900 outline-none focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
                  disabled={disabled}
                  type="time"
                  value={row.shift_end}
                  onChange={(event) =>
                    onUpdate(row.localId, { shift_end: event.target.value })
                  }
                />
              </div>
            ) : (
              <p className="mt-2 inline-flex rounded-full bg-white px-2 py-1 text-xs font-black text-[#C0392B]">
                {defaultStart} - {defaultEnd}
              </p>
            )}
          </div>
        );
      })}
      {rows.length === 0 ? (
        disabled ? (
          <div className="flex min-h-[56px] w-full items-center justify-center rounded-xl border border-black/[0.08] bg-white px-3 text-xs font-black text-gray-400">
            Unassigned
          </div>
        ) : (
          <button
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-black/[0.16] bg-white px-3 text-sm font-black text-gray-600 transition hover:border-[#C0392B]/40 hover:text-[#C0392B] disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            onClick={onAdd}
          >
            <Plus size={16} />
            Assign
          </button>
        )
      ) : !disabled ? (
        <button
          className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs font-black text-[#C0392B] transition hover:bg-[#C0392B]/5"
          type="button"
          onClick={onAdd}
        >
          <Plus size={14} />
          Add another
        </button>
      ) : (
        null
      )}
      {!disabled ? (
        <button
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#E8B96A]/40 bg-[#E8B96A]/10 px-2 text-xs font-black text-[#8A5A12] hover:bg-[#E8B96A]/15"
          type="button"
          onClick={() =>
            onCrossBranchSearch({
              day,
              entryId: crossBranchEntryId,
              role,
              shiftEnd: crossBranchShiftEnd,
              shiftStart: crossBranchShiftStart,
            })
          }
        >
          Need staff from another branch?
        </button>
      ) : null}
    </div>
  );
}


function SelectedStaffState({
  availabilityStatus,
  isPublished = false,
  shiftEnd,
  shiftStart,
  staffName,
}: {
  availabilityStatus: AssignmentAvailabilityResult | null;
  isPublished?: boolean;
  shiftEnd: string;
  shiftStart: string;
  staffName: string;
}) {
  const initials = staffName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const displayStatus =
    isPublished && availabilityStatus && availabilityStatus.status !== "VALID"
      ? {
          className: "text-[#B9770E]",
          dotClassName: "bg-[#F39C12]",
          label: "Availability changed after publish",
        }
      : availabilityStatus
        ? {
            label: assignmentStatusLabel(availabilityStatus.status),
            ...assignmentStatusTone(availabilityStatus.status),
          }
        : null;
  const toneClass =
    displayStatus?.dotClassName === "bg-[#27AE60]"
      ? "border-[#27AE60]/20 bg-[#27AE60]/5"
      : displayStatus?.dotClassName === "bg-[#F39C12]"
        ? "border-[#F39C12]/25 bg-[#F39C12]/10"
        : displayStatus?.dotClassName === "bg-[#E74C3C]"
          ? "border-[#E74C3C]/20 bg-[#E74C3C]/10"
          : "border-black/[0.06] bg-white";
  return (
    <div className={`mt-2 flex min-w-0 items-start gap-2 rounded-xl border px-2 py-2 ${toneClass}`}>
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C0392B]/10 text-xs font-black text-[#C0392B]">
        {initials || "S"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-black text-[#111827]">{staffName}</p>
        <p className="mt-0.5 text-[11px] font-bold text-[#6B7280]">
          {toInputTime(shiftStart)} — {toInputTime(shiftEnd)}
        </p>
        {displayStatus ? (
          <p
            className={`mt-1 flex items-center gap-1 text-[11px] font-black ${displayStatus.className}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${displayStatus.dotClassName}`}
            />
            {displayStatus.label}
          </p>
        ) : null}
      </div>
    </div>
  );
}


function CrossBranchAssignmentState({ row }: { row: AssignmentRow }) {
  const isConfirmed = isCrossBranchConfirmed(row);
  const badgeClass = isConfirmed
    ? "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]"
    : "border-[#2980B9]/25 bg-[#2980B9]/10 text-[#1F5F8B]";
  const initials = (row.staff_name ?? "Staff")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <div className="rounded-xl border border-[#2980B9]/25 bg-white px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="flex items-start gap-2">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2980B9]/10 text-xs font-black text-[#1F5F8B]">
          {initials || "S"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-black text-[#111827]">
            {row.staff_name ?? "Cross-branch staff"}
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-[#6B7280]">
            {toInputTime(row.shift_start)} — {toInputTime(row.shift_end)}
          </p>
          {row.cross_branch_home_branch_name ? (
            <p className="mt-1 inline-flex rounded-full bg-[#2980B9]/10 px-2 py-0.5 text-[11px] font-black text-[#1F5F8B]">
              From {row.cross_branch_home_branch_name}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full border px-2 py-1 text-[11px] font-black ${badgeClass}`}>
          {isConfirmed ? "Confirmed" : "Pending approval"}
        </span>
        {!isConfirmed ? (
          <>
            <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] font-black text-gray-600">
              Staff: {row.cross_branch_staff_decision ?? "Pending"}
            </span>
            <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] font-black text-gray-600">
              Home Manager: {row.cross_branch_home_manager_decision ?? "Pending"}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}


function WeeklySummary({
  summary,
}: {
  summary: ReturnType<typeof buildWeeklySummary>;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-xl font-black text-gray-900">Dynamic Weekly Summary</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full border-separate border-spacing-0 overflow-hidden rounded-xl border border-gray-200 text-sm">
          <thead>
            <tr className="bg-gray-50 text-left text-xs font-black uppercase tracking-[0.12em] text-gray-500">
              <th className="border-b border-gray-200 px-4 py-3">Staff</th>
              {DAYS.map((day) => (
                <th className="border-b border-gray-200 px-3 py-3 text-center" key={day.key}>
                  {day.short}
                </th>
              ))}
              <th className="border-b border-gray-200 px-4 py-3 text-right">Hours</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.length === 0 ? (
              <tr>
                <td className="px-4 py-5 text-gray-500" colSpan={9}>
                  Add staff assignments to calculate weekly hours.
                </td>
              </tr>
            ) : (
              summary.rows.map((row) => (
                <tr key={row.staffId}>
                  <td className="border-b border-gray-100 px-4 py-3 font-black text-gray-900">
                    {row.staffName}
                    {row.warning ? (
                      <p
                        className={[
                          "mt-1 text-xs font-bold",
                          row.warningLevel === "WARNING" ? "text-[#B9770E]" : "text-gray-500",
                        ].join(" ")}
                      >
                        {row.warning}
                      </p>
                    ) : null}
                  </td>
                  {DAYS.map((day) => (
                    <td
                      className="border-b border-gray-100 px-3 py-3 text-center font-bold text-gray-700"
                      key={day.key}
                    >
                      {row.days[day.key] ? row.days[day.key].toFixed(1) : "-"}
                    </td>
                  ))}
                  <td className="border-b border-gray-100 px-4 py-3 text-right font-black text-gray-900">
                    {row.total.toFixed(1)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-[#E8B96A]/15 font-black text-gray-900">
              <td className="px-4 py-3">Total</td>
              {DAYS.map((day) => (
                <td className="px-3 py-3 text-center" key={day.key}>
                  {summary.dayTotals[day.key].toFixed(1)}
                </td>
              ))}
              <td className="px-4 py-3 text-right text-[#8A5A12]">
                {summary.grandTotal.toFixed(1)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}


function ValidationPanel({
  hasAssignments,
  issues,
}: {
  hasAssignments: boolean;
  issues: RosterValidationIssue[];
}) {
  const errors = issues.filter((issue) => issue.level === "ERROR");
  const warnings = issues.filter((issue) => issue.level === "WARNING");
  const availabilityErrors = errors.filter(isAvailabilityIssue);
  const availabilityWarnings = warnings.filter(isAvailabilityIssue);
  const otherIssues = issues.filter((issue) => !isAvailabilityIssue(issue));
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <AlertCircle className="text-[#C0392B]" size={20} />
        <h2 className="text-xl font-black text-gray-900">Validation</h2>
      </div>
      {!hasAssignments ? (
        <p className="mt-4 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-black text-gray-600">
          Start assigning staff to see validation.
        </p>
      ) : issues.length === 0 ? (
        <p className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-black text-[#1F7A43]">
          <CheckCircle2 size={17} />
          Roster checks look good.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <IssueGroup issues={availabilityErrors} title="Availability Errors" tone="error" />
          <IssueGroup
            issues={availabilityWarnings}
            title="Availability Warnings"
            tone="warning"
          />
          <IssueGroup
            issues={otherIssues}
            title="Other Checks"
            tone={otherIssues.some((issue) => issue.level === "ERROR") ? "error" : "warning"}
          />
        </div>
      )}
    </section>
  );
}


function isAvailabilityIssue(issue: RosterValidationIssue) {
  return issue.code.includes("AVAILABILITY") || issue.code.includes("UNAVAILABLE");
}


function IssueGroup({
  issues,
  title,
  tone,
}: {
  issues: RosterValidationIssue[];
  title: string;
  tone: "error" | "warning" | "success";
}) {
  const styles = {
    error: "border-[#E74C3C]/25 bg-[#E74C3C]/10 text-[#C0392B]",
    success: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    warning: "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#8A5A12]",
  }[tone];

  return (
    <div>
      <h3 className="text-sm font-black text-gray-900">{title}</h3>
      <div className="mt-2 space-y-2">
        {issues.length ? (
          issues.map((issue) => (
            <p
              className={`rounded-xl border px-3 py-2 text-xs font-bold ${styles}`}
              key={`${issue.code}-${issue.message}`}
            >
              {issue.message}
            </p>
          ))
        ) : (
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-500">
            None
          </p>
        )}
      </div>
    </div>
  );
}


function ReplacementModal({
  branchId,
  entryId,
  onClose,
  onRosterUpdated,
  onSuccess,
}: {
  branchId: string;
  entryId: string;
  onClose: () => void;
  onRosterUpdated: (nextRoster: RosterWeek, message: string) => void | Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const [data, setData] = useState<RosterReplacementCandidates | null>(null);
  const [reason, setReason] = useState("Staff availability changed after publish");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [activeStaffId, setActiveStaffId] = useState("");

  useEffect(() => {
    let isMounted = true;
    async function loadCandidates() {
      setIsLoading(true);
      setError("");
      try {
        const response = await getReplacementCandidates(branchId, entryId);
        if (isMounted) setData(response);
      } catch (caughtError) {
        if (isMounted) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load replacement candidates.",
          );
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void loadCandidates();
    return () => {
      isMounted = false;
    };
  }, [branchId, entryId]);

  async function handleReplace(candidate: RosterReplacementCandidate) {
    if (!data) return;
    const confirmed = window.confirm(
      `Replace ${data.entry.current_staff_name} with ${candidate.staff_name} for ${data.entry.day_of_week} ${toInputTime(
        data.entry.shift_start,
      )}-${toInputTime(data.entry.shift_end)}?`,
    );
    if (!confirmed) return;
    setActiveStaffId(candidate.staff_id);
    setError("");
    try {
      const nextRoster = await replaceRosterEntry(
        branchId,
        entryId,
        candidate.staff_id,
        reason,
      );
      await onRosterUpdated(nextRoster, "Roster replacement applied. Staff have been notified.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to replace roster entry.",
      );
    } finally {
      setActiveStaffId("");
    }
  }

  async function handleRequestCover(candidate: RosterReplacementCandidate) {
    if (candidate.role_label === "Branch Manager") {
      const confirmed = window.confirm(
        `${candidate.staff_name} is a Branch Manager from ${
          candidate.home_branch_name ?? "another branch"
        }. This will create a cross-branch request. Their approval will also count as home branch approval if they are the home Branch Manager.`,
      );
      if (!confirmed) return;
    }
    setActiveStaffId(candidate.staff_id);
    setError("");
    try {
      await createCoverRequest(branchId, entryId, candidate.staff_id, reason);
      onSuccess("Cover request sent for approval.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to send cover request.",
      );
    } finally {
      setActiveStaffId("");
    }
  }

  const hasCandidates =
    !!data &&
    (data.same_branch_candidates.length > 0 || data.other_branch_candidates.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/35 px-4 py-4 sm:items-center">
      <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 border-b border-gray-200 bg-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-gray-900">Find Replacement</h2>
              {data ? (
                <p className="mt-1 text-sm font-bold text-gray-500">
                  {data.entry.role_name} · {data.entry.day_of_week} ·{" "}
                  {toInputTime(data.entry.shift_start)}-{toInputTime(data.entry.shift_end)} ·{" "}
                  Current: {data.entry.current_staff_name}
                </p>
              ) : null}
            </div>
            <button
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-black text-gray-600 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
        <div className="space-y-5 p-5">
          {error ? (
            <p className="rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-black text-[#C0392B]">
              {error}
            </p>
          ) : null}
          <label className="block">
            <span className="mb-2 block text-sm font-black text-gray-700">Reason</span>
            <textarea
              className="min-h-20 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#C0392B]"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {isLoading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-gray-100" />
          ) : data ? (
            <>
              <CandidateSection
                actionLabel="Replace"
                candidates={data.same_branch_candidates}
                emptyText="No same-branch staff are available for this full shift."
                isSubmittingStaffId={activeStaffId}
                preferred
                title="Same Branch Available Staff"
                onAction={handleReplace}
              />
              <CandidateSection
                actionLabel="Request Cover"
                candidates={data.other_branch_candidates}
                emptyText="No other-branch staff are available for this full shift."
                isSubmittingStaffId={activeStaffId}
                title="Other Branch Available Staff"
                onAction={handleRequestCover}
              />
              {!hasCandidates ? (
                <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
                  <p className="text-sm font-black text-gray-700">
                    No available replacement staff found.
                  </p>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}


function CandidateSection({
  actionLabel,
  candidates,
  emptyText,
  isSubmittingStaffId,
  preferred = false,
  title,
  onAction,
}: {
  actionLabel: string;
  candidates: RosterReplacementCandidate[];
  emptyText: string;
  isSubmittingStaffId: string;
  preferred?: boolean;
  title: string;
  onAction: (candidate: RosterReplacementCandidate) => void;
}) {
  const cardClass = preferred
    ? "flex flex-col gap-3 rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between"
    : "flex flex-col gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between";
  const availabilityClass = preferred
    ? "mt-1 text-xs font-black text-[#1F7A43]"
    : "mt-1 text-xs font-black text-[#B9770E]";
  const buttonClass = preferred
    ? "min-h-10 rounded-xl border border-[#27AE60]/25 bg-[#27AE60] px-4 text-sm font-black text-white hover:bg-[#1F8F4D] disabled:cursor-not-allowed disabled:opacity-50"
    : "min-h-10 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:cursor-not-allowed disabled:opacity-50";
  const emptyClass = preferred
    ? "rounded-2xl border border-[#27AE60]/20 bg-[#27AE60]/[0.06] px-4 py-3 text-sm font-bold text-[#1F7A43]"
    : "rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-500";

  return (
    <section>
      <h3
        className={[
          "text-sm font-black uppercase tracking-[0.12em]",
          preferred ? "text-[#1F7A43]" : "text-gray-500",
        ].join(" ")}
      >
        {title}
      </h3>
      <div className="mt-3 space-y-3">
        {candidates.length ? (
          candidates.map((candidate) => (
            <article
              className={cardClass}
              key={`${title}-${candidate.staff_id}`}
            >
              <div className="min-w-0">
                <p className="text-sm font-black text-gray-900">
                  {candidate.staff_name}
                </p>
                <p className="mt-1 text-xs font-bold text-gray-500">
                  {candidate.role_label}
                  {candidateProfileLabel(candidate)
                    ? ` · ${candidateProfileLabel(candidate)}`
                    : ""}
                  {candidate.home_branch_name
                    ? ` · ${candidate.home_branch_name}`
                    : candidate.branch_name
                      ? ` · ${candidate.branch_name}`
                      : ""}
                </p>
                <p className={availabilityClass}>
                  Available {toInputTime(candidate.availability_start)}-
                  {toInputTime(candidate.availability_end)}
                </p>
              </div>
              <button
                className={buttonClass}
                disabled={isSubmittingStaffId === candidate.staff_id}
                type="button"
                onClick={() => onAction(candidate)}
              >
                {isSubmittingStaffId === candidate.staff_id ? "Working..." : actionLabel}
              </button>
            </article>
          ))
        ) : (
          <p className={emptyClass}>
            {emptyText}
          </p>
        )}
      </div>
    </section>
  );
}


function CrossBranchCandidatesModal({
  assignments,
  branchId,
  onClose,
  onSelected,
  search,
  weekStart,
}: {
  assignments: AssignmentRow[];
  branchId: string;
  onClose: () => void;
  onSelected: (selection: CrossBranchSelection, message: string) => void | Promise<void>;
  search: CrossBranchSearch;
  weekStart: string;
}) {
  const [candidates, setCandidates] = useState<RosterReplacementCandidate[]>([]);
  const [reason, setReason] = useState("Need cross-branch roster cover");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [activeStaffId, setActiveStaffId] = useState("");
  const visibleCandidates = useMemo(
    () =>
      candidates.filter((candidate) => {
        const hasOverlapInDraft = assignments.some(
          (row) =>
            row.staff_id === candidate.staff_id &&
            normalizeDay(row.day_of_week) === normalizeDay(search.day) &&
            rangesOverlap(
              row.shift_start,
              row.shift_end,
              search.shiftStart,
              search.shiftEnd,
            ),
        );
        return !hasOverlapInDraft;
      }),
    [assignments, candidates, search.day, search.shiftEnd, search.shiftStart],
  );

  useEffect(() => {
    let isMounted = true;
    async function loadCandidates() {
      setIsLoading(true);
      setError("");
      setCandidates([]);
      try {
        const response = await getCrossBranchCandidates(branchId, {
          dayOfWeek: search.day,
          roleName: search.role,
          shiftEnd: search.shiftEnd,
          shiftStart: search.shiftStart,
          weekStart,
        });
        if (isMounted) setCandidates(response.candidates);
      } catch (caughtError) {
        if (isMounted) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load cross-branch candidates.",
          );
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void loadCandidates();
    return () => {
      isMounted = false;
    };
  }, [branchId, search.day, search.role, search.shiftEnd, search.shiftStart, weekStart]);

  async function handleRequestCover(candidate: RosterReplacementCandidate) {
    if (candidate.role_label === "Branch Manager") {
      const confirmed = window.confirm(
        `${candidate.staff_name} is a Branch Manager from ${
          candidate.home_branch_name ?? "another branch"
        }. This will create a cross-branch request. Their approval will also count as home branch approval if they are the home Branch Manager.`,
      );
      if (!confirmed) return;
    }
    setActiveStaffId(candidate.staff_id);
    setError("");
    try {
      await onSelected(
        { candidate, reason: reason.trim() || null },
        "Cross-branch staff added. Save roster to send approval request.",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to add cross-branch assignment.",
      );
    } finally {
      setActiveStaffId("");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/35 px-4 py-4 sm:items-center">
      <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 border-b border-gray-200 bg-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-gray-900">
                Other Branch Available Staff
              </h2>
              <p className="mt-1 text-sm font-bold text-gray-500">
                {search.role} · {search.day} · {toInputTime(search.shiftStart)}-
                {toInputTime(search.shiftEnd)}
              </p>
              <p className="mt-2 text-xs font-bold text-[#1F5F8B]">
                Draft rosters in other branches are treated as planned bookings to avoid double scheduling.
              </p>
            </div>
            <button
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-black text-gray-600 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
        <div className="space-y-5 p-5">
          {error ? (
            <p className="rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-black text-[#C0392B]">
              {error}
            </p>
          ) : null}
          <label className="block">
            <span className="mb-2 block text-sm font-black text-gray-700">Reason</span>
            <textarea
              className="min-h-20 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#C0392B]"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {isLoading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-gray-100" />
          ) : visibleCandidates.length ? (
            <CandidateSection
              actionLabel="Request Cover"
              candidates={visibleCandidates}
              emptyText="No other-branch staff are available for this full shift."
              isSubmittingStaffId={activeStaffId}
              title="Other Branch Available Staff"
              onAction={handleRequestCover}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
              <p className="text-sm font-black text-gray-700">
                No available other-branch staff found.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}


function DeleteRosterModal({
  isDeleting,
  isPublished,
  onCancel,
  onConfirm,
  weekRange,
}: {
  isDeleting: boolean;
  isPublished: boolean;
  onCancel: () => void;
  onConfirm: (confirm: boolean, reason: string) => void | Promise<void>;
  weekRange: string;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const canDelete = confirmation.trim().toUpperCase() === "DELETE";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 px-4">
      <section className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-black text-gray-900">
          Delete roster for this week?
        </h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-gray-600">
          This will remove the roster for {weekRange}. This action cannot be undone.
        </p>
        {isPublished ? (
          <p className="mt-4 rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-black text-[#C0392B]">
            This roster is already published. Assigned staff will be notified that
            the roster was cancelled.
          </p>
        ) : null}
        <label className="mt-4 block">
          <span className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-gray-600">
            Reason optional
          </span>
          <input
            className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#C0392B]"
            placeholder="Reason for deleting roster"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <label className="mt-4 block">
          <span className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-gray-600">
            Type DELETE to confirm
          </span>
          <input
            className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-black text-gray-900 outline-none focus:border-[#C0392B]"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="h-11 rounded-xl border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#E74C3C]/15 disabled:opacity-50"
            disabled={!canDelete || isDeleting}
            type="button"
            onClick={() => onConfirm(true, reason)}
          >
            Delete Roster
          </button>
        </div>
      </section>
    </div>
  );
}


function PublishConfirmModal({
  isPublishing,
  onCancel,
  onConfirm,
  warningCount,
}: {
  isPublishing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  warningCount: number;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 px-4">
      <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-black text-gray-900">Publish with warnings?</h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-gray-600">
          There are {warningCount} warnings. Publish anyway?
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="h-11 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:opacity-50"
            disabled={isPublishing}
            type="button"
            onClick={onConfirm}
          >
            Publish Anyway
          </button>
        </div>
      </section>
    </div>
  );
}


function PublishedUpdateConfirmModal({
  changeSummary,
  isPublishing,
  onCancel,
  onConfirm,
  warningCount,
}: {
  changeSummary: ReturnType<typeof buildPublishedChangeSummary>;
  isPublishing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  warningCount: number;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 px-4">
      <section className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-black text-gray-900">Publish roster changes?</h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-gray-600">
          Only staff whose shifts changed will be notified.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <SummaryPill label="Added" value={changeSummary.added} />
          <SummaryPill label="Removed" value={changeSummary.removed} />
          <SummaryPill label="Changed" value={changeSummary.changed} />
        </div>
        {warningCount ? (
          <p className="mt-4 rounded-xl border border-[#F39C12]/30 bg-[#F39C12]/10 px-4 py-3 text-sm font-black text-[#8A5A12]">
            {warningCount} warning{warningCount === 1 ? "" : "s"} will be published
            with confirmation.
          </p>
        ) : null}
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="h-11 rounded-xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 text-sm font-black text-[#C0392B] hover:bg-[#C0392B]/15 disabled:opacity-50"
            disabled={isPublishing}
            type="button"
            onClick={onConfirm}
          >
            Publish Updates
          </button>
        </div>
      </section>
    </div>
  );
}


function SummaryPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-1 text-xl font-black text-gray-900">{value}</p>
    </div>
  );
}


function StatusPill({ status }: { status: RosterStatus }) {
  const styles: Record<RosterStatus, string> = {
    DRAFT: "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B9770E]",
    NOT_STARTED: "border-gray-200 bg-gray-100 text-gray-600",
    PUBLISHED: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
  };
  const labels: Record<RosterStatus, string> = {
    DRAFT: "Draft",
    NOT_STARTED: "Not Started",
    PUBLISHED: "Published",
  };
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}


function PageSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((item) => (
        <div
          className="h-32 animate-pulse rounded-2xl border border-gray-200 bg-white"
          key={item}
        />
      ))}
    </div>
  );
}


function activeRolesForConfig(config: ShiftConfigItem[]) {
  const map = new Map<DayOfWeek, RosterRole[]>();
  const completeConfig = ensureShiftConfig(config);
  for (const day of DAYS) {
    const dayType = day.key === "SAT" || day.key === "SUN" ? "WEEKEND" : "WEEKDAY";
    const roles = TABLE_ROLES.filter((role) => MANDATORY_ROLES.includes(role));
    const runner = completeConfig.find(
      (item) => item.day_type === dayType && item.role_name === "Runner",
    );
    if (runner?.is_active) roles.push("Runner");
    map.set(day.key, roles);
  }
  return map;
}


function ensureShiftConfig(config: ShiftConfigItem[]) {
  const next = [...config];
  for (const dayType of ["WEEKDAY", "WEEKEND"] as const) {
    for (const role of ROLES) {
      if (!next.some((item) => item.day_type === dayType && item.role_name === role)) {
        next.push({
          branch_id: "",
          day_type: dayType,
          default_end_time: "22:00",
          default_start_time: "15:00",
          is_active: role !== "Runner",
          role_name: role,
        });
      }
    }
  }
  return next;
}


function scaffoldRows(config: ShiftConfigItem[]): AssignmentRow[] {
  const rows: AssignmentRow[] = [];
  const activeRoles = activeRolesForConfig(config);
  for (const day of DAYS) {
    for (const role of activeRoles.get(day.key) ?? []) {
      const item = configForRoleDay(config, day.key, role);
      rows.push({
        localId: crypto.randomUUID(),
        day_of_week: day.key,
        role_name: role,
        staff_id: "",
        shift_start: toInputTime(item?.default_start_time ?? "15:00"),
        shift_end: toInputTime(item?.default_end_time ?? "22:00"),
      });
    }
  }
  return rows;
}


function rowsFromEntries(entries: RosterEntry[]): AssignmentRow[] {
  return entries
    .filter((entry) => isRosterRole(entry.role_name))
    .filter((entry) => entry.status !== "CROSS_BRANCH_REJECTED")
    .map((entry) => ({
      cross_branch_home_branch_name: entry.cross_branch_home_branch_name,
      cross_branch_home_manager_decision: entry.cross_branch_home_manager_decision,
      cross_branch_request_id: entry.cross_branch_request_id,
      cross_branch_staff_decision: entry.cross_branch_staff_decision,
      cross_branch_status: entry.cross_branch_status,
      entry_id: entry.id,
      localId: crypto.randomUUID(),
      day_of_week: entry.day_of_week,
      role_name: entry.role_name,
      staff_id: entry.staff_id,
      staff_name: entry.staff_name,
      shift_start: toInputTime(entry.shift_start),
      shift_end: toInputTime(entry.shift_end),
      status: entry.status,
    }));
}


function mergeRowsWithConfig(rows: AssignmentRow[], config: ShiftConfigItem[]) {
  const activeRoles = activeRolesForConfig(config);
  const nextRows = rows
    .filter((row) => activeRoles.get(row.day_of_week)?.includes(row.role_name))
    .map((row) => {
      if (row.staff_id) return row;
      const item = configForRoleDay(config, row.day_of_week, row.role_name);
      return {
        ...row,
        shift_end: toInputTime(item?.default_end_time ?? row.shift_end),
        shift_start: toInputTime(item?.default_start_time ?? row.shift_start),
      };
    });
  for (const day of DAYS) {
    for (const role of activeRoles.get(day.key) ?? []) {
      if (!nextRows.some((row) => row.day_of_week === day.key && row.role_name === role)) {
        const item = configForRoleDay(config, day.key, role);
        nextRows.push({
          localId: crypto.randomUUID(),
          day_of_week: day.key,
          role_name: role,
          staff_id: "",
          shift_start: toInputTime(item?.default_start_time ?? "15:00"),
          shift_end: toInputTime(item?.default_end_time ?? "22:00"),
        });
      }
    }
  }
  return nextRows;
}


function entriesFromRows(rows: AssignmentRow[]): RosterEntryInput[] {
  return rows
    .filter((row) => row.staff_id)
    .filter((row) => !isCrossBranchDisplayRow(row))
    .map((row) => ({
      day_of_week: row.day_of_week,
      role_name: row.role_name,
      staff_id: row.staff_id,
      shift_start: row.shift_start,
      shift_end: row.shift_end,
    }));
}


function crossBranchEntriesFromRows(
  rows: AssignmentRow[],
): RosterCrossBranchEntryInput[] {
  return rows
    .filter((row) => row.staff_id)
    .filter((row) => isCrossBranchDisplayRow(row))
    .map((row) => ({
      requested_staff_id: row.staff_id,
      day_of_week: row.day_of_week,
      role_name: row.role_name,
      shift_start: row.shift_start,
      shift_end: row.shift_end,
      cross_branch_request_id: row.cross_branch_request_id ?? null,
      reason: null,
    }));
}


function changedAssignmentRowIds(
  rows: AssignmentRow[],
  originalEntries: RosterEntry[],
) {
  const originalSignatures = new Set(originalEntries.map(rosterEntrySignature));
  return new Set(
    rows
      .filter((row) => row.staff_id && !originalSignatures.has(assignmentSignature(row)))
      .map((row) => row.localId),
  );
}


function buildPublishedChangeSummary(
  originalEntries: RosterEntry[],
  rows: AssignmentRow[],
) {
  const originalSignatures = new Set(originalEntries.map(rosterEntrySignature));
  const nextRows = rows.filter((row) => row.staff_id);
  const nextSignatures = new Set(nextRows.map(assignmentSignature));
  const added = nextRows.filter((row) => !originalSignatures.has(assignmentSignature(row))).length;
  const removed = originalEntries.filter(
    (entry) => !nextSignatures.has(rosterEntrySignature(entry)),
  ).length;
  return {
    added,
    changed: Math.min(added, removed),
    removed,
  };
}


function assignmentSignature(row: AssignmentRow) {
  return [
    row.day_of_week,
    row.role_name,
    row.staff_id,
    toInputTime(row.shift_start),
    toInputTime(row.shift_end),
  ].join("|");
}


function rosterEntrySignature(entry: RosterEntry) {
  return [
    entry.day_of_week,
    entry.role_name,
    entry.staff_id,
    toInputTime(entry.shift_start),
    toInputTime(entry.shift_end),
  ].join("|");
}


function isCrossBranchRow(row: AssignmentRow) {
  return row.status?.startsWith("CROSS_BRANCH") ?? false;
}

function hasCrossBranchMetadata(row: AssignmentRow) {
  return Boolean(
    row.cross_branch_request_id ||
      row.cross_branch_status ||
      row.cross_branch_home_branch_name,
  );
}

function isCrossBranchDisplayRow(row: AssignmentRow) {
  return isCrossBranchRow(row) || hasCrossBranchMetadata(row);
}

function isCrossBranchConfirmed(row: AssignmentRow) {
  return (
    row.status === "CROSS_BRANCH_CONFIRMED" ||
    row.cross_branch_status === "APPLIED" ||
    (row.status === "PUBLISHED" && hasCrossBranchMetadata(row))
  );
}


function isPreviewAssignment(row: AssignmentRow) {
  if (isCrossBranchDisplayRow(row)) {
    return isCrossBranchConfirmed(row);
  }
  return Boolean(row.staff_id);
}


function validateClientRoster(
  rows: AssignmentRow[],
  staff: RosterStaff[],
  availability: RosterAvailability[],
  activeRolesByDay: Map<DayOfWeek, RosterRole[]>,
): RosterValidationIssue[] {
  const issues: RosterValidationIssue[] = [];
  const selectedRows = rows.filter((row) => row.staff_id);
  for (const day of DAYS) {
    for (const role of activeRolesByDay.get(day.key) ?? []) {
      if (
        !selectedRows.some(
          (row) => row.day_of_week === day.key && row.role_name === role,
        )
      ) {
        issues.push({
          level: "ERROR",
          code: "MISSING_MANDATORY_ROLE",
          message: `${day.key}: ${role} must have at least one assignment.`,
        });
      }
    }
  }
  const staffById = new Map(staff.map((item) => [item.id, item]));
  const hoursByStaff = new Map<string, number>();
  const hoursByStaffDay = new Map<string, number>();
  const rolesByStaffDay = new Map<string, number>();
  const overlappingStaffDayKeys = new Set<string>();
  for (const row of selectedRows) {
    if (row.status === "CROSS_BRANCH_PENDING") {
      issues.push({
        level: "ERROR",
        code: "PENDING_CROSS_BRANCH_REQUESTS",
        message: "Resolve pending cross-branch requests before publishing.",
      });
      continue;
    }
    const hours = calculateHours(row.shift_start, row.shift_end);
    hoursByStaff.set(row.staff_id, (hoursByStaff.get(row.staff_id) ?? 0) + hours);
    const dayKey = `${row.staff_id}:${row.day_of_week}`;
    hoursByStaffDay.set(dayKey, (hoursByStaffDay.get(dayKey) ?? 0) + hours);
    rolesByStaffDay.set(dayKey, (rolesByStaffDay.get(dayKey) ?? 0) + 1);
    if (row.status === "CROSS_BRANCH_CONFIRMED") {
      continue;
    }
    const availabilityStatus = getAssignmentAvailabilityStatus(
      row.staff_id,
      row.day_of_week,
      row.shift_start,
      row.shift_end,
      availability,
      staff,
    );
    if (availabilityStatus.status === "NOT_SUBMITTED") {
      issues.push({
        level: "ERROR",
        code: "STAFF_AVAILABILITY_NOT_SUBMITTED",
        message: `${row.day_of_week} ${row.role_name}: ${availabilityStatus.message}`,
      });
    } else if (availabilityStatus.status === "UNAVAILABLE") {
      issues.push({
        level: "ERROR",
        code: "STAFF_UNAVAILABLE_ASSIGNED",
        message: `${row.day_of_week} ${row.role_name}: ${availabilityStatus.message}`,
      });
    } else if (availabilityStatus.status === "PARTIAL_TIME") {
      issues.push({
        level: "WARNING",
        code: "STAFF_AVAILABILITY_PARTIAL_TIME",
        message: `${row.day_of_week} ${row.role_name}: ${availabilityStatus.message}`,
      });
    } else if (availabilityStatus.status === "UNKNOWN") {
      issues.push({
        level: "WARNING",
        code: "STAFF_AVAILABILITY_INCOMPLETE",
        message: `${row.day_of_week} ${row.role_name}: ${availabilityStatus.message}`,
      });
    }
    const overlappingAssignment = findOverlappingAssignment(
      selectedRows,
      row.staff_id,
      row.day_of_week,
      row.shift_start,
      row.shift_end,
      row.localId,
    );
    if (overlappingAssignment) {
      overlappingStaffDayKeys.add(dayKey);
    }
    const crossBranchBooking = findCrossBranchBooking(
      availability,
      row.staff_id,
      row.day_of_week,
      row.shift_start,
      row.shift_end,
    );
    if (crossBranchBooking) {
      issues.push({
        level: "ERROR",
        code: "CROSS_BRANCH_BOOKING_CONFLICT",
        message: `${
          staffById.get(row.staff_id)?.full_name ?? "Staff"
        } is already planned in ${crossBranchBooking.branch_name} ${formatBookingStatus(
          crossBranchBooking.status,
        )} ${toInputTime(
          crossBranchBooking.shift_start,
        )}-${toInputTime(crossBranchBooking.shift_end)}.`,
      });
    }
  }
  for (const [staffId, hours] of hoursByStaff.entries()) {
    const person = staffById.get(staffId);
    if (hours > 48) {
      issues.push({
        level: "WARNING",
        code: "STAFF_OVER_48_HOURS",
        message: `${person?.full_name ?? "Staff"} is scheduled for ${hours.toFixed(1)}h.`,
      });
    }
  }
  for (const [key, count] of rolesByStaffDay.entries()) {
    if (count > 1) {
      const [staffId, day] = key.split(":");
      issues.push({
        level: "WARNING",
        code: "STAFF_MULTIPLE_ROLES_SAME_DAY",
        message: `${staffById.get(staffId)?.full_name ?? "Staff"} has multiple roles on ${day}.`,
      });
    }
  }
  for (const key of overlappingStaffDayKeys) {
    const [staffId, day] = key.split(":");
    issues.push({
      level: "ERROR",
      code: "OVERLAPPING_ASSIGNMENT",
      message: `${
        staffById.get(staffId)?.full_name ?? "Staff"
      } is assigned to overlapping shifts on ${day}.`,
    });
  }
  return issues;
}


function buildWeeklySummary(rows: AssignmentRow[], staff: RosterStaff[]) {
  const staffById = new Map(staff.map((item) => [item.id, item]));
  const rowMap = new Map<
    string,
    {
      days: Record<DayOfWeek, number>;
      staffId: string;
      staffName: string;
      total: number;
      warning: string;
      warningLevel: "WARNING" | "";
    }
  >();
  const dayTotals = DAYS.reduce(
    (totals, day) => ({ ...totals, [day.key]: 0 }),
    {} as Record<DayOfWeek, number>,
  );
  for (const row of rows.filter((item) => item.staff_id)) {
    const hours = calculateHours(row.shift_start, row.shift_end);
    const person = staffById.get(row.staff_id);
    const summaryRow =
      rowMap.get(row.staff_id) ??
      {
        days: DAYS.reduce(
          (totals, day) => ({ ...totals, [day.key]: 0 }),
          {} as Record<DayOfWeek, number>,
        ),
        staffId: row.staff_id,
        staffName: person?.full_name ?? row.staff_name ?? "Staff",
        total: 0,
        warning: "",
        warningLevel: "",
      };
    summaryRow.days[row.day_of_week] += hours;
    summaryRow.total += hours;
    rowMap.set(row.staff_id, summaryRow);
    dayTotals[row.day_of_week] += hours;
  }
  const summaryRows = Array.from(rowMap.values()).map((row) => {
    let warning = "";
    let warningLevel: "WARNING" | "" = "";
    if (row.total > 48) {
      warning = "Over 48 hrs";
      warningLevel = "WARNING";
    }
    return { ...row, warning, warningLevel };
  });
  return {
    dayTotals,
    grandTotal: Object.values(dayTotals).reduce((sum, value) => sum + value, 0),
    rows: summaryRows,
  };
}


function configForRoleDay(
  config: ShiftConfigItem[],
  day: DayOfWeek,
  role: RosterRole,
) {
  const dayType = day === "SAT" || day === "SUN" ? "WEEKEND" : "WEEKDAY";
  return config.find((item) => item.day_type === dayType && item.role_name === role);
}


function isRosterRole(roleName: string): roleName is RosterRole {
  return ROLES.includes(roleName as RosterRole);
}


function getAvailabilityForStaffDay(
  availability: RosterAvailability[],
  staffId: string,
  dayOfWeek: string,
) {
  const normalizedDay = normalizeDay(dayOfWeek);
  return availability.find(
    (item) =>
      String(item.staff_id) === String(staffId) &&
      normalizeDay(item.day_of_week) === normalizedDay,
  );
}


function findOverlappingAssignment(
  assignments: AssignmentRow[],
  staffId: string,
  dayOfWeek: DayOfWeek,
  shiftStart: string,
  shiftEnd: string,
  currentAssignmentKey: string,
) {
  return assignments.find(
    (assignment) =>
      assignment.localId !== currentAssignmentKey &&
      assignment.staff_id === staffId &&
      assignment.day_of_week === dayOfWeek &&
      rangesOverlap(
        assignment.shift_start,
        assignment.shift_end,
        shiftStart,
        shiftEnd,
      ),
  );
}


function findCrossBranchBooking(
  availability: RosterAvailability[],
  staffId: string,
  dayOfWeek: DayOfWeek,
  shiftStart: string,
  shiftEnd: string,
) {
  const availabilityRow = getAvailabilityForStaffDay(availability, staffId, dayOfWeek);
  return availabilityRow?.bookings?.find(
    (booking) =>
      normalizeDay(booking.day_of_week) === normalizeDay(dayOfWeek) &&
      rangesOverlap(
        booking.shift_start,
        booking.shift_end,
        shiftStart,
        shiftEnd,
      ),
  );
}


function formatBookingStatus(status?: string | null) {
  return status ? status.toLowerCase().replace(/_/g, " ") : "roster";
}


function normalizeDay(dayOfWeek: string) {
  const normalized = dayOfWeek.trim().toUpperCase();
  const dayMap: Record<string, DayOfWeek> = {
    FRIDAY: "FRI",
    FRI: "FRI",
    MON: "MON",
    MONDAY: "MON",
    SAT: "SAT",
    SATURDAY: "SAT",
    SUN: "SUN",
    SUNDAY: "SUN",
    THU: "THU",
    THURSDAY: "THU",
    TUE: "TUE",
    TUESDAY: "TUE",
    WED: "WED",
    WEDNESDAY: "WED",
  };
  return dayMap[normalized] ?? normalized;
}


function getRequestedRosterTab(searchParams: URLSearchParams) {
  const tab = searchParams.get("tab");
  if (tab === "builder" || tab === "view") {
    return tab;
  }
  return null;
}


function getAssignmentAvailabilityStatus(
  staffId: string,
  dayOfWeek: string,
  shiftStart: string,
  shiftEnd: string,
  availability: RosterAvailability[],
  staff: RosterStaff[],
): AssignmentAvailabilityResult {
  const staffName = staff.find((item) => String(item.id) === String(staffId))?.full_name ?? "Staff";
  const normalizedDay = normalizeDay(dayOfWeek);
  const dayLabel = DAYS.find((day) => day.key === normalizedDay)?.label ?? dayOfWeek;
  const availabilityRow = getAvailabilityForStaffDay(availability, staffId, dayOfWeek);

  if (!availabilityRow?.submitted) {
    return {
      status: "NOT_SUBMITTED",
      message: `${staffName} has not submitted availability for this week.`,
    };
  }
  if (!availabilityRow.available) {
    return {
      status: "UNAVAILABLE",
      message: `${staffName} marked ${dayLabel} as unavailable.`,
    };
  }
  if (!availabilityRow.start_time || !availabilityRow.end_time) {
    return {
      status: "UNKNOWN",
      message: `${staffName} availability time is incomplete.`,
    };
  }

  const availabilityStart = timeToMinutes(availabilityRow.start_time);
  const availabilityEnd = timeToMinutes(availabilityRow.end_time);
  const rosterStart = timeToMinutes(shiftStart);
  const rosterEnd = timeToMinutes(shiftEnd);
  if (
    [availabilityStart, availabilityEnd, rosterStart, rosterEnd].some((value) =>
      Number.isNaN(value),
    )
  ) {
    return {
      status: "UNKNOWN",
      message: `${staffName} availability time is incomplete.`,
    };
  }
  if (availabilityStart > rosterStart || availabilityEnd < rosterEnd) {
    return {
      status: "PARTIAL_TIME",
      message: `${staffName} is available ${toInputTime(availabilityRow.start_time)}-${toInputTime(
        availabilityRow.end_time,
      )}, but assigned ${toInputTime(shiftStart)}-${toInputTime(shiftEnd)}.`,
    };
  }
  return {
    status: "VALID",
    message: `${staffName} is available for this shift.`,
  };
}


function assignmentStatusLabel(status: AssignmentAvailabilityStatus) {
  const labels: Record<AssignmentAvailabilityStatus, string> = {
    NOT_SUBMITTED: "Not submitted",
    PARTIAL_TIME: "Outside availability",
    UNAVAILABLE: "Unavailable",
    UNKNOWN: "Availability incomplete",
    VALID: "Available",
  };
  return labels[status];
}


function assignmentStatusTone(status: AssignmentAvailabilityStatus) {
  if (status === "VALID") {
    return { className: "text-[#1F7A43]", dotClassName: "bg-[#27AE60]" };
  }
  if (status === "PARTIAL_TIME" || status === "UNKNOWN") {
    return { className: "text-[#B9770E]", dotClassName: "bg-[#F39C12]" };
  }
  return { className: "text-[#C0392B]", dotClassName: "bg-[#E74C3C]" };
}


function rosterViewRoleTone(role: RosterRole) {
  const styles: Record<RosterRole, string> = {
    "Front of House": "bg-[#F3E8FF] text-[#7E22CE]",
    "Kitchen Chef": "bg-[#DBEAFE] text-[#1D4ED8]",
    "Kitchen Helper": "bg-[#DCFCE7] text-[#15803D]",
    Runner: "bg-[#FEF3C7] text-[#B45309]",
  };
  return styles[role] ?? "bg-[#F3F4F6] text-[#374151]";
}


function candidateProfileLabel(candidate: RosterReplacementCandidate) {
  if (candidate.trained_areas?.length) {
    return candidate.trained_areas.map(formatTrainedAreaCode).join(", ");
  }
  return candidate.trained_area || candidate.employment_type || "";
}


function formatTrainedAreaCode(value: string) {
  const labels: Record<string, string> = {
    FRONT_OF_HOUSE: "Front of House",
    KITCHEN_CHEF: "Kitchen Chef",
    KITCHEN_HELPER: "Kitchen Helper",
    RUNNER: "Runner",
  };
  return labels[value] ?? value;
}


function timeToMinutes(time: string): number {
  const [hour, minute] = toInputTime(time).split(":").map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return Number.NaN;
  return hour * 60 + minute;
}


function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
) {
  const startAMinutes = timeToMinutes(startA);
  const endAMinutes = timeToMinutes(endA);
  const startBMinutes = timeToMinutes(startB);
  const endBMinutes = timeToMinutes(endB);
  if (
    [startAMinutes, endAMinutes, startBMinutes, endBMinutes].some((value) =>
      Number.isNaN(value),
    )
  ) {
    return false;
  }
  return startAMinutes < endBMinutes && startBMinutes < endAMinutes;
}


function calculateHours(start: string, end: string) {
  return Math.max(0, (timeToMinutes(end) - timeToMinutes(start)) / 60);
}


function toInputTime(value: string) {
  return value.slice(0, 5);
}


function nextRosterWeekStartIso() {
  return getBerlinWeekStartMonday();
}


function parseIsoDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}


function toIsoDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}


function getMonday(date: Date | string) {
  return parseIsoDate(getBerlinWeekStartMonday(date));
}


function getMondayIso(date: Date | string) {
  return toIsoDate(getMonday(date));
}


function formatWeekRange(weekStart: string) {
  return formatBerlinWeekRange(weekStart);
}


function formatRosterDate(weekStart: string, day: DayOfWeek) {
  return formatBerlinDateOnly(toIsoDate(rosterDateForDay(weekStart, day)));
}


function rosterDateForDay(weekStart: string, day: DayOfWeek) {
  const date = getMonday(weekStart);
  const dayIndex = DAYS.findIndex((item) => item.key === day);
  date.setDate(date.getDate() + Math.max(0, dayIndex));
  return date;
}


function formatRosterDateRange(weekStart: string, days: typeof DAYS) {
  const firstDay = days[0]?.key ?? "MON";
  const lastDay = days[days.length - 1]?.key ?? firstDay;
  const start = rosterDateForDay(weekStart, firstDay);
  const end = rosterDateForDay(weekStart, lastDay);
  return `${formatBerlinDateOnly(toIsoDate(start))} — ${formatBerlinDateOnly(toIsoDate(end))}`;
}


function isRosterDayToday(weekStart: string, day: DayOfWeek) {
  return toIsoDate(rosterDateForDay(weekStart, day)) === getBerlinToday();
}


function formatShiftTime(config: ShiftConfigItem | undefined) {
  if (!config?.is_active) return "Inactive";
  return `${toInputTime(config.default_start_time)} - ${toInputTime(config.default_end_time)}`;
}
