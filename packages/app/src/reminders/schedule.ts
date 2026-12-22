import { type CalendarEvent, type PlannedReminder, planReminders, timeInTimeZone } from '@my-board/core';
import type { PermissionStatus } from '../permission.ts';
import type { AppStorage } from '../storage.ts';

/** What rescheduling uses from the device (a fake in tests). */
export interface Notifications {
  permission(): Promise<PermissionStatus>;
  schedule(plan: readonly PlannedReminder[]): Promise<void>;
}

/** The events from a given day on; `null` if the calendar is off or could not be read. */
export type EventsFrom = (day: string) => Promise<readonly CalendarEvent[] | null>;

/** The plan built from what is stored and from the device's calendar. */
export async function buildPlan(
  storage: AppStorage,
  events: EventsFrom,
  today: string,
  now: Date,
  timeZone: string,
): Promise<PlannedReminder[]> {
  return planReminders({
    settings: storage.reminderSettings(),
    today,
    now: timeInTimeZone(now, timeZone),
    tasks: storage.tasks()?.tasks ?? null,
    events: await events(today),
    timeZone,
  });
}

/**
 * Replaces what is scheduled with the new plan. If reminders are off or there is no
 * permission, disarms everything. Returns how many reminders were scheduled.
 */
export async function reschedule(
  storage: AppStorage,
  notifications: Notifications,
  events: EventsFrom,
  today: string,
  now: Date,
  timeZone: string,
): Promise<number> {
  const allowed = storage.reminderSettings().enabled && (await notifications.permission()) === 'granted';
  const plan = allowed ? await buildPlan(storage, events, today, now, timeZone) : [];
  await notifications.schedule(plan);
  return plan.length;
}

/**
 * Merges back-to-back calls: requests that arrive during a run become a single run afterwards.
 * Errors go to `onError`, without affecting the caller.
 */
export function coalesce(task: () => Promise<unknown>, onError: (e: unknown) => void = () => {}): () => Promise<void> {
  let running: Promise<void> | null = null;
  let again = false;
  return () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          try {
            await task();
          } catch (e) {
            onError(e);
          }
        } while (again);
      } finally {
        running = null;
      }
    })();
    return running;
  };
}
