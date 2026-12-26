import { StudySession, StudyTask } from '../types';
import { addDays, diffDays, getWeekEnd, getWeekStart, listDateKeys, toDateKey } from './dateUtils';

export interface TaskPerformanceSummary {
  totalCreated: number;
  totalDue: number; // excludes future tasks; includes completed, skipped, overdue & pending due
  completed: number;
  pending: number;
  skipped: number;
  overdue: number;
  completionRatePct: number | null; // null when totalDue === 0
  plannedMinutesDue: number;
  actualMinutesLinked: number;
}

/**
 * Exact specification:
 * Completion Rate = Completed Due Tasks / Total Due Tasks * 100
 * Denominator includes tasks due during [startKey, min(endKey, todayKey)], including skipped and overdue.
 * Excludes future tasks (> todayKey).
 */
export function calculateTaskPerformance(
  tasks: StudyTask[],
  sessions: StudySession[],
  startKey: string,
  endKey: string,
  todayKey: string = toDateKey(Date.now())
): TaskPerformanceSummary {
  const effectiveEnd = endKey > todayKey ? todayKey : endKey;
  const createdInRange = tasks.filter(
    (t) => t.scheduledDate >= startKey && t.scheduledDate <= endKey
  );
  const dueInRange = tasks.filter(
    (t) => t.scheduledDate >= startKey && t.scheduledDate <= effectiveEnd
  );

  const completed = dueInRange.filter((t) => t.status === 'completed').length;
  const skipped = dueInRange.filter((t) => t.status === 'skipped').length;
  const overdue = dueInRange.filter(
    (t) => t.scheduledDate < todayKey && t.status !== 'completed' && t.status !== 'skipped'
  ).length;
  const pending = dueInRange.filter(
    (t) => t.status !== 'completed' && t.status !== 'skipped'
  ).length;

  const dueIds = new Set(dueInRange.map((t) => t.id));
  const plannedMinutesDue = dueInRange.reduce((acc, t) => acc + t.plannedDurationMin, 0);
  let actualMs = 0;
  for (const s of sessions) {
    if (s.linkedTaskId && dueIds.has(s.linkedTaskId)) {
      actualMs += s.focusedDurationMs;
    }
  }

  return {
    totalCreated: createdInRange.length,
    totalDue: dueInRange.length,
    completed,
    pending,
    skipped,
    overdue,
    completionRatePct: dueInRange.length > 0 ? (completed / dueInRange.length) * 100 : null,
    plannedMinutesDue,
    actualMinutesLinked: Math.round(actualMs / 60_000),
  };
}

/**
 * Distinct Task-Completion Streak (NOT merged with study-day streak):
 * Consecutive calendar days ending today (or yesterday if today has no completed task yet)
 * on which the user completed at least one planned task due on that day.
 * Ignores future dates.
 */
export function calculateTaskCompletionStreak(
  tasks: StudyTask[],
  todayKey: string = toDateKey(Date.now())
): { current: number; longest: number } {
  const completedDays = new Set<string>();
  for (const t of tasks) {
    if (t.status === 'completed' && t.scheduledDate <= todayKey) {
      completedDays.add(t.scheduledDate);
    }
  }
  if (completedDays.size === 0) return { current: 0, longest: 0 };

  let current = 0;
  let cursor = completedDays.has(todayKey) ? todayKey : addDays(todayKey, -1);
  if (completedDays.has(cursor)) {
    while (completedDays.has(cursor)) {
      current++;
      cursor = addDays(cursor, -1);
    }
  }

  const sorted = Array.from(completedDays).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (diffDays(sorted[i - 1], sorted[i]) === 1) {
      run++;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return { current, longest };
}

/**
 * Distinct Session Streak:
 * Counts valid consecutive study sessions completed most recently (never merged with study-day streak).
 * Specifically, consecutive calendar-recent valid sessions >= 1 minute up to the latest session.
 */
export function calculateSessionStreak(sessions: StudySession[]): number {
  const valid = [...sessions]
    .filter((s) => s.focusedDurationMs >= 60_000)
    .sort((a, b) => b.endTime - a.endTime);
  if (valid.length === 0) return 0;

  let count = 1;
  for (let i = 1; i < valid.length; i++) {
    const gapHours = (valid[i - 1].startTime - valid[i].endTime) / 3_600_000;
    // Consecutive sessions within a 36h rolling rhythm
    if (gapHours <= 36) count++;
    else break;
  }
  return count;
}

export interface DailyTaskTrendPoint {
  dateKey: string;
  label: string;
  due: number;
  completed: number;
  ratePct: number;
}

export function buildDailyTaskTrend(
  tasks: StudyTask[],
  startKey: string,
  endKey: string,
  todayKey: string = toDateKey(Date.now())
): DailyTaskTrendPoint[] {
  const keys = listDateKeys(startKey, endKey);
  return keys.map((dateKey) => {
    const dayTasks = dateKey <= todayKey ? tasks.filter((t) => t.scheduledDate === dateKey) : [];
    const completed = dayTasks.filter((t) => t.status === 'completed').length;
    const due = dayTasks.length;
    const d = new Date(`${dateKey}T00:00:00`);
    return {
      dateKey,
      label: d.toLocaleDateString([], { weekday: 'short' }),
      due,
      completed,
      ratePct: due > 0 ? Math.round((completed / due) * 100) : 0,
    };
  });
}

export function calculateBestWeeklyCompletionRate(
  tasks: StudyTask[],
  sessions: StudySession[],
  todayKey: string = toDateKey(Date.now())
): { weekStart: string; weekEnd: string; ratePct: number; completed: number; totalDue: number } | null {
  const weekStarts = new Set<string>();
  for (const t of tasks) {
    if (t.scheduledDate <= todayKey) {
      weekStarts.add(getWeekStart(t.scheduledDate));
    }
  }
  let best: { weekStart: string; weekEnd: string; ratePct: number; completed: number; totalDue: number } | null = null;
  for (const ws of weekStarts) {
    const we = getWeekEnd(ws);
    const summary = calculateTaskPerformance(tasks, sessions, ws, we, todayKey);
    if (summary.totalDue === 0 || summary.completionRatePct === null) continue;
    if (
      !best ||
      summary.completionRatePct > best.ratePct ||
      (summary.completionRatePct === best.ratePct && summary.completed > best.completed)
    ) {
      best = {
        weekStart: ws,
        weekEnd: we,
        ratePct: Math.round(summary.completionRatePct),
        completed: summary.completed,
        totalDue: summary.totalDue,
      };
    }
  }
  return best;
}
