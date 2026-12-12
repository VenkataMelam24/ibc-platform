import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Lock,
  MapPin,
  RefreshCw,
  Star,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import AvatarInitials from "../../components/ui/AvatarInitials";
import {
  getOpsRosterDetail,
  listOpsRosterBranches,
} from "../../services/operationsManagerRosterService";
import type {
  OpsRosterBranch,
  OpsRosterDetail,
  OpsRosterEntry,
  OpsRosterShiftConfig,
  OpsRosterStatus,
  OpsRosterSummary,
} from "../../types/operationsManagerRoster";
import { formatBerlinWeekRange, getBerlinWeekStartMonday } from "../../utils/dateTime";


const DAYS = [
  { key: "MON", label: "Monday", short: "Mon" },
  { key: "TUE", label: "Tuesday", short: "Tue" },
  { key: "WED", label: "Wednesday", short: "Wed" },
  { key: "THU", label: "Thursday", short: "Thu" },
  { key: "FRI", label: "Friday", short: "Fri" },
  { key: "SAT", label: "Saturday", short: "Sat" },
  { key: "SUN", label: "Sunday", short: "Sun" },
];
const WEEKDAY_DAYS = DAYS.slice(0, 5);
const WEEKEND_DAYS = DAYS.slice(5);
const BASE_ROLES = ["KITCHEN_CHEF", "KITCHEN_HELPER", "FRONT_OF_HOUSE"];


export function SharedRosterPage() {
  const [weekStart, setWeekStart] = useState(() => getBerlinWeekStartMonday());
  const [branches, setBranches] = useState<OpsRosterBranch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OpsRosterDetail | null>(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    try {
      const response = await listOpsRosterBranches(weekStart);
      setBranches(response);
      if (selectedBranchId && !response.some((branch) => branch.branch_id === selectedBranchId)) {
        setSelectedBranchId(null);
        setDetail(null);
      }
    } catch (caughtError) {
      setBranches([]);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load roster. Try refreshing.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function loadDetail(branchId: string) {
    setIsDetailLoading(true);
    setDetailError("");
    try {
      setDetail(await getOpsRosterDetail(branchId, weekStart));
      setSelectedBranchId(branchId);
    } catch (caughtError) {
      setDetail(null);
      setDetailError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load roster. Try refreshing.",
      );
    } finally {
      setIsDetailLoading(false);
    }
  }

  useEffect(() => {
    void loadBranches();
  }, [weekStart]);

  useEffect(() => {
    if (selectedBranchId) {
      void loadDetail(selectedBranchId);
    }
  }, [weekStart]);

  const selectedBranch = branches.find((branch) => branch.branch_id === selectedBranchId);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            ROSTER
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            Branch Rosters
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            View rosters for your assigned branches
          </p>
        </div>
        <WeekSelector
          weekStart={weekStart}
          onNext={() => setWeekStart((current) => addDaysIso(current, 7))}
          onPrevious={() => setWeekStart((current) => addDaysIso(current, -7))}
        />
      </header>

      {selectedBranchId ? (
        <RosterDetailView
          branch={selectedBranch}
          detail={detail}
          error={detailError}
          isLoading={isDetailLoading}
          weekStart={weekStart}
          onBack={() => {
            setSelectedBranchId(null);
            setDetail(null);
            setDetailError("");
          }}
          onRetry={() => void loadDetail(selectedBranchId)}
        />
      ) : (
        <BranchSelectionView
          branches={branches}
          error={error}
          isLoading={isLoading}
          onRefresh={loadBranches}
          onSelect={(branchId) => void loadDetail(branchId)}
        />
      )}
    </div>
  );
}


export default function OperationsManagerRosterPage() {
  return <SharedRosterPage />;
}


