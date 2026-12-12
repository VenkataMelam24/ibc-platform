import { useState } from "react";

import TimeWheelPicker from "../TimeWheelPicker";
import type { StaffAvailabilityDayInput } from "../../types/staffAvailability";


type AvailabilityQuickApplyProps = {
  days: StaffAvailabilityDayInput[];
  onChange: (days: StaffAvailabilityDayInput[]) => void;
  onClear: () => void;
};


export default function AvailabilityQuickApply({
  days,
  onChange,
  onClear,
}: AvailabilityQuickApplyProps) {
  const [quickStart, setQuickStart] = useState("");
  const [quickEnd, setQuickEnd] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function requireValidQuickTime() {
    setError("");
    setMessage("");
    if (!quickStart || !quickEnd) {
      setError("Select both start and end time before applying.");
      return false;
    }
    if (timeToMinutes(quickEnd) <= timeToMinutes(quickStart)) {
      setError("End time must be after start time.");
      return false;
    }
    return true;
  }

  function applyAllAvailableDays() {
    if (!requireValidQuickTime()) return;
    onChange(
      days.map((day) =>
        day.is_available
          ? {
              ...day,
              preferred_start_time: quickStart,
              preferred_end_time: quickEnd,
            }
          : day,
      ),
    );
    setMessage("Applied to all available days.");
  }

  function applyDayRange(dayNumbers: number[], successMessage: string) {
    if (!requireValidQuickTime()) return;
    const daySet = new Set(dayNumbers);
    onChange(
      days.map((day) =>
        daySet.has(day.day_of_week)
          ? {
              ...day,
              is_available: true,
              is_day_off_requested: false,
              preferred_start_time: quickStart,
              preferred_end_time: quickEnd,
            }
          : day,
      ),
    );
    setMessage(successMessage);
  }

  function copyMondayToWeekdays() {
    setError("");
    setMessage("");
    const monday = days.find((day) => day.day_of_week === 1);
    if (!monday) return;
    onChange(
      days.map((day) =>
        day.day_of_week >= 2 && day.day_of_week <= 5
          ? {
              ...day,
              is_available: monday.is_available,
              is_day_off_requested: monday.is_day_off_requested,
              preferred_start_time: monday.preferred_start_time,
              preferred_end_time: monday.preferred_end_time,
              note: monday.note,
            }
          : day,
      ),
    );
    setMessage("Copied Monday to all weekdays.");
  }

  function clearAll() {
    setError("");
    setMessage("");
    const confirmed = window.confirm("Clear all availability for this week?");
    if (!confirmed) return;
    onClear();
    setMessage("Cleared all availability.");
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-black text-gray-900">Quick Apply</h2>
        <p className="mt-1 text-sm font-semibold text-gray-500">
          Set common availability once and apply it to multiple days.
        </p>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <TimeWheelPicker
          label="Start Time"
          value={quickStart}
          onChange={setQuickStart}
        />
        <TimeWheelPicker label="End Time" value={quickEnd} onChange={setQuickEnd} />
      </div>

      {error ? (
        <p className="mt-3 rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-3 py-2 text-sm font-black text-[#C0392B]">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="mt-3 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-2 text-sm font-black text-[#1F7A43]">
          {message}
        </p>
      ) : null}

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <button
          className="min-h-11 rounded-xl bg-[#C0392B] px-3 text-sm font-black text-white hover:bg-[#A93226]"
          type="button"
          onClick={applyAllAvailableDays}
        >
          Apply to all available days
        </button>
        <QuickButton
          label="Apply to Monday-Friday"
          onClick={() => applyDayRange([1, 2, 3, 4, 5], "Applied to weekdays.")}
        />
        <QuickButton
          label="Apply to Saturday-Sunday"
          onClick={() => applyDayRange([6, 7], "Applied to weekend.")}
        />
        <QuickButton label="Copy Monday to all weekdays" onClick={copyMondayToWeekdays} />
        <QuickButton label="Clear all" onClick={clearAll} />
      </div>
    </section>
  );
}


function QuickButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-black text-gray-700 hover:border-[#E8B96A]/60 hover:bg-gray-50"
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  );
}


function timeToMinutes(time: string) {
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return Number.NaN;
  return hour * 60 + minute;
}
