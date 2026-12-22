/**
 * Calendar days in the user's time zone, as ISO text (YYYY-MM-DD).
 * Pure functions: "now" always comes from the caller.
 */

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

/** The day of `now` in the given time zone. */
export function dayInTimeZone(now: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Adds (or subtracts) days to a YYYY-MM-DD date, regardless of time zone and daylight saving. */
export function addDays(day: string, days: number): string {
  const [year, month, d] = day.split('-').map(Number);
  if (year === undefined || month === undefined || d === undefined || Number.isNaN(year + month + d)) {
    throw new Error(`Invalid date: ${day}`);
  }
  return new Date(Date.UTC(year, month - 1, d + days)).toISOString().slice(0, 10);
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** "ter 08/12", for short messages. */
export function shortDay(day: string): string {
  const [year, month, d] = day.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, d ?? 1)).getUTCDay()];
  return `${weekday} ${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/** The time of `now` in the given time zone, as "HH:MM" (24 h). */
export function timeInTimeZone(now: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  // h23: midnight comes out as "00", not "24".
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
}

/** A "YYYY-MM-DD" that exists in the calendar. */
export function isValidDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  return date.toISOString().slice(0, 10) === text;
}

/** "HH:MM" from 00:00 to 23:59. */
export function isValidTime(text: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}
