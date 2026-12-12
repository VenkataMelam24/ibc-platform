import { CheckCircle2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import {
  FormEvent,
  MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  getMyAvailability,
  getPreviousAvailability,
  getStaffBranches,
  submitAvailability,
} from "../../services/staffAvailabilityService";
import type {
  StaffAvailabilityDayRead,
  StaffAvailabilityPreviousDay,
  StaffAvailabilityDayInput,
  StaffAvailabilityWeekRead,
  StaffBranch,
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
} from "./staffUtils";


export default function AvailabilityPage() {
  const currentWeekStart = useMemo(() => currentWeekStartIso(), []);
  const [branches, setBranches] = useState<StaffBranch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [weekStartDate, setWeekStartDate] = useState(currentWeekStart);
  const [days, setDays] = useState<StaffAvailabilityDayInput[]>(
    defaultAvailabilityDays(),
  );
  const [savedAvailability, setSavedAvailability] =
    useState<StaffAvailabilityWeekRead | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [prefillSourceWeek, setPrefillSourceWeek] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [viewMode, setViewMode] = useState<"read" | "edit">("read");
  const [quickStart, setQuickStart] = useState("");
  const [quickEnd, setQuickEnd] = useState("");
  const editorRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadBranches() {
      setIsLoading(true);
      setError("");
      try {
        const assignedBranches = await getStaffBranches();
        if (!isMounted) return;
        setBranches(assignedBranches);
        setSelectedBranchId(assignedBranches[0]?.id ?? "");
      } catch (caughtError) {
        if (!isMounted) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load assigned branches.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadBranches();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedBranchId || !weekStartDate) {
      setSavedAvailability(null);
      setDays(defaultAvailabilityDays());
      return;
    }

    setViewMode("read");
    let isMounted = true;
    async function loadAvailability() {
      setError("");
      setPrefillSourceWeek(null);
      try {
        const availability = await getMyAvailability(selectedBranchId, weekStartDate);
        if (!isMounted) return;
        setSavedAvailability(availability);
        if (isAvailabilitySubmitted(availability.days)) {
          setDays(daysFromCurrentAvailability(availability.days));
          setViewMode("read");
          return;
        }

        if (weekStartDate <= currentWeekStart) {
          setDays(defaultAvailabilityDays());
          setViewMode("read");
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
        setViewMode("edit");
      } catch (caughtError) {
        if (!isMounted) return;
        setSavedAvailability(null);
        setDays(defaultAvailabilityDays());
        setPrefillSourceWeek(null);
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load saved availability.",
        );
      }
    }

    void loadAvailability();
    return () => {
      isMounted = false;
    };
  }, [selectedBranchId, weekStartDate, currentWeekStart]);

  const isSubmitted = isAvailabilitySubmitted(savedAvailability?.days);
  const isPastWeek = weekStartDate < currentWeekStart;
  const isCurrentWeek = weekStartDate === currentWeekStart;
  const isReadOnly = isPastWeek || isCurrentWeek;
  const isEditing = viewMode === "edit";
  const submittedHours = totalHours(days);

  useEffect(() => {
    if (!isEditing || !isSubmitted) return;

    const frame = window.requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isEditing, isSubmitted]);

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

  function handleEdit(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (isReadOnly || !savedAvailability) return;

    setDays(daysFromCurrentAvailability(savedAvailability.days));
    setViewMode("edit");
    setError("");
    setSuccess("");
    setPrefillSourceWeek(null);
  }

  function cancelEditing() {
    if (!savedAvailability) return;

    setDays(daysFromCurrentAvailability(savedAvailability.days));
    setViewMode("read");
    setError("");
    setQuickStart("");
    setQuickEnd("");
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

  function updateQuickTime(setter: (value: string) => void, value: string) {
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
    if (isReadOnly) {
      setError("Availability can only be submitted for upcoming weeks.");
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
      setViewMode("read");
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

  if (isLoading) {
    return <div className="h-96 animate-pulse rounded-3xl bg-white" />;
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
      {prefillSourceWeek ? (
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

      {!branches.length ? (
        <section className="rounded-3xl border border-gray-200 bg-white p-6 text-center">
          <h2 className="text-lg font-black text-gray-900">No branch assigned yet.</h2>
          <p className="mt-2 text-sm text-gray-500">Please contact IBC Admin.</p>
        </section>
      ) : (
        <>
          <section className="flex flex-col gap-3 rounded-[10px] border border-black/[0.08] bg-white px-5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              {isReadOnly && !isSubmitted ? (
                <>
                  <Clock className="text-gray-500" size={16} />
                  <span className="text-[13px] font-black text-gray-700">
                    {isPastWeek ? "Closed · Past week" : "View only · Current week"}
                  </span>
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
            {isReadOnly ? null : isSubmitted && !isEditing ? (
              <button
                key="edit-submission"
                className="h-9 rounded-lg border border-black/[0.08] bg-white px-4 text-sm font-black text-[#111827] transition hover:bg-[#F8F9FA]"
                aria-controls="availability-form"
                aria-expanded={false}
                type="button"
                onClick={handleEdit}
              >
                Edit Submission
              </button>
            ) : (
              <button
                key="save-submission"
                className="h-9 rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
                form="availability-form"
                type="submit"
              >
                {isSaving
                  ? "Saving..."
                  : isSubmitted
                    ? "Save Changes"
                    : "Submit"}
              </button>
            )}
          </section>

          {isReadOnly && !isSubmitted ? (
            <section className="rounded-xl border border-black/[0.08] bg-white px-4 py-5 text-sm font-bold text-gray-700 shadow-sm">
              {isPastWeek
                ? "This week has already passed. Availability can no longer be submitted."
                : "Availability can only be submitted for upcoming weeks, not the current week."}
            </section>
          ) : isSubmitted && !isEditing ? (
            /* ── Read-only submitted view ── */
            <div className="space-y-2">
              {days.map((day) => {
                const dateLabel = formatDate(addDays(weekStartDate, day.day_of_week - 1));
                return (
                  <div
                    key={day.day_of_week}
                    className={[
                      "rounded-xl border bg-white px-4 py-3 shadow-sm",
                      day.is_available ? "border-[#27AE60]/25" : "border-gray-200",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-black text-[#111827]">
                          {dayNames[day.day_of_week - 1]}
                        </p>
                        <p className="text-[11px] text-gray-400">{dateLabel}</p>
                      </div>
                      {day.is_available ? (
                        <span className="inline-flex rounded-full bg-[#27AE60]/12 px-3 py-1 text-xs font-black text-[#15803D]">
                          Available
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-black text-gray-600">
                          Day Off
                        </span>
                      )}
                    </div>
                    {day.is_available && (day.preferred_start_time || day.preferred_end_time) ? (
                      <p className="mt-1.5 text-xs font-semibold text-gray-500">
                        {day.preferred_start_time ?? "—"} → {day.preferred_end_time ?? "—"}
                      </p>
                    ) : null}
                  </div>
                );
              })}
              <div className="mt-3 flex items-center justify-between rounded-xl border border-black/[0.08] bg-white px-4 py-3 shadow-sm">
                <p className="text-sm font-black text-[#111827]">
                  Total <span className="text-[#6B1E2E]">{submittedHours.toFixed(1)} hrs</span>
                </p>
              </div>
            </div>
          ) : (
            <form ref={editorRef} id="availability-form" onSubmit={handleSubmit}>
              {isSubmitted ? (
                <div className="mb-3 rounded-xl bg-[#6B1E2E] px-4 py-3 text-sm font-black text-white">
                  Editing submitted availability
                </div>
              ) : null}
              {/* Quick-apply bar */}
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-4 py-3 shadow-sm">
                <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
                  Apply to all
                </span>
                <input
                  className="h-9 w-[80px] rounded-lg border border-black/[0.12] bg-gray-50 px-2 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#6B1E2E]"
                  inputMode="numeric"
                  placeholder="09:00"
                  type="text"
                  value={quickStart}
                  onChange={(e) => updateQuickTime(setQuickStart, e.target.value)}
                />
                <span className="text-xs text-gray-400">→</span>
                <input
                  className="h-9 w-[80px] rounded-lg border border-black/[0.12] bg-gray-50 px-2 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#6B1E2E]"
                  inputMode="numeric"
                  placeholder="17:00"
                  type="text"
                  value={quickEnd}
                  onChange={(e) => updateQuickTime(setQuickEnd, e.target.value)}
                />
                <button
                  className="h-9 rounded-lg bg-[#6B1E2E] px-3 text-xs font-black text-white"
                  type="button"
                  onClick={applyToAllAvailableDays}
                >
                  Apply
                </button>
              </div>

              {/* Day cards */}
              <div className="space-y-2">
                {days.map((day) => {
                  const dateLabel = formatDate(addDays(weekStartDate, day.day_of_week - 1));
                  return (
                    <div
                      key={day.day_of_week}
                      className={[
                        "rounded-xl border bg-white px-4 py-3 shadow-sm",
                        day.is_available
                          ? "border-[#27AE60]/25"
                          : "border-gray-200",
                      ].join(" ")}
                    >
                      {/* Row 1: day + date + status toggle */}
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-black text-[#111827]">
                            {dayNames[day.day_of_week - 1]}
                          </p>
                          <p className="text-[11px] text-gray-400">{dateLabel}</p>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            className={[
                              "h-8 rounded-lg border px-3 text-xs font-black transition",
                              day.is_available
                                ? "border-[#27AE60] bg-[#27AE60] text-white"
                                : "border-gray-200 bg-gray-50 text-gray-500",
                            ].join(" ")}
                            type="button"
                            onClick={() => updateDay(day.day_of_week, "is_available", true)}
                          >
                            Available
                          </button>
                          <button
                            className={[
                              "h-8 rounded-lg border px-3 text-xs font-black transition",
                              !day.is_available
                                ? "border-gray-400 bg-gray-200 text-gray-700"
                                : "border-gray-200 bg-gray-50 text-gray-500",
                            ].join(" ")}
                            type="button"
                            onClick={() => updateDay(day.day_of_week, "is_day_off_requested", true)}
                          >
                            Day Off
                          </button>
                        </div>
                      </div>

                      {/* Row 2: time inputs (available days only) */}
                      {day.is_available ? (
                        <div className="mt-2.5 flex items-center gap-2">
                          <input
                            className="h-9 flex-1 rounded-lg border border-black/[0.12] bg-gray-50 px-2 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#6B1E2E]"
                            inputMode="numeric"
                            placeholder="Start"
                            type="text"
                            value={day.preferred_start_time ?? ""}
                            onChange={(e) =>
                              updateDay(day.day_of_week, "preferred_start_time", sanitizeTimeInput(e.target.value))
                            }
                          />
                          <span className="text-xs text-gray-400">to</span>
                          <input
                            className="h-9 flex-1 rounded-lg border border-black/[0.12] bg-gray-50 px-2 text-center text-sm font-semibold text-[#111827] outline-none focus:border-[#6B1E2E]"
                            inputMode="numeric"
                            placeholder="End"
                            type="text"
                            value={day.preferred_end_time ?? ""}
                            onChange={(e) =>
                              updateDay(day.day_of_week, "preferred_end_time", sanitizeTimeInput(e.target.value))
                            }
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-white px-4 py-3 shadow-sm">
                <p className="text-sm font-black text-[#111827]">
                  Total <span className="text-[#6B1E2E]">{submittedHours.toFixed(1)} hrs</span>
                </p>
                <div className="flex items-center gap-2">
                  {isSubmitted ? (
                    <button
                      className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-black text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isSaving}
                      type="button"
                      onClick={cancelEditing}
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      className="h-9 rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs font-black text-gray-600"
                      type="button"
                      onClick={clearForm}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    className="h-9 rounded-lg bg-[#C0392B] px-4 text-xs font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isSaving}
                    type="submit"
                  >
                    {isSaving
                      ? "Saving..."
                      : isSubmitted
                        ? "Save Changes"
                        : "Submit"}
                  </button>
                </div>
              </div>
            </form>
          )}
        </>
      )}
    </div>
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
