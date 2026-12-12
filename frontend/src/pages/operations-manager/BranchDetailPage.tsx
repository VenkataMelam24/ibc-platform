import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Euro,
  Package,
  RefreshCw,
  Search,
  TrendingUp,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import AvatarInitials from "../../components/ui/AvatarInitials";
import NotConnectedCard from "../../components/ui/NotConnectedCard";
import { getBranchStockLevels } from "../../services/inventoryService";
import {
  getOperationsManagerBranchAllStaff,
  getOperationsManagerBranchAudits,
  getOperationsManagerBranchCurrentStaff,
  getOperationsManagerBranchOverview,
} from "../../services/operationsManagerBranchesService";
import { getStoreStatusLogs } from "../../services/storeStatusService";
import type {
  BranchAuditRead,
  BranchAuditScoreLabel,
} from "../../types/branchAudit";
import type {
  OperationsManagerAttendanceStatus,
  OperationsManagerBranchAllStaffResponse,
  OperationsManagerBranchCurrentStaffResponse,
  OperationsBranchDisplayStatus,
  OperationsManagerBranchOverview,
} from "../../types/operationsManagerBranches";
import type {
  BranchStockLevel,
  BranchStockLevelsResponse,
  BranchStockStatus,
} from "../../types/inventory";
import type { StoreStatusLog } from "../../types/storeStatus";
import {
  formatOperationalTime,
  resolveOperationalTimeZone,
} from "../../utils/operationalTime";


type BranchTab =
  | "overview"
  | "staff"
  | "inventory"
  | "incidents"
  | "audit-history";

const tabs: Array<{ id: BranchTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "staff", label: "Staff & Attendance" },
  { id: "inventory", label: "Inventory" },
  { id: "incidents", label: "Incidents" },
  { id: "audit-history", label: "Audit History" },
];


export default function BranchDetailPage() {
  const navigate = useNavigate();
  const { branchId } = useParams();
  const [activeTab, setActiveTab] = useState<BranchTab>("overview");
  const [branch, setBranch] = useState<OperationsManagerBranchOverview | null>(null);
  const [logs, setLogs] = useState<StoreStatusLog[]>([]);
  const [audits, setAudits] = useState<BranchAuditRead[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  async function loadBranchDetails() {
    if (!branchId) {
      setError("Branch not found or not assigned to you.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError("");
    try {
      const [branchOverview, storeLogs, auditHistory] = await Promise.all([
        getOperationsManagerBranchOverview(branchId),
        getStoreStatusLogs(branchId),
        getOperationsManagerBranchAudits(branchId),
      ]);
      setBranch(branchOverview);
      setLogs(
        [...storeLogs].sort(
          (first, second) =>
            new Date(first.action_time).getTime() -
            new Date(second.action_time).getTime(),
        ),
      );
      setAudits(auditHistory);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch details.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadBranchDetails();
  }, [branchId]);

  const auditTrend = useMemo(() => auditTrendText(audits), [audits]);

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 text-gray-500 shadow-sm">
        Loading branch details...
      </section>
    );
  }

  if (error || !branch) {
    return (
      <section className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <button
          className="mb-5 inline-flex items-center gap-2 text-sm font-black text-[#C0392B] hover:text-[#A93226]"
          type="button"
          onClick={() => navigate("/operations-manager/branches")}
        >
          <ArrowLeft size={17} />
          Back to My Branches
        </button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-black text-red-800">
              Branch not found or not assigned to you.
            </h1>
            {error ? <p className="mt-2 text-sm font-semibold text-red-700">{error}</p> : null}
          </div>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-black text-white hover:bg-[#A93226]"
            type="button"
            onClick={loadBranchDetails}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <button
          className="mb-5 inline-flex items-center gap-2 text-sm font-black text-[#C0392B] hover:text-[#A93226]"
          type="button"
          onClick={() => navigate("/operations-manager/branches")}
        >
          <ArrowLeft size={17} />
          Back to My Branches
        </button>

        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-black tracking-tight text-gray-900">
                {branch.branch_name}
              </h1>
              <StoreStatusBadge status={branch.display_status} />
            </div>
            <p className="mt-2 text-sm font-bold text-gray-500">
              {branch.branch_code} · {branch.city}
            </p>
            <p className="mt-4 text-sm font-semibold text-gray-700">
              {lastActionText(branch)}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Scheduled:{" "}
              {branch.scheduled_open_time && branch.scheduled_close_time
                ? `${branch.scheduled_open_time} - ${branch.scheduled_close_time}`
                : "Not set"}
            </p>
          </div>

          <Link
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226]"
            to={`/operations-manager/audit?branchId=${branch.branch_id}`}
          >
            <ClipboardCheck size={17} />
            Start New Audit
          </Link>
        </div>
      </section>

      <nav className="flex gap-4 overflow-x-auto border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            className={[
              "whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-black",
              activeTab === tab.id
                ? "border-[#C0392B] text-[#C0392B]"
                : "border-transparent text-gray-500 hover:text-gray-900",
            ].join(" ")}
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" ? (
        <OverviewTab branch={branch} logs={logs} />
      ) : null}
      {activeTab === "staff" ? (
        <StaffAttendanceTab
          branchId={branch.branch_id}
          branchTimezone={branch.branch_timezone}
        />
      ) : null}
      {activeTab === "inventory" ? (
        <InventoryTab
          branchId={branch.branch_id}
          branchTimezone={branch.branch_timezone}
        />
      ) : null}
      {activeTab === "incidents" ? <IncidentsTab /> : null}
      {activeTab === "audit-history" ? (
        <AuditHistoryTab
          audits={audits}
          branchId={branch.branch_id}
          trend={auditTrend}
        />
      ) : null}
    </div>
  );
}


