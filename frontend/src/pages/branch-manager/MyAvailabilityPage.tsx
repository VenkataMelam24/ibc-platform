import { CheckCircle2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  getMyAvailability,
  getPreviousAvailability,
  submitAvailability,
} from "../../services/staffAvailabilityService";
import type {
  StaffAvailabilityDayInput,
  StaffAvailabilityDayRead,
  StaffAvailabilityPreviousDay,
  StaffAvailabilityWeekRead,
} from "../../types/staffAvailability";
import {
  addDays,
  currentWeekStartIso,
  dayNames,
  defaultAvailabilityDays,
  formatDate,
  formatWeekRange,
  isAvailabilitySubmitted,
  totalHours,
} from "../staff/staffUtils";


export default function MyAvailabilityPage() {
  const currentWeekStart = useMemo(() => currentWeekStartIso(), []);
  const {
    assignedBranches,
    branchError,
    isLoadingBranches,
    selectedBranchId,
  } = useBranchManager();
  const [weekStartDate, setWeekStartDate] = useState(currentWeekStart);
  const [days, setDays] = useState<StaffAvailabilityDayInput[]>(
    defaultAvailabilityDays(),
  );
  const [savedAvailability, setSavedAvailability] =
    useState<StaffAvailabilityWeekRead | null>(null);
  const [isEditing, setIsEditing] = useState(true);
  const [prefillSourceWeek, setPrefillSourceWeek] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [quickStart, setQuickStart] = useState("");
  const [quickEnd, setQuickEnd] = useState("");

  useEffect(() => {
    if (!selectedBranchId || !weekStartDate) {
      setSavedAvailability(null);
      setDays(defaultAvailabilityDays());
      return;
    }

    let isMounted = true;
    async function loadAvailability() {
      setIsLoading(true);
      setError("");
      setPrefillSourceWeek(null);
      try {
        const availability = await getMyAvailability(selectedBranchId, weekStartDate);
        if (!isMounted) return;
        setSavedAvailability(availability);
        if (isAvailabilitySubmitted(availability.days)) {
          setDays(daysFromCurrentAvailability(availability.days));
          setIsEditing(false);
          return;
        }

        if (weekStartDate < currentWeekStart) {
          setDays(defaultAvailabilityDays());
          setIsEditing(false);
          return;
        }

        const previousAvailability = await getPreviousAvailability(
          selectedBranchId,
          weekStartDate,
        );
        if (!isMounted) return;
        if (previousAvailability.found) {
          setDays(daysFromPreviousAvailability(previousAvailability.days));
          setPrefillSourceWeek(previousAvailability.source_week_start_date);
        } else {
          setDays(defaultAvailabilityDays());
        }
        setIsEditing(true);
      } catch (caughtError) {
        if (!isMounted) return;
        setSavedAvailability(null);
        setDays(defaultAvailabilityDays());
        setIsEditing(weekStartDate >= currentWeekStart);
        setPrefillSourceWeek(null);
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load saved availability.",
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
  }, [selectedBranchId, weekStartDate, currentWeekStart]);

  const isSubmitted = isAvailabilitySubmitted(savedAvailability?.days);
  const isPastWeek = weekStartDate < currentWeekStart;
  const submittedHours = totalHours(days);

  function updateDay(
    dayOfWeek: number,
    field: keyof StaffAvailabilityDayInput,
    value: boolean | string | null,
  ) {
    setDays((current) =>
      current.map((day) => {
        if (day.day_of_week !== dayOfWeek) return day;
        if (field === "is_day_off_requested" && value === true) {
          return {
            ...day,
            is_day_off_requested: true,
            is_available: false,
            preferred_start_time: null,
            preferred_end_time: null,
          };
        }
        if (field === "is_available" && value === false) {
          return {
            ...day,
            is_available: false,
            preferred_start_time: null,
            preferred_end_time: null,
          };
        }
        if (field === "is_available" && value === true) {
          return { ...day, is_available: true, is_day_off_requested: false };
        }
        return { ...day, [field]: value };
      }),
    );
  }

  function shiftWeek(offset: number) {
    const nextDate = addDays(weekStartDate, offset * 7);
    setWeekStartDate(nextDate);
    setSuccess("");
  }

  function clearForm() {
    setDays(defaultAvailabilityDays());
    setPrefillSourceWeek(null);
  }

  function cancelEditing() {
    if (isSubmitted && savedAvailability) {
      setDays(daysFromCurrentAvailability(savedAvailability.days));
      setIsEditing(false);
      setError("");
      return;
    }
    clearForm();
  }

  function applyToAllAvailableDays() {
    setError("");
    if (!quickStart || !quickEnd) {
      setError("Select both start and end time before applying.");
      return;
    }
    if (quickEnd <= quickStart) {
      setError("End time must be after start time.");
      return;
    }
    setDays((current) =>
      current.map((day) =>
        day.is_available
          ? {
              ...day,
              preferred_start_time: quickStart,
              preferred_end_time: quickEnd,
            }
          : day,
      ),
    );
  }

  function updateQuickTime(
    setter: (value: string) => void,
    value: string,
  ) {
    setter(sanitizeTimeInput(value));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!selectedBranchId) {
      setError("Please select a branch.");
      return;
    }
    if (isPastWeek) {
      setError("This week has already passed. Availability can no longer be submitted.");
      return;
    }
    const validationError = validateDays(days);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    try {
      const availability = await submitAvailability({
        branch_id: selectedBranchId,
        week_start_date: weekStartDate,
        days,
      });
      setSavedAvailability(availability);
      setIsEditing(false);
      setPrefillSourceWeek(null);
      setSuccess(
        availability.availability_conflict_with_published_roster
          ? availability.message ??
              "Availability updated. Your Branch Manager has been notified because this week's roster is already published."
          : `Availability submitted for ${formatWeekRange(weekStartDate)}.`,
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to submit availability.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoadingBranches) {
    return <div className="h-96 animate-pulse rounded-3xl bg-white" />;
  }

  if (!assignedBranches.length) {
    return (
      <section className="rounded-3xl border border-gray-200 bg-white p-6 text-center">
        <h2 className="text-lg font-black text-gray-900">No branch assigned yet.</h2>
        <p className="mt-2 text-sm text-gray-500">
          {branchError || "Please contact IBC Admin."}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-[22px] font-black tracking-tight text-[#111827]">
          My Availability
        </h1>
        <div className="inline-flex w-fit items-center rounded-full border border-black/[0.08] bg-white p-1 shadow-sm">
          <button
            aria-label="Previous week"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition hover:bg-[#F8F9FA]"
            type="button"
            onClick={() => shiftWeek(-1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span className="min-w-[190px] px-3 text-center text-sm font-black text-[#111827]">
            {formatWeekRange(weekStartDate)}
          </span>
          <button
            aria-label="Next week"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition hover:bg-[#F8F9FA]"
            type="button"
            onClick={() => shiftWeek(1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
          {success}
        </div>
      ) : null}
      {prefillSourceWeek && isEditing ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E8B96A]/35 bg-[#E8B96A]/10 px-4 py-3 text-sm font-bold text-[#8A5A12] sm:flex-row sm:items-center sm:justify-between">
          <p>
            Last availability copied from week of {formatDate(prefillSourceWeek)}.
            Please review before submitting.
          </p>
          <button
            className="min-h-10 rounded-xl border border-[#E8B96A]/45 bg-white px-3 text-xs font-black text-[#8A5A12] hover:bg-[#E8B96A]/10"
            type="button"
            onClick={clearForm}
          >
            Clear form
          </button>
        </div>
      ) : null}

      <section className="flex flex-col gap-3 rounded-[10px] border border-black/[0.08] bg-white px-5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          {isPastWeek && !isSubmitted ? (
            <>
              <Clock className="text-gray-500" size={16} />
              <span className="text-[13px] font-black text-gray-700">Closed · Past week</span>
            </>
          ) : isSubmitted ? (
            <>
              <CheckCircle2 className="text-[#27AE60]" size={16} />
              <span className="text-[13px] font-black text-[#166534]">
                Submitted · {submittedHours.toFixed(1)} hrs total
              </span>
            </>
          ) : (
            <>
              <Clock className="text-[#F39C12]" size={16} />
              <span className="text-[13px] font-black text-[#8A5A12]">
                Not submitted yet
              </span>
            </>
          )}
        </div>
        {isPastWeek ? null : isSubmitted && !isEditing ? (
          <button
            className="h-9 rounded-lg border border-black/[0.08] bg-white px-4 text-sm font-black text-[#111827] transition hover:bg-[#F8F9FA]"
            type="button"
            onClick={() => setIsEditing(true)}
          >
            Edit Submission
          </button>
        ) : (
          <button
            className="h-9 rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSaving || isLoading}
            form="availability-form"
            type="submit"
          >
            {isSaving ? "Saving..." : "Submit Availability"}
          </button>
        )}
      </section>

      {isPastWeek && !isSubmitted ? (
        <section className="rounded-xl border border-black/[0.08] bg-white px-4 py-5 text-sm font-bold text-gray-700 shadow-sm">
          This week has already passed. Availability can no longer be submitted.
        </section>
      ) : (
        <form className="space-y-0" id="availability-form" onSubmit={handleSubmit}>
          <section className="overflow-hidden rounded-xl border border-black/[0.08] bg-white shadow-sm">
            {isEditing ? (
              <div className="flex flex-col gap-3 border-b border-black/[0.06] bg-[#FAFAFA] px-4 py-3 sm:flex-row sm:items-center sm:justify-end">
                <span className="text-xs font-black uppercase tracking-[0.12em] text-[#6B7280]">
                  Apply
                </span>
                <input
                  className="h-8 w-[90px] rounded-md border border-black/[0.12] bg-white px-3 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#C0392B]"
                  inputMode="numeric"
                  placeholder="--:--"
                  type="text"
                  value={quickStart}
                  onChange={(event) => updateQuickTime(setQuickStart, event.target.value)}
                />
                <input
                  className="h-8 w-[90px] rounded-md border border-black/[0.12] bg-white px-3 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#C0392B]"
                  inputMode="numeric"
                  placeholder="--:--"
                  type="text"
                  value={quickEnd}
                  onChange={(event) => updateQuickTime(setQuickEnd, event.target.value)}
                />
                <button
                  className="h-8 rounded-lg bg-[#C0392B] px-3 text-xs font-black text-white transition hover:bg-[#A93226]"
                  type="button"
                  onClick={applyToAllAvailableDays}
                >
                  Apply to all available days
                </button>
              </div>
            ) : null}

            {isLoading ? (
              <div className="h-56 animate-pulse bg-[#F8F9FA]" />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-[#F8F9FA] text-[11px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
                    <tr>
                      <th className="px-4 py-2.5">Day</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Hours</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((day) => (
                      <tr className="h-11 border-t border-black/[0.05]" key={day.day_of_week}>
                        <td className="px-4 py-2 text-[13px] font-black text-[#111827]">
                          {dayNames[day.day_of_week - 1]}
                        </td>
                        <td className="px-4 py-2 text-xs font-bold text-[#6B7280]">
                          {formatDate(addDays(weekStartDate, day.day_of_week - 1))}
                        </td>
                        <td className="px-4 py-2">
                          {isEditing ? (
                            day.is_available ? (
                              <div className="flex min-w-[188px] flex-nowrap gap-2">
                                <input
                                  className="h-8 w-[90px] rounded-md border border-black/[0.12] bg-white px-3 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#C0392B]"
                                  inputMode="numeric"
                                  placeholder="--:--"
                                  type="text"
                                  value={day.preferred_start_time ?? ""}
                                  onChange={(event) =>
                                    updateDay(
                                      day.day_of_week,
                                      "preferred_start_time",
                                      sanitizeTimeInput(event.target.value),
                                    )
                                  }
                                />
                                <input
                                  className="h-8 w-[90px] rounded-md border border-black/[0.12] bg-white px-3 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#C0392B]"
                                  inputMode="numeric"
                                  placeholder="--:--"
                                  type="text"
                                  value={day.preferred_end_time ?? ""}
                                  onChange={(event) =>
                                    updateDay(
                                      day.day_of_week,
                                      "preferred_end_time",
                                      sanitizeTimeInput(event.target.value),
                                    )
                                  }
                                />
                              </div>
                            ) : (
                              <span className="text-sm font-bold text-[#9CA3AF]">—</span>
                            )
                          ) : day.is_available ? (
                            <span className="text-[13px] font-black text-[#111827]">
                              {formatAvailabilityTime(day)}
                            </span>
                          ) : (
                            <span className="text-sm font-bold text-[#9CA3AF]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {isEditing ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                className={[
                                  "h-8 rounded-full border px-3 text-xs font-black transition",
                                  day.is_available
                                    ? "border-[#27AE60] bg-[#27AE60] text-white"
                                    : "border-gray-200 bg-white text-gray-600 hover:bg-[#F8F9FA]",
                                ].join(" ")}
                                type="button"
                                onClick={() => updateDay(day.day_of_week, "is_available", true)}
                              >
                                Available
                              </button>
                              <button
                                className={[
                                  "h-8 rounded-full border px-3 text-xs font-black transition",
                                  day.is_day_off_requested || !day.is_available
                                    ? "border-gray-300 bg-gray-200 text-gray-700"
                                    : "border-gray-200 bg-white text-gray-600 hover:bg-[#F8F9FA]",
                                ].join(" ")}
                                type="button"
                                onClick={() =>
                                  updateDay(day.day_of_week, "is_day_off_requested", true)
                                }
                              >
                                Day Off
                              </button>
                            </div>
                          ) : (
                            <AvailabilityStatusPill available={day.is_available} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {isEditing ? (
              <div className="flex flex-col gap-3 border-t border-black/[0.06] bg-[#FAFAFA] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-black text-[#111827]">
                  Total:{" "}
                  <span className="text-[#C0392B]">{submittedHours.toFixed(1)} hrs</span>
                </p>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <button
                    className="h-9 rounded-lg px-3 text-sm font-black text-[#6B7280] transition hover:bg-white hover:text-[#111827]"
                    type="button"
                    onClick={cancelEditing}
                  >
                    Cancel
                  </button>
                  <button
                    className="h-9 rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isSaving || isLoading}
                    type="submit"
                  >
                    {isSaving ? "Saving..." : "Submit Availability"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#F8F9FA] px-4 py-3">
                <span className="text-sm font-black text-[#111827]">Total</span>
                <span className="text-sm font-black text-[#C0392B]">
                  {submittedHours.toFixed(1)} hrs
                </span>
              </div>
            )}
          </section>
        </form>
      )}
    </div>
  );
}


function AvailabilityStatusPill({ available }: { available: boolean }) {
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-black",
        available
          ? "bg-[#27AE60]/10 text-[#166534]"
          : "bg-gray-100 text-gray-600",
      ].join(" ")}
    >
      {available ? "Available" : "Day Off"}
    </span>
  );
}


function sanitizeTimeInput(value: string) {
  return value.replace(/[^\d:]/g, "").slice(0, 5);
}


function formatAvailabilityTime(day: StaffAvailabilityDayInput) {
  if (!day.preferred_start_time || !day.preferred_end_time) return "—";
  return `${day.preferred_start_time} — ${day.preferred_end_time}`;
}


function validateDays(days: StaffAvailabilityDayInput[]) {
  for (const day of days) {
    if (!day.is_available) continue;
    if (!day.preferred_start_time || !day.preferred_end_time) {
      return `${dayNames[day.day_of_week - 1]} requires start and end times.`;
    }
    if (day.preferred_end_time <= day.preferred_start_time) {
      return `${dayNames[day.day_of_week - 1]} end time must be after start time.`;
    }
  }
  return "";
}


function daysFromCurrentAvailability(
  days: StaffAvailabilityDayRead[],
): StaffAvailabilityDayInput[] {
  return days.map((day) => ({
    day_of_week: day.day_of_week,
    is_available: day.is_available,
    preferred_start_time: normalizeTime(day.preferred_start_time),
    preferred_end_time: normalizeTime(day.preferred_end_time),
    is_day_off_requested: day.is_day_off_requested,
    note: day.note,
  }));
}


function daysFromPreviousAvailability(
  days: StaffAvailabilityPreviousDay[],
): StaffAvailabilityDayInput[] {
  const byDay = new Map(days.map((day) => [dayCodeToNumber(day.day_of_week), day]));
  return defaultAvailabilityDays().map((defaultDay) => {
    const previousDay = byDay.get(defaultDay.day_of_week);
    if (!previousDay) return defaultDay;
    return {
      day_of_week: defaultDay.day_of_week,
      is_available: previousDay.available,
      preferred_start_time: previousDay.available
        ? normalizeTime(previousDay.start_time)
        : null,
      preferred_end_time: previousDay.available ? normalizeTime(previousDay.end_time) : null,
      is_day_off_requested: previousDay.is_day_off_requested ?? false,
      note: previousDay.note,
    };
  });
}


function dayCodeToNumber(dayCode: StaffAvailabilityPreviousDay["day_of_week"]) {
  const dayCodes: StaffAvailabilityPreviousDay["day_of_week"][] = [
    "MON",
    "TUE",
    "WED",
    "THU",
    "FRI",
    "SAT",
    "SUN",
  ];
  return dayCodes.indexOf(dayCode) + 1;
}


function normalizeTime(value: string | null) {
  return value ? value.slice(0, 5) : null;
}
