import { describe, expect, it } from 'vitest';
import {
  buildYearHeatmap,
  calculateMilestones,
  calculatePercentChange,
  calculatePersonalRecords,
  calculateRangeTotals,
  calculateStreaks,
  calculateSubjectBreakdown,
  generateInsights,
  getHeatmapLevel,
} from '../analytics';
import { isHapticsEnabled, setHapticsEnabled, triggerHaptic } from '../sound';
import {
  createBackupPayload,
  generateSessionsCsv,
  mergeSessionsDeduplicated,
  validateBackupJson,
} from '../backup';
import {
  MS_PER_HOUR,
  MS_PER_MINUTE,
  splitSessionByDay,
} from '../dateUtils';
import { DEFAULT_SETTINGS, DEFAULT_SUBJECTS, DEFAULT_TOPICS } from '../seed';
import {
  calculateFocusedMs,
  calculateRemainingMs,
  createActiveSession,
  finalizeActiveSession,
  isDuplicateSession,
  pauseActiveSession,
  resumeActiveSession,
  transitionPomodoroPhase,
} from '../timerEngine';
import { StudySession } from '../../types';

function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  const start = new Date(2026, 4, 10, 9, 0, 0).getTime();
  const end = start + 60 * MS_PER_MINUTE;
  return {
    id: `ses-${Math.random().toString(36).slice(2, 8)}`,
    subjectId: 'sub-quant',
    topicId: 'top-quant-1',
    subjectName: 'Quant',
    topicName: 'Percentages',
    startTime: start,
    endTime: end,
    focusedDurationMs: 60 * MS_PER_MINUTE,
    pausedDurationMs: 0,
    pauses: [],
    sessionType: 'stopwatch',
    notes: '',
    createdAt: new Date(start).toISOString(),
    updatedAt: new Date(end).toISOString(),
    isManual: false,
    ...overrides,
  };
}

describe('Timer Engine', () => {
  it('calculates focused duration accurately across multiple pauses and background time', () => {
    const t0 = 1_700_000_000_000;
    let active = createActiveSession({
      subjectId: 'sub-varc',
      topicId: 'top-varc-1',
      subjectName: 'VARC',
      topicName: 'Reading Comprehension',
      sessionType: 'stopwatch',
      nowMs: t0,
    });

    // Study 20m, pause 10m, study 40m (simulate switching to YouTube for 1h10m total elapsed)
    active = pauseActiveSession(active, t0 + 20 * MS_PER_MINUTE);
    active = resumeActiveSession(active, t0 + 30 * MS_PER_MINUTE);
    // Another pause 5m
    active = pauseActiveSession(active, t0 + 50 * MS_PER_MINUTE);
    active = resumeActiveSession(active, t0 + 55 * MS_PER_MINUTE);

    const endMs = t0 + 75 * MS_PER_MINUTE; // 75m wall elapsed - 15m paused = 60m focused
    const focused = calculateFocusedMs(active, endMs);
    expect(focused).toBe(60 * MS_PER_MINUTE);

    const finalized = finalizeActiveSession(active, endMs);
    expect(finalized.id).toBe(active.id);
    expect(finalized.focusedDurationMs).toBe(60 * MS_PER_MINUTE);
    expect(finalized.pausedDurationMs).toBe(15 * MS_PER_MINUTE);
    expect(finalized.subjectName).toBe('VARC');
  });

  it('uses Android monotonic clock delta when available and consistent', () => {
    const t0 = 1_700_000_000_000;
    const m0 = 500_000;
    const active = createActiveSession({
      subjectId: 'sub-quant',
      topicId: 'top-quant-1',
      subjectName: 'Quant',
      topicName: 'Percentages',
      sessionType: 'stopwatch',
      nowMs: t0,
      monotonicMs: m0,
    });

    // Wall clock jumped by 2 minutes, monotonic elapsed cleanly 60m
    const focused = calculateFocusedMs(active, t0 + 62 * MS_PER_MINUTE, m0 + 60 * MS_PER_MINUTE);
    expect(focused).toBe(60 * MS_PER_MINUTE);
  });

  it('excludes Pomodoro break time from focused study time', () => {
    const t0 = 1_700_000_000_000;
    let active = createActiveSession({
      subjectId: 'sub-dilr',
      topicId: 'top-dilr-1',
      subjectName: 'DILR',
      topicName: 'Tables',
      sessionType: 'pomodoro',
      nowMs: t0,
      targetDurationMs: 25 * MS_PER_MINUTE,
      breakDurationMs: 5 * MS_PER_MINUTE,
    });

    // Finish 25m focus, transition to 5m break
    active = transitionPomodoroPhase(active, t0 + 25 * MS_PER_MINUTE);
    expect(active.pomodoroPhase).toBe('break');
    expect(calculateFocusedMs(active, t0 + 29 * MS_PER_MINUTE)).toBe(25 * MS_PER_MINUTE);

    // Transition back to focus cycle 2 and study 10m more
    active = transitionPomodoroPhase(active, t0 + 30 * MS_PER_MINUTE);
    expect(active.pomodoroPhase).toBe('focus');
    expect(active.pomodoroCycle).toBe(2);
    expect(calculateFocusedMs(active, t0 + 40 * MS_PER_MINUTE)).toBe(35 * MS_PER_MINUTE);
  });

  it('tracks countdown remaining time accurately', () => {
    const t0 = 1_700_000_000_000;
    const active = createActiveSession({
      subjectId: 'sub-quant',
      topicId: 'top-quant-2',
      subjectName: 'Quant',
      topicName: 'Profit and Loss',
      sessionType: 'countdown',
      nowMs: t0,
      targetDurationMs: 45 * MS_PER_MINUTE,
    });

    expect(calculateRemainingMs(active, t0 + 15 * MS_PER_MINUTE)).toBe(30 * MS_PER_MINUTE);
    expect(calculateRemainingMs(active, t0 + 60 * MS_PER_MINUTE)).toBe(0);
    expect(calculateFocusedMs(active, t0 + 60 * MS_PER_MINUTE)).toBe(45 * MS_PER_MINUTE);
  });

  it('prevents duplicate session records', () => {
    const s1 = makeSession({ id: 'ses-1' });
    const dupId = makeSession({ id: 'ses-1' });
    const dupLogical = makeSession({ id: 'ses-2' });
    const distinct = makeSession({ id: 'ses-3', subjectId: 'sub-varc' });

    expect(isDuplicateSession(dupId, [s1])).toBe(true);
    expect(isDuplicateSession(dupLogical, [s1])).toBe(true);
    expect(isDuplicateSession(distinct, [s1])).toBe(false);
  });
});

