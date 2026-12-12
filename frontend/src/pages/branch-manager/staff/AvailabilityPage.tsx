import {
  ArrowLeft,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Send,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useBranchManager } from "../../../layouts/BranchManagerLayout";
import {
  getBranchAvailability,
  sendAvailabilityReminder,
} from "../../../services/staffAvailabilityService";
import type {
  BranchAvailabilitySummary,
  StaffAvailabilityDayRead,
  StaffAvailabilityWeekRead,
} from "../../../types/staffAvailability";
import { getNextBerlinMonday, getBerlinWeekStartMonday } from "../../../utils/dateTime";


const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];


export default function AvailabilityPage() {
  const [searchParams] = useSearchParams();
  const {
    assignedBranches,
    isLoadingBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [weekStartDate, setWeekStartDate] = useState(nextMondayIso());
  const [summary, setSummary] = useState<BranchAvailabilitySummary | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [confirmRemindAllOpen, setConfirmRemindAllOpen] = useState(false);
  const [remindingStaffId, setRemindingStaffId] = useState<string | null>(null);
  const [isRemindingAll, setIsRemindingAll] = useState(false);

  useEffect(() => {
    const queryBranchId = searchParams.get("branchId");
    if (
      queryBranchId &&
      assignedBranches.some((branch) => branch.branch_id === queryBranchId)
    ) {
      setSelectedBranchId(queryBranchId);
    }
  }, [assignedBranches, searchParams, setSelectedBranchId]);

  useEffect(() => {
    if (!selectedBranchId) {
      setSummary(null);
      return;
    }

    let isMounted = true;
    async function loadAvailability() {
      setIsLoading(true);
      setError("");
      try {
        const response = await getBranchAvailability(selectedBranchId, weekStartDate);
        if (isMounted) {
          setSummary(response);
        }
      } catch (caughtError) {
        if (!isMounted) return;
        setSummary(null);
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load staff availability.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadAvailability();
    return () => {
      isMounted = false;
    };
  }, [selectedBranchId, weekStartDate]);

  async function refreshAvailabilitySummary() {
    if (!selectedBranchId) return;
    const response = await getBranchAvailability(selectedBranchId, weekStartDate);
    setSummary(response);
  }

  async function remindStaff(staffUserId: string) {
    if (!selectedBranchId) return;
    setError("");
    setSuccess("");
    setRemindingStaffId(staffUserId);
    try {
      const response = await sendAvailabilityReminder({
        branch_id: selectedBranchId,
        week_start_date: weekStartDate,
        staff_user_ids: [staffUserId],
      });
      setSuccess(response.message);
      await refreshAvailabilitySummary();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to send availability reminder.",
      );
    } finally {
      setRemindingStaffId(null);
    }
  }

  async function remindAllPending() {
    if (!selectedBranchId) return;
    setError("");
    setSuccess("");
    setIsRemindingAll(true);
    try {
      const response = await sendAvailabilityReminder({
        branch_id: selectedBranchId,
        week_start_date: weekStartDate,
        remind_all_pending: true,
      });
      setSuccess(response.message);
      setConfirmRemindAllOpen(false);
      await refreshAvailabilitySummary();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to send availability reminders.",
      );
    } finally {
      setIsRemindingAll(false);
    }
  }

  const submittedCount = summary?.staff.length ?? 0;
  const pendingCount = summary?.not_submitted_staff.length ?? 0;
  const totalCount = submittedCount + pendingCount;
  const progress = totalCount > 0 ? Math.round((submittedCount / totalCount) * 100) : 0;

  if (isLoadingBranches) {
    return <div className="h-96 animate-pulse rounded-2xl bg-[#141414]" />;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-black text-[#E8B96A] hover:text-[#f2c97e]"
            to="/branch-manager/staff"
          >
            <ArrowLeft size={17} />
            Back
          </Link>
          <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Availability
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-[#F5F5F5]">
            Weekly Availability
          </h1>
          <p className="mt-2 text-sm text-[#F5F5F5]/50">
            {selectedBranch?.branch_name}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {assignedBranches.length > 1 ? (
            <BranchSwitcher
              assignedBranches={assignedBranches}
              selectedBranchId={selectedBranchId}
              onBranchChange={setSelectedBranchId}
            />
          ) : null}
          <WeekSelector
            weekStartDate={weekStartDate}
            onWeekChange={setWeekStartDate}
          />
        </div>
      </header>

      {error ? (
        <p className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="rounded-lg border border-[#27AE60]/30 bg-[#27AE60]/10 px-4 py-3 text-sm font-semibold text-[#14532D]">
          {success}
        </p>
      ) : null}

      <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-lg font-black text-[#F5F5F5]">
              {isLoading ? "Loading..." : `${submittedCount} of ${totalCount} submitted`}
            </p>
            <p className="mt-1 text-sm text-[#F5F5F5]/45">
              Week of {formatWeekRange(weekStartDate)}
            </p>
          </div>
          <span className="rounded-full bg-[#E8B96A]/15 px-3 py-1 text-xs font-black text-[#E8B96A]">
            {progress}% complete
          </span>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-[#E8B96A]"
            style={{ width: `${progress}%` }}
          />
        </div>
      </section>

      {isLoading ? (
        <AvailabilitySkeleton />
      ) : summary ? (
        <section className="space-y-6">
          <SubmittedAvailability staffWeeks={summary.staff} />
          <AwaitingSubmission
            isRemindingAll={isRemindingAll}
            remindingStaffId={remindingStaffId}
            staff={summary.not_submitted_staff}
            onRemindAll={() => setConfirmRemindAllOpen(true)}
            onRemindStaff={remindStaff}
          />
        </section>
      ) : null}

      {confirmRemindAllOpen ? (
        <ConfirmReminderModal
          isSubmitting={isRemindingAll}
          pendingCount={pendingCount}
          weekRange={formatWeekRange(weekStartDate)}
          onCancel={() => setConfirmRemindAllOpen(false)}
          onConfirm={remindAllPending}
        />
      ) : null}
    </div>
  );
}


function SubmittedAvailability({
  staffWeeks,
}: {
  staffWeeks: StaffAvailabilityWeekRead[];
}) {
  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-5">
      <div className="flex items-center gap-2">
        <CheckCircle className="text-[#27AE60]" size={19} />
        <h2 className="text-lg font-black text-[#F5F5F5]">Submitted</h2>
      </div>
      {staffWeeks.length ? (
        <>
          <div className="mt-5 hidden overflow-hidden rounded-xl border border-white/[0.06] lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-[#1C1C1C] text-xs font-black uppercase tracking-[0.1em] text-[#F5F5F5]/35">
                <tr>
                  <th className="px-4 py-3">Staff</th>
                  {dayLabels.map((day) => (
                    <th className="px-3 py-3" key={day}>
                      {day}
                    </th>
                  ))}
                  <th className="px-4 py-3">Hours</th>
                </tr>
              </thead>
              <tbody>
                {staffWeeks.map((staffWeek) => (
                  <tr
                    className="border-t border-white/[0.06]"
                    key={staffWeek.staff_user_id}
                  >
                    <td className="px-4 py-4">
                      <StaffName
                        name={staffWeek.staff_name}
                        roleLabel={staffWeek.role_label}
                      />
                    </td>
                    {staffWeek.days.map((day) => (
                      <td className="px-3 py-4 text-[#F5F5F5]/60" key={day.day_of_week}>
                        {availabilityText(day)}
                      </td>
                    ))}
                    <td className="px-4 py-4 font-black text-[#F5F5F5]">
                      {formatTotalHours(staffWeek.days)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 space-y-4 lg:hidden">
            {staffWeeks.map((staffWeek) => (
              <MobileAvailabilityCard
                key={staffWeek.staff_user_id}
                staffWeek={staffWeek}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="mt-5 rounded-xl border border-dashed border-white/[0.08] bg-[#1C1C1C] px-4 py-8 text-center text-sm text-[#F5F5F5]/45">
          No submitted availability for this week yet.
        </p>
      )}
    </section>
  );
}


function AwaitingSubmission({
  isRemindingAll,
  onRemindAll,
  onRemindStaff,
  remindingStaffId,
  staff,
}: {
  isRemindingAll: boolean;
  onRemindAll: () => void;
  onRemindStaff: (staffUserId: string) => void;
  remindingStaffId: string | null;
  staff: BranchAvailabilitySummary["not_submitted_staff"];
}) {
  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Clock className="text-[#F39C12]" size={19} />
          <h2 className="text-lg font-black text-[#F5F5F5]">Awaiting Submission</h2>
        </div>
        {staff.length ? (
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isRemindingAll}
            type="button"
            onClick={onRemindAll}
          >
            <Send size={15} />
            {isRemindingAll ? "Sending..." : "Send Reminder to All Pending"}
          </button>
        ) : null}
      </div>
      {/* Automatic reminders run daily at 09:00 and 18:00 Europe/Berlin for staff who have not submitted next week's availability. */}
      {staff.length ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {staff.map((staffMember) => (
            <article
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#1C1C1C] p-4"
              key={staffMember.staff_user_id}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F39C12]/20 text-xs font-black text-[#F39C12]">
                  {initials(staffMember.staff_name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-[#F5F5F5]">
                    {staffMember.staff_name}
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#F39C12]">
                    {staffMember.role_label ? `${staffMember.role_label} · ` : ""}
                    Pending
                  </p>
                </div>
              </div>
              <button
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-[#C0392B]/25 px-3 text-xs font-black text-[#C0392B] transition hover:bg-[#C0392B]/10 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={remindingStaffId === staffMember.staff_user_id}
                type="button"
                onClick={() => onRemindStaff(staffMember.staff_user_id)}
              >
                <Send size={13} />
                {remindingStaffId === staffMember.staff_user_id
                  ? "Sending..."
                  : "Remind"}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="mt-5 rounded-xl border border-dashed border-white/[0.08] bg-[#1C1C1C] px-4 py-8 text-center text-sm text-[#F5F5F5]/45">
          No pending submissions for this week.
        </p>
      )}
    </section>
  );
}


function ConfirmReminderModal({
  isSubmitting,
  onCancel,
  onConfirm,
  pendingCount,
  weekRange,
}: {
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  pendingCount: number;
  weekRange: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm">
      <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-black text-gray-900">
          Send availability reminders?
        </h2>
        <p className="mt-3 text-sm leading-6 text-gray-600">
          Send availability reminder to {pendingCount} pending staff for week{" "}
          {weekRange}?
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50"
            disabled={isSubmitting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#C0392B] px-4 py-2 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSubmitting || pendingCount === 0}
            type="button"
            onClick={onConfirm}
          >
            {isSubmitting ? "Sending..." : "Send Reminders"}
          </button>
        </div>
      </section>
    </div>
  );
}


function StaffName({
  name,
  roleLabel,
}: {
  name: string;
  roleLabel?: string | null;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#C0392B]/80 text-xs font-black text-white">
        {initials(name)}
      </span>
      <span>
        <span className="block font-black text-[#F5F5F5]">{name}</span>
        {roleLabel ? (
          <span className="mt-0.5 block text-xs font-bold text-[#F5F5F5]/45">
            {roleLabel}
          </span>
        ) : null}
      </span>
    </div>
  );
}


function MobileAvailabilityCard({
  staffWeek,
}: {
  staffWeek: StaffAvailabilityWeekRead;
}) {
  return (
    <article className="rounded-xl border border-white/[0.06] bg-[#1C1C1C] p-4">
      <div className="flex items-center justify-between gap-3">
        <StaffName name={staffWeek.staff_name} roleLabel={staffWeek.role_label} />
        <span className="text-sm font-black text-[#F5F5F5]">
          {formatTotalHours(staffWeek.days)}
        </span>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {staffWeek.days.map((day) => (
          <div
            className="rounded-lg border border-white/[0.06] bg-[#141414] p-3"
            key={day.day_of_week}
          >
            <p className="text-xs font-black text-[#F5F5F5]">
              {dayLabels[day.day_of_week - 1]}
            </p>
            <p className="mt-1 text-xs text-[#F5F5F5]/50">
              {availabilityText(day)}
            </p>
          </div>
        ))}
      </div>
    </article>
  );
}


function WeekSelector({
  onWeekChange,
  weekStartDate,
}: {
  onWeekChange: (value: string) => void;
  weekStartDate: string;
}) {
  function shiftWeek(offset: number) {
    const nextDate = parseIsoDate(weekStartDate);
    nextDate.setDate(nextDate.getDate() + offset * 7);
    onWeekChange(toIsoDate(getMonday(nextDate)));
  }

  return (
    <div>
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#F5F5F5]/40">
        Week
      </span>
      <div className="flex h-12 overflow-hidden rounded-xl border border-white/[0.06] bg-[#141414]">
        <button
          aria-label="Previous week"
          className="inline-flex w-11 items-center justify-center text-[#F5F5F5]/60 hover:bg-white/[0.04] hover:text-white"
          type="button"
          onClick={() => shiftWeek(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="flex min-w-[210px] items-center justify-center px-3 text-sm font-black text-[#F5F5F5]">
          {formatWeekRange(weekStartDate)}
        </div>
        <button
          aria-label="Next week"
          className="inline-flex w-11 items-center justify-center text-[#F5F5F5]/60 hover:bg-white/[0.04] hover:text-white"
          type="button"
          onClick={() => shiftWeek(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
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
    <label className="block sm:w-[260px]">
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#F5F5F5]/40">
        Branch
      </span>
      <select
        className="h-12 w-full rounded-xl border border-white/[0.06] bg-[#141414] px-3 text-sm font-black text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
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


function AvailabilitySkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-72 animate-pulse rounded-2xl bg-[#141414]" />
      <div className="h-48 animate-pulse rounded-2xl bg-[#141414]" />
    </div>
  );
}


function availabilityText(day: StaffAvailabilityDayRead) {
  if (day.is_day_off_requested) return "Day off";
  if (!day.is_available) return "Off";
  if (day.preferred_start_time && day.preferred_end_time) {
    return `${day.preferred_start_time} - ${day.preferred_end_time}`;
  }
  return "Available";
}


function formatTotalHours(days: StaffAvailabilityDayRead[]) {
  const totalHours = days.reduce((total, day) => {
    if (
      !day.is_available ||
      !day.preferred_start_time ||
      !day.preferred_end_time
    ) {
      return total;
    }
    const hours = hoursBetween(day.preferred_start_time, day.preferred_end_time);
    return hours === null ? total : total + hours;
  }, 0);
  return totalHours > 0 ? `${totalHours.toFixed(1)}h` : "—";
}


function hoursBetween(start: string, end: string) {
  const [startHour, startMinute] = start.split(":").map(Number);
  const [endHour, endMinute] = end.split(":").map(Number);
  if (
    Number.isNaN(startHour) ||
    Number.isNaN(startMinute) ||
    Number.isNaN(endHour) ||
    Number.isNaN(endMinute)
  ) {
    return null;
  }
  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;
  if (endTotal <= startTotal) return null;
  return (endTotal - startTotal) / 60;
}


function formatWeekRange(weekStartDate: string) {
  const start = new Date(`${weekStartDate}T00:00:00`);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const startLabel = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
  }).format(start);
  const endLabel = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(end);
  return `${startLabel} - ${endLabel}`;
}


function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}


function nextMondayIso() {
  return getNextBerlinMonday();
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


function getMonday(date: Date) {
  return parseIsoDate(getBerlinWeekStartMonday(date));
}
