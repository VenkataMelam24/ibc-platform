import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import NotificationBell from "../../components/notifications/NotificationBell";
import { useAuth } from "../../services/AuthContext";
import { getBranchAvailability } from "../../services/staffAvailabilityService";
import {
  getBranchManagerBranches,
  getStoreStatusLogs,
  markStoreClosed,
  markStoreOpen,
  StoreStatusRequestError,
} from "../../services/storeStatusService";
import type {
  BranchCurrentStoreStatus,
  StoreStatusAction,
  StoreStatusLog,
} from "../../types/storeStatus";
import type {
  BranchAvailabilitySummary,
  StaffAvailabilityDayRead,
} from "../../types/staffAvailability";
import { formatOperationalDateTime } from "../../utils/operationalTime";


const shortDayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];


export default function BranchManagerDashboard() {
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const [branches, setBranches] = useState<BranchCurrentStoreStatus[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [logs, setLogs] = useState<StoreStatusLog[]>([]);
  const [availabilitySummary, setAvailabilitySummary] =
    useState<BranchAvailabilitySummary | null>(null);
  const [availabilityWeekStart, setAvailabilityWeekStart] = useState(nextMondayIso());
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isActionOpen, setIsActionOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<StoreStatusAction | null>(null);
  const [notes, setNotes] = useState("");
  const [isEarlyCloseConfirmation, setIsEarlyCloseConfirmation] = useState(false);
  const [earlyCloseReason, setEarlyCloseReason] = useState("");

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.branch_id === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    try {
      const branchStatuses = await getBranchManagerBranches();
      setBranches(branchStatuses);
      setSelectedBranchId((current) => {
        if (current && branchStatuses.some((branch) => branch.branch_id === current)) {
          return current;
        }
        return branchStatuses[0]?.branch_id ?? "";
      });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load assigned branches.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function loadLogs(branchId: string) {
    if (!branchId) {
      setLogs([]);
      return;
    }

    try {
      setLogs(await getStoreStatusLogs(branchId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load store activity log.",
      );
    }
  }

  useEffect(() => {
    loadBranches();
  }, []);

  useEffect(() => {
    loadLogs(selectedBranchId);
  }, [selectedBranchId]);

  useEffect(() => {
    loadAvailabilitySummary(selectedBranchId, availabilityWeekStart);
  }, [selectedBranchId, availabilityWeekStart]);

  async function loadAvailabilitySummary(branchId: string, weekStartDate: string) {
    if (!branchId || !weekStartDate) {
      setAvailabilitySummary(null);
      return;
    }

    try {
      setAvailabilitySummary(await getBranchAvailability(branchId, weekStartDate));
    } catch (caughtError) {
      setAvailabilitySummary(null);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load staff availability.",
      );
    }
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  function openActionModal(action: StoreStatusAction) {
    setPendingAction(action);
    setNotes("");
    setActionError("");
    setIsEarlyCloseConfirmation(false);
    setEarlyCloseReason("");
    setIsActionOpen(true);
  }

  async function handleSubmitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBranch || !pendingAction) {
      return;
    }

    setError("");
    setActionError("");
    setSuccess("");
    try {
      if (pendingAction === "OPENED") {
        await markStoreOpen(selectedBranch.branch_id, notes.trim() || null);
        setSuccess("Store marked as open.");
      } else {
        const normalizedReason = earlyCloseReason.trim();
        if (isEarlyCloseConfirmation && !normalizedReason) {
          setActionError("Reason is required for early closure.");
          return;
        }
        const normalizedNotes = notes.trim();
        await markStoreClosed(
          selectedBranch.branch_id,
          isEarlyCloseConfirmation
            ? normalizedReason
            : normalizedNotes || null,
          {
            confirmEarlyClose: isEarlyCloseConfirmation,
            reason: normalizedReason || null,
          },
        );
        setSuccess("Store marked as closed.");
      }
      setIsActionOpen(false);
      setActionError("");
      setIsEarlyCloseConfirmation(false);
      setEarlyCloseReason("");
      await loadBranches();
      await loadLogs(selectedBranch.branch_id);
    } catch (caughtError) {
      if (
        caughtError instanceof StoreStatusRequestError &&
        caughtError.code === "EARLY_CLOSE_CONFIRMATION_REQUIRED"
      ) {
        setIsEarlyCloseConfirmation(true);
        setActionError("");
        setError("");
        return;
      }
      if (
        caughtError instanceof StoreStatusRequestError &&
        caughtError.code === "EARLY_CLOSE_REASON_REQUIRED"
      ) {
        setActionError(caughtError.message);
        return;
      }
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update store status.",
      );
    }
  }

  const canOpen =
    selectedBranch?.current_status === "CLOSED" ||
    selectedBranch?.current_status === "NOT_OPENED_TODAY";
  const canClose = selectedBranch?.current_status === "OPEN";

  return (
    <main className="light-platform min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white px-5 py-5">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-3xl font-semibold text-amber-300">IBC</p>
            <p className="mt-1 text-sm text-neutral-300">Indian Biryani Company</p>
          </div>
          <div className="flex items-center gap-4">
            <NotificationBell />
            <div className="text-right">
              <p className="text-sm font-semibold">{user?.full_name}</p>
              <p className="text-xs text-neutral-400">{user?.email}</p>
            </div>
            <button
              className="rounded-md border border-neutral-700 px-4 py-2 text-sm font-semibold text-neutral-200 hover:bg-neutral-900"
              type="button"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-6">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Branch Manager Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-400">
            Daily store opening and closing control for assigned branches.
          </p>
          <Link
            className="mt-4 inline-flex h-10 items-center justify-center rounded-md border border-amber-200/30 px-4 text-sm font-semibold text-amber-100 transition hover:bg-amber-300/10"
            to="/branch-manager/audit-logs"
          >
            View Audit Logs
          </Link>
        </div>

        {error ? (
          <div className="mb-4 rounded-md border border-red-400/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}
        {success ? (
          <div className="mb-4 rounded-md border border-emerald-400/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {success}
          </div>
        ) : null}

        {isLoading ? (
          <div className="rounded-lg border border-white/10 bg-neutral-900 p-8 text-center text-sm text-neutral-400">
            Loading branch operations
          </div>
        ) : branches.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-neutral-900 p-8 text-center">
            <h2 className="text-lg font-semibold">No branch assigned yet.</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Please contact IBC Admin.
            </p>
          </div>
        ) : (
          <>
            <section className="mb-5 rounded-lg border border-white/10 bg-neutral-900 p-5">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-neutral-200">
                  Selected Branch
                </span>
                <select
                  className="h-12 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
                  disabled={branches.length === 1}
                  value={selectedBranchId}
                  onChange={(event) => setSelectedBranchId(event.target.value)}
                >
                  {branches.map((branch) => (
                    <option key={branch.branch_id} value={branch.branch_id}>
                      {branch.branch_name}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              <StatusCard label="Selected Branch" value={selectedBranch?.branch_name} />
              <StatusCard
                label="Current Store Status"
                value={formatCurrentStatus(selectedBranch?.current_status)}
              />
              <StatusCard
                label="Last Action"
                value={formatAction(selectedBranch?.last_action)}
                note={formatDateTime(selectedBranch?.last_action_time, selectedBranch?.branch_timezone)}
              />
              <StatusCard
                label="Opened Today At"
                value={formatDateTime(selectedBranch?.opened_today_at, selectedBranch?.branch_timezone)}
              />
              <StatusCard
                label="Closed Today At"
                value={formatDateTime(selectedBranch?.closed_today_at, selectedBranch?.branch_timezone)}
              />
            </section>

            <section className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                className="min-h-20 rounded-lg bg-emerald-400 px-5 py-4 text-left text-lg font-semibold text-neutral-950 shadow-lg shadow-black/20 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!canOpen}
                type="button"
                onClick={() => openActionModal("OPENED")}
              >
                Mark Store Open
                <span className="mt-1 block text-sm font-medium">
                  Start today’s branch operations.
                </span>
              </button>
              <button
                className="min-h-20 rounded-lg bg-amber-300 px-5 py-4 text-left text-lg font-semibold text-neutral-950 shadow-lg shadow-black/20 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!canClose}
                type="button"
                onClick={() => openActionModal("CLOSED")}
              >
                Mark Store Closed
                <span className="mt-1 block text-sm font-medium">
                  Close the current open store cycle.
                </span>
              </button>
            </section>

            <section className="mt-6 rounded-lg border border-white/10 bg-neutral-900 p-5">
              <h2 className="text-lg font-semibold">Today’s Store Activity</h2>
              <div className="mt-4 overflow-hidden rounded-md border border-white/10">
                {logs.length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-neutral-400">
                    No store status activity recorded today.
                  </div>
                ) : (
                  logs.map((log) => (
                    <article
                      className="grid gap-2 border-b border-white/10 px-4 py-3 last:border-b-0 md:grid-cols-[0.8fr_0.7fr_1fr_1.5fr]"
                      key={log.id}
                    >
                      <div className="text-sm text-neutral-300">
                        {formatDateTime(log.action_time, log.branch_timezone)}
                      </div>
                      <div>
                        <ActionBadge action={log.action} />
                      </div>
                      <div className="text-sm text-neutral-300">
                        {log.performed_by_name}
                      </div>
                      <div className="text-sm text-neutral-400">
                        {log.notes || "No notes"}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section className="mt-6 rounded-lg border border-white/10 bg-neutral-900 p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Staff Availability</h2>
                  <p className="mt-1 text-sm text-neutral-400">
                    Weekly availability for {selectedBranch?.branch_name}.
                  </p>
                </div>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-neutral-200">
                    Week Starting
                  </span>
                  <input
                    className="h-11 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
                    type="date"
                    value={availabilityWeekStart}
                    onChange={(event) => setAvailabilityWeekStart(event.target.value)}
                  />
                </label>
              </div>

              <div className="mt-5 space-y-4">
                {availabilitySummary?.staff.length ? (
                  availabilitySummary.staff.map((staffWeek) => (
                    <article
                      className="rounded-lg border border-white/10 bg-neutral-950 p-4"
                      key={staffWeek.staff_user_id}
                    >
                      <h3 className="font-semibold">{staffWeek.staff_name}</h3>
                      <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-7">
                        {staffWeek.days.map((day) => (
                          <div
                            className="rounded-md border border-white/10 bg-neutral-900 p-3"
                            key={day.day_of_week}
                          >
                            <p className="text-sm font-semibold">
                              {shortDayNames[day.day_of_week - 1]}
                            </p>
                            <p className="mt-1 text-xs text-neutral-400">
                              {formatAvailabilityDay(day)}
                            </p>
                            {day.note ? (
                              <p className="mt-2 text-xs text-neutral-500">
                                {day.note}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="rounded-md border border-white/10 bg-neutral-950 px-4 py-5 text-sm text-neutral-400">
                    No staff availability submitted for this week yet.
                  </p>
                )}

                {availabilitySummary?.not_submitted_staff.length ? (
                  <div className="rounded-lg border border-amber-300/20 bg-amber-300/10 p-4">
                    <h3 className="text-sm font-semibold text-amber-100">
                      Not submitted
                    </h3>
                    <p className="mt-2 text-sm text-amber-100/80">
                      {availabilitySummary.not_submitted_staff
                        .map((staff) => staff.staff_name)
                        .join(", ")}
                    </p>
                  </div>
                ) : null}
              </div>
            </section>
          </>
        )}
      </section>

      {isActionOpen && pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <form
            className="w-full max-w-md rounded-lg border border-white/10 bg-neutral-900 p-6 shadow-2xl"
            onSubmit={handleSubmitAction}
          >
            <h2 className="text-xl font-semibold">
              {pendingAction === "OPENED"
                ? "Mark Store Open"
                : isEarlyCloseConfirmation
                  ? "Confirm Early Store Close"
                  : "Mark Store Closed"}
            </h2>
            <p className="mt-2 text-sm text-neutral-400">
              {isEarlyCloseConfirmation
                ? "You are trying to close before the scheduled closing time. Do you still want to close?"
                : `Add optional notes for ${selectedBranch?.branch_name}.`}
            </p>
            {actionError ? (
              <p className="mt-3 rounded-md border border-red-400/30 bg-red-950/40 px-3 py-2 text-sm text-red-200">
                {actionError}
              </p>
            ) : null}
            <textarea
              className="mt-4 min-h-28 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
              placeholder="Optional notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            {isEarlyCloseConfirmation ? (
              <label className="mt-4 block">
                <span className="mb-2 block text-sm font-semibold text-neutral-200">
                  Reason for early closure
                </span>
                <textarea
                  className="min-h-24 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
                  required
                  value={earlyCloseReason}
                  onChange={(event) => setEarlyCloseReason(event.target.value)}
                />
              </label>
            ) : null}
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="rounded-md border border-neutral-700 px-4 py-2 text-sm font-semibold text-neutral-200 hover:bg-neutral-800"
                type="button"
                onClick={() => {
                  setIsActionOpen(false);
                  setActionError("");
                  setIsEarlyCloseConfirmation(false);
                  setEarlyCloseReason("");
                }}
              >
                Cancel
              </button>
              <button
                className="rounded-md bg-amber-300 px-4 py-2 text-sm font-semibold text-neutral-950 hover:bg-amber-200"
                disabled={isEarlyCloseConfirmation && !earlyCloseReason.trim()}
                type="submit"
              >
                {isEarlyCloseConfirmation ? "Confirm Early Close" : "Confirm"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </main>
  );
}


function StatusCard({
  label,
  note,
  value,
}: {
  label: string;
  note?: string | null;
  value?: string | null;
}) {
  return (
    <article className="rounded-lg border border-white/10 bg-neutral-900 p-5 shadow-lg shadow-black/10">
      <p className="text-sm font-medium text-neutral-400">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-white">{value || "Not set"}</p>
      {note ? <p className="mt-2 text-xs text-neutral-500">{note}</p> : null}
    </article>
  );
}


function ActionBadge({ action }: { action: StoreStatusAction }) {
  const isOpened = action === "OPENED";
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
        isOpened
          ? "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30"
          : "bg-amber-300/10 text-amber-100 ring-amber-200/30",
      ].join(" ")}
    >
      {isOpened ? "Opened" : "Closed"}
    </span>
  );
}


function formatCurrentStatus(status?: string | null) {
  if (status === "OPEN") return "Open";
  if (status === "CLOSED") return "Closed";
  return "Not opened today";
}


function formatAction(action?: StoreStatusAction | null) {
  if (action === "OPENED") return "Opened";
  if (action === "CLOSED") return "Closed";
  return "No action today";
}


function formatDateTime(value?: string | null, timezone?: string | null) {
  return formatOperationalDateTime(value, timezone);
}


function formatAvailabilityDay(day: StaffAvailabilityDayRead) {
  if (day.is_day_off_requested) {
    return "Day off requested";
  }
  if (day.is_available) {
    return `${day.preferred_start_time ?? "--:--"} to ${
      day.preferred_end_time ?? "--:--"
    }`;
  }
  return "Not available";
}


function nextMondayIso() {
  const today = new Date();
  const day = today.getDay();
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7 || 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() + daysUntilMonday);
  return monday.toISOString().slice(0, 10);
}