describe('Midnight Session Splitting', () => {
  it('splits an 11:30 PM to 12:30 AM session 30m/30m across both calendar days', () => {
    const start = new Date(2026, 4, 10, 23, 30, 0).getTime();
    const end = new Date(2026, 4, 11, 0, 30, 0).getTime();
    const s = makeSession({
      id: 'ses-midnight',
      startTime: start,
      endTime: end,
      focusedDurationMs: 60 * MS_PER_MINUTE,
    });

    const segments = splitSessionByDay(s);
    expect(segments).toHaveLength(2);
    expect(segments[0].dateKey).toBe('2026-05-10');
    expect(segments[0].durationMs).toBe(30 * MS_PER_MINUTE);
    expect(segments[1].dateKey).toBe('2026-05-11');
    expect(segments[1].durationMs).toBe(30 * MS_PER_MINUTE);
    // Original record untouched
    expect(s.focusedDurationMs).toBe(60 * MS_PER_MINUTE);
  });

  it('excludes pauses on the exact day they occurred when splitting across midnight', () => {
    const start = new Date(2026, 4, 10, 23, 0, 0).getTime();
    const end = new Date(2026, 4, 11, 1, 0, 0).getTime();
    // 30m pause on day 1 (23:15 to 23:45) => Day 1: 30m, Day 2: 60m, total 90m
    const s = makeSession({
      startTime: start,
      endTime: end,
      focusedDurationMs: 90 * MS_PER_MINUTE,
      pausedDurationMs: 30 * MS_PER_MINUTE,
      pauses: [
        {
          pausedAt: new Date(2026, 4, 10, 23, 15, 0).getTime(),
          resumedAt: new Date(2026, 4, 10, 23, 45, 0).getTime(),
        },
      ],
    });

    const segments = splitSessionByDay(s);
    expect(segments).toHaveLength(2);
    expect(segments[0].durationMs).toBe(30 * MS_PER_MINUTE);
    expect(segments[1].durationMs).toBe(60 * MS_PER_MINUTE);
  });
});

describe('Heatmap exact intensity levels', () => {
  it('maps exact study hour boundaries to levels 0–6', () => {
    expect(getHeatmapLevel(0)).toBe(0);
    expect(getHeatmapLevel(0.5 * MS_PER_HOUR)).toBe(1);
    expect(getHeatmapLevel(0.99 * MS_PER_HOUR)).toBe(1);
    expect(getHeatmapLevel(1.0 * MS_PER_HOUR)).toBe(2);
    expect(getHeatmapLevel(1.99 * MS_PER_HOUR)).toBe(2);
    expect(getHeatmapLevel(2.0 * MS_PER_HOUR)).toBe(3);
    expect(getHeatmapLevel(3.99 * MS_PER_HOUR)).toBe(3);
    expect(getHeatmapLevel(4.0 * MS_PER_HOUR)).toBe(4);
    expect(getHeatmapLevel(5.99 * MS_PER_HOUR)).toBe(4);
    expect(getHeatmapLevel(6.0 * MS_PER_HOUR)).toBe(5);
    expect(getHeatmapLevel(7.99 * MS_PER_HOUR)).toBe(5);
    expect(getHeatmapLevel(8.0 * MS_PER_HOUR)).toBe(6);
    expect(getHeatmapLevel(12 * MS_PER_HOUR)).toBe(6);
  });
});

describe('Streaks, Records, Milestones & Analytics', () => {
  it('calculates current and longest streaks ignoring future dates', () => {
    const sessions = [
      makeSession({ id: 'a', startTime: new Date(2026, 4, 1, 9, 0).getTime(), endTime: new Date(2026, 4, 1, 10, 0).getTime() }),
      makeSession({ id: 'b', startTime: new Date(2026, 4, 2, 9, 0).getTime(), endTime: new Date(2026, 4, 2, 10, 0).getTime() }),
      makeSession({ id: 'c', startTime: new Date(2026, 4, 3, 9, 0).getTime(), endTime: new Date(2026, 4, 3, 10, 0).getTime() }),
      makeSession({ id: 'd', startTime: new Date(2026, 4, 4, 9, 0).getTime(), endTime: new Date(2026, 4, 4, 10, 0).getTime() }),
      // current streak ending yesterday (May 9) while today is May 10
      makeSession({ id: 'e', startTime: new Date(2026, 4, 8, 9, 0).getTime(), endTime: new Date(2026, 4, 8, 10, 0).getTime() }),
      makeSession({ id: 'f', startTime: new Date(2026, 4, 9, 9, 0).getTime(), endTime: new Date(2026, 4, 9, 10, 0).getTime() }),
      // future date May 15 must NOT count
      makeSession({ id: 'future', startTime: new Date(2026, 4, 15, 9, 0).getTime(), endTime: new Date(2026, 4, 15, 10, 0).getTime() }),
    ];

    const streaks = calculateStreaks(sessions, '2026-05-10');
    expect(streaks.currentStreak).toBe(2);
    expect(streaks.longestStreak).toBe(4);
    expect(streaks.totalStudyDays).toBe(6);
  });

  it('breaks Most Consistent Week ties using higher total focused hours', () => {
    const sessions = [
      // Week of May 4 (Mon-Tue: 2 active days, 2h total)
      makeSession({ id: 'w1a', startTime: new Date(2026, 4, 4, 9, 0).getTime(), endTime: new Date(2026, 4, 4, 10, 0).getTime(), focusedDurationMs: MS_PER_HOUR }),
      makeSession({ id: 'w1b', startTime: new Date(2026, 4, 5, 9, 0).getTime(), endTime: new Date(2026, 4, 5, 10, 0).getTime(), focusedDurationMs: MS_PER_HOUR }),
      // Week of May 11 (Mon-Tue: 2 active days, 5h total) -> SHOULD WIN tie-break!
      makeSession({ id: 'w2a', startTime: new Date(2026, 4, 11, 9, 0).getTime(), endTime: new Date(2026, 4, 11, 12, 0).getTime(), focusedDurationMs: 3 * MS_PER_HOUR }),
      makeSession({ id: 'w2b', startTime: new Date(2026, 4, 12, 9, 0).getTime(), endTime: new Date(2026, 4, 12, 11, 0).getTime(), focusedDurationMs: 2 * MS_PER_HOUR }),
    ];

    const records = calculatePersonalRecords(sessions, DEFAULT_SUBJECTS, '2026-05-15');
    expect(records.mostConsistentWeek?.weekStart).toBe('2026-05-11');
    expect(records.mostConsistentWeek?.activeDays).toBe(2);
    expect(records.mostConsistentWeek?.durationMs).toBe(5 * MS_PER_HOUR);
    expect(records.longestSession?.focusedDurationMs).toBe(3 * MS_PER_HOUR);
  });

  it('computes subject breakdown, range totals, percent change, milestones, and insights', () => {
    const sessions = [
      makeSession({ id: 's1', subjectId: 'sub-quant', subjectName: 'Quant', startTime: new Date(2026, 4, 10, 9, 0).getTime(), endTime: new Date(2026, 4, 10, 12, 0).getTime(), focusedDurationMs: 3 * MS_PER_HOUR }),
      makeSession({ id: 's2', subjectId: 'sub-varc', subjectName: 'VARC', startTime: new Date(2026, 4, 10, 14, 0).getTime(), endTime: new Date(2026, 4, 10, 16, 0).getTime(), focusedDurationMs: 2 * MS_PER_HOUR }),
      makeSession({ id: 's3', subjectId: 'sub-dilr', subjectName: 'DILR', startTime: new Date(2026, 4, 11, 9, 0).getTime(), endTime: new Date(2026, 4, 11, 14, 0).getTime(), focusedDurationMs: 5 * MS_PER_HOUR }),
    ];

    const breakdown = calculateSubjectBreakdown(sessions, DEFAULT_SUBJECTS);
    expect(breakdown[0].subjectName).toBe('DILR');
    expect(Math.round(breakdown[0].percentage)).toBe(50);

    const totals = calculateRangeTotals(sessions, '2026-05-10', '2026-05-11');
    expect(totals.totalMs).toBe(10 * MS_PER_HOUR);
    expect(totals.sessionCount).toBe(3);

    expect(calculatePercentChange(150, 100)).toBe(50);
    expect(calculatePercentChange(50, 0)).toBeNull();

    const milestones = calculateMilestones(10 * MS_PER_HOUR, 3, 7);
    expect(milestones.find((m) => m.id === 'first-session')?.unlocked).toBe(true);
    expect(milestones.find((m) => m.id === '10h')?.unlocked).toBe(true);
    expect(milestones.find((m) => m.id === '7d-streak')?.unlocked).toBe(true);
    expect(milestones.find((m) => m.id === '50h')?.unlocked).toBe(false);

    const insights = generateInsights(sessions, DEFAULT_SUBJECTS, '2026-05-11');
    expect(insights.length).toBeGreaterThan(0);
  });
});

