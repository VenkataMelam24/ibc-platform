import { useEffect, useState } from "react";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { getTodaysOperations } from "../../services/operationsOverviewService";
import type {
  OperationsBranch,
  OperationsBranchStatus,
  TodaysOperationsOverview,
} from "../../types/operationsOverview";
import { formatOperationalDateTime } from "../../utils/operationalTime";
import { getRoleDisplayName } from "../../utils/roleDisplay";


export default function TodaysOperationsPage() {
  const [overview, setOverview] = useState<TodaysOperationsOverview | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadOperations() {
      setIsLoading(true);
      setError("");
      try {
        setOverview(await getTodaysOperations());
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load today's operations.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadOperations();
  }, []);

  const summaryCards = overview
    ? [
        ["Total Branches", overview.summary.total_branches],
        ["Open Now", overview.summary.open_now],
        ["Not Opened Today", overview.summary.not_opened_today],
        ["Closed Today", overview.summary.closed_today],
        ["Opened Late", overview.summary.opened_late],
        ["Pending Invites", overview.summary.pending_user_invites],
      ]
    : [];

  const alertCount =
    overview?.branches.reduce((total, branch) => total + branch.alerts.length, 0) ?? 0;

  return (
    <SuperAdminLayout
      title="Today's Operations"
      subtitle="Live branch status and daily operational alerts across IBC."
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {isLoading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-8 text-sm text-neutral-500 shadow-sm">
          Loading today's operations
        </div>
      ) : overview ? (
        <div className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {summaryCards.map(([label, value]) => (
              <article
                className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm"
                key={label}
              >
                <p className="text-sm font-medium text-neutral-500">{label}</p>
                <p className="mt-3 text-3xl font-semibold">{value}</p>
              </article>
            ))}
          </section>

          {alertCount === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              No operational alerts for today.
            </div>
          ) : null}

          <section className="rounded-lg border border-neutral-200 bg-white shadow-sm">
            <div className="border-b border-neutral-200 px-5 py-4">
              <h2 className="text-lg font-semibold">Branch Operations</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 text-sm">
                <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Scheduled Hours</th>
                    <th className="px-4 py-3">Current Status</th>
                    <th className="px-4 py-3">Opened At</th>
                    <th className="px-4 py-3">Closed At</th>
                    <th className="px-4 py-3">Last Action By</th>
                    <th className="px-4 py-3">Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {overview.branches.map((branch) => (
                    <BranchRow branch={branch} key={branch.branch_id} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {overview.pending_invites ? (
            <section className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Pending Invites</h2>
              {overview.pending_invites.length === 0 ? (
                <p className="mt-3 text-sm text-neutral-500">
                  No pending user invites.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 lg:grid-cols-2">
                  {overview.pending_invites.map((invite) => (
                    <article
                      className="rounded-lg border border-neutral-200 p-4"
                      key={invite.user_id}
                    >
                      <p className="font-semibold">{invite.full_name}</p>
                      <p className="mt-1 text-sm text-neutral-500">{invite.email}</p>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full bg-neutral-100 px-2.5 py-1 font-semibold text-neutral-700">
                          {formatRole(invite.role)}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">
                          Expires {formatDateTime(invite.invite_expires_at)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </div>
      ) : null}
    </SuperAdminLayout>
  );
}


function BranchRow({ branch }: { branch: OperationsBranch }) {
  return (
    <tr className="align-top">
      <td className="px-4 py-4">
        <p className="font-semibold text-neutral-950">{branch.branch_name}</p>
        <p className="text-xs text-neutral-500">
          {branch.branch_code} · {branch.city}
        </p>
      </td>
      <td className="px-4 py-4 text-neutral-600">
        {branch.scheduled_open_time && branch.scheduled_close_time
          ? `${branch.scheduled_open_time} - ${branch.scheduled_close_time}`
          : "Closed / not set"}
      </td>
      <td className="px-4 py-4">
        <StatusBadge status={branch.current_status} />
        {branch.is_opened_late ? (
          <p className="mt-2 text-xs font-semibold text-amber-700">
            {formatLateText(branch.late_by_minutes)}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-4 text-neutral-600">
        {formatDateTime(branch.opened_today_at, branch.branch_timezone)}
      </td>
      <td className="px-4 py-4 text-neutral-600">
        {formatDateTime(branch.closed_today_at, branch.branch_timezone)}
      </td>
      <td className="px-4 py-4 text-neutral-600">
        {branch.last_action_by ?? "No action today"}
      </td>
      <td className="px-4 py-4">
        {branch.alerts.length ? (
          <div className="flex max-w-xs flex-wrap gap-1.5">
            {branch.alerts.map((alert) => (
              <span
                className="rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700"
                key={alert}
              >
                {alert}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-sm text-neutral-400">No alerts</span>
        )}
      </td>
    </tr>
  );
}


function StatusBadge({ status }: { status: OperationsBranchStatus }) {
  const styles = {
    OPEN: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    CLOSED: "bg-neutral-100 text-neutral-700 ring-neutral-200",
    NOT_OPENED_TODAY: "bg-amber-50 text-amber-800 ring-amber-200",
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


function formatRole(value: string) {
  return getRoleDisplayName(value);
}
