import { SplitSegment, StudySession, Subject } from '../types';
import {
  addDays,
  diffDays,
  formatDayName,
  formatDuration,
  formatMonthShort,
  getMonthEnd,
  getMonthStart,
  getWeekEnd,
  getWeekStart,
  getYearEnd,
  getYearStart,
  listDateKeys,
  MS_PER_HOUR,
  parseDateKey,
  splitAllSessionsByDay,
  toDateKey,
} from './dateUtils';

export interface HeatmapCell {
  dateKey: string;
  durationMs: number;
  hours: number;
  level: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  sessionCount: number;
}

/**
 * EXACT heatmap intensity boundaries per specification:
 * 0h -> 0 (Almost black)
 * >0 and <1h -> 1 (Very faint grey)
 * 1h to <2h -> 2 (Light grey)
 * 2h to <4h -> 3 (Medium grey)
 * 4h to <6h -> 4 (Brighter grey)
 * 6h to <8h -> 5 (Near white)
 * >=8h -> 6 (White with subtle glow)
 */
export function getHeatmapLevel(durationMs: number): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  if (durationMs <= 0) return 0;
  const hours = durationMs / MS_PER_HOUR;
  if (hours < 1) return 1;
  if (hours < 2) return 2;
  if (hours < 4) return 3;
  if (hours < 6) return 4;
  if (hours < 8) return 5;
  return 6;
}

export function buildDailyTotalsMap(
  segments: SplitSegment[],
  filterSubjectIds?: Set<string>
): Map<string, { durationMs: number; sessionIds: Set<string>; bySubject: Map<string, number>; byTopic: Map<string, number> }> {
  const map = new Map<
    string,
    { durationMs: number; sessionIds: Set<string>; bySubject: Map<string, number>; byTopic: Map<string, number> }
  >();

  for (const seg of segments) {
    if (filterSubjectIds && !filterSubjectIds.has(seg.subjectId)) continue;
    let entry = map.get(seg.dateKey);
    if (!entry) {
      entry = { durationMs: 0, sessionIds: new Set(), bySubject: new Map(), byTopic: new Map() };
      map.set(seg.dateKey, entry);
    }
    entry.durationMs += seg.durationMs;
    entry.sessionIds.add(seg.sessionId);
    entry.bySubject.set(seg.subjectId, (entry.bySubject.get(seg.subjectId) || 0) + seg.durationMs);
    const topicKey = `${seg.subjectName} · ${seg.topicName}`;
    entry.byTopic.set(topicKey, (entry.byTopic.get(topicKey) || 0) + seg.durationMs);
  }
  return map;
}

export function buildYearHeatmap(
  sessions: StudySession[],
  year: number
): { weeks: (HeatmapCell | null)[][]; totalMs: number; activeDays: number; monthLabels: { label: string; colIndex: number }[] } {
  const segments = splitAllSessionsByDay(sessions);
  const dailyMap = buildDailyTotalsMap(segments);
  const startKey = getYearStart(year);
  const endKey = getYearEnd(year);
  const allDays = listDateKeys(startKey, endKey);

  // Align columns to Monday-Sunday weeks
  const startDay = parseDateKey(startKey).getDay(); // 0=Sun..6=Sat
  const leadingNulls = startDay === 0 ? 6 : startDay - 1;

  const flat: (HeatmapCell | null)[] = Array(leadingNulls).fill(null);
  let totalMs = 0;
  let activeDays = 0;

  for (const dateKey of allDays) {
    const entry = dailyMap.get(dateKey);
    const durationMs = entry?.durationMs ?? 0;
    if (durationMs > 0) activeDays++;
    totalMs += durationMs;
    flat.push({
      dateKey,
      durationMs,
      hours: durationMs / MS_PER_HOUR,
      level: getHeatmapLevel(durationMs),
      sessionCount: entry?.sessionIds.size ?? 0,
    });
  }

  while (flat.length % 7 !== 0) {
    flat.push(null);
  }

  const weeks: (HeatmapCell | null)[][] = [];
  const monthLabels: { label: string; colIndex: number }[] = [];
  let lastMonth = -1;

  for (let i = 0; i < flat.length; i += 7) {
    const col = flat.slice(i, i + 7);
    weeks.push(col);
    const firstReal = col.find((c): c is HeatmapCell => c !== null);
    if (firstReal) {
      const m = parseDateKey(firstReal.dateKey).getMonth();
      if (m !== lastMonth) {
        monthLabels.push({ label: formatMonthShort(m), colIndex: weeks.length - 1 });
        lastMonth = m;
      }
    }
  }

  return { weeks, totalMs, activeDays, monthLabels };
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalStudyDays: number;
}

