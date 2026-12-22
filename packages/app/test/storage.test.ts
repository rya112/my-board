import { DEFAULT_CALENDAR_SETTINGS, DEFAULT_REMINDER_SETTINGS } from '@my-board/core';
import { describe, expect, it } from 'vitest';
import { createStorage } from '../src/storage.ts';
import { memoryStore } from './helpers.ts';

describe('device storage', () => {
  it('empty or corrupted: all defaults and Google not linked', () => {
    const corrupted = memoryStore({ 'myboard.calendar': '{', 'myboard.reminders': '7', 'myboard.tasks': '"x"' });
    for (const local of [memoryStore(), corrupted]) {
      const s = createStorage(local);
      expect(s.calendarSettings()).toEqual(DEFAULT_CALENDAR_SETTINGS);
      expect(s.reminderSettings()).toEqual(DEFAULT_REMINDER_SETTINGS);
      expect(s.tasks()).toBeNull();
    }
  });

  it('reads back what was stored on the next launch; unlinking deletes the copy', () => {
    const local = memoryStore();
    const stored = { readAt: '2026-12-22T10:00:00.000Z', tasks: [{ id: '1', title: 'A', due: null }], needsReconnect: false };
    createStorage(local).saveTasks(stored);
    createStorage(local).saveCalendarSettings({ enabled: true, hidden: ['3'] });
    const s = createStorage(local);
    expect(s.tasks()).toEqual(stored);
    expect(s.calendarSettings()).toEqual({ enabled: true, hidden: ['3'] });
    s.clearTasks();
    expect(s.tasks()).toBeNull();
    expect([...local.map.keys()]).toEqual(['myboard.calendar']);
  });

  it('rejects invalid reminder settings without storing them', () => {
    const s = createStorage(memoryStore());
    expect(() => s.saveReminderSettings({ ...DEFAULT_REMINDER_SETTINGS, morning: '25:00' })).toThrow(/manhã/);
    expect(s.reminderSettings()).toEqual(DEFAULT_REMINDER_SETTINGS);
  });
});
