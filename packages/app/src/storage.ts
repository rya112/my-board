/**
 * What the app stores on the device: the settings and the last read of the Google tasks, in
 * the WebView's local storage (the app's private area). Calendar events are not stored.
 * Everything here can be rebuilt: the real data lives in Google.
 */
import {
  type CalendarSettings,
  parseCalendarSettings,
  parseReminderSettings,
  parseStoredTasks,
  type ReminderSettings,
  type Task,
  validateReminderSettings,
} from '@my-board/core';

/** The last read of the tasks; its existence means Google is linked. */
export interface StoredTasks {
  /** When a read last succeeded (ISO 8601), or `null` if there was none yet. */
  readonly readAt: string | null;
  readonly tasks: readonly Task[];
  /** Google asked for the account to be linked again. */
  readonly needsReconnect: boolean;
}

export interface AppStorage {
  calendarSettings(): CalendarSettings;
  saveCalendarSettings(s: CalendarSettings): void;
  reminderSettings(): ReminderSettings;
  saveReminderSettings(s: ReminderSettings): void;
  /** `null` if Google is not linked. */
  tasks(): StoredTasks | null;
  saveTasks(t: StoredTasks): void;
  /** Unlinking: deletes the copy of the tasks. */
  clearTasks(): void;
}

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = { calendar: 'myboard.calendar', reminders: 'myboard.reminders', tasks: 'myboard.tasks' } as const;

export function createStorage(local: KeyValueStore): AppStorage {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(local.getItem(key) ?? 'null');
    } catch {
      return null; // A corrupted entry does not keep the app from opening: back to the defaults.
    }
  };
  const write = (key: string, value: unknown) => local.setItem(key, JSON.stringify(value));
  return {
    calendarSettings: () => parseCalendarSettings(read(KEY.calendar)),
    saveCalendarSettings: (s) => write(KEY.calendar, s),
    reminderSettings: () => parseReminderSettings(read(KEY.reminders)),
    saveReminderSettings(s) {
      const error = validateReminderSettings(s);
      if (error) throw new Error(error);
      write(KEY.reminders, s);
    },
    tasks() {
      const v = read(KEY.tasks);
      if (typeof v !== 'object' || v === null) return null;
      const { readAt, tasks, needsReconnect } = v as Record<string, unknown>;
      return {
        readAt: typeof readAt === 'string' && !Number.isNaN(Date.parse(readAt)) ? readAt : null,
        tasks: parseStoredTasks(tasks),
        needsReconnect: needsReconnect === true,
      };
    },
    saveTasks: (t) => write(KEY.tasks, t),
    clearTasks: () => local.removeItem(KEY.tasks),
  };
}
