/**
 * Translates the reminder plan (core) for the local notifications plugin. Does not call the
 * plugin: types only, so it can be tested off the device.
 */

import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import type { PlannedReminder } from '@my-board/core';

export const REMINDERS_CHANNEL = 'reminders';

/** The instant of "YYYY-MM-DD" at "HH:MM" in the device's (WebView's) time zone. */
export function localInstant(day: string, time: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0, 0, 0);
}

export function toNotification(r: PlannedReminder): LocalNotificationSchema {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    largeBody: r.lines.join('\n'),
    channelId: REMINDERS_CHANNEL,
    schedule: { at: localInstant(r.day, r.time), allowWhileIdle: true },
  };
}
