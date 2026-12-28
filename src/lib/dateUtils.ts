import { DateRangePreset, PauseInterval, SplitSegment, StudySession } from '../types';

export const MS_PER_SECOND = 1000;
export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_HOUR = 60 * 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Local calendar date key YYYY-MM-DD */
export function toDateKey(date: Date | number): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parse YYYY-MM-DD as local midnight Date */
export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/** Add days to a YYYY-MM-DD date key using local calendar math (DST safe) */
export function addDays(dateKey: string, days: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

/** Difference in local calendar days (b - a) */
export function diffDays(aKey: string, bKey: string): number {
  const a = parseDateKey(aKey);
  const b = parseDateKey(bKey);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

/** Local Monday start of week for a given date key */
export function getWeekStart(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const day = d.getDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toDateKey(d);
}

/** Local Sunday end of week for a given date key */
export function getWeekEnd(dateKey: string): string {
  return addDays(getWeekStart(dateKey), 6);
}

export function getMonthStart(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return toDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function getMonthEnd(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function getYearStart(year: number): string {
  return `${year}-01-01`;
}

export function getYearEnd(year: number): string {
  return `${year}-12-31`;
}

export function getDateRangeForPreset(
  preset: DateRangePreset,
  todayKey: string,
  customStart?: string,
  customEnd?: string
): { start: string; end: string; label: string } {
  const today = parseDateKey(todayKey);
  switch (preset) {
    case 'today':
      return { start: todayKey, end: todayKey, label: 'Today' };
    case 'this_week': {
      const start = getWeekStart(todayKey);
      return { start, end: todayKey, label: 'This Week' };
    }
    case 'last_week': {
      const thisMon = getWeekStart(todayKey);
      const start = addDays(thisMon, -7);
      const end = addDays(thisMon, -1);
      return { start, end, label: 'Last Week' };
    }
    case 'this_month': {
      const start = getMonthStart(todayKey);
      return { start, end: todayKey, label: 'This Month' };
    }
    case 'last_month': {
      const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const start = toDateKey(prev);
      const end = getMonthEnd(start);
      return { start, end, label: 'Last Month' };
    }
    case 'last_3_months': {
      const start = toDateKey(new Date(today.getFullYear(), today.getMonth() - 2, 1));
      return { start, end: todayKey, label: 'Last 3 Months' };
    }
    case 'last_6_months': {
      const start = toDateKey(new Date(today.getFullYear(), today.getMonth() - 5, 1));
      return { start, end: todayKey, label: 'Last 6 Months' };
    }
    case 'this_year': {
      return { start: getYearStart(today.getFullYear()), end: todayKey, label: String(today.getFullYear()) };
    }
    case 'custom': {
      const start = customStart && customStart <= (customEnd || todayKey) ? customStart : todayKey;
      const end = customEnd && customEnd >= start ? customEnd : start;
      return { start, end, label: `${formatShortDate(start)} – ${formatShortDate(end)}` };
    }
  }
}

export function listDateKeys(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  if (startKey > endKey) return result;
  let cur = startKey;
  while (cur <= endKey) {
    result.push(cur);
    cur = addDays(cur, 1);
  }
  return result;
}

/** Format duration cleanly: e.g. "2h 15m", "45m", "0m", or "12s" */
export function formatDuration(ms: number, showSecondsIfSmall = false): string {
  const safeMs = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  if (showSecondsIfSmall && seconds > 0) {
    return `${seconds}s`;
  }
  return '0m';
}

export function formatHoursDecimal(ms: number, decimals = 1): string {
  const hrs = Math.max(0, ms) / MS_PER_HOUR;
  return `${hrs.toFixed(decimals)}h`;
}

/**
 * Centralized exact millisecond reconciliation helper.
 * Always sums exact stored ms first, rounding strictly at display time.
 */
export function sumExactDurationMs(sessions: StudySession[]): number {
  let total = 0;
  for (const s of sessions) {
    if (typeof s.focusedDurationMs === 'number' && Number.isFinite(s.focusedDurationMs) && s.focusedDurationMs > 0) {
      total += s.focusedDurationMs;
    }
  }
  return Math.round(total);
}

/**
 * Reconciles a single local calendar day's total from split session segments.
 * Excludes paused time and prevents double-counting sessions.
 */
export function reconcileDaySessions(
  sessions: StudySession[],
  dateKey: string
): { exactTotalMs: number; sessionCount: number; segments: SplitSegment[] } {
  const segments = splitAllSessionsByDay(sessions).filter((seg) => seg.dateKey === dateKey);
  const seen = new Set<string>();
  let exactTotalMs = 0;
  for (const seg of segments) {
    exactTotalMs += seg.durationMs;
    seen.add(seg.sessionId);
  }
  return {
    exactTotalMs: Math.round(exactTotalMs),
    sessionCount: seen.size,
    segments,
  };
}

/** Format HH:MM:SS for active timer display */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ].join(':');
}

export function formatTimeOfDay(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatFullDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDayName(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString([], { weekday: 'long' });
}

export function formatMonthShort(monthIndex: number): string {
  return new Date(2026, monthIndex, 1).toLocaleDateString([], { month: 'short' });
}

export function formatMonthYear(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString([], { month: 'long', year: 'numeric' });
}

/**
 * Compute overlap in ms between [aStart, aEnd] and [bStart, bEnd]
 */
function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return Math.max(0, end - start);
}

/**
 * Compute focused duration within a specific time window [winStart, winEnd]
 * given a session's start/end and pause intervals.
 * If the session has no pauses or total focusedDurationMs differs slightly (e.g. Pomodoro break subtraction),
 * we allocate proportionally to active windows so segment sums ALWAYS equal session.focusedDurationMs.
 */
function focusedMsInWindow(
  session: StudySession,
  winStart: number,
  winEnd: number,
  pauses: PauseInterval[]
): number {
  const segOverlap = overlapMs(session.startTime, session.endTime, winStart, winEnd);
  if (segOverlap <= 0) return 0;

  let pauseOverlap = 0;
  for (const p of pauses) {
    if (p.pausedAt != null && p.resumedAt != null && p.resumedAt > p.pausedAt) {
      pauseOverlap += overlapMs(p.pausedAt, p.resumedAt, winStart, winEnd);
    }
  }
  return Math.max(0, segOverlap - pauseOverlap);
}

/**
 * MIDNIGHT SESSION SPLITTING
 * Splits a StudySession across local calendar days while keeping the original record intact.
 * Ensures the sum of segment durations ALWAYS matches session.focusedDurationMs exactly.
 *
 * Example: 11:30 PM – 12:30 AM (60m focused) -> Day 1: 30m, Day 2: 30m.
 */
export function splitSessionByDay(session: StudySession): SplitSegment[] {
  if (session.focusedDurationMs <= 0) return [];
  if (session.endTime <= session.startTime) {
    return [
      {
        sessionId: session.id,
        dateKey: toDateKey(session.startTime),
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        topicId: session.topicId,
        topicName: session.topicName,
        durationMs: session.focusedDurationMs,
        startTime: session.startTime,
        endTime: session.endTime,
      },
    ];
  }

  const startKey = toDateKey(session.startTime);
  const endKey = toDateKey(session.endTime);

  // Fast path: single calendar day
  if (startKey === endKey) {
    return [
      {
        sessionId: session.id,
        dateKey: startKey,
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        topicId: session.topicId,
        topicName: session.topicName,
        durationMs: session.focusedDurationMs,
        startTime: session.startTime,
        endTime: session.endTime,
      },
    ];
  }

  // Multi-day session (crosses midnight)
  const rawSegments: {
    dateKey: string;
    rawMs: number;
    segStart: number;
    segEnd: number;
  }[] = [];

  let cursorKey = startKey;
  let guard = 0;
  while (cursorKey <= endKey && guard < 366) {
    guard++;
    const dayStart = parseDateKey(cursorKey).getTime();
    const nextDayStart = parseDateKey(addDays(cursorKey, 1)).getTime();
    const segStart = Math.max(session.startTime, dayStart);
    const segEnd = Math.min(session.endTime, nextDayStart);

    if (segEnd > segStart) {
      const rawMs = focusedMsInWindow(session, segStart, segEnd, session.pauses || []);
      rawSegments.push({ dateKey: cursorKey, rawMs, segStart, segEnd });
    }
    cursorKey = addDays(cursorKey, 1);
  }

  const totalRaw = rawSegments.reduce((acc, s) => acc + s.rawMs, 0);
  if (totalRaw <= 0) {
    return [
      {
        sessionId: session.id,
        dateKey: startKey,
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        topicId: session.topicId,
        topicName: session.topicName,
        durationMs: session.focusedDurationMs,
        startTime: session.startTime,
        endTime: session.endTime,
      },
    ];
  }

  // Normalize so sum of segments equals focusedDurationMs exactly (handles Pomodoro breaks & rounding)
  let remaining = session.focusedDurationMs;
  const result: SplitSegment[] = [];
  rawSegments.forEach((seg, idx) => {
    const isLast = idx === rawSegments.length - 1;
    const durationMs = isLast
      ? Math.max(0, remaining)
      : Math.round((seg.rawMs / totalRaw) * session.focusedDurationMs);
    remaining -= durationMs;
    if (durationMs > 0) {
      result.push({
        sessionId: session.id,
        dateKey: seg.dateKey,
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        topicId: session.topicId,
        topicName: session.topicName,
        durationMs,
        startTime: seg.segStart,
        endTime: seg.segEnd,
      });
    }
  });

  return result;
}

export function splitAllSessionsByDay(sessions: StudySession[]): SplitSegment[] {
  const all: SplitSegment[] = [];
  for (const s of sessions) {
    all.push(...splitSessionByDay(s));
  }
  return all;
}