describe('Backup Validation, Restore Deduplication & CSV Export', () => {
  it('validates real backups and rejects invalid files', () => {
    const payload = createBackupPayload({
      sessions: [makeSession({ id: 's-backup' })],
      subjects: DEFAULT_SUBJECTS,
      topics: DEFAULT_TOPICS,
      tasks: [],
      dailyTargets: [],
      settings: DEFAULT_SETTINGS,
    });

    const validRes = validateBackupJson(JSON.stringify(payload));
    expect(validRes.valid).toBe(true);
    expect(validRes.summary?.sessions).toBe(1);

    expect(validateBackupJson('').valid).toBe(false);
    expect(validateBackupJson('not json').valid).toBe(false);
    expect(validateBackupJson(JSON.stringify({ app: 'OtherApp', data: {} })).valid).toBe(false);
    expect(validateBackupJson(JSON.stringify({ app: 'StudyTrack', data: { sessions: 'bad' } })).valid).toBe(false);
  });

  it('merges sessions without duplicates and exports valid CSV', () => {
    const s1 = makeSession({ id: 's1', notes: 'Solved 20 Qs, reviewed formulas' });
    const s1Dup = makeSession({ id: 's1-copy' }); // same subject/topic/time
    const s2 = makeSession({
      id: 's2',
      subjectId: 'sub-varc',
      subjectName: 'VARC',
      startTime: new Date(2026, 4, 11, 9, 0).getTime(),
      endTime: new Date(2026, 4, 11, 10, 0).getTime(),
    });

    const merged = mergeSessionsDeduplicated([s1], [s1Dup, s2]);
    expect(merged.added).toBe(1);
    expect(merged.merged).toHaveLength(2);

    const csv = generateSessionsCsv([s1]);
    expect(csv).toContain('Subject,Topic');
    expect(csv).toContain('"Solved 20 Qs, reviewed formulas"');
  });
});

describe('Phase I: Heatmap month labels, haptics toggle & backwards-compatible settings', () => {
  it('generates 12 ordered month labels for year heatmap navigation', () => {
    const hm = buildYearHeatmap([], 2026);
    expect(hm.monthLabels).toHaveLength(12);
    expect(hm.monthLabels[0].colIndex).toBe(0);
    for (let i = 1; i < hm.monthLabels.length; i++) {
      expect(hm.monthLabels[i].colIndex).toBeGreaterThan(hm.monthLabels[i - 1].colIndex);
    }
  });

  it('defaults hapticsEnabled to true and toggles cleanly without throwing', () => {
    expect(DEFAULT_SETTINGS.hapticsEnabled).toBe(true);
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    expect(() => triggerHaptic('success')).not.toThrow();
    setHapticsEnabled(true);
    expect(isHapticsEnabled()).toBe(true);
    expect(() => triggerHaptic('selection')).not.toThrow();
  });

  it('preserves compatibility with legacy backups lacking hapticsEnabled', () => {
    const legacy = createBackupPayload({
      sessions: [],
      subjects: DEFAULT_SUBJECTS,
      topics: DEFAULT_TOPICS,
      tasks: [],
      dailyTargets: [],
      settings: DEFAULT_SETTINGS,
    });
    const raw = JSON.parse(JSON.stringify(legacy));
    delete raw.data.settings.hapticsEnabled;
    const result = validateBackupJson(JSON.stringify(raw));
    expect(result.valid).toBe(true);
    expect(result.backup?.data.settings.hapticsEnabled).toBe(true);
  });
});

import {
  buildDailyQuestionSeries,
  calculateModeAndQuestionSummary,
  hasNumericQuestionCount,
} from '../questionAnalytics';

