import {
  ArrowLeft,
  CalendarClock,
  Clock,
  LogIn,
  LogOut,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useBranchManager } from "../../../layouts/BranchManagerLayout";
import { getBranchRosterAttendance } from "../../../services/rosterService";
import type {
  RosterAttendanceItem,
  RosterAttendanceResponse,
  RosterAttendanceStatus,
} from "../../../types/roster";
import {
  formatOperationalTime,
  resolveOperationalTimeZone,
} from "../../../utils/operationalTime";


export default function TodaysStaffPage() {
  const [searchParams] = useSearchParams();
  const {
    assignedBranches,
    isLoadingBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [attendance, setAttendance] = useState<RosterAttendanceResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const queryBranchId = searchParams.get("branchId");
    if (
      queryBranchId &&
      assignedBranches.some((branch) => branch.branch_id === queryBranchId)
    ) {
      setSelectedBranchId(queryBranchId);
    }
  }, [assignedBranches, searchParams, setSelectedBranchId]);

  const todayIso = useMemo(
    () => localDateIso(selectedBranch?.branch_timezone),
    [selectedBranch?.branch_timezone],
  );

  useEffect(() => {
    if (!selectedBranchId) {
      setAttendance(null);
      return;
    }

    let isMounted = true;
    async function loadAttendance() {
      setIsLoading(true);
      setError("");
      try {
        const response = await getBranchRosterAttendance(selectedBranchId, todayIso);
        if (isMounted) {
          setAttendance(response);
        }
      } catch {
        if (isMounted) {
          setAttendance(null);
          setError("Could not load today's roster attendance.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadAttendance();
    return () => {
      isMounted = false;
    };
  }, [selectedBranchId, todayIso]);

  if (isLoadingBranches) {
    return <PageSkeleton />;
  }

  const summary = attendance?.summary;
  const rosterUrl = `/branch-manager/roster?branchId=${selectedBranchId}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-black text-[#C0392B] hover:text-[#A93226]"
            to="/branch-manager/staff"
          >
            <ArrowLeft size={17} />
            Back
          </Link>
          <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Today&apos;s Roster
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            {formatToday(selectedBranch?.branch_timezone)}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Published roster shifts matched with staff sign-in and sign-out activity.
          </p>
        </div>
        {assignedBranches.length > 1 ? (
          <BranchSwitcher
            assignedBranches={assignedBranches}
            selectedBranchId={selectedBranchId}
            onBranchChange={setSelectedBranchId}
          />
        ) : null}
      </header>

      <div className="flex flex-wrap gap-3">
        <Link
          className="inline-flex h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:border-[#C0392B]/35 hover:text-[#C0392B]"
          to={`/branch-manager/staff/all?branchId=${selectedBranchId}`}
        >
          View All Staff
        </Link>
        <Link
          className="inline-flex h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:border-[#C0392B]/35 hover:text-[#C0392B]"
          to={`/branch-manager/staff/availability?branchId=${selectedBranchId}`}
        >
          View Availability
        </Link>
        <Link
          className="inline-flex h-11 items-center justify-center rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
          to={rosterUrl}
        >
          Open Roster
        </Link>
      </div>

      {error ? (
        <p className="rounded-2xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-bold text-[#C0392B]">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <PageSkeleton />
      ) : attendance && !attendance.roster_connected ? (
        <EmptyRosterState rosterUrl={rosterUrl} />
      ) : attendance ? (
        <>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <MetricCard
              icon={Users}
              label="Scheduled Today"
              tone="neutral"
              value={summary?.total_scheduled ?? 0}
            />
            <MetricCard
              icon={LogIn}
              label="Signed In"
              tone="green"
              value={summary?.signed_in ?? 0}
            />
            <MetricCard
              icon={CalendarClock}
              label="Late"
              tone="red"
              value={summary?.late ?? 0}
            />
            <MetricCard
              icon={CalendarClock}
              label="Absent"
              tone="red"
              value={summary?.absent ?? 0}
            />
            <MetricCard
              icon={Clock}
              label="Upcoming"
              tone="amber"
              value={summary?.upcoming ?? 0}
            />
            <MetricCard
              icon={LogOut}
              label="Signed Out"
              tone="gray"
              value={summary?.signed_out ?? 0}
            />
          </section>

          {attendance.items.length ? (
            <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-200 px-5 py-4">
                <h2 className="text-lg font-black text-gray-900">
                  Today&apos;s Staff
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedBranch?.branch_name ?? "Selected branch"} ·{" "}
                  {attendance.items.length} roster/attendance record
                  {attendance.items.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="divide-y divide-gray-200">
                {attendance.items.map((item) => (
                  <AttendanceRow
                    item={item}
                    key={`${item.staff_id}-${item.role_name ?? "no-role"}-${item.scheduled_start ?? "no-start"}`}
                    timezone={selectedBranch?.branch_timezone}
                  />
                ))}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <Users className="mx-auto text-[#E8B96A]" size={34} />
              <h2 className="mt-4 text-xl font-black text-gray-900">
                No staff scheduled today.
              </h2>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}


function MetricCard({
  icon: Icon,
  label,
  tone,
  value,
}: {
  icon: LucideIcon;
  label: string;
  tone: "amber" | "gray" | "green" | "neutral" | "red";
  value: number;
}) {
  const styles = {
    amber: "bg-[#F39C12]/10 text-[#9A5B00]",
    gray: "bg-gray-100 text-gray-600",
    green: "bg-[#27AE60]/10 text-[#1F7A43]",
    neutral: "bg-[#E8B96A]/15 text-[#8A5A12]",
    red: "bg-[#E74C3C]/10 text-[#C0392B]",
  };
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${styles[tone]}`}>
        <Icon size={19} />
      </span>
      <p className="mt-4 text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-2 text-3xl font-black text-gray-900">{value}</p>
    </div>
  );
}


function AttendanceRow({
  item,
  timezone,
}: {
  item: RosterAttendanceItem;
  timezone?: string | null;
}) {
  return (
    <article className="grid gap-4 px-5 py-4 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-base font-black text-gray-900">
            {item.staff_name}
          </h3>
          {item.is_cross_branch && item.home_branch_name ? (
            <span className="rounded-full border border-[#2980B9]/25 bg-[#2980B9]/10 px-2.5 py-1 text-[11px] font-black text-[#21618C]">
              From {item.home_branch_name}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-sm font-semibold text-gray-500">{item.email}</p>
      </div>

      <div>
        <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
          Role / Shift
        </p>
        <p className="mt-1 text-sm font-bold text-gray-900">
          {item.role_name ?? "Signed in without roster"}
        </p>
        <p className="mt-1 text-sm text-gray-500">
          {item.scheduled_start && item.scheduled_end
            ? `${item.scheduled_start} - ${item.scheduled_end}`
            : "No scheduled shift"}
        </p>
      </div>

      <div>
        <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
          Attendance
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge status={item.attendance_status} />
          {item.late_by_minutes ? (
            <span className="text-xs font-bold text-[#C0392B]">
              {item.late_by_minutes}m late
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <TimeMeta label="Sign-in" value={formatTime(item.sign_in_time, timezone)} />
        <TimeMeta label="Sign-out" value={formatTime(item.sign_out_time, timezone)} />
      </div>
    </article>
  );
}


function TimeMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
      <p className="text-[11px] font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-bold text-gray-900">{value}</p>
    </div>
  );
}


function StatusBadge({ status }: { status: RosterAttendanceStatus }) {
  const className: Record<RosterAttendanceStatus, string> = {
    ABSENT: "bg-[#E74C3C]/10 text-[#C0392B]",
    LATE: "bg-[#E74C3C]/10 text-[#C0392B]",
    ON_TIME: "bg-[#27AE60]/10 text-[#1F7A43]",
    SIGNED_IN_NO_ROSTER: "bg-[#F39C12]/10 text-[#9A5B00]",
    SIGNED_OUT: "bg-gray-100 text-gray-600",
    UPCOMING: "bg-[#F39C12]/10 text-[#9A5B00]",
  };
  const label: Record<RosterAttendanceStatus, string> = {
    ABSENT: "Absent",
    LATE: "Late",
    ON_TIME: "Signed In",
    SIGNED_IN_NO_ROSTER: "Signed in without roster",
    SIGNED_OUT: "Signed Out",
    UPCOMING: "Upcoming",
  };
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-black ${className[status]}`}>
      {label[status]}
    </span>
  );
}


function EmptyRosterState({ rosterUrl }: { rosterUrl: string }) {
  return (
    <section className="rounded-2xl border border-[#F39C12]/25 bg-[#F39C12]/10 p-8 text-center">
      <CalendarClock className="mx-auto text-[#B9770E]" size={36} />
      <h2 className="mt-4 text-xl font-black text-gray-900">
        Roster not published for today
      </h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-gray-600">
        Publish today&apos;s roster before attendance can be matched to scheduled shifts.
      </p>
      <Link
        className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
        to={rosterUrl}
      >
        Open Roster
      </Link>
    </section>
  );
}


function BranchSwitcher({
  assignedBranches,
  onBranchChange,
  selectedBranchId,
}: {
  assignedBranches: Array<{ branch_id: string; branch_name: string }>;
  onBranchChange: (branchId: string) => void;
  selectedBranchId: string;
}) {
  return (
    <label className="block xl:w-[340px]">
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-gray-500">
        Branch
      </span>
      <select
        className="h-12 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-black text-gray-900 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
        value={selectedBranchId}
        onChange={(event) => onBranchChange(event.target.value)}
      >
        {assignedBranches.map((branch) => (
          <option key={branch.branch_id} value={branch.branch_id}>
            {branch.branch_name}
          </option>
        ))}
      </select>
    </label>
  );
}


function PageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-28 animate-pulse rounded-2xl bg-gray-100" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div className="h-32 animate-pulse rounded-2xl bg-gray-100" key={item} />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl bg-gray-100" />
    </div>
  );
}


function localDateIso(timezone?: string | null) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: resolveOperationalTimeZone(timezone),
    year: "numeric",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date()).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}


function formatToday(timezone?: string | null) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: resolveOperationalTimeZone(timezone),
    weekday: "long",
  }).format(new Date());
}


function formatTime(value?: string | null, timezone?: string | null) {
  return formatOperationalTime(value, timezone) ?? "-";
}
