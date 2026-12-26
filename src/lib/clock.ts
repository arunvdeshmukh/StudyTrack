import { Capacitor, registerPlugin } from '@capacitor/core';

interface StudyClockPluginInterface {
  getElapsedRealtime(): Promise<{ elapsedMs: number }>;
}

const StudyClockNative = registerPlugin<StudyClockPluginInterface>('StudyClock');

let cachedOffsetMs: number | null = null;
let lastSyncAt = 0;

/**
 * Returns Android's monotonic SystemClock.elapsedRealtime() when running natively
 * and our Kotlin StudyClockPlugin is registered.
 * Falls back gracefully to null on web/browser preview.
 */
export async function getMonotonicMs(): Promise<number | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }
  try {
    const res = await StudyClockNative.getElapsedRealtime();
    if (typeof res?.elapsedMs === 'number' && Number.isFinite(res.elapsedMs) && res.elapsedMs >= 0) {
      cachedOffsetMs = res.elapsedMs - Date.now();
      lastSyncAt = Date.now();
      return res.elapsedMs;
    }
  } catch {
    // Plugin unavailable, fallback to wall clock
  }
  return null;
}

/**
 * Synchronous best-effort monotonic reading for fast UI ticker frames.
 * Refreshes offset periodically via getMonotonicMs() on app resume/start.
 */
export function getEstimatedMonotonicMs(): number | null {
  if (cachedOffsetMs === null) return null;
  // Re-sync is recommended if older than 5 minutes
  if (Date.now() - lastSyncAt > 5 * 60 * 1000) return null;
  return Date.now() + cachedOffsetMs;
}

export function clearClockCache(): void {
  cachedOffsetMs = null;
  lastSyncAt = 0;
}