function OverviewTab({
  branch,
  logs,
}: {
  branch: OperationsManagerBranchOverview;
  logs: StoreStatusLog[];
}) {
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Clock}
          label="Store Opened At"
          value={formatTime(branch.opened_today_at, branch.branch_timezone) || "-"}
        />
        <StatCard
          icon={Users}
          label="Staff on Duty"
          subtitle={
            branch.attendance_connected
              ? "Live attendance for today"
              : "Attendance not connected yet"
          }
          value={staffOnDutyOverviewValue(branch)}
        />
        <StatCard
          icon={TrendingUp}
          label="Today's Sales"
          subtitle="Sales not connected yet"
          value="-"
        />
        <StatCard
          icon={AlertTriangle}
          label="Open Incidents"
          subtitle="Incidents not connected yet"
          value="-"
        />
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-xl font-black text-gray-900">Today's Timeline</h2>
        {logs.length === 0 ? (
          <p className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-5 text-sm font-semibold text-gray-500">
            No events logged today.
          </p>
        ) : (
          <div className="mt-5 space-y-4">
            {logs.map((log) => (
              <TimelineEvent key={log.id} log={log} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}


function StaffAttendanceTab({
  branchId,
  branchTimezone,
}: {
  branchId: string;
  branchTimezone?: string | null;
}) {
  const [activeView, setActiveView] = useState<"current" | "total">("current");
  const [currentStaff, setCurrentStaff] =
    useState<OperationsManagerBranchCurrentStaffResponse | null>(null);
  const [totalStaff, setTotalStaff] =
    useState<OperationsManagerBranchAllStaffResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");

  async function loadStaffData(view = activeView) {
    setIsLoading(true);
    setError("");
    try {
      if (view === "current") {
        const response = await getOperationsManagerBranchCurrentStaff(branchId);
        setCurrentStaff(response);
      } else {
        const response = await getOperationsManagerBranchAllStaff(branchId);
        setTotalStaff(response);
      }
    } catch {
      setError("Unable to load staff data. Try refreshing.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadStaffData(activeView);
  }, [activeView, branchId]);

  const filteredTotalStaff = useMemo(() => {
    const query = search.trim().toLowerCase();
    const staff = totalStaff?.items ?? [];
    if (!query) return staff;
    return staff.filter((item) => item.full_name.toLowerCase().includes(query));
  }, [search, totalStaff]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex w-fit rounded-full border border-gray-200 bg-gray-50 p-1">
            {(["current", "total"] as const).map((view) => (
              <button
                className={[
                  "rounded-full px-4 py-2 text-sm font-black transition",
                  activeView === view
                    ? "bg-[#C0392B] text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900",
                ].join(" ")}
                key={view}
                type="button"
                onClick={() => setActiveView(view)}
              >
                {view === "current" ? "Current Staff" : "Total Staff"}
              </button>
            ))}
          </div>
          {activeView === "current" ? (
            <p className="text-sm font-bold text-gray-500">
              {todayLabel(branchTimezone)}
            </p>
          ) : null}
        </div>
      </section>

      {isLoading ? <StaffSkeleton /> : null}

      {!isLoading && error ? (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 text-[#E74C3C]" size={20} />
              <p className="text-sm font-bold text-red-800">{error}</p>
            </div>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
              type="button"
              onClick={() => loadStaffData()}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
        </section>
      ) : null}

      {!isLoading && !error && activeView === "current" && currentStaff ? (
        <CurrentStaffView data={currentStaff} />
      ) : null}

      {!isLoading && !error && activeView === "total" && totalStaff ? (
        <TotalStaffView
          data={totalStaff}
          filteredStaff={filteredTotalStaff}
          search={search}
          onSearchChange={setSearch}
        />
      ) : null}
    </div>
  );
}


function CurrentStaffView({
  data,
}: {
  data: OperationsManagerBranchCurrentStaffResponse;
}) {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <SummaryPill
            label="Scheduled"
            tone="border-gray-200 bg-gray-100 text-gray-700"
            value={data.summary.total_scheduled}
          />
          <SummaryPill
            label="Signed In"
            tone="border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]"
            value={data.summary.signed_in}
          />
          <SummaryPill
            label="Late"
            tone="border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B9770E]"
            value={data.summary.late}
          />
          <SummaryPill
            label="Absent"
            tone="border-[#E74C3C]/25 bg-[#E74C3C]/10 text-[#C0392B]"
            value={data.summary.absent}
          />
          <SummaryPill
            label="Upcoming"
            tone="border-gray-200 bg-gray-100 text-gray-600"
            value={data.summary.upcoming}
          />
          {data.summary.signed_in_no_roster > 0 ? (
            <SummaryPill
              label="No Roster"
              tone="border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B9770E]"
              value={data.summary.signed_in_no_roster}
            />
          ) : null}
        </div>
        <p className="mt-4 text-xs font-semibold text-gray-500">
          Late = signed in more than 10 minutes after scheduled start time
        </p>
        {!data.roster_connected ? (
          <p className="mt-3 rounded-xl border border-[#F39C12]/25 bg-[#F39C12]/10 px-4 py-3 text-sm font-semibold text-[#8A5A12]">
            No published roster for this date.
          </p>
        ) : (
          <p className="mt-3 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-semibold text-[#1F7A43]">
            Based on published roster and attendance logs.
          </p>
        )}
      </section>

      {data.items.length === 0 ? (
        <EmptyStaffState title="No scheduled or signed-in staff for this date." />
      ) : (
        <div className="space-y-3">
          {data.items.map((staff) => (
            <CurrentStaffCard key={staff.id} staff={staff} />
          ))}
        </div>
      )}
    </div>
  );
}


function CurrentStaffCard({
  staff,
}: {
  staff: OperationsManagerBranchCurrentStaffResponse["items"][number];
}) {
  const status = staff.attendance_status;
  return (
    <article
      className="rounded-2xl border border-gray-200 border-l-4 bg-white p-[18px] shadow-sm"
      style={{ borderLeftColor: attendanceStatusColor(status) }}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-4">
          <AvatarInitials
            className="h-12 w-12 text-sm font-black"
            imageUrl={staff.profile_image_url}
            name={staff.full_name}
            size="md"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-black text-gray-900">{staff.full_name}</h3>
              <AttendanceBadge status={status} />
            </div>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              {staff.trained_area || "Trained area not assigned"}
            </p>
            <p className="mt-2 text-sm font-bold text-gray-600">
              {staff.scheduled_start && staff.scheduled_end
                ? `${staff.role ?? "Scheduled"} · ${staff.scheduled_start} - ${staff.scheduled_end}`
                : staff.role ?? "Signed in without published roster"}
            </p>
            {staff.attendance_status === "LATE" && staff.late_by_minutes ? (
              <p className="mt-1 text-xs font-black text-[#B9770E]">
                Late by {staff.late_by_minutes} min
              </p>
            ) : null}
          </div>
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-4 lg:min-w-[560px]">
          <StaffMetric
            label="Scheduled"
            value={
              staff.scheduled_start && staff.scheduled_end
                ? `${staff.scheduled_start} - ${staff.scheduled_end}`
                : "-"
            }
          />
          <StaffMetric
            label="Sign-in"
            value={formatTime(staff.sign_in_time) || "-"}
          />
          <StaffMetric
            label="Today"
            value={formatHours(staff.hours_worked_today)}
          />
          <StaffMetric
            label="This Week"
            value={formatHours(staff.hours_worked_this_week)}
          />
        </div>
      </div>
    </article>
  );
}


function TotalStaffView({
  data,
  filteredStaff,
  onSearchChange,
  search,
}: {
  data: OperationsManagerBranchAllStaffResponse;
  filteredStaff: OperationsManagerBranchAllStaffResponse["items"];
  onSearchChange: (value: string) => void;
  search: string;
}) {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <SummaryPill
              label="Total Staff"
              tone="border-gray-200 bg-gray-100 text-gray-700"
              value={data.total}
            />
            <SummaryPill
              label="Active"
              tone="border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]"
              value={data.active_count}
            />
            <SummaryPill
              label="Inactive"
              tone="border-gray-200 bg-gray-100 text-gray-600"
              value={data.inactive_count}
            />
          </div>
          <label className="relative block w-full lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={17}
            />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-semibold text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
              placeholder="Search staff by name..."
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </label>
        </div>
      </section>

      {data.items.length === 0 ? (
        <EmptyStaffState title="No staff assigned to this branch yet." />
      ) : filteredStaff.length === 0 ? (
        <EmptyStaffState title="No staff match your search." />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {filteredStaff.map((staff) => (
            <TotalStaffCard key={staff.id} staff={staff} />
          ))}
        </div>
      )}
    </div>
  );
}


function TotalStaffCard({
  staff,
}: {
  staff: OperationsManagerBranchAllStaffResponse["items"][number];
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-[18px] shadow-sm">
      <div className="flex items-start gap-4">
        <AvatarInitials
          className="h-12 w-12 text-sm font-black"
          imageUrl={staff.profile_image_url}
          name={staff.full_name}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words text-lg font-black text-gray-900">
              {staff.full_name}
            </h3>
            <RoleBadge role={staff.role} />
            <StaffStatusBadge status={staff.status} />
          </div>
          <p className="mt-1 break-words text-sm font-semibold text-gray-600">
            {staff.email}
          </p>
          {staff.phone ? (
            <p className="mt-1 text-sm font-semibold text-gray-500">{staff.phone}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <TrainedAreaBadge value={staff.trained_area} />
            <span className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-black text-gray-600">
              {staff.employment_type || "Not connected yet"}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}


function SummaryPill({
  label,
  tone,
  value,
}: {
  label: string;
  tone: string;
  value: number;
}) {
  return (
    <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-black ${tone}`}>
      {value} {label}
    </span>
  );
}


function StaffMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-1 font-black text-gray-900">{value}</p>
    </div>
  );
}


function AttendanceBadge({ status }: { status: OperationsManagerAttendanceStatus }) {
  const styles: Record<OperationsManagerAttendanceStatus, string> = {
    ABSENT: "border-[#E74C3C]/25 bg-[#E74C3C]/10 text-[#C0392B]",
    LATE: "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B9770E]",
    ON_TIME: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    SIGNED_IN_NO_ROSTER: "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B9770E]",
    SIGNED_OUT: "border-gray-200 bg-gray-100 text-gray-600",
    UPCOMING: "border-gray-200 bg-gray-100 text-gray-600",
  };
  const labels: Record<OperationsManagerAttendanceStatus, string> = {
    ABSENT: "Absent",
    LATE: "Late",
    ON_TIME: "Signed In",
    SIGNED_IN_NO_ROSTER: "No Roster",
    SIGNED_OUT: "Signed Out",
    UPCOMING: "Upcoming",
  };
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}


function StaffStatusBadge({ status }: { status: "ACTIVE" | "INACTIVE" }) {
  const className =
    status === "ACTIVE"
      ? "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]"
      : "border-gray-200 bg-gray-100 text-gray-600";
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${className}`}>
      {status === "ACTIVE" ? "Active" : "Inactive"}
    </span>
  );
}


function RoleBadge({ role }: { role: string }) {
  const normalized = role.toUpperCase();
  const label = normalized === "BRANCH_MANAGER" ? "Branch Manager" : "Staff";
  const className =
    normalized === "BRANCH_MANAGER"
      ? "border-[#2980B9]/25 bg-[#2980B9]/10 text-[#21618C]"
      : "border-gray-200 bg-gray-100 text-gray-600";
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${className}`}>
      {label}
    </span>
  );
}


function TrainedAreaBadge({ value }: { value?: string | null }) {
  const normalized = value || "Not assigned";
  const styles: Record<string, string> = {
    Cashier: "border-purple-200 bg-purple-50 text-purple-700",
    Delivery: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    "Front of House": "border-blue-200 bg-blue-50 text-blue-700",
    "Kitchen Chef": "border-orange-200 bg-orange-50 text-orange-700",
    Packing: "border-gray-200 bg-gray-100 text-gray-600",
  };
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs font-black ${
        styles[normalized] ?? "border-gray-200 bg-gray-100 text-gray-600"
      }`}
    >
      {normalized}
    </span>
  );
}


function EmptyStaffState({ title }: { title: string }) {
  return (
    <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
      <Users className="mx-auto text-[#E8B96A]" size={34} />
      <p className="mt-4 text-sm font-black text-gray-700">{title}</p>
    </section>
  );
}


function StaffSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((item) => (
        <div
          className="animate-pulse rounded-2xl border border-gray-200 bg-white p-[18px] shadow-sm"
          key={item}
        >
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-full bg-gray-100" />
            <div className="flex-1 space-y-3">
              <div className="h-4 w-48 rounded bg-gray-100" />
              <div className="h-3 w-32 rounded bg-gray-100" />
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="h-12 rounded-xl bg-gray-100" />
                <div className="h-12 rounded-xl bg-gray-100" />
                <div className="h-12 rounded-xl bg-gray-100" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}


function InventoryTab({
  branchId,
  branchTimezone,
}: {
  branchId: string;
  branchTimezone?: string | null;
}) {
  const [data, setData] = useState<BranchStockLevelsResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  async function loadInventory() {
    setIsLoading(true);
    setError("");
    try {
      setData(await getBranchStockLevels(branchId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch inventory.",
      );
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadInventory();
  }, [branchId]);

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 text-sm font-semibold text-gray-500 shadow-sm">
        Loading branch inventory...
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-bold text-red-700">{error}</p>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-black text-white hover:bg-[#A93226]"
            type="button"
            onClick={() => void loadInventory()}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!data || data.levels.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
        <Package className="mx-auto text-[#E8B96A]" size={34} />
        <h2 className="mt-4 text-xl font-black text-gray-900">
          No branch inventory configured yet.
        </h2>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          Inventory items will appear here after branch stock is configured.
        </p>
      </section>
    );
  }

  const summary = data.summary;
  const belowMinCount = summary.critical_count + summary.low_count;

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCardCompact label="Total Items" value={data.levels.length} />
        <StatCardCompact
          label="Out of Stock"
          tone="red"
          value={summary.out_of_stock_count}
        />
        <StatCardCompact label="Below Min" tone="amber" value={belowMinCount} />
        <StatCardCompact
          label="Reorder Needed"
          tone="amber"
          value={summary.suggested_count}
        />
        <StatCardCompact label="Good" tone="green" value={summary.good_count} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-black text-gray-900">Branch Live Inventory</h2>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            Read-only stock health view for this branch.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1020px] w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs font-black uppercase tracking-[0.12em] text-gray-500">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Current Stock</th>
                <th className="px-4 py-3">Min Stock</th>
                <th className="px-4 py-3">Reorder Point</th>
                <th className="px-4 py-3">Max Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {data.levels.map((level) => (
                <tr key={level.item_id}>
                  <td className="px-4 py-3">
                    <p className="font-black text-gray-900">{level.item_name}</p>
                    <p className="mt-1 text-xs font-semibold text-gray-500">
                      {level.pack_description}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-black text-gray-900">
                    {level.current_quantity || "—"}
                  </td>
                  <td className="px-4 py-3 font-bold text-gray-700">
                    {level.min_stock || "—"}
                  </td>
                  <td className="px-4 py-3 font-bold text-gray-700">
                    {level.reorder_point || "—"}
                  </td>
                  <td className="px-4 py-3 font-bold text-gray-700">
                    {level.max_stock || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <InventoryStatusBadge status={level.status} />
                  </td>
                  <td className="px-4 py-3 font-semibold text-gray-600">
                    {inventoryLastUpdated(level, branchTimezone)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


function IncidentsTab() {
  return (
    <NotConnectedCard
      icon={AlertTriangle}
      title="Incidents module not connected yet."
      description="Branch incidents and action history will appear here once incident reporting is connected."
    />
  );
}


function AuditHistoryTab({
  audits,
  branchId,
  trend,
}: {
  audits: BranchAuditRead[];
  branchId: string;
  trend: string;
}) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-black text-gray-900">Audit History</h2>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              Real submitted audit reports for this branch.
            </p>
          </div>
          <Link
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
            to={`/operations-manager/audit?branchId=${branchId}`}
          >
            Start New Audit
            <ClipboardCheck size={16} />
          </Link>
        </div>
        <p className="mt-5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-600">
          {trend}
        </p>
      </section>

      {audits.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
          <ClipboardCheck className="mx-auto text-[#E8B96A]" size={34} />
          <h3 className="mt-4 text-xl font-black text-gray-900">
            No audit reports submitted yet.
          </h3>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            Start a new audit to create the first report for this branch.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {audits.map((audit) => (
            <AuditHistoryCard audit={audit} key={audit.id} />
          ))}
        </div>
      )}
    </div>
  );
}


function AuditHistoryCard({ audit }: { audit: BranchAuditRead }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
            {formatDate(audit.audit_date)} at {audit.audit_time.slice(0, 5)}
          </p>
          <h3 className="mt-2 text-xl font-black text-gray-900">
            Submitted by {audit.submitted_by_name}
          </h3>
          {audit.overall_notes ? (
            <p className="mt-2 text-sm font-semibold leading-6 text-gray-600">
              {audit.overall_notes}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2 lg:justify-end">
          <AuditBadge>{Number(audit.score_percentage).toFixed(0)}%</AuditBadge>
          <AuditBadge>{formatScoreLabel(audit.score_label)}</AuditBadge>
          <AuditBadge>{formatAuditLabel(audit.status)}</AuditBadge>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <AuditCount label="Passed" value={audit.passed_items} tone="text-[#27AE60]" />
        <AuditCount label="Failed" value={audit.failed_items} tone="text-[#C0392B]" />
        <AuditCount label="Attention" value={audit.needs_attention_items} tone="text-[#F39C12]" />
        <AuditCount label="Not checked" value={audit.not_checked_items} tone="text-gray-400" />
      </div>
    </article>
  );
}


function StatCard({
  icon: Icon,
  label,
  subtitle,
  value,
}: {
  icon: LucideIcon;
  label: string;
  subtitle?: string;
  value: string | number;
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-[#C0392B]">
          <Icon size={19} />
        </span>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.14em] text-gray-500">
            {label}
          </p>
          <p className="mt-1 text-2xl font-black text-gray-900">{value}</p>
        </div>
      </div>
      {subtitle ? (
        <p className="mt-4 text-xs font-bold text-gray-500">{subtitle}</p>
      ) : null}
    </article>
  );
}


function StatCardCompact({
  label,
  tone = "muted",
  value,
}: {
  label: string;
  tone?: "green" | "amber" | "red" | "muted";
  value: number;
}) {
  const className = {
    amber: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    green: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    muted: "border-gray-200 bg-white text-gray-700",
    red: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
  }[tone];

  return (
    <article className={`rounded-2xl border p-4 shadow-sm ${className}`}>
      <p className="text-xs font-black uppercase tracking-[0.12em]">{label}</p>
      <p className="mt-2 text-2xl font-black">{value}</p>
    </article>
  );
}


function AuditCount({
  label,
  tone,
  value,
}: {
  label: string;
  tone: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className={`text-xl font-black ${tone}`}>{value}</p>
      <p className="mt-1 text-xs font-bold text-gray-500">{label}</p>
    </div>
  );
}


function AuditBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex rounded-full border border-[#E8B96A]/30 bg-[#E8B96A]/15 px-3 py-1 text-xs font-black text-[#8A5A12]">
      {children}
    </span>
  );
}


function TimelineEvent({ log }: { log: StoreStatusLog }) {
  const isOpened = log.action === "OPENED";
  return (
    <article className="relative grid gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:grid-cols-[90px_40px_1fr] sm:items-start">
      <p className="text-sm font-bold text-gray-500">
        {formatTime(log.action_time, log.branch_timezone)}
      </p>
      <span
        className={[
          "inline-flex h-10 w-10 items-center justify-center rounded-full",
          isOpened
            ? "bg-[#27AE60]/10 text-[#27AE60]"
            : "bg-[#C0392B]/10 text-[#C0392B]",
        ].join(" ")}
      >
        {isOpened ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
      </span>
      <div>
        <p className="font-black text-gray-900">
          Store {isOpened ? "opened" : "closed"} by {log.performed_by_name}
        </p>
        {log.notes ? (
          <p className="mt-2 text-sm font-semibold text-gray-500">{log.notes}</p>
        ) : null}
      </div>
    </article>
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
    <span
      className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-black ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}


function InventoryStatusBadge({ status }: { status: BranchStockStatus }) {
  const styles: Record<BranchStockStatus, string> = {
    CRITICAL: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    GOOD: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    LOW: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    OUT_OF_STOCK: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
    SUGGESTED: "border-[#E8B96A]/35 bg-[#E8B96A]/15 text-[#8A5A12]",
    UNKNOWN: "border-gray-200 bg-gray-100 text-gray-600",
  };
  const labels: Record<BranchStockStatus, string> = {
    CRITICAL: "Below Min",
    GOOD: "Good",
    LOW: "Low",
    OUT_OF_STOCK: "Out Of Stock",
    SUGGESTED: "Reorder Needed",
    UNKNOWN: "Limits Missing",
  };
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${styles[status]}`}>
      {labels[status]}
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


function auditTrendText(audits: BranchAuditRead[]) {
  if (audits.length < 2) {
    return "Trend will appear after more audits.";
  }
  const latest = Number(audits[0].score_percentage);
  const previous = Number(audits[1].score_percentage);
  const delta = latest - previous;
  if (delta > 0) return `Audit score improved by ${delta.toFixed(0)} points.`;
  if (delta < 0) return `Audit score declined by ${Math.abs(delta).toFixed(0)} points.`;
  return "Audit score is unchanged from the previous report.";
}


function todayLabel(timezone?: string | null) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: resolveOperationalTimeZone(timezone),
    weekday: "long",
  }).format(new Date());
  return `Today · ${formatted}`;
}


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone) ?? "";
}


function inventoryLastUpdated(
  level: BranchStockLevel,
  branchTimezone?: string | null,
) {
  if (!level.last_scanned_at) {
    return "Not counted yet";
  }
  return formatTime(level.last_scanned_at, branchTimezone) || "Not counted yet";
}


function staffOnDutyOverviewValue(branch: OperationsManagerBranchOverview) {
  if (!branch.attendance_connected) {
    return "-";
  }
  if (branch.staff_scheduled_today == null) {
    return "-";
  }
  if (branch.staff_scheduled_today <= 0) {
    return "0 / 0";
  }
  const onDuty = Math.max(0, branch.staff_on_duty_now ?? 0);
  return `${onDuty} / ${branch.staff_scheduled_today}`;
}


function formatHours(value: number) {
  return `${Number(value || 0).toFixed(1)}h`;
}


function attendanceStatusColor(status: OperationsManagerAttendanceStatus) {
  const colors: Record<OperationsManagerAttendanceStatus, string> = {
    ABSENT: "#E74C3C",
    LATE: "#F39C12",
    ON_TIME: "#27AE60",
    SIGNED_IN_NO_ROSTER: "#F39C12",
    SIGNED_OUT: "#9CA3AF",
    UPCOMING: "#9CA3AF",
  };
  return colors[status];
}


function avatarInitials(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}


function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(new Date(value.includes("T") ? value : `${value}T00:00:00`));
}


function formatAuditLabel(value: string) {
  return value
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}


function formatScoreLabel(value: BranchAuditScoreLabel) {
  const labels = {
    CRITICAL_ATTENTION: "Critical Attention",
    EXCELLENT: "Excellent",
    GOOD: "Good",
    NEEDS_IMPROVEMENT: "Needs Improvement",
  };
  return labels[value];
}
