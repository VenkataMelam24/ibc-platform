import {
  Activity,
  CalendarCheck,
  CheckCircle,
  GitBranch,
  Pencil,
  RefreshCw,
  ScrollText,
  User,
  UserCheck,
  UserPlus,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import StakeholderLayout from "../../layouts/StakeholderLayout";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { getDashboardPath } from "../../routes/roleRoutes";
import { listAuditLogs } from "../../services/auditLogService";
import { listBranches } from "../../services/branchService";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import { getBranchManagerBranches } from "../../services/storeStatusService";
import { useAuth } from "../../services/AuthContext";
import type { AuditLogFilters, AuditLogItem } from "../../types/auditLog";
import type { BranchListItem } from "../../types/branch";
import { formatBerlinDateOnly, formatBerlinDateTime } from "../../utils/dateTime";


const PAGE_SIZE = 20;


type AuditMetadataRow = {
  key: string;
  label: string;
  value: string;
};


const METADATA_LABELS: Record<string, string> = {
  branch_id: "Branch",
  branch_name: "Branch",
  created_by_name: "Created By",
  created_by_user_id: "Created By",
  decision: "Decision",
  new_value: "New Value",
  old_value: "Previous Value",
  request_id: "Request ID",
  reviewed_by_name: "Reviewed By",
  reviewed_by_user_id: "Reviewed By",
  role_name: "Role",
  shift_end: "Shift End",
  shift_start: "Shift Start",
  staff_name: "Staff",
  staff_user_id: "Staff",
  updated_by_name: "Updated By",
  updated_by_user_id: "Updated By",
  week_start: "Week Start",
};


const METADATA_ORDER = [
  "staff_name",
  "staff_user_id",
  "branch_name",
  "branch_id",
  "decision",
  "reviewed_by_name",
  "reviewed_by_user_id",
  "created_by_name",
  "created_by_user_id",
  "updated_by_name",
  "updated_by_user_id",
  "week_start",
  "role_name",
  "shift_start",
  "shift_end",
  "old_value",
  "new_value",
  "request_id",
];


export default function AuditLogsPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [filters, setFilters] = useState<AuditLogFilters>({
    limit: PAGE_SIZE,
    offset: 0,
  });
  const [draftFilters, setDraftFilters] = useState<AuditLogFilters>({
    limit: PAGE_SIZE,
    offset: 0,
  });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const isAdmin = user?.role === "SUPER_ADMIN" || user?.role === "IBC_ADMIN";
  const currentPage = Math.floor((filters.offset ?? 0) / PAGE_SIZE) + 1;
  const hasNextPage = (filters.offset ?? 0) + PAGE_SIZE < total;

  async function loadLogs(activeFilters: AuditLogFilters = filters) {
    setIsLoading(true);
    setError("");
    try {
      const response = await listAuditLogs(activeFilters);
      setLogs(response.items);
      setTotal(response.total);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load audit logs.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadLogs(filters);
  }, []);

  useEffect(() => {
    async function loadBranches() {
      try {
        if (isAdmin) {
          setBranches(await listBranches());
        } else if (user?.role === "BRANCH_MANAGER") {
          const assignedBranches = await getBranchManagerBranches();
          setBranches(
            assignedBranches.map((branch) => ({
              id: branch.branch_id,
              name: branch.branch_name,
              code: "",
              city: "",
              is_active: true,
            })),
          );
        } else if (user?.role === "OPERATIONS_MANAGER") {
          const assignedBranches = await getOperationsManagerBranches();
          setBranches(
            assignedBranches.map((branch) => ({
              id: branch.branch_id,
              name: branch.branch_name,
              code: branch.branch_code,
              city: branch.city,
              is_active: true,
            })),
          );
        }
      } catch {
        setBranches([]);
      }
    }

    loadBranches();
  }, [isAdmin, user?.role]);

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextFilters = { ...draftFilters, offset: 0, limit: PAGE_SIZE };
    setFilters(nextFilters);
    loadLogs(nextFilters);
  }

  function handleClearFilters() {
    const nextFilters = { limit: PAGE_SIZE, offset: 0 };
    setDraftFilters(nextFilters);
    setFilters(nextFilters);
    loadLogs(nextFilters);
  }

  function goToPage(nextOffset: number) {
    const nextFilters = {
      ...filters,
      limit: PAGE_SIZE,
      offset: Math.max(0, nextOffset),
    };
    setFilters(nextFilters);
    setDraftFilters((current) => ({ ...current, offset: nextFilters.offset }));
    loadLogs(nextFilters);
  }

  const content = (
    <AuditLogsContent
      branches={branches}
      currentPage={currentPage}
      draftFilters={draftFilters}
      error={error}
      hasNextPage={hasNextPage}
      isAdmin={isAdmin}
      isLoading={isLoading}
      logs={logs}
      total={total}
      onApplyFilters={handleApplyFilters}
      onClearFilters={handleClearFilters}
      onDraftFiltersChange={setDraftFilters}
      onNextPage={() => goToPage((filters.offset ?? 0) + PAGE_SIZE)}
      onPreviousPage={() => goToPage((filters.offset ?? 0) - PAGE_SIZE)}
      onRetry={() => loadLogs(filters)}
    />
  );

  if (isAdmin) {
    return (
      <SuperAdminLayout
        title="Audit Logs"
        subtitle="Track important system and branch activities."
      >
        {content}
      </SuperAdminLayout>
    );
  }

  if (user?.role === "STAKEHOLDER") {
    return (
      <StakeholderLayout
        title="Audit Logs"
        subtitle="Track important system and branch activities."
      >
        {content}
      </StakeholderLayout>
    );
  }

  return (
    <main className="light-platform min-h-screen bg-gray-50 px-5 py-6 text-gray-900">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-3xl font-semibold text-amber-300">IBC</p>
            <h1 className="mt-5 text-2xl font-semibold">Audit Logs</h1>
            <p className="mt-1 text-sm text-neutral-400">
              Track important system and branch activities.
            </p>
          </div>
          <Link
            className="inline-flex h-10 items-center justify-center rounded-md border border-neutral-700 px-4 text-sm font-semibold text-neutral-200 hover:bg-neutral-900"
            to={user ? getDashboardPath(user.role) : "/login"}
          >
            Back to Dashboard
          </Link>
        </div>
        {content}
      </div>
    </main>
  );
}


