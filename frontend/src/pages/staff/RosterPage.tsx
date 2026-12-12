import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { getMyPublishedRoster } from "../../services/rosterService";
import type { DayOfWeek, StaffRosterEntry, StaffRosterWeek } from "../../types/roster";
import { formatBerlinWeekRange, getBerlinToday } from "../../utils/dateTime";
import {
  addDays,
  currentWeekStartIso,
  dayNames,
  formatDate,
  shortDayNames,
} from "./staffUtils";


const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];


export default function RosterPage() {
  const [weekStart, setWeekStart] = useState(() => currentWeekStartIso());
  const [roster, setRoster] = useState<StaffRosterWeek | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void loadRoster();
  }, [weekStart]);

  async function loadRoster() {
    setIsLoading(true);
    setError("");
    try {
      setRoster(await getMyPublishedRoster(weekStart));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load roster. Try refreshing.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const entriesByDay = useMemo(() => groupEntriesByDay(roster?.entries ?? []), [roster]);
  const sharedBranchName = useMemo(() => {
    const branchNames = new Set((roster?.entries ?? []).map((entry) => entry.branch_name));
    return branchNames.size === 1 ? Array.from(branchNames)[0] : null;
  }, [roster]);
  const hasPublishedEntries = roster?.status === "PUBLISHED" && roster.entries.length > 0;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[22px] font-black tracking-tight text-[#111827]">
          My Roster
        </h1>
      </header>

      <section className="rounded-[22px] border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <button
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-700 hover:border-[#C0392B]/35 hover:text-[#C0392B]"
            type="button"
            onClick={() => setWeekStart((current) => addDays(current, -7))}
            aria-label="Previous week"
          >
            <ChevronLeft size={19} />
          </button>
          <div className="min-w-0 text-center">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-gray-400">
              Week {isoWeekNumber(weekStart)}
            </p>
            <p className="mt-1 text-sm font-black text-gray-900 sm:text-base">
              {formatWeekLabel(weekStart)}
            </p>
          </div>
          <button
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-700 hover:border-[#C0392B]/35 hover:text-[#C0392B]"
            type="button"
            onClick={() => setWeekStart((current) => addDays(current, 7))}
            aria-label="Next week"
          >
            <ChevronRight size={19} />
          </button>
        </div>
      </section>

      {error ? (
        <section className="rounded-[22px] border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="text-sm font-black text-red-700">
            Unable to load roster. Try refreshing.
          </p>
          <button
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-[color:#FFFFFF]"
            type="button"
            onClick={() => void loadRoster()}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </section>
      ) : isLoading ? (
        <RosterSkeleton />
      ) : (
        <>
          {hasPublishedEntries ? (
            <SummaryCard roster={roster} branchName={sharedBranchName} />
          ) : (
            <EmptyRosterState />
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-black text-gray-900">Weekly Roster</h2>
            <div className="grid gap-3">
              {DAYS.map((day, index) => (
                <DayCard
                  date={addDays(weekStart, index)}
                  day={day}
                  dayIndex={index}
                  entries={entriesByDay.get(day) ?? []}
                  key={day}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}


function SummaryCard({
  branchName,
  roster,
}: {
  branchName: string | null;
  roster: StaffRosterWeek;
}) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <SummaryMetric label="Total Hours" value={formatHours(roster.total_hours)} />
      <SummaryMetric label="Days Working" value={String(roster.days_working)} />
      <SummaryMetric label="Branch" value={branchName ?? "Multiple branches"} />
      <SummaryMetric label="Status" value="Published" />
    </section>
  );
}


function SummaryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-400">
        {label}
      </p>
      <p className="mt-2 text-lg font-black text-gray-900">{value}</p>
    </div>
  );
}


function EmptyRosterState() {
  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-4 shadow-sm">
      <p className="text-sm font-semibold text-gray-500">Roster not published yet.</p>
    </section>
  );
}


function DayCard({
  date,
  day,
  dayIndex,
  entries,
}: {
  date: string;
  day: DayOfWeek;
  dayIndex: number;
  entries: StaffRosterEntry[];
}) {
  const isToday = date === currentIsoDate();
  const dayHours = entries.reduce((total, entry) => total + entry.hours, 0);
  const hasShift = entries.length > 0;

  return (
    <article
      className={[
        "rounded-[18px] border p-4 shadow-sm",
        hasShift ? "bg-white" : "bg-gray-50",
        isToday ? "border-[#C0392B]/30" : "border-gray-200",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-black text-gray-900">{dayNames[dayIndex]}</h3>
            {isToday ? (
              <span className="rounded-full bg-[#C0392B]/10 px-2 py-1 text-[11px] font-black uppercase tracking-[0.08em] text-[#C0392B]">
                Today
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-semibold text-gray-500">{formatDate(date)}</p>
        </div>
        {hasShift ? (
          <span className="rounded-full bg-[#27AE60]/10 px-3 py-1 text-xs font-black text-[#166534]">
            {formatHours(dayHours)}
          </span>
        ) : null}
      </div>

      {hasShift ? (
        <div className="mt-4 space-y-3">
          {entries.map((entry) => (
            <div
              className="rounded-2xl border border-gray-100 bg-gray-50 p-4"
              key={entry.id}
            >
              <p className="text-sm font-black text-gray-900">{entry.role_name}</p>
              <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold text-gray-600">
                <span className="inline-flex items-center gap-2">
                  <Clock size={16} className="text-[#C0392B]" />
                  {formatShiftTime(entry.shift_start)} — {formatShiftTime(entry.shift_end)}
                </span>
                <span>{formatHours(entry.hours)}</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-gray-500">
                {entry.branch_name}
                {entry.branch_code ? ` / ${entry.branch_code}` : ""}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-200 bg-white/70 p-4">
          <p className="text-sm font-black text-gray-700">Day Off</p>
          <p className="mt-1 text-sm text-gray-500">
            No published shift for {shortDayNames[dayIndex]}.
          </p>
        </div>
      )}
    </article>
  );
}


function RosterSkeleton() {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div
            className="h-24 animate-pulse rounded-2xl bg-white"
            key={`summary-${item}`}
          />
        ))}
      </div>
      {[0, 1, 2, 3, 4, 5, 6].map((item) => (
        <div
          className="h-32 animate-pulse rounded-[18px] bg-white"
          key={`day-${item}`}
        />
      ))}
    </div>
  );
}


function groupEntriesByDay(entries: StaffRosterEntry[]) {
  const grouped = new Map<DayOfWeek, StaffRosterEntry[]>();
  for (const entry of entries) {
    grouped.set(entry.day_of_week, [...(grouped.get(entry.day_of_week) ?? []), entry]);
  }
  return grouped;
}


function formatWeekLabel(weekStartDate: string) {
  const start = new Date(weekStartDate + "T00:00:00");
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  return `${fmt(start)} – ${fmt(end)}`;
}

function isoWeekNumber(weekStartDate: string) {
  const d = new Date(weekStartDate + "T00:00:00");
  // Financial year starts 1 April — find the most recent 1 Apr on or before this date
  let fyYear = d.getFullYear();
  const fyStart = new Date(fyYear, 3, 1); // April = month 3
  if (d < fyStart) {
    fyYear -= 1;
  }
  const financialYearStart = new Date(fyYear, 3, 1);
  const diffMs = d.getTime() - financialYearStart.getTime();
  return Math.floor(diffMs / (7 * 24 * 60 * 60 * 1000)) + 1;
}


function currentIsoDate() {
  return getBerlinToday();
}


function formatShiftTime(value: string) {
  return value.slice(0, 5);
}


function formatHours(value: number) {
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}h`;
}