/**
 * Streak calculation per specification:
 * - A study day is a calendar day with at least one valid focused study session (>0 ms).
 * - Current streak counts consecutive study days ending today, or yesterday if today has not yet had a session.
 * - Longest streak is the highest historical number of consecutive study days.
 * - Does NOT count future dates.
 * - Uses device's local calendar date consistently.
 */
export function calculateStreaks(sessions: StudySession[], todayKey: string = toDateKey(Date.now())): StreakStats {
  const segments = splitAllSessionsByDay(sessions);
  const activeDaySet = new Set<string>();
  for (const seg of segments) {
    if (seg.durationMs > 0 && seg.dateKey <= todayKey) {
      activeDaySet.add(seg.dateKey);
    }
  }

  if (activeDaySet.size === 0) {
    return { currentStreak: 0, longestStreak: 0, totalStudyDays: 0 };
  }

  // Current streak
  let currentStreak = 0;
  let cursor = activeDaySet.has(todayKey) ? todayKey : addDays(todayKey, -1);
  if (activeDaySet.has(cursor)) {
    while (activeDaySet.has(cursor)) {
      currentStreak++;
      cursor = addDays(cursor, -1);
    }
  }

  // Longest streak
  const sortedDays = Array.from(activeDaySet).sort();
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedDays.length; i++) {
    if (diffDays(sortedDays[i - 1], sortedDays[i]) === 1) {
      run++;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  return {
    currentStreak,
    longestStreak,
    totalStudyDays: activeDaySet.size,
  };
}

export interface SubjectBreakdownItem {
  subjectId: string;
  subjectName: string;
  isCoreCat: boolean;
  durationMs: number;
  hours: number;
  percentage: number;
  sessionCount: number;
  avgSessionMs: number;
}

export function calculateSubjectBreakdown(
  sessions: StudySession[],
  subjects: Subject[],
  startKey?: string,
  endKey?: string,
  selectedSubjectIds?: Set<string>
): SubjectBreakdownItem[] {
  const segments = splitAllSessionsByDay(sessions).filter((seg) => {
    if (startKey && seg.dateKey < startKey) return false;
    if (endKey && seg.dateKey > endKey) return false;
    if (selectedSubjectIds && !selectedSubjectIds.has(seg.subjectId)) return false;
    return true;
  });

  const totals = new Map<string, { name: string; durationMs: number; sessionIds: Set<string>; isCoreCat: boolean }>();
  const subjectMeta = new Map(subjects.map((s) => [s.id, s]));

  let grandTotal = 0;
  for (const seg of segments) {
    grandTotal += seg.durationMs;
    let item = totals.get(seg.subjectId);
    if (!item) {
      const meta = subjectMeta.get(seg.subjectId);
      item = {
        name: meta?.name ?? seg.subjectName,
        durationMs: 0,
        sessionIds: new Set(),
        isCoreCat: meta?.isCoreCat ?? false,
      };
      totals.set(seg.subjectId, item);
    }
    item.durationMs += seg.durationMs;
    item.sessionIds.add(seg.sessionId);
  }

  return Array.from(totals.entries())
    .map(([subjectId, data]) => {
      const sessionCount = data.sessionIds.size;
      return {
        subjectId,
        subjectName: data.name,
        isCoreCat: data.isCoreCat,
        durationMs: data.durationMs,
        hours: data.durationMs / MS_PER_HOUR,
        percentage: grandTotal > 0 ? (data.durationMs / grandTotal) * 100 : 0,
        sessionCount,
        avgSessionMs: sessionCount > 0 ? data.durationMs / sessionCount : 0,
      };
    })
    .sort((a, b) => b.durationMs - a.durationMs);
}

export interface RangeTotals {
  totalMs: number;
  sessionCount: number;
  activeDays: number;
  avgDailyMs: number;
  avgSessionMs: number;
  bestDay: { dateKey: string; durationMs: number } | null;
  lowestDay: { dateKey: string; durationMs: number } | null;
}

export function calculateRangeTotals(
  sessions: StudySession[],
  startKey: string,
  endKey: string,
  selectedSubjectIds?: Set<string>
): RangeTotals {
  const segments = splitAllSessionsByDay(sessions).filter((seg) => {
    if (seg.dateKey < startKey || seg.dateKey > endKey) return false;
    if (selectedSubjectIds && !selectedSubjectIds.has(seg.subjectId)) return false;
    return true;
  });

  const dailyMap = buildDailyTotalsMap(segments);
  const allDays = listDateKeys(startKey, endKey);
  const totalDays = Math.max(1, allDays.length);

  let totalMs = 0;
  const uniqueSessions = new Set<string>();
  let bestDay: { dateKey: string; durationMs: number } | null = null;
  let lowestDay: { dateKey: string; durationMs: number } | null = null;

  for (const key of allDays) {
    const dur = dailyMap.get(key)?.durationMs ?? 0;
    totalMs += dur;
    const entry = dailyMap.get(key);
    if (entry) entry.sessionIds.forEach((id) => uniqueSessions.add(id));

    if (!bestDay || dur > bestDay.durationMs) {
      bestDay = { dateKey: key, durationMs: dur };
    }
    if (!lowestDay || dur < lowestDay.durationMs) {
      lowestDay = { dateKey: key, durationMs: dur };
    }
  }

  return {
    totalMs,
    sessionCount: uniqueSessions.size,
    activeDays: dailyMap.size,
    avgDailyMs: totalMs / totalDays,
    avgSessionMs: uniqueSessions.size > 0 ? totalMs / uniqueSessions.size : 0,
    bestDay: bestDay && bestDay.durationMs > 0 ? bestDay : null,
    lowestDay: uniqueSessions.size > 0 ? lowestDay : null,
  };
}

export function calculatePercentChange(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return ((current - previous) / previous) * 100;
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  durationMs: number;
  hours: number;
  sessionCount: number;
}

export function buildDailySeries(
  sessions: StudySession[],
  startKey: string,
  endKey: string,
  selectedSubjectIds?: Set<string>
): DailySeriesPoint[] {
  const segments = splitAllSessionsByDay(sessions);
  const dailyMap = buildDailyTotalsMap(segments, selectedSubjectIds);
  const keys = listDateKeys(startKey, endKey);

  return keys.map((dateKey) => {
    const entry = dailyMap.get(dateKey);
    const d = parseDateKey(dateKey);
    const weekday = d.toLocaleDateString([], { weekday: 'short' });
    const durationMs = entry?.durationMs ?? 0;
    return {
      dateKey,
      label: keys.length <= 7 ? weekday : `${d.getDate()}`,
      durationMs,
      hours: Number((durationMs / MS_PER_HOUR).toFixed(2)),
      sessionCount: entry?.sessionIds.size ?? 0,
    };
  });
}

export interface WeeklyComparisonPoint {
  weekStart: string;
  weekEnd: string;
  label: string;
  durationMs: number;
  hours: number;
  activeDays: number;
  isIncomplete: boolean;
}

export function buildWeeklySeries(
  sessions: StudySession[],
  numWeeks: number,
  todayKey: string,
  selectedSubjectIds?: Set<string>
): WeeklyComparisonPoint[] {
  const segments = splitAllSessionsByDay(sessions);
  const dailyMap = buildDailyTotalsMap(segments, selectedSubjectIds);
  const thisWeekStart = getWeekStart(todayKey);

  const result: WeeklyComparisonPoint[] = [];
  for (let i = numWeeks - 1; i >= 0; i--) {
    const wStart = addDays(thisWeekStart, -7 * i);
    const wEnd = getWeekEnd(wStart);
    const isIncomplete = wEnd > todayKey;
    const effectiveEnd = isIncomplete ? todayKey : wEnd;

    let durationMs = 0;
    let activeDays = 0;
    for (const key of listDateKeys(wStart, effectiveEnd)) {
      const d = dailyMap.get(key)?.durationMs ?? 0;
      if (d > 0) activeDays++;
      durationMs += d;
    }

    const d = parseDateKey(wStart);
    const label = `${d.getDate()} ${formatMonthShort(d.getMonth())}${isIncomplete ? '*' : ''}`;
    result.push({
      weekStart: wStart,
      weekEnd: wEnd,
      label,
      durationMs,
      hours: Number((durationMs / MS_PER_HOUR).toFixed(2)),
      activeDays,
      isIncomplete,
    });
  }
  return result;
}

export interface MonthlySeriesPoint {
  monthIndex: number;
  monthKey: string; // YYYY-MM
  label: string;
  durationMs: number;
  hours: number;
  activeDays: number;
  avgDailyMs: number;
  bestDay: { dateKey: string; durationMs: number } | null;
}

export function buildMonthlySeries(
  sessions: StudySession[],
  year: number,
  todayKey: string,
  selectedSubjectIds?: Set<string>
): MonthlySeriesPoint[] {
  const segments = splitAllSessionsByDay(sessions);
  const dailyMap = buildDailyTotalsMap(segments, selectedSubjectIds);
  const result: MonthlySeriesPoint[] = [];

  for (let m = 0; m < 12; m++) {
    const monthStart = toDateKey(new Date(year, m, 1));
    const monthEnd = getMonthEnd(monthStart);
    const monthKey = monthStart.slice(0, 7);
    const days = listDateKeys(monthStart, monthEnd);
    const elapsedDays =
      monthStart > todayKey ? 0 : monthEnd > todayKey ? listDateKeys(monthStart, todayKey).length : days.length;

    let durationMs = 0;
    let activeDays = 0;
    let bestDay: { dateKey: string; durationMs: number } | null = null;

    for (const key of days) {
      const dur = dailyMap.get(key)?.durationMs ?? 0;
      if (dur > 0) activeDays++;
      durationMs += dur;
      if (dur > 0 && (!bestDay || dur > bestDay.durationMs)) {
        bestDay = { dateKey: key, durationMs: dur };
      }
    }

    result.push({
      monthIndex: m,
      monthKey,
      label: formatMonthShort(m),
      durationMs,
      hours: Number((durationMs / MS_PER_HOUR).toFixed(2)),
      activeDays,
      avgDailyMs: elapsedDays > 0 ? durationMs / elapsedDays : 0,
      bestDay,
    });
  }

  return result;
}

export interface PersonalRecords {
  longestSession: StudySession | null;
  bestDay: { dateKey: string; durationMs: number } | null;
  bestWeek: { weekStart: string; weekEnd: string; durationMs: number } | null;
  bestMonth: { monthKey: string; durationMs: number } | null;
  mostProductiveSubject: { subjectName: string; durationMs: number } | null;
  mostSessionsInOneDay: { dateKey: string; count: number } | null;
  mostConsistentWeek: { weekStart: string; weekEnd: string; activeDays: number; durationMs: number } | null;
}

/**
 * Calculate all personal records.
 * Most consistent week = week with the highest number of days with >=1 valid focused session;
 * ties broken by higher total focused hours.
 */
export function calculatePersonalRecords(
  sessions: StudySession[],
  subjects: Subject[],
  todayKey: string = toDateKey(Date.now())
): PersonalRecords {
  const validSessions = sessions.filter((s) => s.focusedDurationMs > 0);
  if (validSessions.length === 0) {
    return {
      longestSession: null,
      bestDay: null,
      bestWeek: null,
      bestMonth: null,
      mostProductiveSubject: null,
      mostSessionsInOneDay: null,
      mostConsistentWeek: null,
    };
  }

  const segments = splitAllSessionsByDay(validSessions).filter((seg) => seg.dateKey <= todayKey);
  const dailyMap = buildDailyTotalsMap(segments);

  // Longest session
  let longestSession = validSessions[0];
  for (const s of validSessions) {
    if (s.focusedDurationMs > longestSession.focusedDurationMs) longestSession = s;
  }

  // Best day & Most sessions in one day
  let bestDay: { dateKey: string; durationMs: number } | null = null;
  let mostSessionsInOneDay: { dateKey: string; count: number } | null = null;
  const weekTotals = new Map<string, { durationMs: number; activeDays: Set<string> }>();
  const monthTotals = new Map<string, number>();

  for (const [dateKey, data] of dailyMap.entries()) {
    if (!bestDay || data.durationMs > bestDay.durationMs) {
      bestDay = { dateKey, durationMs: data.durationMs };
    }
    const cnt = data.sessionIds.size;
    if (!mostSessionsInOneDay || cnt > mostSessionsInOneDay.count) {
      mostSessionsInOneDay = { dateKey, count: cnt };
    }

    const wStart = getWeekStart(dateKey);
    let wEntry = weekTotals.get(wStart);
    if (!wEntry) {
      wEntry = { durationMs: 0, activeDays: new Set() };
      weekTotals.set(wStart, wEntry);
    }
    wEntry.durationMs += data.durationMs;
    if (data.durationMs > 0) wEntry.activeDays.add(dateKey);

    const mKey = dateKey.slice(0, 7);
    monthTotals.set(mKey, (monthTotals.get(mKey) || 0) + data.durationMs);
  }

  // Best week & Most consistent week
  let bestWeek: { weekStart: string; weekEnd: string; durationMs: number } | null = null;
  let mostConsistentWeek: { weekStart: string; weekEnd: string; activeDays: number; durationMs: number } | null = null;

  for (const [wStart, data] of weekTotals.entries()) {
    const wEnd = getWeekEnd(wStart);
    if (!bestWeek || data.durationMs > bestWeek.durationMs) {
      bestWeek = { weekStart: wStart, weekEnd: wEnd, durationMs: data.durationMs };
    }
    const activeDays = data.activeDays.size;
    if (
      !mostConsistentWeek ||
      activeDays > mostConsistentWeek.activeDays ||
      (activeDays === mostConsistentWeek.activeDays && data.durationMs > mostConsistentWeek.durationMs)
    ) {
      mostConsistentWeek = { weekStart: wStart, weekEnd: wEnd, activeDays, durationMs: data.durationMs };
    }
  }

  // Best month
  let bestMonth: { monthKey: string; durationMs: number } | null = null;
  for (const [monthKey, durationMs] of monthTotals.entries()) {
    if (!bestMonth || durationMs > bestMonth.durationMs) {
      bestMonth = { monthKey, durationMs };
    }
  }

  // Most productive subject
  const subjectBreakdown = calculateSubjectBreakdown(validSessions, subjects);
  const mostProductiveSubject =
    subjectBreakdown.length > 0
      ? { subjectName: subjectBreakdown[0].subjectName, durationMs: subjectBreakdown[0].durationMs }
      : null;

  return {
    longestSession,
    bestDay,
    bestWeek,
    bestMonth,
    mostProductiveSubject,
    mostSessionsInOneDay,
    mostConsistentWeek,
  };
}

export interface Milestone {
  id: string;
  title: string;
  category: 'sessions' | 'hours' | 'streak';
  requirementLabel: string;
  unlocked: boolean;
  progress: number; // 0..100
}

export function calculateMilestones(
  totalMs: number,
  totalSessions: number,
  longestStreak: number
): Milestone[] {
  const totalHours = totalMs / MS_PER_HOUR;
  const pct = (val: number, target: number) => Math.min(100, Math.round((val / target) * 100));

  const defs: { id: string; title: string; category: Milestone['category']; target: number; current: number; req: string }[] = [
    { id: 'first-session', title: 'First Session', category: 'sessions', target: 1, current: totalSessions, req: '1 session' },
    { id: '10h', title: '10 Hours', category: 'hours', target: 10, current: totalHours, req: '10h focused' },
    { id: '50h', title: '50 Hours', category: 'hours', target: 50, current: totalHours, req: '50h focused' },
    { id: '100h', title: '100 Hours', category: 'hours', target: 100, current: totalHours, req: '100h focused' },
    { id: '250h', title: '250 Hours', category: 'hours', target: 250, current: totalHours, req: '250h focused' },
    { id: '500h', title: '500 Hours', category: 'hours', target: 500, current: totalHours, req: '500h focused' },
    { id: '1000h', title: '1,000 Hours', category: 'hours', target: 1000, current: totalHours, req: '1,000h focused' },
    { id: '7d-streak', title: '7-Day Streak', category: 'streak', target: 7, current: longestStreak, req: '7 consecutive days' },
    { id: '30d-streak', title: '30-Day Streak', category: 'streak', target: 30, current: longestStreak, req: '30 consecutive days' },
    { id: '100d-streak', title: '100-Day Streak', category: 'streak', target: 100, current: longestStreak, req: '100 consecutive days' },
  ];

  return defs.map((d) => ({
    id: d.id,
    title: d.title,
    category: d.category,
    requirementLabel: d.req,
    unlocked: d.current >= d.target,
    progress: pct(d.current, d.target),
  }));
}

/**
 * Transparent data-driven insights. Only returned when sufficient real data exists.
 */
export function generateInsights(
  sessions: StudySession[],
  subjects: Subject[],
  todayKey: string = toDateKey(Date.now())
): string[] {
  const valid = sessions.filter((s) => s.focusedDurationMs > 0);
  if (valid.length === 0) return [];

  const insights: string[] = [];

  // 1. This week vs equivalent days last week
  const thisWeekStart = getWeekStart(todayKey);
  const daysElapsed = diffDays(thisWeekStart, todayKey);
  const lastWeekStart = addDays(thisWeekStart, -7);
  const lastWeekEquivEnd = addDays(lastWeekStart, daysElapsed);

  const thisWeek = calculateRangeTotals(valid, thisWeekStart, todayKey);
  const lastWeekEquiv = calculateRangeTotals(valid, lastWeekStart, lastWeekEquivEnd);

  if (thisWeek.totalMs > 0 && lastWeekEquiv.totalMs > 0) {
    const pct = calculatePercentChange(thisWeek.totalMs, lastWeekEquiv.totalMs);
    if (pct !== null && Math.abs(pct) >= 1) {
      const dir = pct > 0 ? 'more' : 'less';
      insights.push(`You studied ${Math.abs(Math.round(pct))}% ${dir} so far this week than the same days last week.`);
    }
  }

  // 2. Top subject share
  const breakdown = calculateSubjectBreakdown(valid, subjects);
  if (breakdown.length > 0 && breakdown[0].durationMs > 0) {
    const top = breakdown[0];
    insights.push(`${top.subjectName} received ${Math.round(top.percentage)}% of your total study time.`);
  }

  // 3. Longest session
  const records = calculatePersonalRecords(valid, subjects, todayKey);
  if (records.longestSession) {
    insights.push(`Your longest focused session was ${formatDuration(records.longestSession.focusedDurationMs)}.`);
  }

  // 4. Best weekday (only with at least 3 distinct study days)
  const segments = splitAllSessionsByDay(valid).filter((seg) => seg.dateKey <= todayKey);
  const dailyMap = buildDailyTotalsMap(segments);
  if (dailyMap.size >= 3) {
    const weekdayTotals = new Map<number, number>();
    for (const [dateKey, data] of dailyMap.entries()) {
      const wd = parseDateKey(dateKey).getDay();
      weekdayTotals.set(wd, (weekdayTotals.get(wd) || 0) + data.durationMs);
    }
    let bestWd = -1;
    let bestWdMs = 0;
    for (const [wd, ms] of weekdayTotals.entries()) {
      if (ms > bestWdMs) {
        bestWd = wd;
        bestWdMs = ms;
      }
    }
    if (bestWd >= 0 && records.bestDay) {
      const dayName = formatDayName(toDateKey(new Date(2026, 0, 4 + bestWd)));
      insights.push(`Your highest-volume day of the week is ${dayName}.`);
    }
  }

  // 5. Average daily study time vs previous month
  const curMonthStart = getMonthStart(todayKey);
  const curMonthDays = diffDays(curMonthStart, todayKey) + 1;
  const prevMonthDate = parseDateKey(curMonthStart);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStart = toDateKey(prevMonthDate);
  const prevMonthEnd = getMonthEnd(prevMonthStart);

  const curMonth = calculateRangeTotals(valid, curMonthStart, todayKey);
  const prevMonth = calculateRangeTotals(valid, prevMonthStart, prevMonthEnd);
  if (curMonthDays >= 2 && curMonth.totalMs > 0 && prevMonth.totalMs > 0) {
    if (curMonth.avgDailyMs > prevMonth.avgDailyMs) {
      insights.push(
        `Your daily average increased from ${formatDuration(prevMonth.avgDailyMs)} last month to ${formatDuration(curMonth.avgDailyMs)} this month.`
      );
    } else if (curMonth.avgDailyMs < prevMonth.avgDailyMs) {
      insights.push(
        `Your daily average is ${formatDuration(curMonth.avgDailyMs)} this month compared to ${formatDuration(prevMonth.avgDailyMs)} last month.`
      );
    }
  }

  return insights;
}