function AuditLogsContent({
  branches,
  currentPage,
  draftFilters,
  error,
  hasNextPage,
  isAdmin,
  isLoading,
  logs,
  onApplyFilters,
  onClearFilters,
  onDraftFiltersChange,
  onNextPage,
  onPreviousPage,
  onRetry,
  total,
}: {
  branches: BranchListItem[];
  currentPage: number;
  draftFilters: AuditLogFilters;
  error: string;
  hasNextPage: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  logs: AuditLogItem[];
  onApplyFilters: (event: FormEvent<HTMLFormElement>) => void;
  onClearFilters: () => void;
  onDraftFiltersChange: (filters: AuditLogFilters) => void;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onRetry: () => void;
  total: number;
}) {
  const panelClass = isAdmin
    ? "rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.04)]"
    : "rounded-2xl border border-white/10 bg-neutral-900 p-5";
  const inputClass = isAdmin
    ? "h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm text-neutral-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
    : "h-11 rounded-xl border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25";
  const mutedText = isAdmin ? "text-[#6B7280]" : "text-neutral-400";

  return (
    <div className="space-y-5">
      <div
        className={
          isAdmin
            ? "rounded-2xl border border-[#E8B96A]/25 bg-[#E8B96A]/10 px-4 py-3 text-sm font-semibold text-[#3D0F0F]"
            : "rounded-2xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm font-semibold text-amber-100"
        }
      >
        {isAdmin
          ? "Viewing all organisation audit logs."
          : "Viewing audit logs for your assigned branch(es)."}
      </div>

      {error ? (
        <div
          className={
            isAdmin
              ? "rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700"
              : "rounded-2xl border border-red-400/30 bg-red-950/40 px-4 py-4 text-sm text-red-200"
          }
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>{error}</p>
            <button
              className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      <form className={panelClass} onSubmit={onApplyFilters}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-2 text-sm font-semibold">
            Branch
            <select
              className={inputClass}
              value={draftFilters.branch_id ?? ""}
              onChange={(event) =>
                onDraftFiltersChange({
                  ...draftFilters,
                  branch_id: event.target.value || undefined,
                })
              }
            >
              <option value="">All available branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          <FilterInput
            className={inputClass}
            label="Action"
            value={draftFilters.action ?? ""}
            onChange={(value) =>
              onDraftFiltersChange({ ...draftFilters, action: value || undefined })
            }
          />
          <FilterInput
            className={inputClass}
            label="Entity Type"
            value={draftFilters.entity_type ?? ""}
            onChange={(value) =>
              onDraftFiltersChange({
                ...draftFilters,
                entity_type: value || undefined,
              })
            }
          />
          <FilterInput
            className={inputClass}
            label="Date From"
            type="date"
            value={dateOnly(draftFilters.date_from)}
            onChange={(value) =>
              onDraftFiltersChange({
                ...draftFilters,
                date_from: value ? `${value}T00:00:00` : undefined,
              })
            }
          />
          <FilterInput
            className={inputClass}
            label="Date To"
            type="date"
            value={dateOnly(draftFilters.date_to)}
            onChange={(value) =>
              onDraftFiltersChange({
                ...draftFilters,
                date_to: value ? `${value}T23:59:59` : undefined,
              })
            }
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#A93226]"
            type="submit"
          >
            Apply Filters
          </button>
          <button
            className={
              isAdmin
                ? "rounded-xl border border-gray-300 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                : "rounded-xl border border-neutral-700 px-4 py-2 text-sm font-bold text-neutral-200 transition hover:bg-neutral-800"
            }
            type="button"
            onClick={onClearFilters}
          >
            Clear Filters
          </button>
        </div>
      </form>

      <section className={panelClass}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold">Activity Feed</h2>
            <p className={`mt-1 text-sm ${mutedText}`}>
              {total} recorded {total === 1 ? "activity" : "activities"}
            </p>
          </div>
          <Pagination
            currentPage={currentPage}
            hasNextPage={hasNextPage}
            isAdmin={isAdmin}
            onNextPage={onNextPage}
            onPreviousPage={onPreviousPage}
          />
        </div>

        {isLoading ? (
          <LoadingRows isAdmin={isAdmin} />
        ) : logs.length === 0 ? (
          <EmptyState isAdmin={isAdmin} />
        ) : (
          <div className="mt-5 divide-y divide-gray-100">
            {logs.map((log) => (
              <AuditLogRow isAdmin={isAdmin} key={log.id} log={log} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}


function AuditLogRow({
  isAdmin,
  log,
}: {
  isAdmin: boolean;
  log: AuditLogItem;
}) {
  const visual = getActionVisual(log.action);
  const Icon = visual.icon;
  const branchLabel = getBranchLabel(log);
  const hasMetadata = Boolean(log.metadata_json);
  const displayMetadata = getDisplayMetadata(log);
  const metadataRows = formatAuditMetadata(displayMetadata);
  const [showRawMetadata, setShowRawMetadata] = useState(false);

  return (
    <article
      className={
        isAdmin
          ? "py-5 first:pt-0 last:pb-0"
          : "border-white/10 py-5 first:pt-0 last:pb-0"
      }
    >
      <div className="grid gap-4 lg:grid-cols-[48px_1fr_auto] lg:items-start">
        <span
          className={`inline-flex h-12 w-12 items-center justify-center rounded-full ${visual.className}`}
        >
          <Icon size={21} />
        </span>
        <div className="min-w-0">
          <h3
            className={
              isAdmin
                ? "text-base font-extrabold text-[#111827]"
                : "text-base font-extrabold text-white"
            }
          >
            {formatAction(log.action)}
          </h3>
          <p className={isAdmin ? "mt-1 text-sm text-[#6B7280]" : "mt-1 text-sm text-neutral-400"}>
            by{" "}
            <span className={isAdmin ? "font-semibold text-[#111827]" : "font-semibold text-white"}>
              {log.actor_name ?? "System"}
            </span>
            {log.actor_email ? (
              <span className="text-inherit"> · {log.actor_email}</span>
            ) : null}
          </p>
          <p className={isAdmin ? "mt-1 text-sm text-[#6B7280]" : "mt-1 text-sm text-neutral-400"}>
            {branchLabel}
          </p>
          {safeMetadataSummary(displayMetadata) ? (
            <p className={isAdmin ? "mt-2 text-sm text-[#6B7280]" : "mt-2 text-sm text-neutral-400"}>
              {safeMetadataSummary(displayMetadata)}
            </p>
          ) : null}
          {hasMetadata ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-bold text-[#C0392B]">
                View details
              </summary>
              <div
                className={
                  isAdmin
                    ? "mt-3 rounded-xl border border-gray-200 bg-[#F8F9FA] p-4"
                    : "mt-3 rounded-xl border border-neutral-800 bg-neutral-950 p-4"
                }
              >
                <div className="divide-y divide-gray-200/70">
                  <AuditDetailRow
                    isAdmin={isAdmin}
                    label="Action Time"
                    value={formatDateTime(log.created_at)}
                  />
                  {metadataRows.map((row) => (
                    <AuditDetailRow
                      isAdmin={isAdmin}
                      key={row.key}
                      label={row.label}
                      value={row.value}
                    />
                  ))}
                </div>
                <button
                  className={
                    isAdmin
                      ? "mt-3 text-sm font-bold text-[#C0392B] hover:text-[#A93226]"
                      : "mt-3 text-sm font-bold text-[#E8B96A] hover:text-amber-200"
                  }
                  type="button"
                  onClick={() => setShowRawMetadata((current) => !current)}
                >
                  {showRawMetadata ? "Hide raw metadata" : "Show raw metadata"}
                </button>
                {showRawMetadata ? (
                  <pre
                    className={
                      isAdmin
                        ? "mt-3 max-w-full overflow-x-auto rounded-xl border border-gray-200 bg-white p-3 text-xs text-[#111827]"
                        : "mt-3 max-w-full overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-xs text-neutral-300"
                    }
                  >
                    {JSON.stringify(log.metadata_json, null, 2)}
                  </pre>
                ) : null}
              </div>
            </details>
          ) : null}
        </div>
        <time
          className={
            isAdmin
              ? "text-sm font-semibold text-[#6B7280] lg:text-right"
              : "text-sm font-semibold text-neutral-400 lg:text-right"
          }
        >
          {formatDateTime(log.created_at)}
        </time>
      </div>
    </article>
  );
}


function AuditDetailRow({
  isAdmin,
  label,
  value,
}: {
  isAdmin: boolean;
  label: string;
  value: string;
}) {
  return (
    <div className="grid gap-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt
        className={
          isAdmin
            ? "text-xs font-bold uppercase tracking-wide text-[#6B7280]"
            : "text-xs font-bold uppercase tracking-wide text-neutral-500"
        }
      >
        {label}
      </dt>
      <dd
        className={
          isAdmin
            ? "break-words text-sm font-semibold text-[#111827]"
            : "break-words text-sm font-semibold text-neutral-100"
        }
      >
        {value}
      </dd>
    </div>
  );
}


function Pagination({
  currentPage,
  hasNextPage,
  isAdmin,
  onNextPage,
  onPreviousPage,
}: {
  currentPage: number;
  hasNextPage: boolean;
  isAdmin: boolean;
  onNextPage: () => void;
  onPreviousPage: () => void;
}) {
  const buttonClass = isAdmin
    ? "rounded-xl border border-gray-300 px-3 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
    : "rounded-xl border border-neutral-700 px-3 py-2 text-sm font-bold text-neutral-200 transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="flex items-center gap-2">
      <button
        className={buttonClass}
        disabled={currentPage === 1}
        type="button"
        onClick={onPreviousPage}
      >
        Previous
      </button>
      <span className={isAdmin ? "text-sm font-bold text-[#6B7280]" : "text-sm font-bold text-neutral-400"}>
        Page {currentPage}
      </span>
      <button
        className={buttonClass}
        disabled={!hasNextPage}
        type="button"
        onClick={onNextPage}
      >
        Next
      </button>
    </div>
  );
}


function LoadingRows({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="mt-5 space-y-4">
      {[0, 1, 2, 3].map((item) => (
        <div
          className={isAdmin ? "animate-pulse rounded-2xl bg-[#F8F9FA] p-5" : "animate-pulse rounded-2xl bg-neutral-950 p-5"}
          key={item}
        >
          <div className="flex gap-4">
            <div className={isAdmin ? "h-12 w-12 rounded-full bg-gray-200" : "h-12 w-12 rounded-full bg-neutral-800"} />
            <div className="flex-1">
              <div className={isAdmin ? "h-4 w-40 rounded bg-gray-200" : "h-4 w-40 rounded bg-neutral-800"} />
              <div className={isAdmin ? "mt-3 h-3 w-64 rounded bg-gray-100" : "mt-3 h-3 w-64 rounded bg-neutral-800"} />
              <div className={isAdmin ? "mt-3 h-3 w-44 rounded bg-gray-100" : "mt-3 h-3 w-44 rounded bg-neutral-800"} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}


function EmptyState({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="px-5 py-14 text-center">
      <ScrollText className="mx-auto text-[#C0392B]" size={38} />
      <h3
        className={
          isAdmin
            ? "mt-4 text-lg font-extrabold text-[#111827]"
            : "mt-4 text-lg font-extrabold text-white"
        }
      >
        No audit logs found
      </h3>
      <p className={isAdmin ? "mt-2 text-sm text-[#6B7280]" : "mt-2 text-sm text-neutral-400"}>
        Try adjusting your filters or check back after activity is recorded.
      </p>
    </div>
  );
}


function FilterInput({
  className,
  label,
  onChange,
  type = "text",
  value,
}: {
  className: string;
  label: string;
  onChange: (value: string) => void;
  type?: string;
  value: string;
}) {
  return (
    <label className="grid gap-2 text-sm font-semibold">
      {label}
      <input
        className={className}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function formatAction(action: string): string {
  const normalizedAction = action.toLowerCase();
  if (normalizedAction === "staff_attendance.manual_signin_reviewed") {
    return "Manual Sign-In Reviewed";
  }
  if (normalizedAction === "staff_attendance.manual_signin_requested") {
    return "Manual Sign-In Requested";
  }

  return action
    .replace(/[._-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      const upperWord = word.toUpperCase();
      if (["IBC", "API", "OTP", "JWT"].includes(upperWord)) {
        return upperWord;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}


function getActionVisual(action: string): {
  className: string;
  icon: LucideIcon;
} {
  const normalizedAction = action.toLowerCase();
  if (
    normalizedAction.includes("opened") ||
    normalizedAction.includes("created")
  ) {
    return {
      className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
      icon: CheckCircle,
    };
  }
  if (
    normalizedAction.includes("closed") ||
    normalizedAction.includes("deactivated") ||
    normalizedAction.includes("deleted")
  ) {
    return {
      className: "bg-red-50 text-red-700 ring-1 ring-red-200",
      icon: XCircle,
    };
  }
  if (
    normalizedAction.includes("updated") ||
    normalizedAction.includes("modified") ||
    normalizedAction.includes("resent")
  ) {
    return {
      className: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
      icon: normalizedAction.includes("resent") ? RefreshCw : Pencil,
    };
  }
  if (normalizedAction.includes("user")) {
    if (normalizedAction.includes("invited")) {
      return {
        className: "bg-purple-50 text-purple-700 ring-1 ring-purple-200",
        icon: UserPlus,
      };
    }
    if (normalizedAction.includes("activated")) {
      return {
        className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
        icon: UserCheck,
      };
    }
    return {
      className: "bg-purple-50 text-purple-700 ring-1 ring-purple-200",
      icon: User,
    };
  }
  if (normalizedAction.includes("branch")) {
    return {
      className: "bg-blue-50 text-blue-700 ring-1 ring-blue-200",
      icon: GitBranch,
    };
  }
  if (normalizedAction.includes("availability")) {
    return {
      className: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200",
      icon: CalendarCheck,
    };
  }
  return {
    className: "bg-gray-100 text-gray-700 ring-1 ring-gray-200",
    icon: Activity,
  };
}


function getBranchLabel(log: AuditLogItem): string {
  const metadataBranchName =
    typeof log.resolved_metadata?.branch_name === "string"
      ? log.resolved_metadata.branch_name
      : typeof log.metadata_json?.branch_name === "string"
        ? log.metadata_json.branch_name
        : null;
  if (log.branch_name) return log.branch_name;
  if (metadataBranchName) return metadataBranchName;
  if (log.branch_id) return "Branch-specific activity";
  return "Organisation Wide";
}


function getDisplayMetadata(log: AuditLogItem): Record<string, unknown> | null {
  if (!log.metadata_json && !log.resolved_metadata) return null;

  const metadata = {
    ...(log.metadata_json ?? {}),
    ...(log.resolved_metadata ?? {}),
  };

  if (log.branch_name && !metadata.branch_name) {
    metadata.branch_name = log.branch_name;
  }

  if (
    log.actor_user_id &&
    log.actor_name &&
    metadata.reviewed_by_user_id === log.actor_user_id &&
    !metadata.reviewed_by_name
  ) {
    metadata.reviewed_by_name = log.actor_name;
  }

  return metadata;
}


function safeMetadataSummary(metadata: Record<string, unknown> | null): string {
  if (!metadata) return "";
  const parts: string[] = [];
  if (typeof metadata.branch_name === "string") {
    parts.push(`Branch: ${metadata.branch_name}`);
  }
  if (typeof metadata.status === "string") {
    parts.push(`Status: ${formatAction(metadata.status)}`);
  }
  if (typeof metadata.week_start_date === "string") {
    parts.push(`Week: ${metadata.week_start_date}`);
  }
  if (typeof metadata.score_percentage === "string") {
    parts.push(`Score: ${metadata.score_percentage}%`);
  }
  return parts.slice(0, 3).join(" · ");
}


function formatAuditMetadata(metadata: Record<string, unknown> | null): AuditMetadataRow[] {
  if (!metadata) return [];

  const keys = Object.keys(metadata)
    .filter((key) => !shouldSkipMetadataKey(key, metadata))
    .sort((left, right) => {
      const leftIndex = METADATA_ORDER.indexOf(left);
      const rightIndex = METADATA_ORDER.indexOf(right);
      if (leftIndex === -1 && rightIndex === -1) {
        return left.localeCompare(right);
      }
      if (leftIndex === -1) return 1;
      if (rightIndex === -1) return -1;
      return leftIndex - rightIndex;
    });

  return keys.map((key) => ({
    key,
    label: METADATA_LABELS[key] ?? titleCaseFromKey(key),
    value: formatMetadataValue(key, metadata[key]),
  }));
}


function shouldSkipMetadataKey(
  key: string,
  metadata: Record<string, unknown>,
): boolean {
  const hasStaffName = hasText(metadata.staff_name);
  const hasBranchName = hasText(metadata.branch_name);
  const hasReviewerName = hasText(metadata.reviewed_by_name);
  const hasCreatorName = hasText(metadata.created_by_name);
  const hasUpdaterName = hasText(metadata.updated_by_name);
  const hasUserName = hasText(metadata.user_name);

  return (
    (key === "staff_user_id" && hasStaffName) ||
    (key === "branch_id" && hasBranchName) ||
    (key === "reviewed_by_user_id" && hasReviewerName) ||
    (key === "created_by_user_id" && hasCreatorName) ||
    (key === "updated_by_user_id" && hasUpdaterName) ||
    (key === "user_id" && hasUserName)
  );
}


function formatMetadataValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return new Intl.NumberFormat("en-GB").format(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value.map((item) => formatMetadataValue(key, item)).join(", ");
  }

  if (typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    const entries = Object.entries(objectValue);
    if (entries.length === 0) return "—";
    if (entries.length <= 3) {
      return entries
        .map(([entryKey, entryValue]) => {
          return `${titleCaseFromKey(entryKey)}: ${formatMetadataValue(entryKey, entryValue)}`;
        })
        .join(" · ");
    }
    return JSON.stringify(value);
  }

  const text = String(value);
  if (isDateOnly(text)) {
    return formatDateOnly(text);
  }
  if (isTimeOnly(text)) {
    return text.slice(0, 5);
  }
  if (isIdKey(key) && isUuidLike(text)) {
    return shortenId(text);
  }
  if (isUpperEnumLike(text)) {
    return formatAction(text);
  }
  return text;
}


function titleCaseFromKey(key: string): string {
  return key
    .replace(/[._-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}


function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}


function isIdKey(key: string): boolean {
  return key === "id" || key === "request_id" || key.endsWith("_id");
}


function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}


function shortenId(value: string): string {
  return `${value.slice(0, 8)}...`;
}


function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}


function formatDateOnly(value: string): string {
  return formatBerlinDateOnly(value);
}


function isTimeOnly(value: string): boolean {
  return /^\d{2}:\d{2}(:\d{2})?$/.test(value);
}


function isUpperEnumLike(value: string): boolean {
  return /^[A-Z][A-Z0-9_]*$/.test(value) && /[A-Z]/.test(value);
}


function formatDateTime(value?: string | null) {
  if (!value) return "Not set";
  return formatBerlinDateTime(value);
}


function dateOnly(value?: string) {
  return value ? value.slice(0, 10) : "";
}
