import { ActiveSession, PauseInterval, SessionType, StudyMode, StudySession } from '../types';
import { generateId } from './dateUtils';

export interface StartSessionParams {
  subjectId: string;
  topicId: string;
  subjectName: string;
  topicName: string;
  sessionType: Exclude<SessionType, 'manual'>;
  studyMode?: StudyMode;
  nowMs?: number;
  monotonicMs?: number | null;
  targetDurationMs?: number | null;
  breakDurationMs?: number | null;
  linkedTaskId?: string | null;
  notes?: string;
}

export function createActiveSession(params: StartSessionParams): ActiveSession {
  const now = params.nowMs ?? Date.now();
  return {
    id: generateId('ses'),
    subjectId: params.subjectId,
    topicId: params.topicId,
    subjectName: params.subjectName,
    topicName: params.topicName,
    sessionType: params.sessionType,
    studyMode: params.studyMode ?? 'active',
    startedAt: now,
    startedMonotonicMs: params.monotonicMs ?? null,
    isPaused: false,
    pauses: [],
    targetDurationMs: params.targetDurationMs ?? null,
    breakDurationMs: params.breakDurationMs ?? null,
    pomodoroPhase: 'focus',
    pomodoroCycle: 1,
    phaseStartedAt: now,
    phasePausedMs: 0,
    completedFocusMs: 0,
    linkedTaskId: params.linkedTaskId ?? null,
    notes: params.notes ?? '',
    alertFired: false,
  };
}

/**
 * Calculate total paused duration from PauseInterval list using wall-clock timestamps.
 * When monotonic timestamps exist for both start/end AND are consistent (no reboot), prefer monotonic delta
 * because it resists wall-clock jumps during device sleep.
 */
export function calculatePausedDurationMs(
  pauses: PauseInterval[],
  nowMs: number,
  nowMonotonicMs?: number | null
): number {
  let total = 0;
  for (const p of pauses) {
    const wallEnd = p.resumedAt ?? nowMs;
    const wallDelta = Math.max(0, wallEnd - p.pausedAt);

    if (
      typeof p.pausedMonotonicMs === 'number' &&
      p.pausedMonotonicMs >= 0
    ) {
      const monoEnd =
        p.resumedAt !== null
          ? p.resumedMonotonicMs
          : nowMonotonicMs;
      if (typeof monoEnd === 'number' && monoEnd >= p.pausedMonotonicMs) {
        const monoDelta = monoEnd - p.pausedMonotonicMs;
        // Sanity check: only use monotonic if device hasn't rebooted (wall & mono are positive and plausible)
        if (monoDelta >= 0 && Math.abs(monoDelta - wallDelta) < 60 * 60 * 1000) {
          total += monoDelta;
          continue;
        }
      }
    }
    total += wallDelta;
  }
  return total;
}

/**
 * Total elapsed wall/monotonic time since session started.
 */
export function calculateTotalElapsedMs(
  session: ActiveSession,
  nowMs: number,
  nowMonotonicMs?: number | null
): number {
  const wallDelta = Math.max(0, nowMs - session.startedAt);
  if (
    typeof session.startedMonotonicMs === 'number' &&
    typeof nowMonotonicMs === 'number' &&
    nowMonotonicMs >= session.startedMonotonicMs
  ) {
    const monoDelta = nowMonotonicMs - session.startedMonotonicMs;
    // Guard against stale monotonic readings if device rebooted or sleep discrepancy > 24h
    if (monoDelta >= 0 && Math.abs(monoDelta - wallDelta) < 60 * 60 * 1000) {
      return monoDelta;
    }
  }
  return wallDelta;
}

/**
 * Calculate net focused duration for an active session.
 * - For Stopwatch & Countdown: elapsed - paused.
 * - For Pomodoro: excludes break time AND pause time!
 */
export function calculateFocusedMs(
  session: ActiveSession,
  nowMs: number = Date.now(),
  nowMonotonicMs?: number | null
): number {
  if (session.sessionType === 'pomodoro') {
    if (session.pomodoroPhase === 'break') {
      // Break time does NOT count as focused study time
      return Math.max(0, session.completedFocusMs);
    }
    const phaseElapsed = calculatePhaseElapsedMs(session, nowMs);
    const cappedPhase =
      session.targetDurationMs && session.targetDurationMs > 0
        ? Math.min(phaseElapsed, session.targetDurationMs)
        : phaseElapsed;
    return Math.max(0, session.completedFocusMs + cappedPhase);
  }

  const totalElapsed = calculateTotalElapsedMs(session, nowMs, nowMonotonicMs);
  const paused = calculatePausedDurationMs(session.pauses, nowMs, nowMonotonicMs);
  const focused = Math.max(0, totalElapsed - paused);

  if (session.sessionType === 'countdown' && session.targetDurationMs && session.targetDurationMs > 0) {
    return Math.min(focused, session.targetDurationMs);
  }
  return focused;
}

/** Elapsed active time inside the current phase (focus or break) */
export function calculatePhaseElapsedMs(session: ActiveSession, nowMs: number = Date.now()): number {
  if (session.isPaused && typeof session.phaseElapsedAtPause === 'number') {
    return Math.max(0, session.phaseElapsedAtPause);
  }
  const openPause = session.pauses.find((p) => p.resumedAt === null);
  const effectiveNow = openPause ? openPause.pausedAt : nowMs;
  const elapsed = effectiveNow - session.phaseStartedAt - session.phasePausedMs;
  return Math.max(0, elapsed);
}

