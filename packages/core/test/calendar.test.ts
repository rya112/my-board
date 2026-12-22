import { describe, expect, it } from 'vitest';
import {
  type CalendarEvent,
  calendarWindow,
  DEFAULT_CALENDAR_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  describeEvent,
  eventsOnDay,
  parseCalendarSettings,
  planReminders,
} from '../src/index.ts';

const SP = 'America/Sao_Paulo'; // UTC-3, no daylight saving
const TODAY = '2026-12-09';
/** An instant in São Paulo. */
const sp = (day: string, time: string) => Date.parse(`${day}T${time}:00-03:00`);
const event = (id: string, title: string, start: number, end: number, allDay = false): CalendarEvent => ({
  id,
  title,
  start,
  end,
  allDay,
  calendarId: '1',
});

describe('eventsOnDay', () => {
  it('all-day first, then by time; other days are left out', () => {
    const events = [
      event('a', 'Dentista', sp(TODAY, '14:00'), sp(TODAY, '15:00')),
      event('b', 'Reunião', sp(TODAY, '09:00'), sp(TODAY, '10:30')),
      event('c', 'Aniversário da Ana', Date.parse(`${TODAY}T00:00:00Z`), Date.parse('2026-12-10T00:00:00Z'), true),
      event('d', 'Amanhã', sp('2026-12-10', '09:00'), sp('2026-12-10', '10:00')),
    ];
    expect(eventsOnDay(events, TODAY, SP).map(describeEvent)).toEqual([
      'Dia todo: Aniversário da Ana',
      '09:00–10:30 Reunião',
      '14:00–15:00 Dentista',
    ]);
  });

  it('all-day uses the calendar day, not the time zone; the end is exclusive', () => {
    const vacation = event('f', 'Férias', Date.parse('2026-12-20T00:00:00Z'), Date.parse('2026-12-23T00:00:00Z'), true);
    expect(eventsOnDay([vacation], '2026-12-19', SP)).toEqual([]);
    expect(eventsOnDay([vacation], '2026-12-20', SP)).toHaveLength(1);
    expect(eventsOnDay([vacation], '2026-12-22', SP)).toHaveLength(1);
    expect(eventsOnDay([vacation], '2026-12-23', SP)).toEqual([]);
  });

  it('an event across midnight shows on both days; one ending at midnight, only on the first', () => {
    const shift = event('p', 'Plantão', sp(TODAY, '22:00'), sp('2026-12-10', '06:00'));
    expect(eventsOnDay([shift], TODAY, SP).map(describeEvent)).toEqual(['22:00 Plantão']);
    expect(eventsOnDay([shift], '2026-12-10', SP).map(describeEvent)).toEqual(['até 06:00 Plantão']);
    const party = event('q', 'Festa', sp(TODAY, '20:00'), sp('2026-12-10', '00:00'));
    expect(eventsOnDay([party], '2026-12-10', SP)).toEqual([]);
  });

  it('an empty title becomes "(sem título)"', () => {
    expect(eventsOnDay([event('x', '  ', sp(TODAY, '08:00'), sp(TODAY, '08:30'))], TODAY, SP)[0]?.title).toBe('(sem título)');
  });
});

describe('window and settings', () => {
  it('the window has a day to spare at each end', () => {
    expect(calendarWindow(TODAY, 14)).toEqual({ from: Date.parse('2026-12-08T00:00:00Z'), to: Date.parse('2026-12-24T00:00:00Z') });
  });

  it('starts off; parses what was stored and drops anything that is not text', () => {
    expect(parseCalendarSettings(undefined)).toEqual(DEFAULT_CALENDAR_SETTINGS);
    expect(DEFAULT_CALENDAR_SETTINGS.enabled).toBe(false);
    expect(parseCalendarSettings({ enabled: true, hidden: ['3', 4, null] })).toEqual({ enabled: true, hidden: ['3'] });
  });
});

describe('morning summary with the calendar', () => {
  const settings = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };
  it('includes the events of the day, even without tasks', () => {
    const [reminder] = planReminders({
      settings,
      today: TODAY,
      now: '06:00',
      tasks: [],
      events: [event('b', 'Reunião', sp(TODAY, '09:00'), sp(TODAY, '10:00'))],
      timeZone: SP,
      days: 1,
    });
    expect(reminder?.body).toBe('📅 09:00–10:00 Reunião Nenhuma tarefa vence hoje.');
    expect(reminder?.lines[0]).toBe('📅 09:00–10:00 Reunião');
  });

  it('with a task: the calendar comes first in the lines', () => {
    const [reminder] = planReminders({
      settings,
      today: TODAY,
      now: '06:00',
      tasks: [{ id: 't', title: 'Pagar luz', due: TODAY }],
      events: [event('b', 'Reunião', sp(TODAY, '09:00'), sp(TODAY, '10:00'))],
      timeZone: SP,
      days: 1,
    });
    expect(reminder?.lines.slice(0, 2)).toEqual(['📅 09:00–10:00 Reunião', '1 tarefa para hoje:']);
  });
});
