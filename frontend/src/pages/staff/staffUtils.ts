import type { StaffAvailabilityDayInput, StaffAvailabilityDayRead } from "../../types/staffAvailability";
import {
  formatBerlinDateOnly,
  formatBerlinWeekRange,
  getBerlinWeekStartMonday,
  getNextBerlinMonday,
} from "../../utils/dateTime";


export const dayNames = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const shortDayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];


export function currentWeekStartIso() {
  return getBerlinWeekStartMonday();
}


export function nextRosterWeekStartIso() {
  return getNextBerlinMonday();
}


export function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}


export function toIsoDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}


export function formatDate(value: string) {
  return formatBerlinDateOnly(value);
}


export function formatWeekRange(weekStartDate: string) {
  return formatBerlinWeekRange(weekStartDate);
}


export function defaultAvailabilityDays(): StaffAvailabilityDayInput[] {
  return dayNames.map((_, index) => ({
    day_of_week: index + 1,
    is_available: false,
    preferred_start_time: null,
    preferred_end_time: null,
    is_day_off_requested: false,
    note: null,
  }));
}


export function isAvailabilitySubmitted(days: StaffAvailabilityDayRead[] | undefined) {
  return Boolean(days?.some((day) => day.submitted_at));
}


export function availabilityText(day: StaffAvailabilityDayRead | StaffAvailabilityDayInput) {
  if (day.is_day_off_requested) return "Day off";
  if (!day.is_available) return "Off";
  if (day.preferred_start_time && day.preferred_end_time) {
    return `${day.preferred_start_time} - ${day.preferred_end_time}`;
  }
  return "Available";
}


export function totalHours(days: StaffAvailabilityDayInput[]) {
  return days.reduce((total, day) => {
    if (!day.is_available || !day.preferred_start_time || !day.preferred_end_time) {
      return total;
    }
    const diff = hoursBetween(day.preferred_start_time, day.preferred_end_time);
    return diff === null ? total : total + diff;
  }, 0);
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


export function initials(name?: string | null) {
  return (name ?? "Staff")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
