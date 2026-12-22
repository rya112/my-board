/**
 * Local reminders (#38): morning summary and evening check-in. Only the plan, pure: which
 * reminders to send, when, and with what text. The app schedules them on the device.
 */

import { type CalendarEvent, type DayEvent, describeEvent, eventsOnDay } from './calendar.ts';
import { addDays, DEFAULT_TIME_ZONE, isValidDate, isValidTime, shortDay } from './dates.ts';
import { groupTasksByDate, type Task } from './tasks.ts';

/** A period, inclusive at both ends, in which no reminder is sent. */
export interface Vacation {
  readonly from: string;
  readonly to: string;
}

export interface ReminderSettings {
  /** Off until the person turns them on (that is when the app asks for the permission). */
  readonly enabled: boolean;
  /** "HH:MM", or `null` to not send it. */
  readonly morning: string | null;
  readonly evening: string | null;
  readonly vacation: Vacation | null;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: false, morning: '07:00', evening: '21:30', vacation: null };

/** How many days ahead stay scheduled: without opening the app, reminders go on for two weeks. */
export const SCHEDULED_DAYS = 14;

/** Id range of the reminder notifications (two a day). */
export const MIN_REMINDER_ID = 1000;
export const MAX_REMINDER_ID = MIN_REMINDER_ID + SCHEDULED_DAYS * 2 - 1;

/** Lines in the expanded summary before the "+N". */
export const MAX_REMINDER_LINES = 6;

/** A settings error to show on screen, or `null` if they are fine. */
export function validateReminderSettings(s: ReminderSettings): string | null {
  if (s.morning !== null && !isValidTime(s.morning)) return 'Horário da manhã inválido.';
  if (s.evening !== null && !isValidTime(s.evening)) return 'Horário da noite inválido.';
  if (s.vacation) {
    if (!isValidDate(s.vacation.from) || !isValidDate(s.vacation.to)) return 'Datas das férias inválidas.';
    if (s.vacation.to < s.vacation.from) return 'As férias terminam antes de começar.';
  }
  return null;
}

/**
 * Parses what was stored; anything missing or nonsensical falls back to the default, field by
 * field, so an old or corrupted entry never keeps the app from opening.
 */
export function parseReminderSettings(value: unknown): ReminderSettings {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const time = (x: unknown, fallback: string | null) => (x === null ? null : typeof x === 'string' && isValidTime(x) ? x : fallback);
  const p = v.vacation as Record<string, unknown> | null | undefined;
  const vacation =
    p && typeof p.from === 'string' && typeof p.to === 'string' && isValidDate(p.from) && isValidDate(p.to) && p.from <= p.to
      ? { from: p.from, to: p.to }
      : null;
  return {
    enabled: v.enabled === true,
    morning: time(v.morning, DEFAULT_REMINDER_SETTINGS.morning),
    evening: time(v.evening, DEFAULT_REMINDER_SETTINGS.evening),
    vacation,
  };
}

export function isOnVacation(day: string, vacation: Vacation | null): boolean {
  return vacation !== null && vacation.from <= day && day <= vacation.to;
}

export interface PlannedReminder {
  readonly id: number;
  readonly kind: 'morning' | 'evening';
  readonly day: string;
  readonly time: string;
  readonly title: string;
  /** One line, for the collapsed notification. */
  readonly body: string;
  /** The expanded notification. */
  readonly lines: readonly string[];
}