function WeekSelector({
  onNext,
  onPrevious,
  weekStart,
}: {
  onNext: () => void;
  onPrevious: () => void;
  weekStart: string;
}) {
  return (
    <div className="inline-flex w-fit items-center overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <button
        aria-label="Previous week"
        className="inline-flex h-11 w-11 items-center justify-center text-gray-600 hover:bg-gray-50"
        type="button"
        onClick={onPrevious}
      >
        <ChevronLeft size={18} />
      </button>
      <span className="border-x border-gray-200 px-4 text-sm font-black text-gray-900">
        Week of {formatWeekRange(weekStart)}
      </span>
      <button
        aria-label="Next week"
        className="inline-flex h-11 w-11 items-center justify-center text-gray-600 hover:bg-gray-50"
        type="button"
        onClick={onNext}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}


function BranchSelectionView({
  branches,
  error,
  isLoading,
  onRefresh,
  onSelect,
}: {
  branches: OpsRosterBranch[];
  error: string;
  isLoading: boolean;
  onRefresh: () => void;
  onSelect: (branchId: string) => void;
}) {
  if (error) {
    return <ErrorState message={error} onRetry={onRefresh} />;
  }
  if (isLoading) {
    return (
      <section className="grid gap-5 xl:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div className="h-52 animate-pulse rounded-2xl bg-white" key={item} />
        ))}
      </section>
    );
  }
  if (!branches.length) {
    return (
      <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
        <GitBranch className="mx-auto text-[#E8B96A]" size={34} />
        <h2 className="mt-4 text-xl font-black text-gray-900">
          No branches assigned
        </h2>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          Assigned branches will appear here.
        </p>
      </section>
    );
  }
  return (
    <section className="grid gap-5 xl:grid-cols-2">
      {branches.map((branch) => (
        <button
          className="rounded-2xl border border-gray-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#E8B96A]/50 hover:shadow-md"
          key={branch.branch_id}
          type="button"
          onClick={() => onSelect(branch.branch_id)}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
                {branch.branch_code}
              </p>
              <h2 className="mt-2 text-2xl font-black text-gray-900">
                {branch.branch_name}
              </h2>
              <p className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-gray-500">
                <MapPin size={15} />
                {branch.city}
              </p>
            </div>
            <StatusBadge status={branch.roster_status} />
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4">
            <p className="text-sm font-bold text-gray-500">
              {formatWeekRange(branch.week_start)}
            </p>
            <span className="inline-flex items-center gap-1 text-sm font-black text-[#C0392B]">
              View Roster
              <ChevronRight size={16} />
            </span>
          </div>
        </button>
      ))}
    </section>
  );
}


