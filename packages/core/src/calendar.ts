/**
 * Calendar (#11): the events of Android's own calendar, read-only. The app does the querying
 * (CalendarPlugin.java); this is only the pure part, what to show on each day.
 * Nothing from the calendar leaves the device.
 */
import { addDays, dayInTimeZone, timeInTimeZone } from './dates.ts';

/** One event occurrence as Android delivers it (recurring events come already expanded). */
export interface CalendarEvent {
  readonly id: string;
  readonly title: string;
  /** Instants in milliseconds. For all-day events, midnight UTC of the first day and of the day after the last. */
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
  readonly calendarId: string;
}

/** An event as it appears on one day. */
export interface DayEvent {
  readonly id: string;
  readonly title: string;
  /** "HH:MM" it starts on this day; `null` if all-day or started on an earlier day. */
  readonly startTime: string | null;
  /** "HH:MM" it ends, if it ends on this day. */
  readonly endTime: string | null;
  readonly allDay: boolean;
}

const UNTITLED = '(sem título)';

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The events that touch `day` (in the device's time zone): all-day first, then by time. */
export function eventsOnDay(events: readonly CalendarEvent[], day: string, timeZone: string): DayEvent[] {
  const onDay: DayEvent[] = [];
  for (const e of events) {
    const title = e.title.trim() || UNTITLED;
    if (e.allDay) {
      // The end of an all-day event is exclusive: a one-day event ends at the next midnight.
      if (utcDay(e.start) <= day && day < utcDay(e.end)) onDay.push({ id: e.id, title, startTime: null, endTime: null, allDay: true });
      continue;
    }
    const firstDay = dayInTimeZone(new Date(e.start), timeZone);
    // Ending exactly at midnight does not count as the next day.
    const lastDay = e.end > e.start ? dayInTimeZone(new Date(e.end - 1), timeZone) : firstDay;
    if (day < firstDay || day > lastDay) continue;
    onDay.push({
      id: e.id,
      title,
      startTime: firstDay === day ? timeInTimeZone(new Date(e.start), timeZone) : null,
      endTime: lastDay === day && e.end > e.start ? timeInTimeZone(new Date(e.end), timeZone) : null,
      allDay: false,
    });
  }
  const sortKey = (e: DayEvent) => (e.allDay ? '' : (e.startTime ?? '00:00'));
  return onDay.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

/** "Dia todo: Aniversário", "09:00–10:00 Dentista", "até 08:00 Plantão". */
export function describeEvent(e: DayEvent): string {
  if (e.allDay) return `Dia todo: ${e.title}`;
  if (e.startTime === null) return e.endTime ? `até ${e.endTime} ${e.title}` : `${e.title} (o dia todo)`;
  return `${e.startTime}${e.endTime ? `–${e.endTime}` : ''} ${e.title}`;
}

/** From `day` to `day + days`, as instants, with a day to spare for time zones and all-day events. */
export function calendarWindow(day: string, days: number): { from: number; to: number } {
  return { from: Date.parse(`${addDays(day, -1)}T00:00:00Z`), to: Date.parse(`${addDays(day, days + 1)}T00:00:00Z`) };
}

/**
 * Whether it is on, and which calendars are left out. Storing the ones left out (rather than
 * the ones included) makes a new calendar show up by itself.
 */
export interface CalendarSettings {
  readonly enabled: boolean;
  readonly hidden: readonly string[];
}

export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = { enabled: false, hidden: [] };

export function parseCalendarSettings(value: unknown): CalendarSettings {
  if (typeof value !== 'object' || value === null) return DEFAULT_CALENDAR_SETTINGS;
  const v = value as Record<string, unknown>;
  const hidden = Array.isArray(v.hidden) ? v.hidden.filter((x): x is string => typeof x === 'string') : [];
  return { enabled: v.enabled === true, hidden };
}