export interface PlanInput {
  readonly settings: ReminderSettings;
  /** Today and now ("HH:MM") in the device's time zone. */
  readonly today: string;
  readonly now: string;
  /** Open tasks in the last read from Google; `null` if Google is not linked. */
  readonly tasks: readonly Task[] | null;
  /** Calendar events on the planned days; `null` if the calendar is off or could not be read. */
  readonly events: readonly CalendarEvent[] | null;
  /** The device's time zone, to put events on the right day. */
  readonly timeZone?: string;
  readonly days?: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Those due by `day` (overdue first), as they will be on that day if nothing changes. */
function dueBy(tasks: readonly Task[], day: string): Task[] {
  const { overdue, today } = groupTasksByDate(tasks, day);
  return [...overdue, ...today];
}

function taskLines(tasks: readonly Task[], day: string): string[] {
  const lines = tasks.slice(0, MAX_REMINDER_LINES).map((t) => `• ${t.title}${t.due !== null && t.due < day ? ' (atrasada)' : ''}`);
  const rest = tasks.length - MAX_REMINDER_LINES;
  if (rest > 0) lines.push(`+${rest} no app`);
  return lines;
}

/** "📅 09:00 Reunião, 14:00 Dentista": the day's calendar in one line (the first events). */
function calendarLine(events: readonly DayEvent[]): string {
  if (events.length === 0) return '📅 Nenhum compromisso.';
  const first = events.slice(0, MAX_REMINDER_LINES).map(describeEvent);
  const rest = events.length - first.length;
  return `📅 ${first.join(', ')}${rest > 0 ? ` +${rest}` : ''}`;
}

type Content = Pick<PlannedReminder, 'title' | 'body' | 'lines'>;

/** Only mentions what is turned on: without Google linked, it does not claim "nothing is due". */
function morningSummary(day: string, tasks: readonly Task[] | null, events: readonly DayEvent[] | null): Content {
  const title = `☀️ Bom dia · ${shortDay(day)}`;
  const calendar = events === null ? [] : [calendarLine(events)];
  if (tasks === null) return { title, body: calendar.join(' '), lines: calendar };

  const due = dueBy(tasks, day);
  const undatedCount = tasks.filter((t) => t.due === null).length;
  const undated = undatedCount > 0 ? [`Sem data: ${undatedCount}`] : [];
  if (due.length === 0) {
    const nothing = 'Nenhuma tarefa vence hoje.';
    return { title, body: [...calendar, nothing].join(' '), lines: [...calendar, nothing, ...undated] };
  }
  const overdue = due.filter((t) => (t.due ?? '') < day).length;
  const heading = `${plural(due.length, 'tarefa', 'tarefas')} para hoje${overdue > 0 ? `, ${plural(overdue, 'atrasada', 'atrasadas')}` : ''}`;
  return {
    title,
    body: [`${heading}: ${due.map((t) => t.title).join(', ')}`, ...calendar].join(' '),
    lines: [...calendar, `${heading}:`, ...taskLines(due, day), ...undated],
  };
}

function eveningCheckIn(day: string, tasks: readonly Task[]): Content | null {
  const open = dueBy(tasks, day);
  if (open.length === 0) return null;
  const heading = `${open.length} em aberto`;
  return {
    title: '🌙 Check-in da noite',
    body: `${heading}: ${open.map((t) => t.title).join(', ')}`,
    lines: [`${heading}:`, ...taskLines(open, day)],
  };
}

/**
 * The reminders for the coming days, in order. The text assumes nothing changes after the last
 * read; the app redoes the plan every time it reads the calendar and the tasks.
 * Left out: vacation days, times already past today, and a check-in with nothing open. With
 * neither calendar nor tasks, there is nothing to remind about.
 */
export function planReminders({
  settings,
  today,
  now,
  tasks,
  events,
  timeZone = DEFAULT_TIME_ZONE,
  days = SCHEDULED_DAYS,
}: PlanInput): PlannedReminder[] {
  if (!settings.enabled || (tasks === null && events === null)) return [];
  const plan: PlannedReminder[] = [];
  for (let i = 0; i < Math.min(days, SCHEDULED_DAYS); i++) {
    const day = addDays(today, i);
    if (isOnVacation(day, settings.vacation)) continue;
    const isFuture = (time: string) => i > 0 || time > now;
    if (settings.morning !== null && isFuture(settings.morning)) {
      const content = morningSummary(day, tasks, events === null ? null : eventsOnDay(events, day, timeZone));
      plan.push({ id: MIN_REMINDER_ID + i * 2, kind: 'morning', day, time: settings.morning, ...content });
    }
    if (settings.evening !== null && tasks !== null && isFuture(settings.evening)) {
      const content = eveningCheckIn(day, tasks);
      if (content) plan.push({ id: MIN_REMINDER_ID + i * 2 + 1, kind: 'evening', day, time: settings.evening, ...content });
    }
  }
  return plan;
}
