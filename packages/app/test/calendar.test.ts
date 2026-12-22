import { type CalendarEvent, calendarWindow } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { type DeviceCalendar, eventsForReminders, readCalendar, readTodayCalendar, sampleCalendar } from '../src/calendar.ts';
import type { PermissionStatus } from '../src/permission.ts';

const DAY = '2026-12-09';
const TIME_ZONE = 'America/Sao_Paulo';
const ON = { enabled: true, hidden: [] };
const OFF = { enabled: false, hidden: [] };

/** An instant from a São Paulo time (UTC-3) on Dec 9. */
const sp = (hours: number, minutes = 0) => Date.UTC(2026, 11, 9, hours + 3, minutes);

const EVENTS: CalendarEvent[] = [
  { id: '1', title: 'Reunião', start: sp(9), end: sp(10), allDay: false, calendarId: 'work' },
  { id: '2', title: 'Aniversário', start: Date.UTC(2026, 11, 9), end: Date.UTC(2026, 11, 10), allDay: true, calendarId: 'personal' },
  { id: '3', title: 'Amanhã', start: sp(33), end: sp(34), allDay: false, calendarId: 'personal' },
];

function fakeCalendar(permission: PermissionStatus = 'granted') {
  const events = vi.fn(async (_from: number, _to: number) => EVENTS);
  const calendar: DeviceCalendar = {
    permission: async () => permission,
    requestPermission: async () => permission,
    calendars: async () => [],
    events,
  };
  return { calendar, events };
}

describe('readCalendar', () => {
  it('off: does not even query the calendar', async () => {
    const { calendar, events } = fakeCalendar();
    expect(await readCalendar(calendar, OFF, DAY)).toEqual({ status: 'off' });
    expect(events).not.toHaveBeenCalled();
  });

  it('on without permission: says so, without querying', async () => {
    const { calendar, events } = fakeCalendar('denied');
    expect(await readCalendar(calendar, ON, DAY)).toEqual({ status: 'no-permission' });
    expect(events).not.toHaveBeenCalled();
  });

  it('reads the requested window and drops the hidden calendars', async () => {
    const { calendar, events } = fakeCalendar();
    const read = await readCalendar(calendar, { enabled: true, hidden: ['work'] }, DAY, 7);
    expect(events).toHaveBeenCalledWith(calendarWindow(DAY, 7).from, calendarWindow(DAY, 7).to);
    expect(read.status === 'ok' && read.events.map((e) => e.id)).toEqual(['2', '3']);
  });

  it('a plugin failure does not crash: no permission or failed', async () => {
    const noPermission: DeviceCalendar = {
      ...fakeCalendar().calendar,
      events: () => Promise.reject(Object.assign(new Error('x'), { code: 'NO_PERMISSION' })),
    };
    expect(await readCalendar(noPermission, ON, DAY)).toEqual({ status: 'no-permission' });
    const broken: DeviceCalendar = { ...fakeCalendar().calendar, events: () => Promise.reject(new Error('cursor')) };
    expect(await readCalendar(broken, ON, DAY)).toEqual({ status: 'failed' });
  });
});

describe('readTodayCalendar', () => {
  it('only the events of the day, all-day first', async () => {
    expect(await readTodayCalendar(fakeCalendar().calendar, ON, DAY, TIME_ZONE)).toEqual({
      status: 'ok',
      events: [
        { id: '2', title: 'Aniversário', startTime: null, endTime: null, allDay: true },
        { id: '1', title: 'Reunião', startTime: '09:00', endTime: '10:00', allDay: false },
      ],
    });
  });

  it('the sample calendar (browser) starts without permission and shows three events once on', async () => {
    const sample = sampleCalendar(() => DAY);
    expect(await sample.permission()).toBe('prompt');
    expect(await sample.requestPermission()).toBe('granted');
    const today = await readTodayCalendar(sample, ON, DAY, Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(today.status === 'ok' && today.events.map((e) => e.title)).toEqual(['Aniversário da Ana', 'Reunião de equipe', 'Academia']);
  });
});

describe('eventsForReminders', () => {
  it('off or without permission: null, not an empty calendar', async () => {
    expect(await eventsForReminders(fakeCalendar().calendar, OFF, DAY)).toBeNull();
    expect(await eventsForReminders(fakeCalendar('denied').calendar, ON, DAY)).toBeNull();
    expect(await eventsForReminders(fakeCalendar().calendar, ON, DAY)).toHaveLength(3);
  });
});
