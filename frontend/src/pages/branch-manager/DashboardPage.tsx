import {
  AlertTriangle,
  ChevronRight,
  Clock,
  ExternalLink,
  ShoppingCart,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import { listDirectPOs } from "../../services/branchDirectProcurementService";
import { getBranchStockLevels } from "../../services/inventoryService";
import { getBranchRosterAttendance } from "../../services/rosterService";
import { getBranchAvailability } from "../../services/staffAvailabilityService";
import {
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
} from "../../types/staffAvailability";
import type {
  RosterAttendanceItem,
  RosterAttendanceResponse,
  RosterAttendanceStatus,
} from "../../types/roster";
import { getBranchCode } from "../../utils/branchDisplay";
import {
  formatOperationalDateTime,
  formatOperationalTime,
} from "../../utils/operationalTime";


export default function DashboardPage() {
  const navigate = useNavigate();
  const {
    assignedBranches,
    branchError,
    isLoadingBranches,
    refreshBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [logs, setLogs] = useState<StoreStatusLog[]>([]);
  const [availabilitySummary, setAvailabilitySummary] =
    useState<BranchAvailabilitySummary | null>(null);
  const [workforce, setWorkforce] = useState<RosterAttendanceResponse | null>(null);
  const [inventoryNote, setInventoryNote] = useState<ModuleNote | null>(null);
  const [activeOrders, setActiveOrders] = useState<number | null>(null);
  const [availabilityWeekStart] = useState(nextMondayIso);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLogsLoading, setIsLogsLoading] = useState(false);
  const [isAvailabilityLoading, setIsAvailabilityLoading] = useState(false);
  const [isWorkforceLoading, setIsWorkforceLoading] = useState(false);
  const [isActionOpen, setIsActionOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<StoreStatusAction | null>(null);
  const [notes, setNotes] = useState("");
  const [isEarlyCloseConfirmation, setIsEarlyCloseConfirmation] = useState(false);
  const [earlyCloseReason, setEarlyCloseReason] = useState("");

  const canOpen =
    selectedBranch?.current_status === "CLOSED" ||
    selectedBranch?.current_status === "NOT_OPENED_TODAY";
  const canClose = selectedBranch?.current_status === "OPEN";

  async function loadLogs(branchId: string) {
    if (!branchId) {
      setLogs([]);
      return;
    }
    setIsLogsLoading(true);
    try {
      setLogs(await getStoreStatusLogs(branchId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load store activity log.",
      );
    } finally {
      setIsLogsLoading(false);
    }
  }

  async function loadAvailability(branchId: string, weekStartDate: string) {
    if (!branchId || !weekStartDate) {
      setAvailabilitySummary(null);
      return;
    }
    setIsAvailabilityLoading(true);
    try {
      setAvailabilitySummary(await getBranchAvailability(branchId, weekStartDate));
    } catch (caughtError) {
      setAvailabilitySummary(null);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load staff availability.",
      );
    } finally {
      setIsAvailabilityLoading(false);
    }
  }

  async function loadWorkforce(branchId: string) {
    if (!branchId) {
      setWorkforce(null);
      return;
    }
    setIsWorkforceLoading(true);
    try {
      setWorkforce(await getBranchRosterAttendance(branchId));
    } catch (caughtError) {
      setWorkforce(null);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load today's workforce.",
      );
    } finally {
      setIsWorkforceLoading(false);
    }
  }

  async function loadInventoryAndOrders(branchId: string) {
    setInventoryNote(null);
    setActiveOrders(null);
    if (!branchId) return;
    const [levels, orders] = await Promise.allSettled([
      getBranchStockLevels(branchId),
      listDirectPOs(branchId),
    ]);
    if (levels.status === "fulfilled") {
      const { summary } = levels.value;
      const needAttention = summary.out_of_stock_count + summary.critical_count + summary.low_count;
      setInventoryNote(
        levels.value.levels.length === 0
          ? { text: "No items set up yet", status: "neutral" }
          : needAttention > 0
            ? { text: `${needAttention} item${needAttention === 1 ? "" : "s"} low or out of stock`, status: "warning" }
            : { text: "Stock looks good", status: "connected" },
      );
    } else {
      setInventoryNote({ text: "Could not load stock", status: "neutral" });
    }
    setActiveOrders(
      orders.status === "fulfilled"
        ? orders.value.filter((po) => ACTIVE_PO_STATUSES.has(po.status)).length
        : null,
    );
  }

  useEffect(() => {
    setError("");
    void loadLogs(selectedBranchId);
    void loadAvailability(selectedBranchId, availabilityWeekStart);
    void loadWorkforce(selectedBranchId);
    void loadInventoryAndOrders(selectedBranchId);
  }, [availabilityWeekStart, selectedBranchId]);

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
      await refreshBranches();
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

  if (isLoadingBranches) {
    return <DashboardLoading />;
  }

  if (!assignedBranches.length) {
    return (
      <section className="rounded-lg border border-white/[0.06] bg-[#141414] p-8 text-center">
        <h1 className="text-xl font-black text-[#F5F5F5]">
          No branch assigned yet.
        </h1>
        <p className="mt-2 text-sm text-[#F5F5F5]/50">
          Please contact IBC Admin.
        </p>
        {branchError ? (
          <p className="mt-4 text-sm text-[#E74C3C]">{branchError}</p>
        ) : null}
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Branch Manager
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-[#F5F5F5]">
            Daily Command Center
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#F5F5F5]/50">
            Store status, staff availability, and today&apos;s branch activity.
          </p>
        </div>
        <BranchSelector
          assignedBranches={assignedBranches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onBranchChange={setSelectedBranchId}
        />
      </header>

      {error ? (
        <div className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-lg border border-[#27AE60]/30 bg-[#27AE60]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {success}
        </div>
      ) : null}

      {selectedBranch ? (
        <>
          <StoreStatusHero
            branch={selectedBranch}
            canClose={canClose}
            canOpen={canOpen}
            onClose={() => openActionModal("CLOSED")}
            onOpen={() => openActionModal("OPENED")}
          />

          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <StatCard
              accent="#E8B96A"
              icon={TrendingUp}
              label="Today's Sales"
              note="Awaiting POS"
              value="€0"
            />
            <StatCard
              accent="#E8B96A"
              icon={ShoppingCart}
              label="Pending Orders"
              note={
                activeOrders === null
                  ? "Checking orders..."
                  : activeOrders === 0
                    ? "No pending orders"
                    : "Vendor orders not yet received"
              }
              value={activeOrders === null ? "–" : String(activeOrders)}
            />
            <StatCard
              accent="#E8B96A"
              icon={AlertTriangle}
              label="Open Incidents"
              note="All clear"
              value="0"
            />
          </section>

          <TodayWorkforceCard
            isLoading={isWorkforceLoading}
            workforce={workforce}
            onClick={() => navigate("/branch-manager/roster")}
          />

          <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
            <ActivityTimeline isLoading={isLogsLoading} logs={logs} />
            <QuickActions
              activeOrders={activeOrders}
              inventoryNote={inventoryNote}
              isRosterLoading={isWorkforceLoading}
              workforce={workforce}
            />
          </section>

          <PendingAvailabilityCard
            availabilitySummary={availabilitySummary}
            isLoading={isAvailabilityLoading}
          />
        </>
      ) : null}

      {isActionOpen && pendingAction ? (
        <StoreActionModal
          actionError={actionError}
          earlyCloseReason={earlyCloseReason}
          isEarlyCloseConfirmation={isEarlyCloseConfirmation}
          notes={notes}
          pendingAction={pendingAction}
          selectedBranch={selectedBranch}
          onCancel={() => {
            setIsActionOpen(false);
            setActionError("");
            setIsEarlyCloseConfirmation(false);
            setEarlyCloseReason("");
          }}
          onEarlyCloseReasonChange={setEarlyCloseReason}
          onNotesChange={setNotes}
          onSubmit={handleSubmitAction}
        />
      ) : null}
    </div>
  );
}


function BranchSelector({
  assignedBranches,
  onBranchChange,
  selectedBranch,
  selectedBranchId,
}: {
  assignedBranches: BranchCurrentStoreStatus[];
  onBranchChange: (branchId: string) => void;
  selectedBranch: BranchCurrentStoreStatus | null;
  selectedBranchId: string;
}) {
  return (
    <section className="min-w-0 rounded-lg border border-white/[0.06] bg-[#141414] p-4 xl:w-[360px]">
      <div className="flex items-center gap-3">
        <StatusDot status={selectedBranch?.current_status} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-[#F5F5F5]">
            {selectedBranch?.branch_name}
          </p>
          <p className="mt-1 text-xs text-[#F5F5F5]/45">
            {selectedBranch ? getBranchCode(selectedBranch) : "Code unavailable"}
          </p>
        </div>
      </div>
      {assignedBranches.length > 1 ? (
        <select
          className="mt-4 h-11 w-full rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-3 text-sm font-bold text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
          value={selectedBranchId}
          onChange={(event) => onBranchChange(event.target.value)}
        >
          {assignedBranches.map((branch) => (
            <option key={branch.branch_id} value={branch.branch_id}>
              {branch.branch_name}
            </option>
          ))}
        </select>
      ) : null}
    </section>
  );
}


function StoreStatusHero({
  branch,
  canClose,
  canOpen,
  onClose,
  onOpen,
}: {
  branch: BranchCurrentStoreStatus;
  canClose: boolean;
  canOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
}) {
  const isOpen = branch.current_status === "OPEN";
  const label = formatCurrentStatus(branch.current_status);
  return (
    <section
      className={[
        "overflow-hidden rounded-lg border p-6 shadow-sm",
        isOpen
          ? "border-[#27AE60]/30 bg-[#27AE60]/10"
          : "border-[#C0392B]/30 bg-[#C0392B]/10",
      ].join(" ")}
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-gray-500">
            Store Status
          </p>
          <h2 className="mt-3 text-5xl font-black tracking-tight text-gray-900">
            {label}
          </h2>
          <div className="mt-4 grid gap-2 text-sm text-gray-600 sm:grid-cols-2">
            <p>
              Opened:{" "}
              <span className="font-bold text-gray-900">
                {formatTime(branch.opened_today_at, branch.branch_timezone) || "—"}
              </span>
            </p>
            <p>
              Closed:{" "}
              <span className="font-bold text-gray-900">
                {formatTime(branch.closed_today_at, branch.branch_timezone) || "—"}
              </span>
            </p>
            <p className="sm:col-span-2">
              Performed by:{" "}
              <span className="font-bold text-gray-900">
                {branch.last_action_by ?? "No action today"}
              </span>
            </p>
          </div>
        </div>
        {isOpen ? (
          <button
            className="inline-flex h-12 items-center justify-center rounded-lg bg-[#E8B96A] px-6 text-sm font-black text-[#0A0A0A] transition hover:bg-[#f2c97e] disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canClose}
            type="button"
            onClick={onClose}
          >
            Close Store
          </button>
        ) : (
          <button
            className="inline-flex h-12 items-center justify-center rounded-lg bg-[#27AE60] px-6 text-sm font-black text-white transition hover:bg-[#2fc46e] disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canOpen}
            type="button"
            onClick={onOpen}
          >
            Open Store
          </button>
        )}
      </div>
    </section>
  );
}


function StatCard({
  accent,
  icon: Icon,
  label,
  note,
  value,
}: {
  accent: string;
  icon: LucideIcon;
  label: string;
  note: string;
  value: number | string;
}) {
  return (
    <article className="rounded-lg border border-white/[0.06] bg-[#141414] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.12em] text-[#F5F5F5]/40">
            {label}
          </p>
          <p className="mt-3 text-3xl font-black text-[#F5F5F5]">{value}</p>
        </div>
        <span
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${accent}18`, color: accent }}
        >
          <Icon size={19} />
        </span>
      </div>
      <p className="mt-3 text-sm text-[#F5F5F5]/45">{note}</p>
    </article>
  );
}


function TodayWorkforceCard({
  isLoading,
  onClick,
  workforce,
}: {
  isLoading: boolean;
  onClick: () => void;
  workforce: RosterAttendanceResponse | null;
}) {
  const summary = workforce?.summary;
  const remaining = summary
    ? Math.max(summary.total_scheduled - summary.signed_in - summary.signed_out, 0)
    : 0;
  const previewItems = workforce?.items.slice(0, 5) ?? [];

  return (
    <section className="rounded-[20px] border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-gray-900">Today&apos;s Workforce</h2>
          <p className="mt-1 text-sm text-gray-500">
            Based on published roster and attendance logs.
          </p>
        </div>
        <button
          className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-black text-[#C0392B] transition hover:border-[#C0392B]/40 hover:bg-[#C0392B]/5"
          type="button"
          onClick={onClick}
        >
          View All
          <ChevronRight size={17} strokeWidth={2.4} />
        </button>
      </div>

      {isLoading ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div className="h-20 animate-pulse rounded-2xl bg-gray-100" key={item} />
          ))}
        </div>
      ) : !workforce ? (
        <p className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-5 text-sm font-semibold text-gray-500">
          Unable to load workforce status.
        </p>
      ) : workforce.roster_connected ? (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <WorkforceMetric label="Scheduled" value={summary?.total_scheduled ?? 0} />
            <WorkforceMetric label="Signed In" value={summary?.signed_in ?? 0} />
            <WorkforceMetric label="Remaining" value={remaining} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <SummaryPill className="bg-[#F39C12]/10 text-[#9A5B00]">
              Late: {summary?.late ?? 0}
            </SummaryPill>
            <SummaryPill className="bg-[#E74C3C]/10 text-[#C0392B]">
              Absent: {summary?.absent ?? 0}
            </SummaryPill>
            <SummaryPill className="bg-gray-100 text-gray-600">
              Upcoming: {summary?.upcoming ?? 0}
            </SummaryPill>
            {(summary?.signed_in_no_roster ?? 0) > 0 ? (
              <SummaryPill className="bg-[#F39C12]/10 text-[#9A5B00]">
                {summary?.signed_in_no_roster ?? 0} signed in without roster
              </SummaryPill>
            ) : null}
          </div>
          <div className="mt-5 space-y-3">
            {previewItems.map((item) => (
              <WorkforcePreviewRow item={item} key={`${item.staff_id}-${item.role_name}`} />
            ))}
          </div>
        </>
      ) : (
        <div className="mt-5 rounded-2xl border border-[#F39C12]/25 bg-[#F39C12]/10 p-5">
          <p className="text-sm font-black text-[#8A5A12]">
            Roster not published for today
          </p>
          <button
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white"
            type="button"
            onClick={onClick}
          >
            Open Roster
          </button>
        </div>
      )}
    </section>
  );
}


function WorkforceMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-2 text-3xl font-black text-gray-900">{value}</p>
    </div>
  );
}


function WorkforcePreviewRow({ item }: { item: RosterAttendanceItem }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#C0392B]/10 text-xs font-black text-[#C0392B]">
          {avatarInitials(item.staff_name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-black text-gray-900">{item.staff_name}</p>
          <p className="mt-1 truncate text-xs font-semibold text-gray-500">
            {item.role_name ?? "No roster role"} ·{" "}
            {item.scheduled_start && item.scheduled_end
              ? `${item.scheduled_start} - ${item.scheduled_end}`
              : "No scheduled shift"}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RosterStatusPill status={item.attendance_status} />
        {item.sign_in_time ? (
          <span className="text-xs font-bold text-gray-500">
            In {formatTime(item.sign_in_time)}
          </span>
        ) : null}
      </div>
    </div>
  );
}


function RosterStatusPill({ status }: { status: RosterAttendanceStatus }) {
  const className: Record<RosterAttendanceStatus, string> = {
    ABSENT: "bg-[#E74C3C]/10 text-[#C0392B]",
    LATE: "bg-[#F39C12]/10 text-[#9A5B00]",
    ON_TIME: "bg-[#27AE60]/10 text-[#1F7A43]",
    SIGNED_IN_NO_ROSTER: "bg-[#F39C12]/10 text-[#9A5B00]",
    SIGNED_OUT: "bg-gray-100 text-gray-600",
    UPCOMING: "bg-gray-100 text-gray-600",
  };
  const label: Record<RosterAttendanceStatus, string> = {
    ABSENT: "Absent",
    LATE: "Late",
    ON_TIME: "Signed In",
    SIGNED_IN_NO_ROSTER: "No Roster",
    SIGNED_OUT: "Signed Out",
    UPCOMING: "Upcoming",
  };
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-black ${className[status]}`}>
      {label[status]}
    </span>
  );
}


function SummaryPill({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  return (
    <span className={`rounded-full px-3 py-1.5 text-xs font-black ${className}`}>
      {children}
    </span>
  );
}


function ActivityTimeline({
  isLoading,
  logs,
}: {
  isLoading: boolean;
  logs: StoreStatusLog[];
}) {
  return (
    <section className="rounded-lg border border-white/[0.06] bg-[#141414] p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#F5F5F5]">Today&apos;s Activity</h2>
          <p className="mt-1 text-sm text-[#F5F5F5]/45">
            Real store activity log.
          </p>
        </div>
        <span className="rounded-full border border-white/[0.06] px-3 py-1 text-xs font-black text-[#F5F5F5]/50">
          {logs.length} logs
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {isLoading ? (
          [0, 1, 2].map((item) => (
            <div
              className="h-20 animate-pulse rounded-lg bg-[#1C1C1C]"
              key={item}
            />
          ))
        ) : logs.length ? (
          logs.map((log) => (
            <article
              className="grid gap-3 rounded-lg border border-white/[0.06] bg-[#1C1C1C] p-4 md:grid-cols-[0.7fr_0.6fr_1fr_1.4fr]"
              key={log.id}
            >
              <p className="text-sm font-bold text-[#F5F5F5]/65">
                {formatDateTime(log.action_time, log.branch_timezone)}
              </p>
              <ActionBadge action={log.action} />
              <p className="text-sm font-semibold text-[#F5F5F5]/75">
                {log.performed_by_name}
              </p>
              <p className="text-sm text-[#F5F5F5]/45">
                {log.notes || "No notes"}
              </p>
            </article>
          ))
        ) : (
          <p className="rounded-lg border border-dashed border-white/[0.08] bg-[#1C1C1C] px-4 py-8 text-center text-sm text-[#F5F5F5]/45">
            No store activity logged today.
          </p>
        )}
      </div>
    </section>
  );
}


function QuickActions({
  activeOrders,
  inventoryNote,
  isRosterLoading,
  workforce,
}: {
  activeOrders: number | null;
  inventoryNote: ModuleNote | null;
  isRosterLoading: boolean;
  workforce: RosterAttendanceResponse | null;
}) {
  const rosterNote = isRosterLoading
    ? "Checking..."
    : workforce?.roster_connected
      ? "Published"
      : "Not published today";
  const actions = [
    {
      label: "View Staff Availability",
      note: "Connected",
      status: "connected",
      path: "/branch-manager/staff/availability",
    },
    {
      label: "View Audit Logs",
      note: "Connected",
      status: "connected",
      path: "/branch-manager/audit-logs",
    },
    {
      label: "Roster",
      note: rosterNote,
      status: workforce?.roster_connected ? "connected" : "neutral",
      path: "/branch-manager/roster",
    },
    {
      label: "Inventory",
      note: inventoryNote?.text ?? "Checking stock...",
      status: inventoryNote?.status ?? "neutral",
      path: "/branch-manager/inventory",
    },
    {
      label: "Orders",
      note:
        activeOrders === null
          ? "Checking orders..."
          : activeOrders === 0
            ? "No open vendor orders"
            : `${activeOrders} open vendor order${activeOrders === 1 ? "" : "s"}`,
      status: activeOrders === null ? "neutral" : "connected",
      path: "/branch-manager/orders",
    },
    {
      label: "Incidents",
      note: "Not connected yet",
      status: "neutral",
      path: "/branch-manager/incidents",
    },
  ];

  return (
    <section className="rounded-lg border border-white/[0.06] bg-[#141414] p-5">
      <h2 className="text-lg font-black text-[#F5F5F5]">Quick Actions</h2>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {actions.map((action) =>
          <Link
            className="group rounded-lg border border-white/[0.06] bg-[#1C1C1C] p-4 transition hover:border-[#E8B96A]/35 hover:bg-white/[0.04]"
            key={action.label}
            to={action.path}
          >
            <ActionContent
              label={action.label}
              note={action.note}
              status={action.status}
            />
          </Link>,
        )}
      </div>
    </section>
  );
}


function ActionContent({
  label,
  note,
  status,
}: {
  label: string;
  note: string;
  status: string;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-black text-[#F5F5F5]">{label}</p>
        <ExternalLink
          className="text-[#F5F5F5]/25 transition group-hover:text-[#E8B96A]"
          size={16}
        />
      </div>
      <p
        className={[
          "mt-2 text-xs font-bold",
          status === "connected"
            ? "text-[#27AE60]"
            : status === "warning"
              ? "text-[#F39C12]"
              : "text-[#F5F5F5]/40",
        ].join(" ")}
      >
        {note}
      </p>
    </>
  );
}


function PendingAvailabilityCard({
  availabilitySummary,
  isLoading,
}: {
  availabilitySummary: BranchAvailabilitySummary | null;
  isLoading: boolean;
}) {
  const pendingStaff = availabilitySummary?.not_submitted_staff ?? [];
  const pendingCount = pendingStaff.length;
  const hasSummary = Boolean(availabilitySummary);
  const isComplete = hasSummary && pendingCount === 0;
  const previewStaff = pendingStaff.slice(0, 3);
  const remainingCount = Math.max(pendingCount - previewStaff.length, 0);

  return (
    <section className="rounded-[20px] border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-4">
          <span
            className={[
              "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
              isComplete
                ? "bg-[#27AE60]/10 text-[#27AE60]"
                : "bg-[#F39C12]/10 text-[#F39C12]",
            ].join(" ")}
          >
            <Clock size={22} />
          </span>
          <div>
            <h2 className="text-lg font-black text-gray-900">
              Pending Availability Submissions
            </h2>
            <p className="mt-1 max-w-xl text-sm text-gray-500">
              Track staff who have not submitted availability for the upcoming
              week.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {isLoading ? (
                <span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-black text-gray-500">
                  Loading availability...
                </span>
              ) : !hasSummary ? (
                <span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-black text-gray-500">
                  Availability summary unavailable
                </span>
              ) : isComplete ? (
                <span className="rounded-full bg-[#27AE60]/10 px-3 py-1.5 text-xs font-black text-[#27AE60]">
                  All staff submitted
                </span>
              ) : (
                <>
                  {previewStaff.map((staff) => (
                    <span
                      className="rounded-full bg-[#F39C12]/10 px-3 py-1.5 text-xs font-black text-[#9A5B00]"
                      key={staff.staff_user_id}
                    >
                      {staff.staff_name}
                    </span>
                  ))}
                  {remainingCount > 0 ? (
                    <span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-black text-gray-500">
                      +{remainingCount} more
                    </span>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-5 rounded-2xl border border-gray-200 bg-gray-50 p-4 lg:min-w-[260px]">
          <div>
            <p
              className={[
                "text-4xl font-black leading-none",
                isComplete ? "text-[#27AE60]" : "text-[#F39C12]",
              ].join(" ")}
            >
              {isLoading || !hasSummary ? "—" : pendingCount}
            </p>
            <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-gray-500">
              Pending
            </p>
          </div>
          <Link
            className="inline-flex items-center gap-1 rounded-xl bg-[#C0392B] px-4 py-2.5 text-sm font-black text-white transition hover:bg-[#A93226]"
            to="/branch-manager/staff/availability"
          >
            View Availability
            <ChevronRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}


function StoreActionModal({
  actionError,
  earlyCloseReason,
  isEarlyCloseConfirmation,
  notes,
  onCancel,
  onEarlyCloseReasonChange,
  onNotesChange,
  onSubmit,
  pendingAction,
  selectedBranch,
}: {
  actionError: string;
  earlyCloseReason: string;
  isEarlyCloseConfirmation: boolean;
  notes: string;
  onCancel: () => void;
  onEarlyCloseReasonChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  pendingAction: StoreStatusAction;
  selectedBranch: BranchCurrentStoreStatus | null;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4">
      <form
        className="w-full max-w-md rounded-lg border border-white/[0.06] bg-[#141414] p-6 shadow-2xl"
        onSubmit={onSubmit}
      >
        <h2 className="text-xl font-black text-[#F5F5F5]">
          {pendingAction === "OPENED"
            ? "Open Store"
            : isEarlyCloseConfirmation
              ? "Confirm Early Store Close"
              : "Close Store"}
        </h2>
        <p className="mt-2 text-sm text-[#F5F5F5]/50">
          {isEarlyCloseConfirmation
            ? "You are trying to close before the scheduled closing time. Do you still want to close?"
            : `Add optional notes for ${selectedBranch?.branch_name}.`}
        </p>

        {actionError ? (
          <p className="mt-3 rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-3 py-2 text-sm font-semibold text-[#F5F5F5]">
            {actionError}
          </p>
        ) : null}

        {!isEarlyCloseConfirmation ? (
          <textarea
            className="mt-4 min-h-28 w-full rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-3 py-2 text-sm text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
            placeholder="Optional notes"
            value={notes}
            onChange={(event) => onNotesChange(event.target.value)}
          />
        ) : null}

        {isEarlyCloseConfirmation ? (
          <label className="mt-4 block">
            <span className="mb-2 block text-sm font-black text-[#F5F5F5]">
              Reason for early closure
            </span>
            <textarea
              className="min-h-28 w-full rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-3 py-2 text-sm text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
              required
              value={earlyCloseReason}
              onChange={(event) => onEarlyCloseReasonChange(event.target.value)}
            />
          </label>
        ) : null}

        <div className="mt-5 flex justify-end gap-3">
          <button
            className="rounded-lg border border-white/[0.06] px-4 py-2 text-sm font-black text-[#F5F5F5]/70 transition hover:bg-white/[0.04] hover:text-white"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#E8B96A] px-4 py-2 text-sm font-black text-[#0A0A0A] transition hover:bg-[#f2c97e] disabled:cursor-not-allowed disabled:opacity-45"
            disabled={isEarlyCloseConfirmation && !earlyCloseReason.trim()}
            type="submit"
          >
            {isEarlyCloseConfirmation ? "Confirm Early Close" : "Confirm"}
          </button>
        </div>
      </form>
    </div>
  );
}


function DashboardLoading() {
  return (
    <div className="space-y-5">
      <div className="h-28 animate-pulse rounded-lg bg-[#141414]" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div
            className="h-32 animate-pulse rounded-lg bg-[#141414]"
            key={item}
          />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-lg bg-[#141414]" />
    </div>
  );
}


function ActionBadge({ action }: { action: StoreStatusAction }) {
  const isOpened = action === "OPENED";
  return (
    <span
      className={[
        "inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-black ring-1",
        isOpened
          ? "bg-[#27AE60]/10 text-[#27AE60] ring-[#27AE60]/30"
          : "bg-[#E8B96A]/10 text-[#E8B96A] ring-[#E8B96A]/30",
      ].join(" ")}
    >
      {isOpened ? "OPENED" : "CLOSED"}
    </span>
  );
}


function StatusDot({ status }: { status?: string | null }) {
  if (status === "OPEN") {
    return (
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#27AE60] opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-[#27AE60]" />
      </span>
    );
  }
  return (
    <span
      className={[
        "h-3 w-3 rounded-full",
        status === "CLOSED" ? "bg-[#C0392B]" : "bg-[#F5F5F5]/25",
      ].join(" ")}
    />
  );
}


function formatCurrentStatus(status?: string | null) {
  if (status === "OPEN") return "OPEN";
  if (status === "CLOSED") return "CLOSED";
  return "NOT OPENED TODAY";
}


function formatDateTime(value?: string | null, timezone?: string | null) {
  return formatOperationalDateTime(value, timezone);
}


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone);
}


function avatarInitials(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}


function nextMondayIso() {
  const today = new Date();
  const day = today.getDay();
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7 || 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() + daysUntilMonday);
  return monday.toISOString().slice(0, 10);
}


type ModuleNote = { text: string; status: "connected" | "warning" | "neutral" };

/** Vendor orders still waiting to be received (the rest are received, closed or cancelled). */
const ACTIVE_PO_STATUSES = new Set(["DRAFT", "SENT", "INVOICED", "PARTIALLY_RECEIVED"]);
