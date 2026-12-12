import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getTodaysOperations } from "../../services/operationsOverviewService";
import { useAuth } from "../../services/AuthContext";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import { getBranchAvailability } from "../../services/staffAvailabilityService";
import { getStoreStatusLogs } from "../../services/storeStatusService";
import { formatOperationalDateTime } from "../../utils/operationalTime";
import type {
  AvailabilityStatus,
  OperationsBranch,
  OperationsBranchStatus,
  TodaysOperationsOverview,
} from "../../types/operationsOverview";
import type { OperationsManagerBranch } from "../../types/operationsManager";
import type {
  BranchAvailabilitySummary,
  StaffAvailabilityDayRead,
} from "../../types/staffAvailability";
import type { StoreStatusAction, StoreStatusLog } from "../../types/storeStatus";


const shortDayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];


export default function OperationsManagerDashboard() {
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const [overview, setOverview] = useState<TodaysOperationsOverview | null>(null);
  const [assignedBranches, setAssignedBranches] = useState<
    OperationsManagerBranch[]
  >([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [logs, setLogs] = useState<StoreStatusLog[]>([]);
  const [availabilitySummary, setAvailabilitySummary] =
    useState<BranchAvailabilitySummary | null>(null);
  const [availabilityWeekStart, setAvailabilityWeekStart] = useState(nextMondayIso());
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const selectedBranch = useMemo(
    () =>
      assignedBranches.find((branch) => branch.branch_id === selectedBranchId) ??
      null,
    [assignedBranches, selectedBranchId],
  );

  useEffect(() => {
    async function loadDashboard() {
      setIsLoading(true);
      setError("");
      try {
        const [overviewResponse, branchResponse] = await Promise.all([
          getTodaysOperations(),
          getOperationsManagerBranches(),
        ]);
        setOverview(overviewResponse);
        setAssignedBranches(branchResponse);
        setSelectedBranchId((current) => {
          if (
            current &&
            branchResponse.some((branch) => branch.branch_id === current)
          ) {
            return current;
          }
          return branchResponse[0]?.branch_id ?? "";
        });
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load operations dashboard.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadDashboard();
  }, []);

  useEffect(() => {
    async function loadBranchDetails() {
      if (!selectedBranchId) {
        setLogs([]);
        setAvailabilitySummary(null);
        return;
      }

      setIsDetailLoading(true);
      setDetailError("");
      try {
        const [logsResponse, availabilityResponse] = await Promise.all([
          getStoreStatusLogs(selectedBranchId),
          getBranchAvailability(selectedBranchId, availabilityWeekStart),
        ]);
        setLogs(logsResponse);
        setAvailabilitySummary(availabilityResponse);
      } catch (caughtError) {
        setDetailError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load branch details.",
        );
      } finally {
        setIsDetailLoading(false);
      }
    }

    loadBranchDetails();
  }, [availabilityWeekStart, selectedBranchId]);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const branches = overview?.branches ?? [];
  const summary = overview?.summary;

  return (
    <main className="light-platform min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white px-5 py-5">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-3xl font-semibold text-amber-300">IBC</p>
            <p className="mt-1 text-sm text-neutral-300">
              Indian Biryani Company
            </p>
          </div>
          <div className="flex items-center gap-4">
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
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">
              Operations Manager Dashboard
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-neutral-400">
              Supervise assigned branches, store activity, staff availability, and
              operational alerts.
            </p>
          </div>
          <Link
            className="inline-flex h-10 items-center justify-center rounded-md border border-amber-200/30 px-4 text-sm font-semibold text-amber-100 transition hover:bg-amber-300/10"
            to="/operations-manager/audit-logs"
          >
            View Audit Logs
          </Link>
        </div>

        {error ? (
          <div className="mb-4 rounded-md border border-red-400/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="rounded-lg border border-white/10 bg-neutral-900 p-8 text-center text-sm text-neutral-400">
            Loading assigned branch operations
          </div>
        ) : assignedBranches.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-neutral-900 p-8 text-center">
            <h2 className="text-lg font-semibold">No branches assigned yet.</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Please contact IBC Admin.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <SummaryCard
                label="Assigned Branches"
                value={summary?.total_branches ?? assignedBranches.length}
              />
              <SummaryCard label="Open Now" value={summary?.open_now ?? 0} />
              <SummaryCard
                label="Not Opened Today"
                value={summary?.not_opened_today ?? 0}
              />
              <SummaryCard
                label="Opened Late"
                value={summary?.opened_late ?? 0}
              />
              <SummaryCard
                label="Missing Availability"
                value={summary?.missing_availability ?? 0}
              />
            </section>

            <section className="rounded-lg border border-white/10 bg-neutral-900 p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">
                    Today's Assigned Branch Operations
                  </h2>
                  <p className="mt-1 text-sm text-neutral-400">
                    Read-only branch status and alerts for your assigned scope.
                  </p>
                </div>
                <span className="rounded-full border border-neutral-700 px-3 py-1 text-xs font-semibold text-neutral-300">
                  Read only
                </span>
              </div>
              <div className="mt-5 overflow-x-auto rounded-lg border border-white/10">
                <table className="min-w-full divide-y divide-white/10 text-sm">
                  <thead className="bg-neutral-950 text-left text-xs uppercase tracking-wide text-neutral-500">
                    <tr>
                      <th className="px-4 py-3">Branch</th>
                      <th className="px-4 py-3">Scheduled Hours</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Opened</th>
                      <th className="px-4 py-3">Closed</th>
                      <th className="px-4 py-3">Last Action By</th>
                      <th className="px-4 py-3">Availability</th>
                      <th className="px-4 py-3">Alerts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {branches.map((branch) => (
                      <OperationsBranchRow
                        branch={branch}
                        key={branch.branch_id}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-lg border border-white/10 bg-neutral-900 p-5">
              <div className="grid gap-4 lg:grid-cols-[1fr_auto_auto] lg:items-end">
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-neutral-200">
                    Selected Branch
                  </span>
                  <select
                    className="h-12 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
                    disabled={assignedBranches.length === 1}
                    value={selectedBranchId}
                    onChange={(event) => setSelectedBranchId(event.target.value)}
                  >
                    {assignedBranches.map((branch) => (
                      <option key={branch.branch_id} value={branch.branch_id}>
                        {branch.branch_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-neutral-200">
                    Availability Week
                  </span>
                  <input
                    className="h-12 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
                    type="date"
                    value={availabilityWeekStart}
                    onChange={(event) =>
                      setAvailabilityWeekStart(event.target.value)
                    }
                  />
                </label>

                <div className="rounded-md border border-white/10 bg-neutral-950 px-4 py-3 text-sm text-neutral-300">
                  {selectedBranch?.address || selectedBranch?.city || "Assigned branch"}
                </div>
              </div>

              {detailError ? (
                <div className="mt-4 rounded-md border border-red-400/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
                  {detailError}
                </div>
              ) : null}

              {isDetailLoading ? (
                <p className="mt-5 text-sm text-neutral-400">
                  Loading branch detail views
                </p>
              ) : (
                <div className="mt-6 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
                  <StoreLogsPanel logs={logs} />
                  <StaffAvailabilityPanel summary={availabilitySummary} />
                </div>
              )}
            </section>

            <section className="grid gap-4 md:grid-cols-2">
              <Link
                className="rounded-lg border border-amber-200/20 bg-amber-300/10 p-5 transition hover:bg-amber-300/15"
                to="/operations-manager/audit-logs"
              >
                <p className="text-lg font-semibold text-amber-100">Audit Logs</p>
                <p className="mt-2 text-sm leading-6 text-amber-100/75">
                  Review assigned branch activity, store actions, and staff
                  availability audit events.
                </p>
              </Link>
              <article className="rounded-lg border border-white/10 bg-neutral-900 p-5 opacity-70">
                <p className="text-lg font-semibold">Branch Audit Reports</p>
                <p className="mt-2 text-sm leading-6 text-neutral-400">
                  Coming Soon — Phase OM-2.
                </p>
              </article>
            </section>
          </div>
        )}
      </section>
    </main>
  );
}


function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-lg border border-white/10 bg-neutral-900 p-5 shadow-lg shadow-black/10">
      <p className="text-sm font-medium text-neutral-400">{label}</p>
      <p className="mt-3 text-3xl font-semibold text-white">{value}</p>
    </article>
  );
}


function OperationsBranchRow({ branch }: { branch: OperationsBranch }) {
  return (
    <tr className="align-top">
      <td className="px-4 py-4">
        <p className="font-semibold text-white">{branch.branch_name}</p>
        <p className="text-xs text-neutral-500">
          {branch.branch_code} · {branch.city}
        </p>
      </td>
      <td className="px-4 py-4 text-neutral-300">
        {branch.scheduled_open_time && branch.scheduled_close_time
          ? `${branch.scheduled_open_time} - ${branch.scheduled_close_time}`
          : "Closed / not set"}
      </td>
      <td className="px-4 py-4">
        <StatusBadge status={branch.current_status} />
        {branch.is_opened_late ? (
          <p className="mt-2 text-xs font-semibold text-amber-200">
            {formatLateText(branch.late_by_minutes)}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-4 text-neutral-300">
        {formatDateTime(branch.opened_today_at, branch.branch_timezone)}
      </td>
      <td className="px-4 py-4 text-neutral-300">
        {formatDateTime(branch.closed_today_at, branch.branch_timezone)}
      </td>
      <td className="px-4 py-4 text-neutral-300">
        {branch.last_action_by ?? "No action today"}
      </td>
      <td className="px-4 py-4">
        <AvailabilityBadge status={branch.availability_status} />
      </td>
      <td className="px-4 py-4">
        {branch.alerts.length ? (
          <div className="flex max-w-xs flex-wrap gap-1.5">
            {branch.alerts.map((alert) => (
              <span
                className="rounded-full bg-red-400/10 px-2 py-1 text-xs font-semibold text-red-200 ring-1 ring-red-300/20"
                key={alert}
              >
                {alert}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-sm text-neutral-500">No alerts</span>
        )}
      </td>
    </tr>
  );
}


function StoreLogsPanel({ logs }: { logs: StoreStatusLog[] }) {
  return (
    <section className="rounded-lg border border-white/10 bg-neutral-950 p-4">
      <h2 className="text-lg font-semibold">Today's Store Logs</h2>
      <div className="mt-4 space-y-3">
        {logs.length === 0 ? (
          <p className="rounded-md border border-white/10 bg-neutral-900 px-4 py-5 text-sm text-neutral-400">
            No store open/close activity recorded today.
          </p>
        ) : (
          logs.map((log) => (
            <article
              className="grid gap-2 rounded-md border border-white/10 bg-neutral-900 p-3 md:grid-cols-[0.9fr_0.7fr_1fr]"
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
              <div className="text-sm text-neutral-500 md:col-span-3">
                {log.notes || "No notes"}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}


function StaffAvailabilityPanel({
  summary,
}: {
  summary: BranchAvailabilitySummary | null;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-neutral-950 p-4">
      <h2 className="text-lg font-semibold">Staff Availability</h2>
      <div className="mt-4 space-y-4">
        {summary?.staff.length ? (
          summary.staff.map((staffWeek) => (
            <article
              className="rounded-lg border border-white/10 bg-neutral-900 p-4"
              key={staffWeek.staff_user_id}
            >
              <h3 className="font-semibold">{staffWeek.staff_name}</h3>
              <div className="mt-3 grid gap-2 md:grid-cols-2 2xl:grid-cols-7">
                {staffWeek.days.map((day) => (
                  <AvailabilityDayCard day={day} key={day.day_of_week} />
                ))}
              </div>
            </article>
          ))
        ) : (
          <p className="rounded-md border border-white/10 bg-neutral-900 px-4 py-5 text-sm text-neutral-400">
            No staff availability submitted for this week yet.
          </p>
        )}

        {summary?.not_submitted_staff.length ? (
          <div className="rounded-lg border border-amber-300/20 bg-amber-300/10 p-4">
            <h3 className="text-sm font-semibold text-amber-100">Not submitted</h3>
            <p className="mt-2 text-sm text-amber-100/80">
              {summary.not_submitted_staff
                .map((staff) => staff.staff_name)
                .join(", ")}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}


function AvailabilityDayCard({ day }: { day: StaffAvailabilityDayRead }) {
  return (
    <div className="rounded-md border border-white/10 bg-neutral-950 p-3">
      <p className="text-sm font-semibold">{shortDayNames[day.day_of_week - 1]}</p>
      <p className="mt-1 text-xs text-neutral-400">{formatAvailabilityDay(day)}</p>
      {day.note ? <p className="mt-2 text-xs text-neutral-500">{day.note}</p> : null}
    </div>
  );
}


function StatusBadge({ status }: { status: OperationsBranchStatus }) {
  const styles = {
    OPEN: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30",
    CLOSED: "bg-neutral-700 text-neutral-200 ring-neutral-600",
    NOT_OPENED_TODAY: "bg-amber-300/10 text-amber-100 ring-amber-200/30",
  };
  const labels = {
    OPEN: "Open",
    CLOSED: "Closed",
    NOT_OPENED_TODAY: "Not opened today",
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}


function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const styles = {
    COMPLETE: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30",
    MISSING: "bg-red-400/10 text-red-200 ring-red-300/30",
    PARTIAL: "bg-amber-300/10 text-amber-100 ring-amber-200/30",
    NO_STAFF: "bg-neutral-700 text-neutral-200 ring-neutral-600",
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${styles[status]}`}
    >
      {status.replace(/_/g, " ")}
    </span>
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


function formatDateTime(value?: string | null, timezone?: string | null) {
  return formatOperationalDateTime(value, timezone) ?? "Not set";
}


function formatLateText(minutes?: number | null) {
  if (!minutes || minutes < 60) {
    return `Opened late by ${minutes ?? 0} minutes`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `Opened late by ${hours}h ${remainingMinutes}m`;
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
