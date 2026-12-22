import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDER_SETTINGS,
  isOnVacation,
  MAX_REMINDER_ID,
  MIN_REMINDER_ID,
  type PlanInput,
  parseReminderSettings,
  planReminders,
  type ReminderSettings,
  type Task,
  validateReminderSettings,
} from '../src/index.ts';

const enabled: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };
const t = (id: string, due: string | null, title = id): Task => ({ id, title, due });
const TODAY = '2026-12-09'; // Wednesday

describe('parseReminderSettings', () => {
  it('with nothing stored, uses the defaults (off, 07:00 and 21:30, no vacation)', () => {
    expect(parseReminderSettings(undefined)).toEqual(DEFAULT_REMINDER_SETTINGS);
    expect(DEFAULT_REMINDER_SETTINGS).toEqual({ enabled: false, morning: '07:00', evening: '21:30', vacation: null });
  });

  it('keeps what is valid and replaces only what is not', () => {
    const stored = { enabled: true, morning: '06:30', evening: null, vacation: { from: '2026-12-20', to: '2027-01-05' } };
    expect(parseReminderSettings(stored)).toEqual(stored);
    expect(
      parseReminderSettings({ enabled: 'yes', morning: '25:00', evening: 7, vacation: { from: '2026-12-20', to: '2026-12-01' } }),
    ).toEqual(DEFAULT_REMINDER_SETTINGS);
  });
});

describe('validateReminderSettings', () => {
  it('accepts the defaults and rejects an invalid time, date or period', () => {
    expect(validateReminderSettings(enabled)).toBeNull();
    expect(validateReminderSettings({ ...enabled, morning: '7h' })).toMatch(/manhã/);
    expect(validateReminderSettings({ ...enabled, evening: '24:00' })).toMatch(/noite/);
    expect(validateReminderSettings({ ...enabled, vacation: { from: '2026-02-30', to: '2026-03-01' } })).toMatch(/inválidas/);
    expect(validateReminderSettings({ ...enabled, vacation: { from: '2026-12-10', to: '2026-12-09' } })).toMatch(/antes/);
  });
});

describe('isOnVacation', () => {
  it('includes both ends', () => {
    const v = { from: '2026-12-20', to: '2026-12-22' };
    expect(['2026-12-19', '2026-12-20', '2026-12-22', '2026-12-23'].map((d) => isOnVacation(d, v))).toEqual([false, true, true, false]);
    expect(isOnVacation(TODAY, null)).toBe(false);
  });
});

describe('planReminders', () => {
  const plan = (tasks: Task[] | null, more: Partial<PlanInput> = {}) =>
    planReminders({ settings: enabled, today: TODAY, now: '06:00', tasks, events: null, ...more });

  it('off, or with neither calendar nor Google: no reminders', () => {
    expect(plan([t('a', TODAY)], { settings: DEFAULT_REMINDER_SETTINGS })).toEqual([]);
    expect(plan(null)).toEqual([]);
  });

  it('two weeks of summaries; the check-in only when something is open; ids within range', () => {
    const all = plan([t('a', '2026-12-10')]);
    const mornings = all.filter((r) => r.kind === 'morning');
    const evenings = all.filter((r) => r.kind === 'evening');
    expect(mornings).toHaveLength(14);
    // Nothing is due today; from tomorrow on, "a" is open (and overdue from the day after).
    expect(evenings.map((r) => r.day)).toEqual(mornings.slice(1).map((r) => r.day));
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (const r of all) {
      expect(r.id).toBeGreaterThanOrEqual(MIN_REMINDER_ID);
      expect(r.id).toBeLessThanOrEqual(MAX_REMINDER_ID);
    }
  });

  it('skips what is already past today and the vacation days', () => {
    const settings = { ...enabled, vacation: { from: '2026-12-10', to: '2026-12-21' } };
    expect(plan([t('a', TODAY)], { settings, now: '07:00' }).map((r) => `${r.day} ${r.kind}`)).toEqual([
      '2026-12-09 evening',
      '2026-12-22 morning',
      '2026-12-22 evening',
    ]);
  });

  it('respects a reminder that is turned off', () => {
    expect(plan([t('a', TODAY)], { settings: { ...enabled, morning: null }, days: 2 }).map((r) => r.kind)).toEqual(['evening', 'evening']);
  });

  it('morning summary: count, overdue first, and the undated ones', () => {
    const tasks = [t('b', TODAY, 'Estudar'), t('a', '2026-12-07', 'Pagar luz'), t('c', null, 'Ler'), t('d', '2026-12-12', 'Dentista')];
    expect(plan(tasks, { days: 1 })[0]).toMatchObject({
      kind: 'morning',
      time: '07:00',
      title: '☀️ Bom dia · qua 09/12',
      body: '2 tarefas para hoje, 1 atrasada: Pagar luz, Estudar',
      lines: ['2 tarefas para hoje, 1 atrasada:', '• Pagar luz (atrasada)', '• Estudar', 'Sem data: 1'],
    });
  });

  it('only mentions what is turned on', () => {
    // Tasks only: nothing about the calendar.
    expect(plan([], { days: 1 })[0]?.body).toBe('Nenhuma tarefa vence hoje.');
    // Calendar only: nothing about tasks, and no evening check-in.
    const calendarOnly = plan(null, { events: [], days: 1 });
    expect(calendarOnly.map((r) => [r.kind, r.body])).toEqual([['morning', '📅 Nenhum compromisso.']]);
  });

  it('evening check-in: what is still open', () => {
    expect(plan([t('x', TODAY, 'A'), t('y', TODAY, 'B')], { days: 1 })[1]).toMatchObject({ kind: 'evening', body: '2 em aberto: A, B' });
  });

  it('long list: cuts it and shows how many are missing', () => {
    const [morning] = plan(
      Array.from({ length: 9 }, (_, i) => t(`t${i}`, TODAY, `T${i}`)),
      { days: 1 },
    );
    expect(morning?.lines.at(-1)).toBe('+3 no app');
    expect(morning?.lines).toHaveLength(8);
  });
});
