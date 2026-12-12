export function extractAttendanceQrToken(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed, window.location.origin);
    const marker = "/attendance/scan/";
    const index = parsed.pathname.indexOf(marker);
    if (index >= 0) {
      const token = parsed.pathname.slice(index + marker.length).split("/")[0];
      return token || null;
    }
  } catch {
    // Raw token fallback below.
  }

  if (/^[A-Za-z0-9_-]{24,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}
