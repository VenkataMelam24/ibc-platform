import {
  ChevronRight,
  ClipboardCheck,
  Clock,
  Euro,
  GitBranch,
  Package,
  RefreshCw,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { listOperationsManagerBranchOverviews } from "../../services/operationsManagerBranchesService";
import type {
  OperationsBranchDisplayStatus,
  OperationsManagerBranchOverview,
} from "../../types/operationsManagerBranches";
import { formatOperationalTime } from "../../utils/operationalTime";


export default function MyBranchesPage() {
  const [branches, setBranches] = useState<OperationsManagerBranchOverview[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    try {
      setBranches(await listOperationsManagerBranchOverviews());
      setLastUpdatedAt(new Date());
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

  useEffect(() => {
    void loadBranches();
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            FIELD OPERATIONS
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            My Branches
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            Live overview of your assigned branches
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lastUpdatedAt ? (
            <span className="text-xs font-bold text-gray-500">
              Updated {formatTime(lastUpdatedAt.toISOString())}
            </span>
          ) : null}
          <button
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
            type="button"
            onClick={loadBranches}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </header>

      {error ? (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-bold text-red-700">{error}</p>
            <button
              className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-black text-white hover:bg-[#A93226]"
              type="button"
              onClick={loadBranches}
            >
              Retry
            </button>
          </div>
        </section>
      ) : null}

      {isLoading ? (
        <section className="grid gap-5 xl:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <div className="h-80 animate-pulse rounded-2xl bg-white" key={item} />
          ))}
        </section>
      ) : branches.length === 0 && !error ? (
        <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
          <GitBranch className="mx-auto text-[#E8B96A]" size={34} />
          <h2 className="mt-4 text-xl font-black text-gray-900">
            No branches assigned yet.
          </h2>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            Please contact IBC Admin.
          </p>
        </section>
      ) : (
        <section className="grid gap-5 xl:grid-cols-2">
          {branches.map((branch) => (
            <BranchOverviewCard branch={branch} key={branch.branch_id} />
          ))}
        </section>
      )}
    </div>
  );
}


function BranchOverviewCard({ branch }: { branch: OperationsManagerBranchOverview }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
            {branch.branch_code} · {branch.city}
          </p>
          <h2 className="mt-2 text-2xl font-black text-gray-900">
            {branch.branch_name}
          </h2>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            {branch.address ?? "Address not connected yet"}
          </p>
        </div>
        <StoreStatusBadge status={branch.display_status} />
      </div>

      <p className="mt-5 rounded-xl bg-gray-50 px-4 py-3 text-sm font-bold text-gray-700">
        {lastActionText(branch)}
      </p>

      <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-gray-500">
              Last Audit
            </p>
            <p className="mt-1 text-sm font-black text-gray-900">
              {auditSummaryText(branch)}
            </p>
          </div>
          <AuditHealthBadge branch={branch} />
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <MiniStat
          icon={Users}
          label="Staff on Duty"
          tone={branch.attendance_connected ? "green" : "muted"}
          value={staffOnDutyText(branch)}
        />
        <MiniStat icon={Euro} label="Today's Sales" value="Not connected yet" />
        <MiniStat icon={ShieldAlert} label="Open Incidents" value="Not connected yet" />
        <MiniStat
          icon={Package}
          label="Inventory Alerts"
          tone={inventoryAlertTone(branch)}
          value={inventoryAlertsText(branch)}
        />
      </div>

      {branch.alert_flags.length > 0 ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {branch.alert_flags.map((flag) => (
            <AlertChip flag={flag} key={flag} />
          ))}
        </div>
      ) : null}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226]"
          to={`/operations-manager/branches/${branch.branch_id}`}
        >
          View Branch
          <ChevronRight size={16} />
        </Link>
        <Link
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
          to={`/operations-manager/audit?branchId=${branch.branch_id}`}
        >
          Start Audit
          <ClipboardCheck size={16} />
        </Link>
      </div>
    </article>
  );
}


