import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle,
  ClockAlert,
  Euro,
  GitBranch,
  PackageCheck,
  PlusCircle,
  ScrollText,
  UserCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import {
  getSuperAdminSummary,
  type SuperAdminSummary,
} from "../../services/dashboardService";
import { getTodaysOperations } from "../../services/operationsOverviewService";
import { useAuth } from "../../services/AuthContext";
import type {
  OperationsBranch,
  OperationsBranchStatus,
  TodaysOperationsOverview,
} from "../../types/operationsOverview";
import { formatOperationalTime } from "../../utils/operationalTime";
import { getAdminDashboardTitle } from "../../utils/roleDisplay";


export default function SuperAdminDashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<SuperAdminSummary | null>(null);
  const [operations, setOperations] = useState<TodaysOperationsOverview | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  async function loadDashboard() {
    setIsLoading(true);
    setError("");
    try {
      const [summaryResponse, operationsResponse] = await Promise.all([
        getSuperAdminSummary(),
        getTodaysOperations(),
      ]);
      setSummary(summaryResponse);
      setOperations(operationsResponse);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load dashboard summary.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  const firstName = user?.full_name?.split(" ")[0] ?? "Admin";

  return (
    <SuperAdminLayout
      title={getAdminDashboardTitle(user?.role)}
      subtitle="Platform control center for IBC Berlin operations."
    >
      <div className="min-h-full space-y-8 bg-gray-50 text-gray-900">
        <section>
          <h2 className="text-[32px] font-extrabold tracking-tight text-gray-900">
            {greeting()}, {firstName}
          </h2>
          <p className="mt-2 text-sm font-medium text-gray-500">
            {new Intl.DateTimeFormat("en-GB", {
              dateStyle: "full",
            }).format(new Date())}
          </p>
          <div className="mt-5 h-px w-full bg-[linear-gradient(90deg,#E8B96A,transparent)]" />
        </section>

        {error ? (
          <section className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-extrabold text-[#C0392B]">
                  Unable to load dashboard
                </h2>
                <p className="mt-1 text-sm text-gray-600">{error}</p>
              </div>
              <button
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
                type="button"
                onClick={loadDashboard}
              >
                Retry
              </button>
            </div>
          </section>
        ) : null}

        {isLoading ? (
          <LoadingGrid />
        ) : summary ? (
          <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            <DashboardStatCard
              accent="#2980B9"
              icon={GitBranch}
              label="Total Branches"
              subtitle="All configured IBC locations"
              value={summary.total_branches}
            />
            <DashboardStatCard
              accent="#27AE60"
              icon={CheckCircle}
              label="Active Branches"
              subtitle={`Inactive branches: ${summary.inactive_branches}`}
              value={summary.active_branches}
            />
            <DashboardStatCard
              accent="#8E44AD"
              icon={Users}
              label="Active Users"
              subtitle={`Invited users: ${summary.invited_users}`}
              value={summary.active_users}
            />
            <DashboardStatCard
              accent="#E67E22"
              icon={UserCheck}
              label="Active Staff"
              subtitle="Active staff accounts"
              value={summary.active_staff}
            />
            <DashboardStatCard
              accent="#16A085"
              icon={Euro}
              label="Today's Sales"
              subtitle="Sales module not connected yet"
              value="—"
            />
            <DashboardStatCard
              accent="#C0392B"
              icon={AlertTriangle}
              label="Open Incidents"
              subtitle="Incident module not connected yet"
              value="—"
            />
          </section>
        ) : null}

        <section className="space-y-6">
          <BranchOverviewSection operations={operations} />
          <LiveOperationsSection operations={operations} />
        </section>

        <QuickActions />
      </div>
    </SuperAdminLayout>
  );
}


function DashboardStatCard({
  accent,
  icon: Icon,
  label,
  subtitle,
  value,
}: {
  accent: string;
  icon: LucideIcon;
  label: string;
  subtitle?: string;
  value: number | string;
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm font-bold uppercase tracking-wide text-gray-500">
          {label}
        </p>
        <span
          className="inline-flex h-11 w-11 items-center justify-center rounded-2xl"
          style={{ backgroundColor: `${accent}14`, color: accent }}
        >
          <Icon size={20} strokeWidth={2.3} />
        </span>
      </div>
      <p className="mt-5 text-4xl font-extrabold tracking-tight text-gray-900">
        {value}
      </p>
      {subtitle ? (
        <p className="mt-3 text-sm font-medium text-gray-500">{subtitle}</p>
      ) : null}
    </article>
  );
}


function BranchOverviewSection({
  operations,
}: {
  operations: TodaysOperationsOverview | null;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.04)] sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-gray-900">
            Branch Overview
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Live operational status across IBC branches.
          </p>
        </div>
        <Link
          className="text-sm font-extrabold text-[#C0392B] hover:text-[#A93226]"
          to="/super-admin/branches"
        >
          View All
        </Link>
      </div>

      {!operations ? (
        <p className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-6 text-sm text-gray-500">
          Branch operations data is not available yet.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {operations.branches.map((branch) => (
            <BranchCard branch={branch} key={branch.branch_id} />
          ))}
        </div>
      )}
    </section>
  );
}


