import { StudySession, StudyTask, Subject } from '../types';
import { calculatePercentChange, calculatePersonalRecords, calculateRangeTotals, calculateStreaks } from './analytics';
import { addDays, diffDays, getWeekStart, MS_PER_HOUR, splitSessionByDay, toDateKey } from './dateUtils';
import { getEffectiveStudyMode, hasNumericQuestionCount } from './questionAnalytics';

/**
 * Transparent, deterministic XP rules.
 * Because XP is computed purely from saved records (with daily caps),
 * editing, restoring, or syncing records NEVER grants duplicate XP.
 */
export const XP_RULES = {
  activePer15Min: 10,
  activeDailyCap: 320, // caps at 8h active study/day
  passivePer15Min: 5,
  passiveDailyCap: 120, // caps at 6h passive study/day
  perQuestion: 2,
  questionDailyCap: 200, // caps at 100 Qs/day
  perCompletedTask: 20,
  mockSessionBonus: 25,
  perVocabReview: 3,
} as const;

export interface LevelDefinition {
  level: number;
  roman: string;
  title: string;
  minXp: number;
  accentClass: string;
}

// Strictly monochrome level hierarchy — zero subject or decorative rainbow colors
export const LEVELS: LevelDefinition[] = [
  { level: 1, roman: 'I', title: 'Initiate', minXp: 0, accentClass: 'text-zinc-300 border-zinc-600/60' },
  { level: 2, roman: 'II', title: 'Apprentice', minXp: 500, accentClass: 'text-zinc-200 border-zinc-500/60' },
  { level: 3, roman: 'III', title: 'Disciple', minXp: 1200, accentClass: 'text-zinc-100 border-zinc-400/60' },
  { level: 4, roman: 'IV', title: 'Practitioner', minXp: 2400, accentClass: 'text-zinc-100 border-zinc-300/60' },
  { level: 5, roman: 'V', title: 'Scholar', minXp: 4200, accentClass: 'text-white border-white/45' },
  { level: 6, roman: 'VI', title: 'Strategist', minXp: 6800, accentClass: 'text-white border-white/55' },
  { level: 7, roman: 'VII', title: 'Tactician', minXp: 10500, accentClass: 'text-white border-white/65' },
  { level: 8, roman: 'VIII', title: 'Master', minXp: 16000, accentClass: 'text-white border-white/75' },
  { level: 9, roman: 'IX', title: 'Grandmaster', minXp: 24000, accentClass: 'text-white border-white/85' },
  { level: 10, roman: 'X', title: 'Centurion', minXp: 35000, accentClass: 'text-white border-white' },
];

export interface XpBreakdown {
  totalXp: number;
  activeStudyXp: number;
  passiveStudyXp: number;
  questionsXp: number;
  tasksXp: number;
  mockBonusXp: number;
  vocabXp: number;
  currentLevel: LevelDefinition;
  nextLevel: LevelDefinition | null;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPct: number;
}

export function calculateXpAndLevel(
  sessions: StudySession[],
  tasks: StudyTask[],
  vocabReviewCount = 0
): XpBreakdown {
  const dailyActiveMs = new Map<string, number>();
  const dailyPassiveMs = new Map<string, number>();
  const dailyQuestions = new Map<string, number>();
  let mockBonusXp = 0;

  for (const s of sessions) {
    if (s.focusedDurationMs < 60_000) continue;
    const mode = getEffectiveStudyMode(s);
    for (const seg of splitSessionByDay(s)) {
      if (mode === 'passive') {
        dailyPassiveMs.set(seg.dateKey, (dailyPassiveMs.get(seg.dateKey) || 0) + seg.durationMs);
      } else {
        dailyActiveMs.set(seg.dateKey, (dailyActiveMs.get(seg.dateKey) || 0) + seg.durationMs);
      }
    }
    if (hasNumericQuestionCount(s) && s.questionsSolved! > 0) {
      const dk = toDateKey(s.startTime);
      dailyQuestions.set(dk, (dailyQuestions.get(dk) || 0) + s.questionsSolved!);
    }
    if (
      (s.subjectId === 'sub-mock' || s.subjectName.toLowerCase().includes('mock')) &&
      s.focusedDurationMs >= 20 * 60_000
    ) {
      mockBonusXp += XP_RULES.mockSessionBonus;
    }
  }

  let activeStudyXp = 0;
  for (const ms of dailyActiveMs.values()) {
    const blocks = Math.floor(ms / (15 * 60_000));
    activeStudyXp += Math.min(XP_RULES.activeDailyCap, blocks * XP_RULES.activePer15Min);
  }

  let passiveStudyXp = 0;
  for (const ms of dailyPassiveMs.values()) {
    const blocks = Math.floor(ms / (15 * 60_000));
    passiveStudyXp += Math.min(XP_RULES.passiveDailyCap, blocks * XP_RULES.passivePer15Min);
  }

  let questionsXp = 0;
  for (const q of dailyQuestions.values()) {
    questionsXp += Math.min(XP_RULES.questionDailyCap, q * XP_RULES.perQuestion);
  }

  const tasksXp = tasks.filter((t) => t.status === 'completed').length * XP_RULES.perCompletedTask;
  const vocabXp = Math.max(0, Math.floor(vocabReviewCount)) * XP_RULES.perVocabReview;

  const totalXp = activeStudyXp + passiveStudyXp + questionsXp + tasksXp + mockBonusXp + vocabXp;

  let currentLevel = LEVELS[0];
  let nextLevel: LevelDefinition | null = LEVELS[1] ?? null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (totalXp >= LEVELS[i].minXp) {
      currentLevel = LEVELS[i];
      nextLevel = LEVELS[i + 1] ?? null;
    }
  }

  const xpIntoLevel = totalXp - currentLevel.minXp;
  const xpForNextLevel = nextLevel ? nextLevel.minXp - currentLevel.minXp : 0;
  const progressPct = nextLevel
    ? Math.min(100, Math.round((xpIntoLevel / Math.max(1, xpForNextLevel)) * 100))
    : 100;

  return {
    totalXp,
    activeStudyXp,
    passiveStudyXp,
    questionsXp,
    tasksXp,
    mockBonusXp,
    vocabXp,
    currentLevel,
    nextLevel,
    xpIntoLevel,
    xpForNextLevel,
    progressPct,
  };
}