function RosterDetailView({
  branch,
  detail,
  error,
  isLoading,
  onBack,
  onRetry,
  weekStart,
}: {
  branch?: OpsRosterBranch;
  detail: OpsRosterDetail | null;
  error: string;
  isLoading: boolean;
  onBack: () => void;
  onRetry: () => void;
  weekStart: string;
}) {
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }
  if (isLoading || !detail) {
    return (
      <div className="space-y-5">
        <div className="h-28 animate-pulse rounded-2xl bg-white" />
        <div className="h-96 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  const hasCrossBranch = [
    ...detail.weekday_roster,
    ...detail.weekend_roster,
  ].some((entry) => entry.is_cross_branch);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <button
          className="inline-flex items-center gap-2 text-sm font-black text-[#C0392B] hover:text-[#A93226]"
          type="button"
          onClick={onBack}
        >
          <ChevronLeft size={17} />
          Back to Branches
        </button>
        <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
              {detail.branch.branch_code} · {detail.branch.city}
            </p>
            <h2 className="mt-2 text-3xl font-black text-gray-900">
              {detail.branch.name}
            </h2>
            <p className="mt-2 text-sm font-semibold text-gray-500">
              {formatWeekRange(weekStart)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={detail.roster_status} />
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-black text-gray-600">
              <Lock size={13} />
              Read Only
            </span>
          </div>
        </div>
      </section>

      {hasCrossBranch ? (
        <section className="rounded-2xl border border-[#2980B9]/20 bg-[#2980B9]/10 px-5 py-4 text-sm font-bold text-[#21618C]">
          This roster includes staff from other branches.
        </section>
      ) : null}

      {detail.roster_status === "NOT_STARTED" ? (
        <RosterEmptyState title="No roster created for this week." />
      ) : null}
      {detail.roster_status === "DRAFT" ? (
        <RosterEmptyState title="Roster is still in draft and not yet published." />
      ) : null}

      {detail.roster_status === "PUBLISHED" ? (
        <>
          <RosterTable
            days={WEEKDAY_DAYS}
            entries={detail.weekday_roster}
            shiftConfig={detail.shift_config}
            subtitle="Monday - Friday"
            title="Weekday Roster"
          />
          <RosterTable
            days={WEEKEND_DAYS}
            entries={detail.weekend_roster}
            shiftConfig={detail.shift_config}
            subtitle="Saturday - Sunday"
            title="Weekend Roster"
          />
          <WeeklySummary summary={detail.summary} />
          {detail.has_changes_from_previous && detail.changes.length ? (
            <ChangesSection detail={detail} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}


function RosterTable({
  days,
  entries,
  shiftConfig,
  subtitle,
  title,
}: {
  days: typeof DAYS;
  entries: OpsRosterEntry[];
  shiftConfig: OpsRosterShiftConfig[];
  subtitle: string;
  title: string;
}) {
  const roleCodes = activeRoleCodes(entries, shiftConfig, days[0]?.key === "SAT" ? "WEEKEND" : "WEEKDAY");
  const entriesByDayRole = useMemo(() => {
    const grouped = new Map<string, OpsRosterEntry[]>();
    for (const entry of entries) {
      const key = `${entry.day_of_week}:${entry.role_name}`;
      grouped.set(key, [...(grouped.get(key) ?? []), entry]);
    }
    return grouped;
  }, [entries]);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-200 px-5 py-4">
        <h2 className="text-xl font-black text-gray-900">{title}</h2>
        <p className="mt-1 text-sm font-semibold text-gray-500">{subtitle}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[920px] w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs font-black uppercase tracking-[0.12em] text-gray-500">
            <tr>
              <th className="px-4 py-4">Day</th>
              <th className="px-4 py-4">Opening Hours</th>
              {roleCodes.map((roleCode) => (
                <th className="px-4 py-4" key={roleCode}>
                  {roleLabel(roleCode, shiftConfig)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {days.map((day) => (
              <tr key={day.key}>
                <td className="px-4 py-4 align-top">
                  <p className="font-black text-gray-900">{day.label}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-500">
                    {formatRosterDate(
                      entries.find((entry) => entry.day_of_week === day.key)?.date,
                    )}
                  </p>
                </td>
                <td className="px-4 py-4 align-top font-bold text-gray-600">
                  {openingHoursForDay(day.key, shiftConfig)}
                </td>
                {roleCodes.map((roleCode) => (
                  <td className="px-4 py-4 align-top" key={`${day.key}-${roleCode}`}>
                    <RoleCell
                      entries={entriesByDayRole.get(`${day.key}:${roleCode}`) ?? []}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function RoleCell({ entries }: { entries: OpsRosterEntry[] }) {
  if (!entries.length) {
    return <span className="text-sm font-bold text-gray-400">—</span>;
  }
  return (
    <div className="space-y-2">
      {entries.map((entry) => (
        <div
          className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2"
          key={entry.entry_id}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-gray-900">{entry.staff_name}</span>
            {entry.changed_from_previous ? (
              <Star className="fill-[#E8B96A] text-[#E8B96A]" size={14} />
            ) : null}
          </div>
          <p className="mt-1 text-xs font-bold text-gray-500">
            {entry.shift_start} - {entry.shift_end} ({entry.hours}h)
          </p>
          {entry.is_cross_branch && entry.home_branch_name ? (
            <span className="mt-2 inline-flex rounded-full bg-[#2980B9]/10 px-2 py-1 text-[11px] font-black text-[#21618C]">
              From {entry.home_branch_name}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}


function WeeklySummary({ summary }: { summary: OpsRosterSummary[] }) {
  const dayTotals = DAYS.reduce<Record<string, number>>((totals, day) => {
    totals[day.key] = summary.reduce(
      (total, item) => total + (item.hours_by_day[day.key] ?? 0),
      0,
    );
    return totals;
  }, {});
  const grandTotal = summary.reduce((total, item) => total + item.total_hours, 0);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-200 px-5 py-4">
        <h2 className="text-xl font-black text-gray-900">Weekly Summary</h2>
        <p className="mt-1 text-sm font-semibold text-gray-500">
          Hours per staff member this week
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs font-black uppercase tracking-[0.12em] text-gray-500">
            <tr>
              <th className="px-4 py-4">Staff</th>
              {DAYS.map((day) => (
                <th className="px-4 py-4" key={day.key}>{day.short}</th>
              ))}
              <th className="px-4 py-4">Total Hrs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {summary.map((item) => (
              <tr key={item.staff_id}>
                <td className="px-4 py-4">
                  <div className="flex items-center gap-3">
                    <AvatarInitials
                      className="h-9 w-9 text-xs font-black"
                      imageUrl={item.profile_image_url}
                      name={item.staff_name}
                      size="sm"
                    />
                    <div>
                      <p className="font-black text-gray-900">{item.staff_name}</p>
                      {item.is_cross_branch && item.home_branch_name ? (
                        <p className="mt-1 text-xs font-bold text-[#21618C]">
                          From {item.home_branch_name}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </td>
                {DAYS.map((day) => (
                  <td className="px-4 py-4 font-bold text-gray-600" key={day.key}>
                    {formatHoursCell(item.hours_by_day[day.key])}
                  </td>
                ))}
                <td className={`px-4 py-4 font-black ${totalHoursClass(item.total_hours)}`}>
                  {item.total_hours.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-gray-200 bg-[#E8B96A]/10">
            <tr>
              <td className="px-4 py-4 font-black text-gray-900">Total</td>
              {DAYS.map((day) => (
                <td className="px-4 py-4 font-black text-gray-900" key={day.key}>
                  {dayTotals[day.key].toFixed(1)}
                </td>
              ))}
              <td className="px-4 py-4 font-black text-[#8A5A12]">
                {grandTotal.toFixed(1)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}


function ChangesSection({ detail }: { detail: OpsRosterDetail }) {
  return (
    <section className="rounded-2xl border border-[#E8B96A]/40 bg-white p-5 shadow-sm">
      <h2 className="text-xl font-black text-gray-900">Changes from Last Week</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {detail.changes.map((change, index) => (
          <article
            className="rounded-xl border border-gray-200 bg-gray-50 p-4"
            key={`${change.day_of_week}-${change.role_name}-${index}`}
          >
            <p className="text-sm font-black text-gray-900">
              {change.day_of_week} · {change.role_label}
            </p>
            <p className="mt-2 text-sm text-gray-600">
              {change.previous_staff_name ?? "—"} → {change.new_staff_name ?? "—"}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}


function StatusBadge({ status }: { status: OpsRosterStatus }) {
  const styles: Record<OpsRosterStatus, string> = {
    DRAFT: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    NOT_STARTED: "border-gray-200 bg-gray-100 text-gray-600",
    PUBLISHED: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
  };
  const labels: Record<OpsRosterStatus, string> = {
    DRAFT: "Draft",
    NOT_STARTED: "Not Started",
    PUBLISHED: "Published",
  };
  return (
    <span className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-black ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}


function RosterEmptyState({ title }: { title: string }) {
  return (
    <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center shadow-sm">
      <GitBranch className="mx-auto text-[#E8B96A]" size={34} />
      <h2 className="mt-4 text-xl font-black text-gray-900">{title}</h2>
    </section>
  );
}


function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 text-[#C0392B]" size={20} />
          <div>
            <h2 className="text-sm font-black text-red-800">
              Unable to load roster. Try refreshing.
            </h2>
            <p className="mt-1 text-sm font-semibold text-red-700">{message}</p>
          </div>
        </div>
        <button
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
          type="button"
          onClick={onRetry}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
    </section>
  );
}


function activeRoleCodes(
  entries: OpsRosterEntry[],
  shiftConfig: OpsRosterShiftConfig[],
  dayType: "WEEKDAY" | "WEEKEND",
) {
  const configured = new Set(
    shiftConfig
      .filter((item) => item.day_type === dayType && item.is_active)
      .map((item) => item.role_name),
  );
  const present = new Set(entries.map((entry) => entry.role_name));
  const roles = [...BASE_ROLES];
  if (configured.has("RUNNER") || present.has("RUNNER")) {
    roles.push("RUNNER");
  }
  return roles;
}


function roleLabel(roleCode: string, shiftConfig: OpsRosterShiftConfig[]) {
  return shiftConfig.find((item) => item.role_name === roleCode)?.role_label ?? roleCode;
}


function openingHoursForDay(day: string, shiftConfig: OpsRosterShiftConfig[]) {
  const dayType = day === "SAT" || day === "SUN" ? "WEEKEND" : "WEEKDAY";
  const activeConfigs = shiftConfig.filter(
    (item) => item.day_type === dayType && item.is_active,
  );
  if (!activeConfigs.length) return "Closed";
  const starts = activeConfigs.map((item) => item.start_time).sort();
  const ends = activeConfigs.map((item) => item.end_time).sort();
  return `${starts[0]} - ${ends[ends.length - 1]}`;
}


function formatRosterDate(value?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
  }).format(parseIsoDate(value));
}


function formatHoursCell(value?: number) {
  return value ? value.toFixed(1) : "—";
}


function totalHoursClass(value: number) {
  if (value > 48) return "text-[#C0392B]";
  if (value > 40) return "text-[#B9770E]";
  return "text-gray-900";
}


function getMonday(date: Date | string) {
  return parseIsoDate(getBerlinWeekStartMonday(date));
}


function getMondayIso(date: Date | string) {
  return toIsoDate(getMonday(date));
}


function addDaysIso(value: string, days: number) {
  const date = parseIsoDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return getMondayIso(date);
}


function formatWeekRange(weekStart: string) {
  return formatBerlinWeekRange(weekStart);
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
