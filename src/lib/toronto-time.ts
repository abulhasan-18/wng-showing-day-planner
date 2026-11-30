export const TORONTO_TIMEZONE = "America/Toronto";

export interface TorontoNowParts {
  dateStr: string; // YYYY-MM-DD
  hour: number; // 0-23
  minute: number; // 0-59
  timeLabel: string; // e.g. "1:20 AM"
}

/**
 * Extracts wall-clock date and time components in America/Toronto
 * regardless of the server or browser's local timezone.
 */
export function getTorontoNowParts(now: Date = new Date()): TorontoNowParts {
  const partsFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = partsFormatter.formatToParts(now);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  // Intl with hour12: false may emit "24" for midnight in some runtimes.
  const rawHour = Number(getPart("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(getPart("minute"));

  const timeLabel = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(now)
    .replace(/\./g, "")
    .toUpperCase();

  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
    timeLabel,
  };
}

/** Parses a YYYY-MM-DD date string at UTC noon to avoid DST/offset rollover. */
function parseDateAtNoonUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
}

function diffCalendarDays(targetDateStr: string, baseDateStr: string): number {
  const target = parseDateAtNoonUtc(targetDateStr);
  const base = parseDateAtNoonUtc(baseDateStr);
  return Math.round((target.getTime() - base.getTime()) / 86_400_000);
}

/** Formats a YYYY-MM-DD date as "Today · Mon, Nov 30", "Tomorrow · Tue, Dec 1", or "Wed, Dec 2". */
export function formatDayLabel(dateStr: string, todayDateStr: string): string {
  const date = parseDateAtNoonUtc(dateStr);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);

  const delta = diffCalendarDays(dateStr, todayDateStr);
  if (delta === 0) return `Today · ${formatted}`;
  if (delta === 1) return `Tomorrow · ${formatted}`;
  return formatted;
}

/** Formats a YYYY-MM-DD date compactly for 7-day cards (e.g. "Today", "Tomorrow", "Wed 2"). */
export function formatShortDayLabel(dateStr: string, todayDateStr: string): string {
  const delta = diffCalendarDays(dateStr, todayDateStr);
  if (delta === 0) return "Today";
  if (delta === 1) return "Tomorrow";
  const date = parseDateAtNoonUtc(dateStr);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
  }).format(date);
}

/** Formats an Open-Meteo local ISO timestamp ("2026-11-30T16:42") into "4:42 PM". */
export function formatLocalIsoClock(isoLocal: string | undefined): string {
  if (!isoLocal || !isoLocal.includes("T")) return "—";
  const timePart = isoLocal.split("T")[1] ?? "";
  const [hStr, mStr] = timePart.split(":");
  const hour24 = Number(hStr);
  const minute = Number(mStr ?? 0);
  if (!Number.isFinite(hour24) || !Number.isFinite(minute)) return "—";

  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

/**
 * Returns true once a showing slot's start hour has already passed in Toronto,
 * so recommendations only surface actionable upcoming windows.
 */
export function isSlotStartPassed(
  dateStr: string,
  slotStartHour: number,
  torontoNow: TorontoNowParts
): boolean {
  if (dateStr < torontoNow.dateStr) return true;
  if (dateStr > torontoNow.dateStr) return false;
  return torontoNow.hour >= slotStartHour;
}

/**
 * Returns true once a showing slot's end hour has completely elapsed in Toronto.
 * Used to keep today's saved showings visible until the appointment window ends.
 */
export function isSlotCompletelyOver(
  dateStr: string,
  slotEndHour: number,
  torontoNow: TorontoNowParts
): boolean {
  if (dateStr < torontoNow.dateStr) return true;
  if (dateStr > torontoNow.dateStr) return false;
  return torontoNow.hour >= slotEndHour;
}