export interface AchievementItem {
  id: string;
  title: string;
  requirement: string;
  unlocked: boolean;
  progress: number;
}

export function calculateAchievements(
  sessions: StudySession[],
  subjects: Subject[],
  todayKey: string = toDateKey(Date.now())
): AchievementItem[] {
  const valid = sessions.filter((s) => s.focusedDurationMs > 0);
  const totalMs = valid.reduce((acc, s) => acc + s.focusedDurationMs, 0);
  const totalHours = totalMs / MS_PER_HOUR;
  const streaks = calculateStreaks(valid, todayKey);
  const totalQuestions = valid.reduce(
    (acc, s) => acc + (hasNumericQuestionCount(s) ? s.questionsSolved! : 0),
    0
  );
  const records = calculatePersonalRecords(valid, subjects, todayKey);

  // Weekly improvement check (equivalent days vs last week)
  const thisMon = getWeekStart(todayKey);
  const elapsed = diffDays(thisMon, todayKey);
  const lastMon = addDays(thisMon, -7);
  const tw = calculateRangeTotals(valid, thisMon, todayKey);
  const lw = calculateRangeTotals(valid, lastMon, addDays(lastMon, elapsed));
  const wkChange = calculatePercentChange(tw.totalMs, lw.totalMs);
  const hasWeeklyImprovement = tw.totalMs > 0 && lw.totalMs > 0 && wkChange !== null && wkChange > 0;

  const pct = (v: number, t: number) => Math.min(100, Math.round((v / t) * 100));

  const raw: AchievementItem[] = [
    { id: 'h-10', title: '10 Focused Hours', requirement: '10h total', unlocked: totalHours >= 10, progress: pct(totalHours, 10) },
    { id: 'h-50', title: '50 Focused Hours', requirement: '50h total', unlocked: totalHours >= 50, progress: pct(totalHours, 50) },
    { id: 'h-100', title: '100 Focused Hours', requirement: '100h total', unlocked: totalHours >= 100, progress: pct(totalHours, 100) },
    { id: 'h-250', title: '250 Focused Hours', requirement: '250h total', unlocked: totalHours >= 250, progress: pct(totalHours, 250) },
    { id: 'h-500', title: '500 Focused Hours', requirement: '500h total', unlocked: totalHours >= 500, progress: pct(totalHours, 500) },
    { id: 'h-1000', title: '1,000 Focused Hours', requirement: '1,000h total', unlocked: totalHours >= 1000, progress: pct(totalHours, 1000) },
    { id: 's-7', title: '7-Day Streak', requirement: '7 consecutive days', unlocked: streaks.longestStreak >= 7, progress: pct(streaks.longestStreak, 7) },
    { id: 's-30', title: '30-Day Streak', requirement: '30 consecutive days', unlocked: streaks.longestStreak >= 30, progress: pct(streaks.longestStreak, 30) },
    { id: 's-100', title: '100-Day Streak', requirement: '100 consecutive days', unlocked: streaks.longestStreak >= 100, progress: pct(streaks.longestStreak, 100) },
    { id: 'q-100', title: '100 Questions Solved', requirement: '100 logged Qs', unlocked: totalQuestions >= 100, progress: pct(totalQuestions, 100) },
    { id: 'q-1000', title: '1,000 Questions Solved', requirement: '1,000 logged Qs', unlocked: totalQuestions >= 1000, progress: pct(totalQuestions, 1000) },
    { id: 'pr-first', title: 'First Personal Record', requirement: 'Complete 2+ study days', unlocked: Boolean(records.bestDay && streaks.totalStudyDays >= 2), progress: pct(streaks.totalStudyDays, 2) },
    { id: 'wk-up', title: 'Weekly Improvement', requirement: 'Beat last week (equiv. days)', unlocked: hasWeeklyImprovement, progress: hasWeeklyImprovement ? 100 : 0 },
  ];

  // Guarantee unique stable IDs — zero duplicate cards ever rendered
  const seen = new Set<string>();
  return raw.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function calculateMostQuestionsInOneDay(
  sessions: StudySession[],
  todayKey: string = toDateKey(Date.now())
): { dateKey: string; count: number } | null {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    if (!hasNumericQuestionCount(s) || s.questionsSolved! <= 0) continue;
    const dk = toDateKey(s.startTime);
    if (dk > todayKey) continue;
    byDay.set(dk, (byDay.get(dk) || 0) + s.questionsSolved!);
  }
  let best: { dateKey: string; count: number } | null = null;
  for (const [dateKey, count] of byDay.entries()) {
    if (!best || count > best.count) best = { dateKey, count };
  }
  return best;
}
