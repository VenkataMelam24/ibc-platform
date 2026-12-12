import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Clock,
  GitBranch,
  Package,
  Store,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../../services/AuthContext";
import { getTodaysOperations } from "../../services/operationsOverviewService";
import type {
  OperationsBranch,
  OperationsBranchStatus,
  TodaysOperationsOverview,
} from "../../types/operationsOverview";
import { formatOperationalTime } from "../../utils/operationalTime";


export default function OverviewPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [overview, setOverview] = useState<TodaysOperationsOverview | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  async function loadOverview() {
    setIsLoading(true);
    setError("");
    try {
      setOverview(await getTodaysOperations());
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load assigned branch operations.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  const branches = overview?.branches ?? [];
  const alertCount = useMemo(
    () => branches.reduce((total, branch) => total + branch.alerts.length, 0),
    [branches],
  );
  const firstName = user?.full_name?.split(" ")[0] ?? "Manager";

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-6 text-[#F5ECD7]/55">
        Loading assigned branch operations…
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-[#C0392B]/35 bg-[#1A1010] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#F5ECD7]">
              Unable to load operations
            </h1>
            <p className="mt-2 text-sm text-[#F5ECD7]/55">{error}</p>
          </div>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
            type="button"
            onClick={loadOverview}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!overview || branches.length === 0) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
        <GitBranch className="mx-auto text-[#E8B96A]" size={34} />
        <h1 className="mt-4 text-xl font-bold text-[#F5ECD7]">
          No branches assigned yet.
        </h1>
        <p className="mt-2 text-sm text-[#F5ECD7]/55">
          Please contact IBC Admin.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-7">
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E8B96A]/20 bg-[#E8B96A]/10 px-3 py-1 text-xs font-bold text-[#E8B96A]">
            <Activity size={14} />
            Indian Biryani Company · Field Operations
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#F5ECD7] sm:text-4xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-2 text-sm text-[#F5ECD7]/55">
            {new Intl.DateTimeFormat("en-GB", {
              dateStyle: "full",
            }).format(new Date())}
          </p>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryPill
          icon={GitBranch}
          label="Branches Assigned"
          value={overview.summary.total_branches}
        />
        <SummaryPill
          icon={Store}
          label="Currently Open"
          value={overview.summary.open_now}
        />
        <SummaryPill icon={AlertTriangle} label="Alerts Active" value={alertCount} />
        <SummaryPill
          icon={Clock}
          label="Opened Late"
          value={overview.summary.opened_late}
        />
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-[#F5ECD7]">My Branches</h2>
            <p className="mt-1 text-sm text-[#F5ECD7]/55">
              Assigned branches requiring operational supervision today.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {branches.map((branch) => (
            <BranchOperationsCard
              branch={branch}
              key={branch.branch_id}
              onStartAudit={() =>
                navigate(`/operations-manager/audit?branchId=${branch.branch_id}`)
              }
              onViewBranch={() =>
                navigate(`/operations-manager/branches/${branch.branch_id}`)
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}


function SummaryPill({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
}) {
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-4 shadow-lg shadow-black/10">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#221515] text-[#E8B96A]">
          <Icon size={18} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
            {label}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#F5ECD7]">{value}</p>
        </div>
      </div>
    </article>
  );
}


function BranchOperationsCard({
  branch,
  onStartAudit,
  onViewBranch,
}: {
  branch: OperationsBranch;
  onStartAudit: () => void;
  onViewBranch: () => void;
}) {
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 hover:-translate-y-0.5 hover:bg-[#1d1212] sm:p-6">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <h3 className="text-2xl font-extrabold tracking-tight text-white">
            {branch.branch_name}
          </h3>
          <p className="mt-1 text-sm text-[#F5ECD7]/55">
            {branch.branch_code} · {branch.city}
          </p>
          <p className="mt-3 text-sm text-[#F5ECD7]/65">
            Scheduled:{" "}
            {branch.scheduled_open_time && branch.scheduled_close_time
              ? `${branch.scheduled_open_time} – ${branch.scheduled_close_time}`
              : "Not set"}
          </p>
          <p className="mt-1 text-sm font-semibold text-[#E8B96A]/80">
            {lastAuditText(branch)}
          </p>
        </div>

        <div className="flex flex-col items-start gap-3 xl:items-end">
          <StoreStatusBadge status={branch.current_status} />
          <p className="text-sm text-[#F5ECD7]/55">{lastActionText(branch)}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MiniStat
          icon={TrendingUp}
          label="Today's Sales"
          subtitle="Module not connected yet"
          value="—"
        />
        <MiniStat
          icon={AlertTriangle}
          label="Open Incidents"
          subtitle="Module not connected yet"
          value="—"
        />
        <MiniStat
          icon={Package}
          label="Inventory Alerts"
          subtitle="Module not connected yet"
          value="—"
        />
      </div>

      <div className="mt-5">
        {branch.alerts.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {branch.alerts.map((alert) => (
              <span
                className="rounded-full border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-1 text-xs font-bold text-[#F39C12]"
                key={alert}
              >
                {alert}
              </span>
            ))}
          </div>
        ) : (
          <span className="inline-flex rounded-full border border-[#27AE60]/20 bg-[#27AE60]/10 px-3 py-1 text-xs font-bold text-[#27AE60]">
            No active alerts
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
        <button
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white hover:bg-[#A93226]"
          type="button"
          onClick={onViewBranch}
        >
          View Branch
          <ArrowRight size={17} />
        </button>
        <button
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#E8B96A]/35 px-4 text-sm font-extrabold text-[#E8B96A] hover:bg-[#E8B96A]/10"
          type="button"
          onClick={onStartAudit}
        >
          <ClipboardCheck size={17} />
          Start Audit
        </button>
      </div>
    </article>
  );
}


function MiniStat({
  icon: Icon,
  label,
  subtitle,
  tone = "muted",
  value,
}: {
  icon: LucideIcon;
  label: string;
  subtitle?: string;
  tone?: "green" | "amber" | "red" | "muted";
  value: string;
}) {
  const toneClass = {
    amber: "text-[#F39C12] bg-[#F39C12]/10 border-[#F39C12]/20",
    green: "text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/20",
    muted: "text-[#F5ECD7]/70 bg-[#221515] border-white/[0.07]",
    red: "text-[#C0392B] bg-[#C0392B]/10 border-[#C0392B]/25",
  }[tone];

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#221515] p-4">
      <div className="flex items-center gap-3">
        <span
          className={`inline-flex h-9 w-9 items-center justify-center rounded-full border ${toneClass}`}
        >
          <Icon size={17} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
            {label}
          </p>
          <p className="mt-1 truncate text-lg font-extrabold text-[#F5ECD7]">
            {value}
          </p>
        </div>
      </div>
      {subtitle ? (
        <p className="mt-3 text-xs font-semibold text-[#F5ECD7]/45">{subtitle}</p>
      ) : null}
    </div>
  );
}


function StoreStatusBadge({ status }: { status: OperationsBranchStatus }) {
  const styles = {
    CLOSED: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
    NOT_OPENED_TODAY: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#F39C12]",
    OPEN: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#27AE60]",
  };
  const labels = {
    CLOSED: "Closed",
    NOT_OPENED_TODAY: "Not opened today",
    OPEN: "Open",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-4 py-2 text-sm font-extrabold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}


function lastActionText(branch: OperationsBranch) {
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


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone) ?? "not set";
}


function lastAuditText(branch: OperationsBranch) {
  if (!branch.last_audit_date) {
    return "Last audit: No audit submitted yet";
  }
  const score = branch.last_audit_score_percentage
    ? `${Number(branch.last_audit_score_percentage).toFixed(0)}%`
    : "score pending";
  const label = branch.last_audit_score_label
    ? ` · ${formatAuditLabel(branch.last_audit_score_label)}`
    : "";
  return `Last audit: ${formatDateOnly(branch.last_audit_date)} · ${score}${label}`;
}


function formatDateOnly(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(new Date(`${value}T00:00:00`));
}


function formatAuditLabel(value: string) {
  return value
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}


function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
