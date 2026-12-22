/**
 * The web side of the calendar (#11): Android's own calendar, read-only, through
 * CalendarPlugin.java. In the browser (development and tests), a sample calendar.
 * Events are not stored and do not leave the device.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { type CalendarEvent, type CalendarSettings, calendarWindow, type DayEvent, eventsOnDay } from '@my-board/core';
import { type PermissionStatus, toPermissionStatus } from './permission.ts';

export interface CalendarInfo {
  readonly id: string;
  readonly name: string;
  /** The account that owns the calendar (e.g. the person's Google account); only shown on screen. */
  readonly account: string;
  /** "#RRGGBB". */
  readonly color: string;
}

/** The device's calendar. */
export interface DeviceCalendar {
  permission(): Promise<PermissionStatus>;
  /** Opens Android's prompt. Only call it when the person turns the calendar on. */
  requestPermission(): Promise<PermissionStatus>;
  calendars(): Promise<CalendarInfo[]>;
  /** Occurrences between `from` and `to` (milliseconds), from all calendars. */
  events(from: number, to: number): Promise<CalendarEvent[]>;
}

interface CalendarPlugin {
  checkPermissions(): Promise<{ calendar: string }>;
  requestPermissions(options: { permissions: string[] }): Promise<{ calendar: string }>;
  calendars(): Promise<{ calendars: CalendarInfo[] }>;
  events(options: { from: number; to: number }): Promise<{ events: CalendarEvent[] }>;
}

/** On the device, the plugin; in the browser, the sample calendar. */
export function deviceCalendar(day: () => string): DeviceCalendar {
  if (!Capacitor.isNativePlatform()) return sampleCalendar(day);
  const plugin = registerPlugin<CalendarPlugin>('Calendar');
  return {
    permission: async () => toPermissionStatus((await plugin.checkPermissions()).calendar),
    requestPermission: async () => toPermissionStatus((await plugin.requestPermissions({ permissions: ['calendar'] })).calendar),
    calendars: async () => (await plugin.calendars()).calendars,
    events: async (from, to) => (await plugin.events({ from, to })).events,
  };
}

/** To see the calendar in the browser: two calendars and three events today. */
export function sampleCalendar(day: () => string): DeviceCalendar {
  let permission: PermissionStatus = 'prompt';
  const at = (d: string, hours: number, minutes = 0) => {
    const [y, m, dd] = d.split('-').map(Number) as [number, number, number];
    return new Date(y, m - 1, dd, hours, minutes).getTime();
  };
  return {
    permission: async () => permission,
    async requestPermission() {
      permission = 'granted';
      return permission;
    },
    calendars: async () => [
      { id: 'sample-personal', name: 'Pessoal', account: 'exemplo', color: '#2E7D32' },
      { id: 'sample-work', name: 'Trabalho', account: 'exemplo', color: '#1565C0' },
    ],
    async events(from, to) {
      const d = day();
      const midnight = Date.parse(`${d}T00:00:00Z`);
      const all: CalendarEvent[] = [
        {
          id: 's-1',
          title: 'Aniversário da Ana',
          start: midnight,
          end: midnight + 86_400_000,
          allDay: true,
          calendarId: 'sample-personal',
        },
        { id: 's-2', title: 'Reunião de equipe', start: at(d, 9), end: at(d, 10), allDay: false, calendarId: 'sample-work' },
        { id: 's-3', title: 'Academia', start: at(d, 18, 30), end: at(d, 19, 30), allDay: false, calendarId: 'sample-personal' },
      ];
      return all.filter((e) => e.end > from && e.start < to);
    },
  };
}

/** How many days ahead the app reads: today and the reminders already scheduled (two weeks). */
export const CALENDAR_DAYS = 14;

export type CalendarRead =
  | { readonly status: 'off' }
  /** On, but Android no longer allows reading (the person removed the permission in the settings). */
  | { readonly status: 'no-permission' }
  | { readonly status: 'failed' }
  | { readonly status: 'ok'; readonly events: readonly CalendarEvent[] };

/** The events of the chosen calendars, from `day` to `day + days`. Never throws. */
export async function readCalendar(
  calendar: DeviceCalendar,
  settings: CalendarSettings,
  day: string,
  days = CALENDAR_DAYS,
): Promise<CalendarRead> {
  if (!settings.enabled) return { status: 'off' };
  try {
    if ((await calendar.permission()) !== 'granted') return { status: 'no-permission' };
    const { from, to } = calendarWindow(day, days);
    const hidden = new Set(settings.hidden);
    const events = (await calendar.events(from, to)).filter((e) => !hidden.has(e.calendarId));
    return { status: 'ok', events };
  } catch (e) {
    return (e as { code?: string }).code === 'NO_PERMISSION' ? { status: 'no-permission' } : { status: 'failed' };
  }
}

/** The events for the reminders; `null` if the calendar is off or could not be read. */
export async function eventsForReminders(
  calendar: DeviceCalendar,
  settings: CalendarSettings,
  day: string,
): Promise<readonly CalendarEvent[] | null> {
  const read = await readCalendar(calendar, settings, day);
  return read.status === 'ok' ? read.events : null;
}

/** What the Today screen shows from the calendar. */
export type TodayCalendar =
  | { readonly status: 'off' | 'no-permission' | 'failed' }
  | { readonly status: 'ok'; readonly events: readonly DayEvent[] };

export async function readTodayCalendar(
  calendar: DeviceCalendar,
  settings: CalendarSettings,
  day: string,
  timeZone: string,
): Promise<TodayCalendar> {
  const read = await readCalendar(calendar, settings, day, 0);
  return read.status === 'ok' ? { status: 'ok', events: eventsOnDay(read.events, day, timeZone) } : read;
}