function MiniStat({
  icon: Icon,
  label,
  tone = "muted",
  value,
}: {
  icon: LucideIcon;
  label: string;
  tone?: "green" | "amber" | "red" | "muted";
  value: string;
}) {
  const toneClass = {
    amber: "text-[#F39C12] bg-[#F39C12]/10 border-[#F39C12]/20",
    green: "text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/20",
    muted: "text-gray-400 bg-gray-50 border-gray-200",
    red: "text-[#C0392B] bg-[#C0392B]/10 border-[#C0392B]/25",
  }[tone];

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border ${toneClass}`}
        >
          <Icon size={14} />
        </span>
        <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
          {label}
        </p>
      </div>
      <p className="mt-2 text-sm font-black text-gray-700">{value}</p>
    </div>
  );
}


function StoreStatusBadge({ status }: { status: OperationsBranchDisplayStatus }) {
  const styles = {
    CLOSED: "border-gray-200 bg-gray-100 text-gray-700",
    NOT_OPENED_TODAY: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    OPEN: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    SCHEDULE_NOT_CONNECTED: "border-gray-200 bg-gray-100 text-gray-600",
    SCHEDULED: "border-[#2980B9]/25 bg-[#2980B9]/10 text-[#21618C]",
  };
  const labels = {
    CLOSED: "Closed",
    NOT_OPENED_TODAY: "Not opened today",
    OPEN: "Open",
    SCHEDULE_NOT_CONNECTED: "Schedule not connected",
    SCHEDULED: "Scheduled",
  };
  return (
    <span className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-black ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}


function AuditHealthBadge({ branch }: { branch: OperationsManagerBranchOverview }) {
  if (!branch.last_audit) {
    return (
      <span className="rounded-full border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-1 text-xs font-black text-[#B9770E]">
        No audit on record
      </span>
    );
  }
  if (branch.audit_overdue) {
    return (
      <span className="rounded-full border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-1 text-xs font-black text-[#B9770E]">
        Audit overdue
      </span>
    );
  }
  return (
    <span className="rounded-full border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-1 text-xs font-black text-[#1F7A43]">
      Audit current
    </span>
  );
}


function AlertChip({ flag }: { flag: OperationsManagerBranchOverview["alert_flags"][number] }) {
  const labels = {
    AUDIT_OVERDUE: "Audit overdue",
    NOT_OPENED_TODAY: "Not opened today",
    OPENED_LATE: "Opened late",
  };
  return (
    <span className="rounded-full border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-1 text-xs font-black text-[#B9770E]">
      {labels[flag]}
    </span>
  );
}


function lastActionText(branch: OperationsManagerBranchOverview) {
  if (branch.display_status === "SCHEDULED") {
    return `Scheduled to open at ${branch.scheduled_open_time}`;
  }
  if (branch.display_status === "SCHEDULE_NOT_CONNECTED") {
    return "Opening schedule not connected";
  }
  if (branch.display_status === "NOT_OPENED_TODAY") {
    return branch.scheduled_open_time
      ? `Expected opening: ${branch.scheduled_open_time} — Not yet opened`
      : "Not opened today";
  }
  if (branch.last_action === "OPENED") {
    return `Opened at ${formatTime(branch.opened_today_at, branch.branch_timezone)}${
      branch.last_action_by ? ` by ${branch.last_action_by}` : ""
    }`;
  }
  if (branch.last_action === "CLOSED") {
    return `Closed at ${formatTime(branch.closed_today_at, branch.branch_timezone)}${
      branch.last_action_by ? ` by ${branch.last_action_by}` : ""
    }`;
  }
  return "Not opened today";
}


function auditSummaryText(branch: OperationsManagerBranchOverview) {
  if (!branch.last_audit) return "No audit on record";
  const daysText =
    branch.days_since_last_audit === 0
      ? "today"
      : `${branch.days_since_last_audit} day${branch.days_since_last_audit === 1 ? "" : "s"} ago`;
  return `${daysText} · Score: ${Number(branch.last_audit_score ?? 0).toFixed(0)}%`;
}


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone) ?? "—";
}


function staffOnDutyText(branch: OperationsManagerBranchOverview) {
  if (!branch.attendance_connected) {
    return "Not connected yet";
  }
  if (branch.staff_scheduled_today == null) {
    return "Not connected yet";
  }
  if (branch.staff_scheduled_today <= 0) {
    return "No staff scheduled";
  }
  const onDuty = Math.max(0, branch.staff_on_duty_now ?? 0);
  return `${onDuty} / ${branch.staff_scheduled_today} on duty`;
}


function inventoryAlertsText(branch: OperationsManagerBranchOverview) {
  if (!branch.inventory_connected) {
    return "Not connected yet";
  }
  if ((branch.inventory_alerts_count ?? 0) <= 0) {
    return "No active alerts";
  }
  if ((branch.inventory_out_of_stock_count ?? 0) > 0) {
    return `${branch.inventory_out_of_stock_count} out of stock`;
  }
  return `${branch.inventory_alerts_count} alerts`;
}


function inventoryAlertTone(
  branch: OperationsManagerBranchOverview,
): "green" | "amber" | "red" | "muted" {
  if (!branch.inventory_connected) {
    return "muted";
  }
  if ((branch.inventory_out_of_stock_count ?? 0) > 0) {
    return "red";
  }
  if ((branch.inventory_alerts_count ?? 0) > 0) {
    return "amber";
  }
  return "green";
}