function BranchCard({ branch }: { branch: OperationsBranch }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-900/5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-base font-extrabold text-gray-900">
            {branch.branch_name}
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            {branch.branch_code} · {branch.city}
          </p>
        </div>
        <StatusPill status={branch.current_status} />
      </div>

      <div className="mt-4 space-y-2 text-sm text-gray-600">
        <p>
          Scheduled:{" "}
          <span className="font-semibold text-gray-900">
            {branch.scheduled_open_time && branch.scheduled_close_time
              ? `${branch.scheduled_open_time} – ${branch.scheduled_close_time}`
              : "Not set"}
          </span>
        </p>
        <p>
          Opened today:{" "}
          <span className="font-semibold text-gray-900">
            {formatTime(branch.opened_today_at, branch.branch_timezone) || "—"}
          </span>
        </p>
      </div>

      {branch.alerts.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {branch.alerts.map((alert) => (
            <span
              className="rounded-full border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-1 text-xs font-bold text-[#F39C12]"
              key={alert}
            >
              {alert}
            </span>
          ))}
        </div>
      ) : null}

      <Link
        className="mt-5 inline-flex text-sm font-extrabold text-[#C0392B] hover:text-[#A93226]"
        to={`/super-admin/branches/${branch.branch_id}`}
      >
        View Branch →
      </Link>
    </article>
  );
}


function LiveOperationsSection({
  operations,
}: {
  operations: TodaysOperationsOverview | null;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.04)] sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-gray-900">
            Live Operations
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Opening status and branch activity signals for today.
          </p>
        </div>
        <Link
          className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
          to="/super-admin/operations/today"
        >
          View Operations
        </Link>
      </div>

      {operations ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <OperationsPill
            accent="#27AE60"
            icon={PackageCheck}
            label="Open Now"
            value={operations.summary.open_now}
          />
          <OperationsPill
            accent="#F39C12"
            icon={ClockAlert}
            label="Not Opened"
            value={operations.summary.not_opened_today}
          />
          <OperationsPill
            accent="#C0392B"
            icon={AlertTriangle}
            label="Opened Late"
            value={operations.summary.opened_late}
          />
          <OperationsPill
            accent="#2980B9"
            icon={CheckCircle}
            label="Closed Today"
            value={operations.summary.closed_today}
          />
        </div>
      ) : null}

      <div className="mt-5 rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-sm text-gray-500">
        Live event timeline will appear once event stream data is connected.
      </div>
    </section>
  );
}


function OperationsPill({
  accent,
  icon: Icon,
  label,
  value,
}: {
  accent: string;
  icon: LucideIcon;
  label: string;
  value: number;
}) {
  return (
    <article
      className="flex items-center gap-4 rounded-2xl border p-4"
      style={{
        backgroundColor: `${accent}0F`,
        borderColor: `${accent}24`,
      }}
    >
      <span
        className="inline-flex h-11 w-11 items-center justify-center rounded-full"
        style={{ backgroundColor: `${accent}18`, color: accent }}
      >
        <Icon size={19} />
      </span>
      <div>
        <p className="text-sm font-bold text-gray-500">{label}</p>
        <p className="mt-1 text-2xl font-extrabold text-gray-900">{value}</p>
      </div>
    </article>
  );
}


function QuickActions() {
  const actions = [
    { icon: UserPlus, label: "Add New User", path: "/super-admin/users" },
    { icon: PlusCircle, label: "Add New Branch", path: "/super-admin/branches" },
    {
      icon: Activity,
      label: "Today's Operations",
      path: "/super-admin/operations/today",
    },
    { icon: BarChart3, label: "View Reports", path: "/super-admin/reports" },
    { icon: ScrollText, label: "Audit Logs", path: "/super-admin/audit-logs" },
  ];

  return (
    <section>
      <h2 className="text-xl font-extrabold text-gray-900">Quick Actions</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {actions.map((action) => (
          <Link
            className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:bg-red-50 hover:shadow-lg hover:shadow-gray-900/5"
            key={action.label}
            to={action.path}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#C0392B]/10 text-[#C0392B]">
              <action.icon size={20} />
            </span>
            <p className="mt-4 text-sm font-extrabold text-gray-900">
              {action.label}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}


function LoadingGrid() {
  return (
    <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((item) => (
        <article
          className="h-44 animate-pulse rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
          key={item}
        >
          <div className="flex items-start justify-between">
            <div className="h-4 w-32 rounded bg-gray-200" />
            <div className="h-11 w-11 rounded-2xl bg-gray-100" />
          </div>
          <div className="mt-7 h-10 w-24 rounded bg-gray-200" />
          <div className="mt-4 h-4 w-44 rounded bg-gray-100" />
        </article>
      ))}
    </section>
  );
}


function StatusPill({ status }: { status: OperationsBranchStatus }) {
  const styles = {
    CLOSED: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
    NOT_OPENED_TODAY: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#F39C12]",
    OPEN: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#27AE60]",
  };
  const labels = {
    CLOSED: "Closed",
    NOT_OPENED_TODAY: "Not opened",
    OPEN: "Open",
  };

  return (
    <span
      className={`inline-flex shrink-0 rounded-full border px-3 py-1 text-xs font-extrabold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone) ?? "";
}


function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
