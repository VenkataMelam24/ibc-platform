import {
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  DoorOpen,
  FileText,
  GitBranch,
  Loader2,
  Lock,
  Package,
  Save,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import AvatarInitials from "../../components/ui/AvatarInitials";
import {
  getOperationsHistoryBranches,
  getOperationsHistoryCalendar,
  getOperationsHistoryDay,
  saveOperationsHistoryNote,
} from "../../services/operationsHistoryService";
import { useAuth } from "../../services/AuthContext";
import type {
  OperationsHistoryAttendanceRow,
  OperationsHistoryCalendarDay,
  OperationsHistoryCalendarResponse,
  OperationsHistoryDayResponse,
  OperationsHistoryStatus,
} from "../../types/operationsHistory";
import { compareBerlinDates, getBerlinToday } from "../../utils/dateTime";


type CalendarCell = {
  date: string | null;
  dayNumber: number | null;
  day: OperationsHistoryCalendarDay | null;
};


const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];


export default function OperationsHistoryPage() {
  const { user } = useAuth();
  const [branches, setBranches] = useState<CalendarBranch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [monthCursor, setMonthCursor] = useState(() => monthFromDate(getBerlinToday()));
  const [calendar, setCalendar] = useState<OperationsHistoryCalendarResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayDetail, setDayDetail] = useState<OperationsHistoryDayResponse | null>(null);
  const [isBranchesLoading, setIsBranchesLoading] = useState(true);
  const [isCalendarLoading, setIsCalendarLoading] = useState(false);
  const [isDayLoading, setIsDayLoading] = useState(false);
  const [branchesError, setBranchesError] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [dayError, setDayError] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [noteError, setNoteError] = useState("");

  const selectedBranch = branches.find((branch) => branch.id === selectedBranchId);
  const today = getBerlinToday();
  const isBranchManager = user?.role === "BRANCH_MANAGER";
  const isStakeholder = user?.role === "STAKEHOLDER";

  const loadCalendar = useCallback(
    async (branchId: string, year: number, month: number) => {
      setIsCalendarLoading(true);
      setCalendarError("");
      try {
        const response = await getOperationsHistoryCalendar(branchId, year, month);
        setCalendar(response);
      } catch (caughtError) {
        setCalendar(null);
        setCalendarError(
          caughtError instanceof Error
            ? caughtError.message
            : "Could not load operations history.",
        );
      } finally {
        setIsCalendarLoading(false);
      }
    },
    [],
  );

  const loadDay = useCallback(async (branchId: string, date: string) => {
    setIsDayLoading(true);
    setDayError("");
    setNoteError("");
    try {
      const response = await getOperationsHistoryDay(branchId, date);
      setDayDetail(response);
      setNoteDraft(response.note?.note ?? "");
      setIsEditingNote(!response.note);
    } catch (caughtError) {
      setDayDetail(null);
      setDayError(
        caughtError instanceof Error ? caughtError.message : "Could not load this day.",
      );
    } finally {
      setIsDayLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadBranches() {
      setIsBranchesLoading(true);
      setBranchesError("");
      try {
        const response = await getOperationsHistoryBranches();
        if (!isMounted) return;
        setBranches(response);
        setSelectedBranchId((current) => current || response[0]?.id || "");
      } catch (caughtError) {
        if (!isMounted) return;
        setBranchesError(
          caughtError instanceof Error
            ? caughtError.message
            : "Could not load available branches.",
        );
      } finally {
        if (isMounted) {
          setIsBranchesLoading(false);
        }
      }
    }

    loadBranches();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedBranchId) return;
    loadCalendar(selectedBranchId, monthCursor.year, monthCursor.month);
  }, [loadCalendar, monthCursor.month, monthCursor.year, selectedBranchId]);

  useEffect(() => {
    if (!selectedDate) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closePanel();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedDate]);

  const dayByDate = useMemo(() => {
    const map = new Map<string, OperationsHistoryCalendarDay>();
    calendar?.days.forEach((day) => map.set(day.date, day));
    return map;
  }, [calendar?.days]);

  const cells = useMemo(
    () => buildCalendarCells(monthCursor.year, monthCursor.month, dayByDate),
    [dayByDate, monthCursor.month, monthCursor.year],
  );

  const monthHasNoData =
    calendar?.days.length
      ? calendar.days.every((day) => day.status === "NO_DATA")
      : false;

  function closePanel() {
    setSelectedDate(null);
    setDayDetail(null);
    setDayError("");
    setNoteError("");
  }

  function goToPreviousMonth() {
    setSelectedDate(null);
    setDayDetail(null);
    setMonthCursor((current) => addMonths(current, -1));
  }

  function goToNextMonth() {
    setSelectedDate(null);
    setDayDetail(null);
    setMonthCursor((current) => addMonths(current, 1));
  }

  function goToToday() {
    const next = monthFromDate(today);
    setSelectedDate(null);
    setDayDetail(null);
    setMonthCursor(next);
  }

  function selectDay(date: string) {
    if (!selectedBranchId || isFutureDate(date, today)) return;
    setSelectedDate(date);
    loadDay(selectedBranchId, date);
  }

  async function saveNote() {
    if (!selectedBranchId || !selectedDate) return;
    setIsSavingNote(true);
    setNoteError("");
    try {
      await saveOperationsHistoryNote(selectedBranchId, {
        date: selectedDate,
        note: noteDraft,
      });
      await loadDay(selectedBranchId, selectedDate);
      setIsEditingNote(false);
      await loadCalendar(selectedBranchId, monthCursor.year, monthCursor.month);
    } catch (caughtError) {
      setNoteError(
        caughtError instanceof Error ? caughtError.message : "Could not save note.",
      );
    } finally {
      setIsSavingNote(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F8F9FA] px-4 py-5 text-[#111827] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
              Operations History
            </h1>
            <p className="mt-1 text-sm text-[#6B7280]">Daily branch operations log</p>
          </div>

          <div className="relative w-full md:w-72">
            <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <select
              className="h-9 w-full rounded-lg border border-black/[0.12] bg-white pl-9 pr-9 text-sm font-semibold text-[#111827] shadow-sm outline-none focus:border-[#C0392B]"
              disabled={isBranchesLoading || branches.length <= 1}
              value={selectedBranchId}
              onChange={(event) => {
                setSelectedBranchId(event.target.value);
                setSelectedDate(null);
                setDayDetail(null);
              }}
            >
              {branches.length === 0 ? (
                <option value="">No branches available</option>
              ) : null}
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                  {branch.code ? ` · ${branch.code}` : ""}
                </option>
              ))}
            </select>
          </div>
        </header>

        {branchesError ? (
          <ErrorCard message="Could not load available branches." detail={branchesError} />
        ) : null}

        <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-center">
          <div className="flex items-center justify-center gap-3">
            <button
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/[0.12] bg-white text-[#111827] hover:bg-[#F8F9FA]"
              type="button"
              onClick={goToPreviousMonth}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-[140px] text-center text-base font-bold text-[#111827]">
              {formatMonthLabel(monthCursor.year, monthCursor.month)}
            </div>
            <button
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/[0.12] bg-white text-[#111827] hover:bg-[#F8F9FA]"
              type="button"
              onClick={goToNextMonth}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            className="inline-flex h-9 items-center justify-center rounded-lg px-3 text-sm font-semibold text-[#6B7280] hover:bg-[#F8F9FA] hover:text-[#111827]"
            type="button"
            onClick={goToToday}
          >
            Today
          </button>
        </section>

        <section className="mt-4 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
          <div className="grid grid-cols-7 border-b border-black/[0.08] bg-[#F8F9FA]">
            {WEEKDAYS.map((day) => (
              <div
                className="py-2.5 text-center text-[11px] font-bold uppercase tracking-[0.08em] text-[#6B7280]"
                key={day}
              >
                {day}
              </div>
            ))}
          </div>

          {isCalendarLoading ? (
            <CalendarSkeleton />
          ) : calendarError ? (
            <div className="p-8">
              <ErrorCard message="Could not load operations history." detail={calendarError} />
            </div>
          ) : (
            <div className="grid grid-cols-7">
              {cells.map((cell, index) => (
                <CalendarDayCell
                  cell={cell}
                  index={index}
                  isSelected={cell.date === selectedDate}
                  isToday={cell.date === today}
                  key={`${cell.date ?? "empty"}-${index}`}
                  today={today}
                  onSelect={selectDay}
                />
              ))}
            </div>
          )}
        </section>

        {monthHasNoData ? (
          <p className="mt-3 text-center text-xs font-medium text-[#9CA3AF]">
            No operations data for this period
          </p>
        ) : null}

        <Legend />
      </div>

      {selectedDate ? (
        <DayDetailPanel
          dayDetail={dayDetail}
          dayError={dayError}
          isBranchManager={isBranchManager}
          isDayLoading={isDayLoading}
          isEditingNote={isEditingNote}
          isSavingNote={isSavingNote}
          isStakeholder={isStakeholder}
          noteDraft={noteDraft}
          noteError={noteError}
          selectedBranchName={selectedBranch?.name ?? ""}
          selectedDate={selectedDate}
          onClose={closePanel}
          onEditNote={() => setIsEditingNote(true)}
          onNoteChange={setNoteDraft}
          onSaveNote={saveNote}
        />
      ) : null}
    </main>
  );
}


type CalendarBranch = {
  id: string;
  name: string;
  code?: string | null;
};


function CalendarDayCell({
  cell,
  index,
  isSelected,
  isToday,
  today,
  onSelect,
}: {
  cell: CalendarCell;
  index: number;
  isSelected: boolean;
  isToday: boolean;
  today: string;
  onSelect: (date: string) => void;
}) {
  const isLastColumn = index % 7 === 6;
  const isFuture = cell.date ? isFutureDate(cell.date, today) : false;
  const isClickable = Boolean(cell.date && !isFuture);

  if (!cell.date || !cell.dayNumber) {
    return (
      <div
        className={`min-h-20 bg-[#FAFAFA] p-2 ${
          isLastColumn ? "" : "border-r border-black/[0.05]"
        } border-b border-black/[0.05]`}
      />
    );
  }

  const day = cell.day;

  return (
    <button
      className={[
        "min-h-20 p-2 text-left align-top transition-colors",
        isLastColumn ? "" : "border-r border-black/[0.05]",
        "border-b border-black/[0.05]",
        isFuture ? "cursor-default bg-[#FAFAFA] text-[#9CA3AF]" : "bg-white hover:bg-[#F8F9FA]",
        isToday ? "bg-[#C0392B]/[0.03]" : "",
        isSelected ? "bg-[#C0392B]/[0.06] ring-1 ring-inset ring-[#C0392B]" : "",
      ].join(" ")}
      disabled={!isClickable}
      type="button"
      onClick={() => onSelect(cell.date as string)}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={
            isToday
              ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#C0392B] text-xs font-bold text-white"
              : "text-[13px] font-bold text-[#111827]"
          }
        >
          {cell.dayNumber}
        </span>
        <StatusDot status={day?.status ?? "NO_DATA"} />
      </div>
      <div className="mt-2 min-h-4 text-[11px] font-semibold text-[#6B7280]">
        {day?.total_sales != null ? formatCurrency(day.total_sales) : ""}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[#6B7280]">
        <span className="inline-flex items-center gap-1">
          <Users className="h-2.5 w-2.5" />
          {day ? `${day.staff_attended}/${day.staff_scheduled}` : "0/0"}
        </span>
        {day && day.incidents_count > 0 ? (
          <span className="rounded-full bg-[#C0392B]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#C0392B]">
            {day.incidents_count} {day.incidents_count === 1 ? "incident" : "incidents"}
          </span>
        ) : null}
      </div>
    </button>
  );
}


function DayDetailPanel({
  dayDetail,
  dayError,
  isBranchManager,
  isDayLoading,
  isEditingNote,
  isSavingNote,
  isStakeholder,
  noteDraft,
  noteError,
  selectedBranchName,
  selectedDate,
  onClose,
  onEditNote,
  onNoteChange,
  onSaveNote,
}: {
  dayDetail: OperationsHistoryDayResponse | null;
  dayError: string;
  isBranchManager: boolean;
  isDayLoading: boolean;
  isEditingNote: boolean;
  isSavingNote: boolean;
  isStakeholder: boolean;
  noteDraft: string;
  noteError: string;
  selectedBranchName: string;
  selectedDate: string;
  onClose: () => void;
  onEditNote: () => void;
  onNoteChange: (value: string) => void;
  onSaveNote: () => void;
}) {
  const showNote = !isStakeholder && Boolean(dayDetail?.note || isBranchManager);

  return (
    <>
      <button
        aria-label="Close operations history panel"
        className="fixed inset-0 z-30 hidden bg-black/10 md:block"
        type="button"
        onClick={onClose}
      />
      <aside className="fixed inset-0 z-40 flex flex-col border-l border-black/[0.08] bg-white shadow-[-8px_0_24px_rgba(0,0,0,0.06)] md:left-auto md:w-[480px]">
        <div className="flex items-start justify-between gap-4 border-b border-black/[0.08] px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">
              {formatDateHeading(selectedDate)}
            </h2>
            <p className="mt-1 text-[13px] font-medium text-[#6B7280]">
              {dayDetail?.branch.name ?? selectedBranchName}
            </p>
            {dayDetail ? <StatusBadge status={dayDetail.status} /> : null}
          </div>
          <button
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F8F9FA] hover:text-[#111827]"
            type="button"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {isDayLoading ? <PanelSkeleton /> : null}
          {dayError ? <ErrorCard message="Could not load this day." detail={dayError} /> : null}
          {!isDayLoading && !dayError && dayDetail ? (
            <div className="space-y-4">
              {showNote ? (
                <DailyNoteCard
                  isBranchManager={isBranchManager}
                  isEditing={isEditingNote}
                  isSaving={isSavingNote}
                  note={dayDetail.note?.note ?? ""}
                  noteDraft={noteDraft}
                  noteError={noteError}
                  updatedBy={dayDetail.note?.updated_by}
                  onEdit={onEditNote}
                  onNoteChange={onNoteChange}
                  onSave={onSaveNote}
                />
              ) : null}
              <StoreSection store={dayDetail.store} />
              <SalesSection sales={dayDetail.sales} />
              <AttendanceSection
                attendance={dayDetail.attendance}
                isStakeholder={isStakeholder}
                summary={dayDetail.attendance_summary}
              />
              {!isStakeholder ? (
                <>
                  <InventorySection
                    deliveries={dayDetail.inventory_deliveries}
                    orders={dayDetail.inventory_orders}
                  />
                  <IncidentsSection incidents={dayDetail.incidents} />
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
}


function DailyNoteCard({
  isBranchManager,
  isEditing,
  isSaving,
  note,
  noteDraft,
  noteError,
  updatedBy,
  onEdit,
  onNoteChange,
  onSave,
}: {
  isBranchManager: boolean;
  isEditing: boolean;
  isSaving: boolean;
  note: string;
  noteDraft: string;
  noteError: string;
  updatedBy?: string | null;
  onEdit: () => void;
  onNoteChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <section className="rounded-xl border border-[#E8B96A]/20 bg-[#E8B96A]/[0.08] p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#A66F00]">
          <FileText className="h-4 w-4" />
          Daily Note
        </div>
        {isBranchManager && note && !isEditing ? (
          <button className="text-xs font-bold text-[#C0392B]" type="button" onClick={onEdit}>
            Edit
          </button>
        ) : null}
      </div>
      {isEditing && isBranchManager ? (
        <div className="mt-3">
          <textarea
            className="min-h-24 w-full resize-none rounded-lg border border-black/[0.12] bg-white p-3 text-sm text-[#111827] outline-none focus:border-[#C0392B]"
            placeholder="Add a note for this day..."
            value={noteDraft}
            onChange={(event) => onNoteChange(event.target.value)}
          />
          {noteError ? <p className="mt-2 text-xs font-semibold text-[#C0392B]">{noteError}</p> : null}
          <button
            className="mt-3 inline-flex h-8 items-center gap-2 rounded-lg bg-[#C0392B] px-3 text-xs font-bold text-white hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-70"
            disabled={isSaving}
            type="button"
            onClick={onSave}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Note
          </button>
        </div>
      ) : (
        <div className="mt-3">
          {note ? (
            <>
              <p className="whitespace-pre-wrap text-sm font-medium leading-6 text-[#111827]">{note}</p>
              {updatedBy ? (
                <p className="mt-2 text-xs font-medium text-[#6B7280]">Updated by {updatedBy}</p>
              ) : null}
            </>
          ) : (
            <p className="text-sm font-medium text-[#6B7280]">No note recorded.</p>
          )}
        </div>
      )}
    </section>
  );
}


function StoreSection({ store }: { store: OperationsHistoryDayResponse["store"] }) {
  return (
    <PanelSection icon={DoorOpen} iconClassName="text-[#27AE60]" title="Store Operations">
      {store.opened ? (
        <div className="space-y-3">
          <OperationRow
            icon={DoorOpen}
            iconClassName="text-[#27AE60]"
            label="Opened"
            meta={store.opened_by ? `by ${store.opened_by}` : undefined}
            value={store.open_time ?? "—"}
          />
          <OperationRow
            icon={Lock}
            iconClassName="text-[#6B7280]"
            label="Closed"
            meta={store.closed_by ? `by ${store.closed_by}` : undefined}
            value={store.close_time ?? "—"}
          />
          {store.total_hours != null ? (
            <p className="flex items-center gap-2 text-xs font-medium text-[#6B7280]">
              <Clock className="h-3.5 w-3.5" />
              Operating for {store.total_hours} hours
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg bg-[#F39C12]/10 p-3 text-sm font-bold text-[#B36B00]">
          <AlertTriangle className="h-4 w-4" />
          Store did not open this day
        </div>
      )}
    </PanelSection>
  );
}


function SalesSection({ sales }: { sales: OperationsHistoryDayResponse["sales"] }) {
  return (
    <PanelSection icon={TrendingUp} iconClassName="text-[#27AE60]" title="Sales">
      {!sales.connected || sales.total_sales == null ? (
        <p className="rounded-lg bg-[#F8F9FA] p-3 text-sm font-medium text-[#6B7280]">
          Sales data not connected yet.
        </p>
      ) : (
        <div>
          <p className="text-2xl font-bold text-[#111827]">{formatCurrency(sales.total_sales)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <SmallStat label="Online" value={formatCurrency(sales.online_sales)} />
            <SmallStat label="Dine-in" value={formatCurrency(sales.dine_in_sales)} />
          </div>
          {sales.previous_week_same_day_sales != null ? (
            <p className="mt-3 text-xs font-medium text-[#6B7280]">
              vs same day last week: {formatCurrency(sales.previous_week_same_day_sales)}
              {sales.change_percentage != null ? ` (${sales.change_percentage.toFixed(1)}%)` : ""}
            </p>
          ) : null}
        </div>
      )}
    </PanelSection>
  );
}


function AttendanceSection({
  attendance,
  isStakeholder,
  summary,
}: {
  attendance: OperationsHistoryAttendanceRow[];
  isStakeholder: boolean;
  summary: OperationsHistoryDayResponse["attendance_summary"];
}) {
  return (
    <PanelSection icon={Users} iconClassName="text-[#2980B9]" title="Attendance">
      <div className="flex flex-wrap gap-2">
        <SummaryPill className="bg-[#27AE60]/10 text-[#1E8449]" label={`${summary.on_time} On Time`} />
        <SummaryPill className="bg-[#F39C12]/10 text-[#B36B00]" label={`${summary.late} Late`} />
        <SummaryPill className="bg-[#C0392B]/10 text-[#C0392B]" label={`${summary.absent} Absent`} />
        <SummaryPill className="bg-[#2980B9]/10 text-[#2980B9]" label={`${summary.attended}/${summary.scheduled} Attended`} />
      </div>

      {isStakeholder ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <SummaryBox label="Scheduled" value={summary.scheduled} />
          <SummaryBox label="Attended" value={summary.attended} />
          <SummaryBox label="Late" value={summary.late} />
          <SummaryBox label="Absent" value={summary.absent} />
        </div>
      ) : attendance.length ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-black/[0.08]">
          <div className="grid grid-cols-[1.4fr_1fr_0.8fr_0.7fr_0.8fr] bg-[#F8F9FA] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.08em] text-[#9CA3AF]">
            <span>Name</span>
            <span>Scheduled</span>
            <span>Signed In</span>
            <span>Hours</span>
            <span>Status</span>
          </div>
          {attendance.map((row) => (
            <div
              className="grid min-h-10 grid-cols-[1.4fr_1fr_0.8fr_0.7fr_0.8fr] items-center gap-2 border-t border-black/[0.05] px-3 py-2 text-xs"
              key={`${row.staff_id}-${row.scheduled_start ?? row.sign_in_time ?? row.status}`}
            >
              <div className="flex items-center gap-2">
                <AvatarInitials
                  className="h-6 w-6 text-[10px] font-bold ring-0"
                  imageUrl={row.profile_image_url}
                  name={row.name}
                  size="sm"
                />
                <span className="font-bold text-[#111827]">{row.name}</span>
              </div>
              <span className="text-[#6B7280]">
                {row.scheduled_start && row.scheduled_end
                  ? `${row.scheduled_start}-${row.scheduled_end}`
                  : "—"}
              </span>
              <span className="font-medium text-[#111827]">{row.sign_in_time ?? "—"}</span>
              <span className="text-[#6B7280]">
                {row.hours_worked != null ? row.hours_worked.toFixed(2) : "—"}
              </span>
              <AttendanceStatusPill status={row.status} />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-[#F8F9FA] p-3 text-sm font-medium text-[#6B7280]">
          No attendance records for this day
        </p>
      )}
    </PanelSection>
  );
}


function InventorySection({
  deliveries,
  orders,
}: {
  deliveries: OperationsHistoryDayResponse["inventory_deliveries"];
  orders: OperationsHistoryDayResponse["inventory_orders"];
}) {
  const hasActivity = orders.length > 0 || deliveries.length > 0;

  return (
    <PanelSection icon={Package} iconClassName="text-[#F39C12]" title="Inventory">
      {hasActivity ? (
        <div className="space-y-2">
          {orders.map((order) => (
            <ActivityRow
              key={order.id}
              meta={`${order.items_count} items${order.submitted_at ? ` · ${order.submitted_at}` : ""}`}
              status={order.status}
              title={order.order_number}
            />
          ))}
          {deliveries.map((delivery) => (
            <ActivityRow
              key={delivery.id}
              meta={`${delivery.units_received ?? 0} units${delivery.completed_at ? ` · ${delivery.completed_at}` : ""}`}
              status={delivery.status}
              title={delivery.order_number || delivery.id}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-[#F8F9FA] p-3 text-sm font-medium text-[#6B7280]">
          No inventory activity this day
        </p>
      )}
    </PanelSection>
  );
}


function IncidentsSection({
  incidents,
}: {
  incidents: OperationsHistoryDayResponse["incidents"];
}) {
  return (
    <PanelSection icon={AlertTriangle} iconClassName="text-[#C0392B]" title="Incidents">
      {incidents.length ? (
        <div className="space-y-2">
          {incidents.map((incident) => (
            <div className="rounded-lg border border-black/[0.08] p-3" key={incident.id}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-[#111827]">{incident.title}</p>
                <SeverityBadge severity={incident.severity} />
              </div>
              <p className="mt-1 text-xs font-medium text-[#6B7280]">
                {incident.status ?? "Logged"}
                {incident.reported_at ? ` · ${incident.reported_at}` : ""}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg bg-[#27AE60]/10 p-3 text-sm font-bold text-[#1E8449]">
          <CheckCircle className="h-4 w-4" />
          No incidents logged
        </div>
      )}
    </PanelSection>
  );
}


function PanelSection({
  children,
  icon: Icon,
  iconClassName,
  title,
}: {
  children: ReactNode;
  icon: LucideIcon;
  iconClassName: string;
  title: string;
}) {
  return (
    <section className="rounded-xl border border-black/[0.08] bg-white p-4">
      <div className="mb-3 flex items-center gap-2 text-[13px] font-bold text-[#111827]">
        <Icon className={`h-4 w-4 ${iconClassName}`} />
        {title}
      </div>
      {children}
    </section>
  );
}


function OperationRow({
  icon: Icon,
  iconClassName,
  label,
  meta,
  value,
}: {
  icon: LucideIcon;
  iconClassName: string;
  label: string;
  meta?: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F8F9FA] p-3">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${iconClassName}`} />
        <div>
          <p className="text-sm font-bold text-[#111827]">{label}</p>
          {meta ? <p className="text-xs font-medium text-[#6B7280]">{meta}</p> : null}
        </div>
      </div>
      <span className="text-sm font-bold text-[#111827]">{value}</span>
    </div>
  );
}


function ActivityRow({
  meta,
  status,
  title,
}: {
  meta: string;
  status: string;
  title: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-black/[0.08] p-3">
      <div className="min-w-0">
        <p className="truncate font-mono text-xs font-bold text-[#111827]">{title}</p>
        <p className="mt-1 text-xs font-medium text-[#6B7280]">{meta}</p>
      </div>
      <span className="shrink-0 rounded-full bg-[#F3F4F6] px-2 py-1 text-[10px] font-bold uppercase tracking-[0.05em] text-[#6B7280]">
        {status}
      </span>
    </div>
  );
}


function ErrorCard({ detail, message }: { detail?: string; message: string }) {
  return (
    <div className="mt-4 rounded-xl border border-[#C0392B]/20 bg-[#C0392B]/[0.06] p-4 text-sm">
      <p className="font-bold text-[#C0392B]">{message}</p>
      {detail && detail !== message ? (
        <p className="mt-1 font-medium text-[#6B7280]">{detail}</p>
      ) : null}
    </div>
  );
}


function CalendarSkeleton() {
  return (
    <div className="grid grid-cols-7">
      {Array.from({ length: 35 }).map((_, index) => (
        <div
          className={`min-h-20 border-b border-black/[0.05] p-2 ${
            index % 7 === 6 ? "" : "border-r border-black/[0.05]"
          }`}
          key={index}
        >
          <div className="h-4 w-6 animate-pulse rounded bg-[#F3F4F6]" />
          <div className="mt-4 h-3 w-16 animate-pulse rounded bg-[#F3F4F6]" />
          <div className="mt-4 h-3 w-10 animate-pulse rounded bg-[#F3F4F6]" />
        </div>
      ))}
    </div>
  );
}


function PanelSkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div className="rounded-xl border border-black/[0.08] p-4" key={index}>
          <div className="h-4 w-32 animate-pulse rounded bg-[#F3F4F6]" />
          <div className="mt-4 h-10 animate-pulse rounded bg-[#F3F4F6]" />
          <div className="mt-3 h-10 animate-pulse rounded bg-[#F3F4F6]" />
        </div>
      ))}
    </div>
  );
}


function Legend() {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] font-semibold text-[#6B7280]">
      <LegendItem color="bg-[#27AE60]" label="All good" />
      <LegendItem color="bg-[#F39C12]" label="Needs attention" />
      <LegendItem color="bg-[#C0392B]" label="Issues found" />
      <LegendItem color="bg-[#D1D5DB]" label="No data" />
    </div>
  );
}


function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}


function StatusDot({ status }: { status: OperationsHistoryStatus }) {
  const className = {
    GOOD: "bg-[#27AE60]",
    WARNING: "bg-[#F39C12]",
    PROBLEM: "bg-[#C0392B]",
    NO_DATA: "bg-[#D1D5DB]",
  }[status];

  return <span className={`mt-1 h-2.5 w-2.5 rounded-full ${className}`} />;
}


function StatusBadge({ status }: { status: OperationsHistoryStatus }) {
  const classes = {
    GOOD: "bg-[#27AE60]/10 text-[#1E8449]",
    WARNING: "bg-[#F39C12]/10 text-[#B36B00]",
    PROBLEM: "bg-[#C0392B]/10 text-[#C0392B]",
    NO_DATA: "bg-[#F3F4F6] text-[#6B7280]",
  }[status];

  return (
    <span className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] ${classes}`}>
      {status.replace("_", " ")}
    </span>
  );
}


function AttendanceStatusPill({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const classes =
    normalized === "ON_TIME"
      ? "bg-[#27AE60]/10 text-[#1E8449]"
      : normalized === "LATE"
        ? "bg-[#F39C12]/10 text-[#B36B00]"
        : normalized === "ABSENT" || normalized === "NO_SHOW"
          ? "bg-[#C0392B]/10 text-[#C0392B]"
          : "bg-[#2980B9]/10 text-[#2980B9]";

  return (
    <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-[0.05em] ${classes}`}>
      {normalized.replace("_", " ")}
    </span>
  );
}


function SeverityBadge({ severity }: { severity?: string | null }) {
  const normalized = severity?.toUpperCase() ?? "LOW";
  const classes =
    normalized === "HIGH"
      ? "bg-[#C0392B]/10 text-[#C0392B]"
      : normalized === "MEDIUM"
        ? "bg-[#F39C12]/10 text-[#B36B00]"
        : "bg-[#2980B9]/10 text-[#2980B9]";

  return (
    <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-[0.05em] ${classes}`}>
      {normalized}
    </span>
  );
}


function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-lg bg-[#F8F9FA] px-2.5 py-1.5 text-xs font-bold text-[#6B7280]">
      {label} <span className="text-[#111827]">{value}</span>
    </span>
  );
}


function SummaryPill({ className, label }: { className: string; label: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${className}`}>{label}</span>;
}


function SummaryBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-[#F8F9FA] p-3">
      <p className="text-xs font-medium text-[#6B7280]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[#111827]">{value}</p>
    </div>
  );
}


function buildCalendarCells(
  year: number,
  month: number,
  dayByDate: Map<string, OperationsHistoryCalendarDay>,
): CalendarCell[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingEmptyCells = (firstDay + 6) % 7;
  const cells: CalendarCell[] = [];

  for (let index = 0; index < leadingEmptyCells; index += 1) {
    cells.push({ date: null, day: null, dayNumber: null });
  }

  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
    const date = isoDate(year, month, dayNumber);
    cells.push({
      date,
      dayNumber,
      day: dayByDate.get(date) ?? {
        date,
        status: "NO_DATA",
        store_opened: false,
        open_time: null,
        close_time: null,
        total_sales: null,
        staff_scheduled: 0,
        staff_attended: 0,
        incidents_count: 0,
        has_note: false,
      },
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push({ date: null, day: null, dayNumber: null });
  }

  return cells;
}


function monthFromDate(value: string) {
  const [year, month] = value.split("-").map(Number);
  return { year, month };
}


function addMonths(
  value: {
    year: number;
    month: number;
  },
  delta: number,
) {
  const date = new Date(Date.UTC(value.year, value.month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}


function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}


function isFutureDate(date: string, today: string) {
  return compareBerlinDates(date, today) > 0;
}


function formatMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}


function formatDateHeading(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}


function formatCurrency(value?: number | null) {
  if (value == null) return "—";
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(value);
}

