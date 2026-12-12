import { BERLIN_TIME_ZONE, formatBerlinDateTime, formatBerlinTime } from "./dateTime";

const DEFAULT_OPERATIONAL_TIME_ZONE = BERLIN_TIME_ZONE;

export function resolveOperationalTimeZone(timezone?: string | null) {
  const candidate = timezone?.trim() || DEFAULT_OPERATIONAL_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_OPERATIONAL_TIME_ZONE;
  }
}

export function formatOperationalTime(value?: string | null, timezone?: string | null) {
  if (!value) return null;
  if (!timezone || resolveOperationalTimeZone(timezone) === BERLIN_TIME_ZONE) {
    return formatBerlinTime(value);
  }
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: resolveOperationalTimeZone(timezone),
  }).format(new Date(value));
}


export function formatOperationalDateTime(value?: string | null, timezone?: string | null) {
  if (!value) return null;
  if (!timezone || resolveOperationalTimeZone(timezone) === BERLIN_TIME_ZONE) {
    return formatBerlinDateTime(value);
  }
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: resolveOperationalTimeZone(timezone),
  }).format(new Date(value));
}
