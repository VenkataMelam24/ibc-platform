export const BERLIN_TIME_ZONE = "Europe/Berlin";

const DATE_PART_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: BERLIN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatBerlinDateTime(value?: string | Date | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: BERLIN_TIME_ZONE,
  }).format(toDate(value));
}

export function formatBerlinDate(value?: string | Date | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: BERLIN_TIME_ZONE,
  }).format(toDate(value));
}

export function formatBerlinTime(value?: string | Date | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BERLIN_TIME_ZONE,
  }).format(toDate(value));
}

export function formatBerlinDateOnly(value?: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function formatBerlinWeekRange(startDate: string) {
  const start = parseDateOnly(startDate);
  const end = addDaysUtc(start, 6);
  return `${formatBerlinDateOnly(toIsoDate(start))} - ${formatBerlinDateOnly(toIsoDate(end))}`;
}

export function getBerlinToday() {
  return DATE_PART_FORMATTER.format(new Date());
}

export function getBerlinWeekStartMonday(value?: string | Date | null) {
  const date = value ? toDate(value) : new Date();
  const berlinDate = parseDateOnly(DATE_PART_FORMATTER.format(date));
  const day = berlinDate.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return toIsoDate(addDaysUtc(berlinDate, diff));
}

export function getNextBerlinMonday(value?: string | Date | null) {
  return toIsoDate(addDaysUtc(parseDateOnly(getBerlinWeekStartMonday(value)), 7));
}

export function compareBerlinDates(first: string, second: string) {
  return parseDateOnly(first).getTime() - parseDateOnly(second).getTime();
}

function toDate(value: string | Date) {
  return value instanceof Date ? value : new Date(value);
}

function parseDateOnly(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function addDaysUtc(value: Date, days: number) {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function toIsoDate(value: Date) {
  return value.toISOString().slice(0, 10);
}