describe('Phase II: Active/Passive sessions & Question tracking', () => {
  it('distinguishes active vs passive durations and keeps N/A separate from 0', () => {
    const dayStart = new Date(2026, 4, 10, 9, 0).getTime();
    const sessions: StudySession[] = [
      makeSession({
        id: 'act-1',
        studyMode: 'active',
        startTime: dayStart,
        endTime: dayStart + 2 * MS_PER_HOUR,
        focusedDurationMs: 2 * MS_PER_HOUR,
        questionsSolved: 30,
      }),
      makeSession({
        id: 'act-zero',
        studyMode: 'active',
        startTime: dayStart + 3 * MS_PER_HOUR,
        endTime: dayStart + 4 * MS_PER_HOUR,
        focusedDurationMs: MS_PER_HOUR,
        questionsSolved: 0,
      }),
      makeSession({
        id: 'pas-na',
        studyMode: 'passive',
        startTime: dayStart + 5 * MS_PER_HOUR,
        endTime: dayStart + 6 * MS_PER_HOUR,
        focusedDurationMs: MS_PER_HOUR,
        questionsSolved: null,
      }),
    ];

    expect(hasNumericQuestionCount(sessions[0])).toBe(true);
    expect(hasNumericQuestionCount(sessions[1])).toBe(true);
    expect(hasNumericQuestionCount(sessions[2])).toBe(false);

    const summary = calculateModeAndQuestionSummary(sessions, DEFAULT_SUBJECTS, '2026-05-10', '2026-05-10');
    expect(summary.activeMs).toBe(3 * MS_PER_HOUR);
    expect(summary.passiveMs).toBe(1 * MS_PER_HOUR);
    expect(summary.activeSharePct).toBe(75);
    expect(summary.totalQuestions).toBe(30);
    expect(summary.sessionsWithQuestions).toBe(2); // 30 and 0
    expect(summary.sessionsWithNA).toBe(1); // passive N/A excluded
    expect(summary.questionsPerActiveHour).toBe(10); // 30 / 3 active hours
    expect(summary.accuracy.hasData).toBe(false); // never invents accuracy
  });

  it('builds daily question trend accurately and exports CSV with Study Mode and N/A', () => {
    const start = new Date(2026, 4, 10, 10, 0).getTime();
    const passive = makeSession({
      id: 'pas-1',
      studyMode: 'passive',
      startTime: start,
      endTime: start + MS_PER_HOUR,
      focusedDurationMs: MS_PER_HOUR,
      questionsSolved: null,
    });
    const active = makeSession({
      id: 'act-2',
      studyMode: 'active',
      startTime: start + 2 * MS_PER_HOUR,
      endTime: start + 3 * MS_PER_HOUR,
      focusedDurationMs: MS_PER_HOUR,
      questionsSolved: 15,
    });

    const daily = buildDailyQuestionSeries([passive, active], '2026-05-10', '2026-05-10');
    expect(daily[0].questions).toBe(15);
    expect(daily[0].activeHours).toBe(1);
    expect(daily[0].passiveHours).toBe(1);

    const csv = generateSessionsCsv([passive, active]);
    expect(csv).toContain('Study Mode,Questions Solved,Focus Quality');
    expect(csv).toContain(',passive,N/A,');
    expect(csv).toContain(',active,15,');
  });

  it('preserves studyMode on timer finalize and defaults questionsSolved to null (N/A)', () => {
    const active = createActiveSession({
      subjectId: 'sub-varc',
      topicId: 'top-varc-1',
      subjectName: 'VARC',
      topicName: 'Reading Comprehension',
      sessionType: 'stopwatch',
      studyMode: 'passive',
      nowMs: 1_700_000_000_000,
    });
    const fin = finalizeActiveSession(active, 1_700_000_000_000 + MS_PER_HOUR);
    expect(fin.studyMode).toBe('passive');
    expect(fin.questionsSolved).toBeNull();
  });
});

import {
  calculateAchievements,
  calculateMostQuestionsInOneDay,
  calculateXpAndLevel,
  XP_RULES,
} from '../gamification';
import {
  calculateBestWeeklyCompletionRate,
  calculateTaskCompletionStreak,
  calculateTaskPerformance,
} from '../plannerAnalytics';
import { StudyTask } from '../../types';