/** Remaining time for Pomodoro phase or Countdown */
export function calculateRemainingMs(session: ActiveSession, nowMs: number = Date.now()): number | null {
  if (session.sessionType === 'stopwatch') return null;

  if (session.sessionType === 'countdown') {
    if (!session.targetDurationMs) return null;
    const totalElapsed = calculateTotalElapsedMs(session, nowMs);
    const paused = calculatePausedDurationMs(session.pauses, nowMs);
    return Math.max(0, session.targetDurationMs - Math.max(0, totalElapsed - paused));
  }

  // Pomodoro
  const target =
    session.pomodoroPhase === 'break'
      ? session.breakDurationMs ?? 5 * 60 * 1000
      : session.targetDurationMs ?? 25 * 60 * 1000;
  const phaseElapsed = calculatePhaseElapsedMs(session, nowMs);
  return Math.max(0, target - phaseElapsed);
}

export function pauseActiveSession(
  session: ActiveSession,
  nowMs: number = Date.now(),
  monotonicMs: number | null = null
): ActiveSession {
  if (session.isPaused) return session;
  const phaseElapsed = calculatePhaseElapsedMs(session, nowMs);
  return {
    ...session,
    isPaused: true,
    phaseElapsedAtPause: phaseElapsed,
    pauses: [
      ...session.pauses,
      {
        pausedAt: nowMs,
        resumedAt: null,
        pausedMonotonicMs: monotonicMs,
        resumedMonotonicMs: null,
      },
    ],
  };
}

export function resumeActiveSession(
  session: ActiveSession,
  nowMs: number = Date.now(),
  monotonicMs: number | null = null
): ActiveSession {
  if (!session.isPaused) return session;
  let addedPhasePause = 0;
  const updatedPauses = session.pauses.map((p, idx) => {
    if (idx === session.pauses.length - 1 && p.resumedAt === null) {
      addedPhasePause = Math.max(0, nowMs - Math.max(p.pausedAt, session.phaseStartedAt));
      return {
        ...p,
        resumedAt: nowMs,
        resumedMonotonicMs: monotonicMs,
      };
    }
    return p;
  });

  return {
    ...session,
    isPaused: false,
    phasePausedMs: session.phasePausedMs + addedPhasePause,
    phaseElapsedAtPause: undefined,
    pauses: updatedPauses,
  };
}

export function transitionPomodoroPhase(
  session: ActiveSession,
  nowMs: number = Date.now()
): ActiveSession {
  if (session.sessionType !== 'pomodoro') return session;

  // Close any active pause cleanly first
  const cleanPauses = session.pauses.map((p) =>
    p.resumedAt === null ? { ...p, resumedAt: nowMs } : p
  );

  if (session.pomodoroPhase === 'focus') {
    const phaseFocused = Math.min(
      calculatePhaseElapsedMs({ ...session, isPaused: false, pauses: cleanPauses }, nowMs),
      session.targetDurationMs ?? Number.MAX_SAFE_INTEGER
    );
    return {
      ...session,
      isPaused: false,
      pauses: cleanPauses,
      pomodoroPhase: 'break',
      phaseStartedAt: nowMs,
      phasePausedMs: 0,
      phaseElapsedAtPause: undefined,
      completedFocusMs: session.completedFocusMs + phaseFocused,
      alertFired: false,
    };
  }

  // Transition break -> next focus cycle
  return {
    ...session,
    isPaused: false,
    pauses: cleanPauses,
    pomodoroPhase: 'focus',
    pomodoroCycle: session.pomodoroCycle + 1,
    phaseStartedAt: nowMs,
    phasePausedMs: 0,
    phaseElapsedAtPause: undefined,
    alertFired: false,
  };
}

/**
 * Convert an ActiveSession into a finalized StudySession record.
 * Uses the active session's stable ID so duplicate saves are impossible.
 */
export function finalizeActiveSession(
  active: ActiveSession,
  nowMs: number = Date.now(),
  nowMonotonicMs: number | null = null,
  notesOverride?: string
): StudySession {
  const closedPauses: PauseInterval[] = active.pauses.map((p) =>
    p.resumedAt === null
      ? { ...p, resumedAt: nowMs, resumedMonotonicMs: nowMonotonicMs }
      : p
  );
  const pausedDurationMs = calculatePausedDurationMs(closedPauses, nowMs, nowMonotonicMs);
  const focusedDurationMs = calculateFocusedMs(
    { ...active, pauses: closedPauses, isPaused: false },
    nowMs,
    nowMonotonicMs
  );
  const iso = new Date(nowMs).toISOString();

  return {
    id: active.id,
    subjectId: active.subjectId,
    topicId: active.topicId,
    subjectName: active.subjectName,
    topicName: active.topicName,
    startTime: active.startedAt,
    endTime: Math.max(nowMs, active.startedAt),
    focusedDurationMs: Math.round(focusedDurationMs),
    pausedDurationMs: Math.round(pausedDurationMs),
    pauses: closedPauses,
    sessionType: active.sessionType,
    studyMode: active.studyMode ?? 'active',
    questionsSolved: null, // Explicitly N/A until entered; never silently coerced to 0
    focusQuality: null,
    notes: (notesOverride ?? active.notes ?? '').trim(),
    linkedTaskId: active.linkedTaskId ?? null,
    createdAt: new Date(active.startedAt).toISOString(),
    updatedAt: iso,
    isManual: false,
  };
}

/**
 * Duplicate check for manual session entries (exact same start/end/subject/topic or exact ID).
 */
export function isDuplicateSession(candidate: StudySession, existing: StudySession[]): boolean {
  return existing.some(
    (s) =>
      s.id === candidate.id ||
      (s.subjectId === candidate.subjectId &&
        s.topicId === candidate.topicId &&
        Math.abs(s.startTime - candidate.startTime) < 60_000 &&
        Math.abs(s.endTime - candidate.endTime) < 60_000)
  );
}
