import { Capacitor } from '@capacitor/core';
import { LocalNotifications, ScheduleOptions } from '@capacitor/local-notifications';
import { NotificationSettings, Quote } from '../types';
import { buildNonRepeatingQuoteQueue } from './quotes';

/**
 * Exact notification hours (local phone time; NO midnight notification!):
 * - Study reminders: every 2 hours from 6 AM to 10 PM (9 slots)
 * - Quote reminders: every hour from 6 AM to 11 PM (18 slots)
 */
export const STUDY_REMINDER_HOURS = [6, 8, 10, 12, 14, 16, 18, 20, 22] as const;
export const QUOTE_REMINDER_HOURS = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
] as const;

const STUDY_ID_BASE = 1000;
const QUOTE_ID_BASE = 2000;
const TEST_ID = 9001;

const STUDY_MESSAGES = [
  'Time for a focused study block.',
  'Open StudyTrack and protect your streak today.',
  'A focused 50-minute block moves the needle.',
  'Check your Planner and tackle your next target.',
];

export function isHourInQuietWindow(
  hour: number,
  enabled: boolean,
  startHour: number,
  endHour: number
): boolean {
  if (!enabled) return false;
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  // Wraps across midnight (e.g., 23 -> 6)
  return hour >= startHour || hour < endHour;
}

export function getActiveStudyHours(config: NotificationSettings): number[] {
  if (!config.studyRemindersEnabled) return [];
  return STUDY_REMINDER_HOURS.filter(
    (h) => !isHourInQuietWindow(h, config.quietHoursEnabled, config.quietStartHour, config.quietEndHour)
  );
}

export function getActiveQuoteHours(config: NotificationSettings): number[] {
  if (!config.quoteRemindersEnabled) return [];
  return QUOTE_REMINDER_HOURS.filter(
    (h) => !isHourInQuietWindow(h, config.quietHoursEnabled, config.quietStartHour, config.quietEndHour)
  );
}

export function getAllManagedNotificationIds(): number[] {
  return [
    ...STUDY_REMINDER_HOURS.map((_, i) => STUDY_ID_BASE + i + 1),
    ...QUOTE_REMINDER_HOURS.map((_, i) => QUOTE_ID_BASE + i + 1),
    TEST_ID,
  ];
}

export type NotificationPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export async function checkNotificationPermission(): Promise<NotificationPermissionState> {
  if (!Capacitor.isNativePlatform()) {
    return typeof Notification !== 'undefined' ? (Notification.permission === 'default' ? 'prompt' : Notification.permission) : 'unsupported';
  }
  try {
    const res = await LocalNotifications.checkPermissions();
    if (res.display === 'granted') return 'granted';
    if (res.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!Capacitor.isNativePlatform()) {
    if (typeof Notification === 'undefined') return 'unsupported';
    const res = await Notification.requestPermission();
    return res === 'default' ? 'prompt' : res;
  }
  try {
    const res = await LocalNotifications.requestPermissions();
    if (res.display === 'granted') return 'granted';
    if (res.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

/**
 * Duplicate-safe scheduler:
 * Cancels all managed StudyTrack notification IDs first, then schedules only enabled
 * non-quiet local daily notifications. Never schedules at midnight (hour 0).
 * Note: Android battery optimizations may slightly delay repeating background deliveries.
 */
export async function syncNotificationSchedules(
  config: NotificationSettings,
  quotes: Quote[]
): Promise<{ ok: boolean; scheduledCount: number; message: string }> {
  const studyHours = getActiveStudyHours(config);
  const quoteHours = getActiveQuoteHours(config);

  if (!Capacitor.isNativePlatform()) {
    return {
      ok: true,
      scheduledCount: studyHours.length + quoteHours.length,
      message: 'Preview mode: schedules saved. Actual delivery runs on Android APK.',
    };
  }

  try {
    // Always clear previous managed IDs to prevent duplicates
    await LocalNotifications.cancel({
      notifications: getAllManagedNotificationIds().map((id) => ({ id })),
    });

    const toSchedule: ScheduleOptions['notifications'] = [];

    studyHours.forEach((hour, idx) => {
      toSchedule.push({
        id: STUDY_ID_BASE + idx + 1,
        title: 'StudyTrack Reminder',
        body: STUDY_MESSAGES[idx % STUDY_MESSAGES.length],
        schedule: {
          on: { hour, minute: 0 },
          repeats: true,
          allowWhileIdle: false,
        },
      });
    });

    if (quoteHours.length > 0 && quotes.length > 0) {
      const queue = buildNonRepeatingQuoteQueue(quotes, quoteHours.length);
      quoteHours.forEach((hour, idx) => {
        const q = queue[idx];
        toSchedule.push({
          id: QUOTE_ID_BASE + idx + 1,
          title: q.author ? q.author : 'StudyTrack Quote',
          body: q.text,
          schedule: {
            on: { hour, minute: 0 },
            repeats: true,
            allowWhileIdle: false,
          },
        });
      });
    }

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }

    return {
      ok: true,
      scheduledCount: toSchedule.length,
      message:
        toSchedule.length > 0
          ? `Scheduled ${toSchedule.length} daily reminders.`
          : 'All notification schedules cleared.',
    };
  } catch (err) {
    console.error('[StudyTrack] Notification schedule failed:', err);
    return {
      ok: false,
      scheduledCount: 0,
      message: 'Failed to update Android notification schedule.',
    };
  }
}

export async function sendTestNotification(sampleQuote?: Quote): Promise<{ ok: boolean; message: string }> {
  if (!Capacitor.isNativePlatform()) {
    return {
      ok: true,
      message: 'Test notification ready (native delivery triggers on Android APK).',
    };
  }
  try {
    const perm = await checkNotificationPermission();
    if (perm !== 'granted') {
      const asked = await requestNotificationPermission();
      if (asked !== 'granted') {
        return { ok: false, message: 'Notification permission denied.' };
      }
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_ID,
          title: 'StudyTrack · Test Reminder',
          body: sampleQuote
            ? sampleQuote.text
            : 'Notifications are working. Your CAT 2027 study reminders are active.',
          schedule: { at: new Date(Date.now() + 2000) },
        },
      ],
    });
    return { ok: true, message: 'Test notification scheduled for 2 seconds from now.' };
  } catch {
    return { ok: false, message: 'Could not send test notification.' };
  }
}
