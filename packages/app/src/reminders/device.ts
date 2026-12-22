/**
 * Reminders on the device, through the local notifications plugin. Only runs in the Android
 * app; callers check `Capacitor.isNativePlatform()`.
 */

import { LocalNotifications } from '@capacitor/local-notifications';
import { MAX_REMINDER_ID, MIN_REMINDER_ID, type PlannedReminder } from '@my-board/core';
import { type PermissionStatus, toPermissionStatus } from '../permission.ts';
import { REMINDERS_CHANNEL, toNotification } from './notifications.ts';

export async function notificationPermission(): Promise<PermissionStatus> {
  return toPermissionStatus((await LocalNotifications.checkPermissions()).display);
}

/** Opens Android's prompt. Only call it after the person turns the reminders on. */
export async function requestNotificationPermission(): Promise<PermissionStatus> {
  return toPermissionStatus((await LocalNotifications.requestPermissions()).display);
}

let channel: Promise<void> | null = null;

/** The channel lets the person silence only the reminders; created once per app launch. */
function ensureChannel(): Promise<void> {
  channel ??= LocalNotifications.createChannel({
    id: REMINDERS_CHANNEL,
    name: 'Resumo e check-in',
    description: 'Resumo da manhã e check-in da noite',
    importance: 3,
  }).catch((e: unknown) => {
    channel = null;
    throw e;
  });
  return channel;
}

/**
 * Replaces every scheduled reminder with the new plan. Cancelling does not clear the ones
 * already delivered from the tray: it only disarms those not yet sent.
 */
export async function scheduleOnDevice(plan: readonly PlannedReminder[]): Promise<void> {
  await ensureChannel();
  const ids = Array.from({ length: MAX_REMINDER_ID - MIN_REMINDER_ID + 1 }, (_, i) => ({ id: MIN_REMINDER_ID + i }));
  await LocalNotifications.cancel({ notifications: ids });
  if (plan.length > 0) await LocalNotifications.schedule({ notifications: plan.map(toNotification) });
}