function makeTask(overrides: Partial<StudyTask> = {}): StudyTask {
  return {
    id: `tsk-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Practice Quant',
    subjectId: 'sub-quant',
    topicId: 'top-quant-1',
    subjectName: 'Quant',
    topicName: 'Percentages',
    scheduledDate: '2026-05-10',
    plannedDurationMin: 60,
    priority: 'medium',
    status: 'not_started',
    notes: '',
    recurrence: 'none',
    createdAt: '2026-05-10T00:00:00.000Z',
    updatedAt: '2026-05-10T00:00:00.000Z',
    ...overrides,
  };
}

describe('Phase III: Planner completion rate, distinct streaks & gamification', () => {
  it('computes Completion Rate = Completed Due / Total Due (incl. skipped & overdue, excl. future)', () => {
    const tasks: StudyTask[] = [
      makeTask({ id: 't1', scheduledDate: '2026-05-08', status: 'completed' }),
      makeTask({ id: 't2', scheduledDate: '2026-05-09', status: 'skipped' }),
      makeTask({ id: 't3', scheduledDate: '2026-05-09', status: 'not_started' }), // overdue
      makeTask({ id: 't4', scheduledDate: '2026-05-10', status: 'completed' }),
      makeTask({ id: 't5', scheduledDate: '2026-05-12', status: 'not_started' }), // future -> EXCLUDED
    ];

    const perf = calculateTaskPerformance(tasks, [], '2026-05-04', '2026-05-12', '2026-05-10');
    expect(perf.totalDue).toBe(4);
    expect(perf.completed).toBe(2);
    expect(perf.skipped).toBe(1);
    expect(perf.overdue).toBe(1);
    expect(perf.completionRatePct).toBe(50);
  });

  it('tracks task-completion streak separately and ignores future tasks', () => {
    const tasks: StudyTask[] = [
      makeTask({ id: 'a', scheduledDate: '2026-05-08', status: 'completed' }),
      makeTask({ id: 'b', scheduledDate: '2026-05-09', status: 'completed' }),
      makeTask({ id: 'c', scheduledDate: '2026-05-12', status: 'completed' }), // future
    ];
    const streak = calculateTaskCompletionStreak(tasks, '2026-05-10');
    expect(streak.current).toBe(2);
    expect(streak.longest).toBe(2);

    const best = calculateBestWeeklyCompletionRate(tasks, [], '2026-05-10');
    expect(best?.ratePct).toBe(100);
  });

  it('caps daily XP deterministically and computes Roman-numeral levels & achievements', () => {
    const day = new Date(2026, 4, 10, 0, 0).getTime();
    const longActive = makeSession({
      id: 'xp-long',
      studyMode: 'active',
      startTime: day + 6 * MS_PER_HOUR,
      endTime: day + 18 * MS_PER_HOUR,
      focusedDurationMs: 12 * MS_PER_HOUR, // exceeds 8h cap
      questionsSolved: 150, // exceeds 100 Qs cap
    });
    const completedTask = makeTask({ id: 'xp-task', status: 'completed' });

    const xp = calculateXpAndLevel([longActive], [completedTask], 10);
    expect(xp.activeStudyXp).toBe(XP_RULES.activeDailyCap);
    expect(xp.questionsXp).toBe(XP_RULES.questionDailyCap);
    expect(xp.tasksXp).toBe(XP_RULES.perCompletedTask);
    expect(xp.vocabXp).toBe(10 * XP_RULES.perVocabReview);
    expect(xp.currentLevel.roman).toBe('II'); // 570 XP >= 500

    // Same input always yields identical XP (zero duplicate award risk)
    const xpAgain = calculateXpAndLevel([longActive], [completedTask], 10);
    expect(xpAgain.totalXp).toBe(xp.totalXp);

    const achievements = calculateAchievements([longActive], DEFAULT_SUBJECTS, '2026-05-10');
    expect(achievements.find((a) => a.id === 'h-10')?.unlocked).toBe(true);
    expect(achievements.find((a) => a.id === 'q-100')?.unlocked).toBe(true);

    const bestQ = calculateMostQuestionsInOneDay([longActive], '2026-05-10');
    expect(bestQ?.count).toBe(150);
  });
});

import { calculateVocabStats, createVocabWord, parseVocabImport, scheduleNextReview } from '../srs';

describe('Phase IV: Vocabulary SRS & bulk import', () => {
  it('advances spaced repetition intervals correctly on known/need_revision/again', () => {
    const word = createVocabWord(
      { word: 'Ephemeral', meaning: 'Lasting a very short time', synonyms: ['fleeting'] },
      '2026-05-10'
    );
    expect(word.dueDate).toBe('2026-05-10');
    expect(word.status).toBe('new');

    const r1 = scheduleNextReview(word, 'known', '2026-05-10');
    expect(r1.updatedWord.intervalDays).toBe(1);
    expect(r1.updatedWord.dueDate).toBe('2026-05-11');

    const r2 = scheduleNextReview(r1.updatedWord, 'known', '2026-05-11');
    expect(r2.updatedWord.intervalDays).toBe(4);
    expect(r2.updatedWord.status).toBe('learned');

    const r3 = scheduleNextReview(r2.updatedWord, 'again', '2026-05-15');
    expect(r3.updatedWord.intervalDays).toBe(1);
    expect(r3.updatedWord.lapses).toBe(1);
    expect(r3.updatedWord.status).toBe('revision');

    const stats = calculateVocabStats([r3.updatedWord], [r1.reviewLog, r2.reviewLog, r3.reviewLog], '2026-05-16');
    expect(stats.dueToday).toBe(1);
    expect(stats.needRevision).toBe(1);
    expect(stats.totalReviews).toBe(3);
  });

  it('imports CSV and JSON vocabulary lists and skips duplicates', () => {
    const existing = [createVocabWord({ word: 'Laconic', meaning: 'Using few words' }, '2026-05-10')];

    const csv = [
      'word,meaning,pronunciation,synonyms,antonyms,example,category,difficulty',
      'Laconic,Duplicate entry,,,verbose,,,easy',
      'Ubiquitous,"Present, appearing everywhere",,omnipresent;pervasive,rare,"Smartphones are ubiquitous.",General,medium',
    ].join('\n');

    const csvRes = parseVocabImport(csv, existing, '2026-05-10');
    expect(csvRes.valid).toBe(true);
    expect(csvRes.words).toHaveLength(1);
    expect(csvRes.skipped).toBe(1);
    expect(csvRes.words[0].meaning).toBe('Present, appearing everywhere');
    expect(csvRes.words[0].synonyms).toEqual(['omnipresent', 'pervasive']);

    const jsonRes = parseVocabImport(
      JSON.stringify([{ word: 'Sycophant', meaning: 'Self-seeking flatterer', difficulty: 'hard' }]),
      existing,
      '2026-05-10'
    );
    expect(jsonRes.valid).toBe(true);
    expect(jsonRes.words).toHaveLength(1);
    expect(jsonRes.words[0].difficulty).toBe('hard');
  });

  it('keeps v1 backups valid while v2 backups preserve vocab words and reviews', () => {
    const w = createVocabWord({ word: 'Cogent', meaning: 'Clear and convincing' }, '2026-05-10');
    const v2 = createBackupPayload({
      sessions: [],
      subjects: DEFAULT_SUBJECTS,
      topics: DEFAULT_TOPICS,
      tasks: [],
      dailyTargets: [],
      settings: DEFAULT_SETTINGS,
      vocabWords: [w],
      vocabReviews: [],
    });
    const parsed = validateBackupJson(JSON.stringify(v2));
    expect(parsed.valid).toBe(true);
    expect(parsed.backup?.data.vocabWords).toHaveLength(1);
  });
});

import {
  getActiveQuoteHours,
  getActiveStudyHours,
  getAllManagedNotificationIds,
  isHourInQuietWindow,
  QUOTE_REMINDER_HOURS,
  STUDY_REMINDER_HOURS,
} from '../notifications';
import { buildNonRepeatingQuoteQueue, createQuote, parseQuotesImport } from '../quotes';

describe('Phase V: Notifications schedule & Quotes management', () => {
  it('never schedules notifications at midnight and respects quiet hours', () => {
    expect(STUDY_REMINDER_HOURS).toEqual([6, 8, 10, 12, 14, 16, 18, 20, 22]);
    expect(QUOTE_REMINDER_HOURS).toHaveLength(18);
    expect(QUOTE_REMINDER_HOURS).not.toContain(0);
    expect(STUDY_REMINDER_HOURS).not.toContain(0);

    // Unique IDs across all managed reminders (zero duplicate collisions)
    const ids = getAllManagedNotificationIds();
    expect(new Set(ids).size).toBe(ids.length);

    expect(isHourInQuietWindow(23, true, 22, 6)).toBe(true);
    expect(isHourInQuietWindow(10, true, 22, 6)).toBe(false);

    const activeStudy = getActiveStudyHours({
      studyRemindersEnabled: true,
      quoteRemindersEnabled: true,
      quietHoursEnabled: true,
      quietStartHour: 22,
      quietEndHour: 7,
    });
    expect(activeStudy).not.toContain(6);
    expect(activeStudy).not.toContain(22);

    const activeQuotes = getActiveQuoteHours({
      studyRemindersEnabled: false,
      quoteRemindersEnabled: true,
      quietHoursEnabled: false,
      quietStartHour: 23,
      quietEndHour: 6,
    });
    expect(activeQuotes).toHaveLength(18);
  });

  it('imports quotes from JSON and line text without duplicates and builds non-repeating queue', () => {
    const existing = [createQuote('Stay consistent.', 'Author A')];
    const textRes = parseQuotesImport(
      'Stay consistent. — Author A\nFocus beats intensity — Coach\nKeep going | Unknown',
      existing
    );
    expect(textRes.valid).toBe(true);
    expect(textRes.quotes).toHaveLength(2);
    expect(textRes.skipped).toBe(1);
    expect(textRes.quotes[0].author).toBe('Coach');

    const queue = buildNonRepeatingQuoteQueue([...existing, ...textRes.quotes], 6);
    expect(queue).toHaveLength(6);
    for (let i = 1; i < queue.length; i++) {
      expect(queue[i].id).not.toBe(queue[i - 1].id);
    }
  });
});

import { enqueueSyncItem, mergeRecordsLWW, planFirstTimeMigration } from '../syncEngine';

describe('Phase VI: Cloud Sync migration safety, LWW merge & offline queue', () => {
  it('never replaces non-empty local records with an empty cloud database', () => {
    expect(planFirstTimeMigration(0, 0)).toBe('no_data');
    expect(planFirstTimeMigration(12, 0)).toBe('upload_local_to_cloud');
    expect(planFirstTimeMigration(0, 8)).toBe('download_cloud_to_local');
    expect(planFirstTimeMigration(12, 8)).toBe('merge_both');
  });

  it('resolves conflicts via last-write-wins, skips tombstones & avoids duplicates', () => {
    const local = [
      { id: 'a', value: 'local-new', updatedAt: '2026-05-12T10:00:00.000Z' },
      { id: 'b', value: 'local-old', updatedAt: '2026-05-10T10:00:00.000Z' },
      { id: 'c', value: 'local-only', updatedAt: '2026-05-11T10:00:00.000Z' },
      { id: 'del', value: 'deleted', updatedAt: '2026-05-11T10:00:00.000Z' },
    ];
    const remote = [
      { id: 'a', value: 'remote-old', updatedAt: '2026-05-11T10:00:00.000Z' },
      { id: 'b', value: 'remote-new', updatedAt: '2026-05-12T10:00:00.000Z' },
      { id: 'd', value: 'remote-only', updatedAt: '2026-05-11T10:00:00.000Z' },
    ];

    const res = mergeRecordsLWW(local, remote, new Set(['del']));
    expect(res.merged.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(res.merged.find((x) => x.id === 'a')?.value).toBe('local-new');
    expect(res.merged.find((x) => x.id === 'b')?.value).toBe('remote-new');
    expect(res.toUpload.map((x) => x.id).sort()).toEqual(['a', 'c']);
    expect(res.toSaveLocal.map((x) => x.id).sort()).toEqual(['b', 'd']);
  });

  it('deduplicates offline sync queue entries by collection + recordId', () => {
    const q1 = enqueueSyncItem([], {
      collection: 'sessions',
      recordId: 's1',
      operation: 'upsert',
      queuedAt: '2026-05-10T01:00:00.000Z',
    });
    const q2 = enqueueSyncItem(q1, {
      collection: 'sessions',
      recordId: 's1',
      operation: 'delete',
      queuedAt: '2026-05-10T02:00:00.000Z',
    });
    expect(q2).toHaveLength(1);
    expect(q2[0].operation).toBe('delete');
  });
});

import { diffDays, formatDuration, reconcileDaySessions, sumExactDurationMs } from '../dateUtils';
import { LEVELS } from '../gamification';
import { CHART_SHADES } from '../seed';
import {
  analyzeBatchDeletion,
  normalizeVocabKey,
  planVocabBatchImport,
} from '../srs';
import { VocabBatchWord, VocabReviewLog, VocabWord } from '../../types';

function buildCsvRows(words: { word: string; meaning: string; category?: string }[]): string {
  const header = 'word,meaning,pronunciation,synonyms,antonyms,example,category,difficulty';
  const rows = words.map(
    (w) =>
      `"${w.word}","${w.meaning}","","syn1;syn2","ant1","Example for ${w.word}","${w.category ?? 'General'}","medium"`
  );
  return [header, ...rows].join('\n');
}

describe('Stage 3: Bug Fixes, Date Reconciliation, Monochrome & Vocab Batch Integrity', () => {
  it('verifies unique achievement IDs and titles with zero duplicates', () => {
    const achievements = calculateAchievements([], DEFAULT_SUBJECTS, '2026-12-27');
    const ids = achievements.map((a) => a.id);
    const titles = achievements.map((a) => a.title);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(titles).size).toBe(titles.length);
    expect(achievements.length).toBe(13);
  });

  it('keeps LEVELS and CHART_SHADES strictly monochrome (no subject/accent hues)', () => {
    const forbidden = /(sky|indigo|blue|emerald|green|amber|orange|rose|red|purple|violet|pink)-/i;
    for (const lvl of LEVELS) {
      expect(forbidden.test(lvl.accentClass)).toBe(false);
    }
    for (const hex of CHART_SHADES) {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
      expect(m).not.toBeNull();
      expect(m![1].toLowerCase()).toBe(m![2].toLowerCase());
      expect(m![2].toLowerCase()).toBe(m![3].toLowerCase());
    }
  });

  it('verifies CAT 2027 countdown calendar subtraction and leap-year date math', () => {
    expect(diffDays('2026-12-27', '2027-11-28')).toBe(336);
    expect(diffDays('2027-11-28', '2027-11-28')).toBe(0);
    // 2028 is a leap year: Feb 28 -> Mar 1 is 2 days
    expect(diffDays('2028-02-28', '2028-03-01')).toBe(2);
    expect(diffDays('2028-02-29', '2028-03-01')).toBe(1);
  });

  it('reconciles exact durations before rounding (5h 56m + 4h 17m = 10h 13m)', () => {
    const quantMs = (5 * 60 + 56) * MS_PER_MINUTE;
    const dilrMs = (4 * 60 + 17) * MS_PER_MINUTE;
    const startQ = new Date(2026, 11, 26, 8, 0, 0).getTime();
    const startD = new Date(2026, 11, 26, 15, 0, 0).getTime();
    const sessions: StudySession[] = [
      makeSession({
        id: 'rec-q',
        subjectId: 'sub-quant',
        subjectName: 'Quant',
        startTime: startQ,
        endTime: startQ + quantMs,
        focusedDurationMs: quantMs,
      }),
      makeSession({
        id: 'rec-d',
        subjectId: 'sub-dilr',
        subjectName: 'DILR',
        startTime: startD,
        endTime: startD + dilrMs,
        focusedDurationMs: dilrMs,
      }),
    ];

    expect(formatDuration(sumExactDurationMs(sessions))).toBe('10h 13m');
    const rec = reconcileDaySessions(sessions, '2026-12-26');
    expect(rec.exactTotalMs).toBe(quantMs + dilrMs);
    expect(formatDuration(rec.exactTotalMs)).toBe('10h 13m');
    expect(rec.sessionCount).toBe(2);

    // Ensure duplicate record ID doesn't affect sessionCount
    const withPausedGap = [
      ...sessions,
      makeSession({
        id: 'rec-q-paused',
        startTime: new Date(2026, 11, 26, 20, 0, 0).getTime(),
        endTime: new Date(2026, 11, 26, 21, 0, 0).getTime(),
        focusedDurationMs: 40 * MS_PER_MINUTE,
        pausedDurationMs: 20 * MS_PER_MINUTE,
        pauses: [
          {
            pausedAt: new Date(2026, 11, 26, 20, 20, 0).getTime(),
            resumedAt: new Date(2026, 11, 26, 20, 40, 0).getTime(),
          },
        ],
      }),
    ];
    expect(reconcileDaySessions(withPausedGap, '2026-12-26').exactTotalMs).toBe(
      quantMs + dilrMs + 40 * MS_PER_MINUTE
    );
  });

  it('normalizes vocabulary keys identically across casing and whitespace', () => {
    expect(normalizeVocabKey('Abundant')).toBe('abundant');
    expect(normalizeVocabKey('abundant')).toBe('abundant');
    expect(normalizeVocabKey('  ABUNDANT  ')).toBe('abundant');
    expect(normalizeVocabKey('  Status   Quo ')).toBe('status quo');
  });

  it('handles batch_1.csv (200 words) & batch_2.csv (100 overlapping words) across merge, overwrite, skip, safe delete & undo', () => {
    // 1. Build batch_1.csv (200 unique words, including "Abundant")
    const batch1Entries = Array.from({ length: 200 }, (_, i) => ({
      word: i === 0 ? 'Abundant' : `Word_${i + 1}`,
      meaning: `Batch 1 meaning ${i + 1}`,
    }));
    const batch1Csv = buildCsvRows(batch1Entries);

    const plan1 = planVocabBatchImport({
      rawText: batch1Csv,
      sourceFileName: 'batch_1.csv',
      duplicateMode: 'merge',
      existingWords: [],
      existingMemberships: [],
      todayKey: '2026-12-27',
    });
    expect(plan1.valid).toBe(true);
    expect(plan1.addedCount).toBe(200);
    expect(plan1.updatedCount).toBe(0);
    expect(plan1.skippedCount).toBe(0);
    expect(plan1.batch?.sourceFileName).toBe('batch_1.csv');
    expect(plan1.batch?.wordCount).toBe(200);
    expect(plan1.newMemberships).toHaveLength(200);

    // Simulate user reviewing Word_2 (and making Word_3 manual)
    let words: VocabWord[] = [...plan1.newWords];
    let memberships: VocabBatchWord[] = [...plan1.newMemberships];
    const reviews: VocabReviewLog[] = [];

    const word2 = words.find((w) => w.word === 'Word_2')!;
    const rev1 = scheduleNextReview(word2, 'known', '2026-12-27');
    const rev2 = scheduleNextReview(rev1.updatedWord, 'known', '2026-12-28');
    reviews.push(rev1.reviewLog, rev2.reviewLog);
    words = words.map((w) => (w.id === word2.id ? rev2.updatedWord : w));

    const manualWord = createVocabWord(
      { word: 'Perspicacious', meaning: 'Manually added meaning', isManual: true },
      '2026-12-27'
    );
    words.push(manualWord);

    // 2. Build batch_2.csv (100 words: 25 overlap w/ batch_1 including casing/space variants + 1 overlaps manual + 74 genuinely new)
    const batch2Entries = [
      { word: '  ABUNDANT  ', meaning: 'Batch 2 updated abundant meaning' },
      ...Array.from({ length: 24 }, (_, i) => ({
        word: `word_${i + 2}`, // lowercase variant matching Word_2..Word_25
        meaning: `Batch 2 updated meaning ${i + 2}`,
      })),
      { word: 'perspicacious', meaning: 'Batch 2 manual overlap meaning' },
      ...Array.from({ length: 74 }, (_, i) => ({
        word: `NewWord_${i + 1}`,
        meaning: `Batch 2 brand new ${i + 1}`,
      })),
    ];
    expect(batch2Entries).toHaveLength(100);
    const batch2Csv = buildCsvRows(batch2Entries);

    // 2a. SKIP mode: adds only 74 new words, ignores 26 duplicates
    const skipPlan = planVocabBatchImport({
      rawText: batch2Csv,
      sourceFileName: 'batch_2.csv',
      duplicateMode: 'skip',
      existingWords: words,
      existingMemberships: memberships,
      todayKey: '2026-12-28',
    });
    expect(skipPlan.addedCount).toBe(74);
    expect(skipPlan.updatedCount).toBe(0);
    expect(skipPlan.skippedCount).toBe(26);
    expect(skipPlan.duplicateCount).toBe(26);

    // 2b. Re-importing batch_1.csv with SKIP creates zero new words
    const reimportSkip = planVocabBatchImport({
      rawText: batch1Csv,
      sourceFileName: 'batch_1.csv',
      duplicateMode: 'skip',
      existingWords: words,
      existingMemberships: memberships,
      todayKey: '2026-12-28',
    });
    expect(reimportSkip.addedCount).toBe(0);
    expect(reimportSkip.skippedCount).toBe(200);
    expect(reimportSkip.batch).toBeNull();

    // 2c. MERGE mode: preserves existing definition, ID, and SRS progress, links to batch_2
    const mergePlan = planVocabBatchImport({
      rawText: batch2Csv,
      sourceFileName: 'batch_2.csv',
      duplicateMode: 'merge',
      existingWords: words,
      existingMemberships: memberships,
      todayKey: '2026-12-28',
    });
    expect(mergePlan.addedCount).toBe(74);
    expect(mergePlan.updatedCount).toBe(26);
    expect(mergePlan.skippedCount).toBe(0);
    expect(mergePlan.updatedWords).toHaveLength(0); // definitions untouched in merge mode
    expect(mergePlan.batch?.wordCount).toBe(100);
    expect(mergePlan.newMemberships).toHaveLength(100);

    // 2d. OVERWRITE mode: updates definitions while preserving word ID, isManual, review history & SM-2 schedule!
    const overwritePlan = planVocabBatchImport({
      rawText: batch2Csv,
      sourceFileName: 'batch_2.csv',
      duplicateMode: 'overwrite',
      existingWords: words,
      existingMemberships: memberships,
      todayKey: '2026-12-28',
    });
    expect(overwritePlan.addedCount).toBe(74);
    expect(overwritePlan.updatedCount).toBe(26);
    const updatedWord2 = overwritePlan.updatedWords.find((w) => w.id === word2.id)!;
    expect(updatedWord2.meaning).toBe('Batch 2 updated meaning 2');
    expect(updatedWord2.status).toBe('learned');
    expect(updatedWord2.repetitions).toBe(rev2.updatedWord.repetitions);
    expect(updatedWord2.intervalDays).toBe(rev2.updatedWord.intervalDays);
    expect(updatedWord2.dueDate).toBe(rev2.updatedWord.dueDate);
    const updatedManual = overwritePlan.updatedWords.find((w) => w.id === manualWord.id)!;
    expect(updatedManual.isManual).toBe(true);
    expect(overwritePlan.undoSnapshot?.overwrittenWordPreviousStates).toHaveLength(26);

    // Apply overwrite plan to verify safe batch deletion + undo snapshot semantics
    const updatedMap = new Map(overwritePlan.updatedWords.map((w) => [w.id, w]));
    words = [...words.map((w) => updatedMap.get(w.id) ?? w), ...overwritePlan.newWords];
    memberships = [...memberships, ...overwritePlan.newMemberships];

    // Safe deletion of batch_2:
    // - 25 words shared with batch_1 -> protected
    // - 1 manual word (perspicacious) -> protected
    // - 74 exclusive unreviewed new words -> safe to delete
    const delPreview2 = analyzeBatchDeletion(overwritePlan.batch!.id, words, memberships, reviews);
    expect(delPreview2.totalInBatch).toBe(100);
    expect(delPreview2.sharedWithOtherBatches).toBe(25);
    expect(delPreview2.manualProtected).toBe(1);
    expect(delPreview2.safeToDeleteIds).toHaveLength(74);
    expect(delPreview2.retainedCount).toBe(26);

    // Safe deletion of batch_1:
    // - 25 words shared with batch_2 (includes reviewed Word_2) -> protected
    // - 175 exclusive unreviewed words -> safe to delete
    const delPreview1 = analyzeBatchDeletion(plan1.batch!.id, words, memberships, reviews);
    expect(delPreview1.totalInBatch).toBe(200);
    expect(delPreview1.sharedWithOtherBatches).toBe(25);
    expect(delPreview1.safeToDeleteIds).toHaveLength(175);

    // Undo snapshot must revert overwritten definitions back to original batch_1 / manual meaning
    const snap = overwritePlan.undoSnapshot!;
    expect(snap.addedWordIds).toHaveLength(74);
    const prevWord2 = snap.overwrittenWordPreviousStates.find((s) => s.id === word2.id)!;
    expect(prevWord2.meaning).toBe('Batch 1 meaning 2');
    const prevManual = snap.overwrittenWordPreviousStates.find((s) => s.id === manualWord.id)!;
    expect(prevManual.meaning).toBe('Manually added meaning');
  });

  it('keeps v1 and v2 backups valid while v3 preserves vocab batches and memberships', () => {
    const v1 = createBackupPayload({
      sessions: [makeSession({ id: 'bk-s1' })],
      subjects: DEFAULT_SUBJECTS,
      topics: DEFAULT_TOPICS,
      tasks: [],
      dailyTargets: [],
      settings: DEFAULT_SETTINGS,
    });
    const rawV1 = JSON.parse(JSON.stringify(v1));
    rawV1.version = 1;
    delete rawV1.data.vocabWords;
    delete rawV1.data.vocabReviews;
    delete rawV1.data.vocabBatches;
    delete rawV1.data.vocabBatchWords;
    delete rawV1.data.quotes;
    const resV1 = validateBackupJson(JSON.stringify(rawV1));
    expect(resV1.valid).toBe(true);
    expect(resV1.backup?.data.vocabBatches).toEqual([]);
    expect(resV1.backup?.data.vocabBatchWords).toEqual([]);

    const w = createVocabWord({ word: 'Venerate', meaning: 'Respect deeply' }, '2026-12-27');
    const v3 = createBackupPayload({
      sessions: [],
      subjects: DEFAULT_SUBJECTS,
      topics: DEFAULT_TOPICS,
      tasks: [],
      dailyTargets: [],
      settings: DEFAULT_SETTINGS,
      vocabWords: [w],
      vocabReviews: [],
      vocabBatches: [
        {
          id: 'vbt-test',
          sourceFileName: 'batch_1.csv',
          importedAt: '2026-12-27T00:00:00.000Z',
          wordCount: 1,
          duplicateMode: 'merge',
        },
      ],
      vocabBatchWords: [{ id: `vbt-test::${w.id}`, batchId: 'vbt-test', wordId: w.id }],
    });
    expect(v3.version).toBe(3);
    const resV3 = validateBackupJson(JSON.stringify(v3));
    expect(resV3.valid).toBe(true);
    expect(resV3.backup?.data.vocabBatches).toHaveLength(1);
    expect(resV3.backup?.data.vocabBatchWords).toHaveLength(1);
  });
});
