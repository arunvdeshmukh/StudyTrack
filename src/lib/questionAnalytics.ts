import { StudyMode, StudySession, Subject } from '../types';
import {
  addDays,
  formatMonthShort,
  getMonthEnd,
  getWeekEnd,
  getWeekStart,
  listDateKeys,
  MS_PER_HOUR,
  parseDateKey,
  splitSessionByDay,
  toDateKey,
} from './dateUtils';

export function getEffectiveStudyMode(session: StudySession): StudyMode {
  return session.studyMode === 'passive' ? 'passive' : 'active';
}

/** Strict numeric check: null / undefined means N/A and is NOT treated as 0 */
export function hasNumericQuestionCount(session: StudySession): boolean {
  return typeof session.questionsSolved === 'number' && Number.isFinite(session.questionsSolved) && session.questionsSolved >= 0;
}

export interface ModeAndQuestionSummary {
  activeMs: number;
  passiveMs: number;
  activeSharePct: number;
  passiveSharePct: number;
  totalQuestions: number;
  sessionsWithQuestions: number;
  sessionsWithNA: number;
  questionsPerActiveHour: number | null;
  bySubject: {
    subjectId: string;
    subjectName: string;
    questions: number;
    activeMs: number;
    passiveMs: number;
    qPerActiveHour: number | null;
  }[];
  byTopic: {
    key: string;
    subjectName: string;
    topicName: string;
    questions: number;
    activeMs: number;
  }[];
  accuracy: {
    hasData: boolean;
    attempted: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    accuracyPct: number | null;
  };
}

/**
 * Computes Active vs Passive study time and Question-solving metrics strictly from real records.
 * Midnight-split segments are used for duration attribution; question counts are attributed to the
 * session's local start date so totals are never double-counted.
 */
export function calculateModeAndQuestionSummary(
  sessions: StudySession[],
  subjects: Subject[],
  startKey: string,
  endKey: string,
  selectedSubjectIds?: Set<string>
): ModeAndQuestionSummary {
  const subjectNames = new Map(subjects.map((s) => [s.id, s.name]));
  const subMap = new Map<string, { name: string; questions: number; activeMs: number; passiveMs: number }>();
  const topMap = new Map<string, { subjectName: string; topicName: string; questions: number; activeMs: number }>();

  let activeMs = 0;
  let passiveMs = 0;
  let totalQuestions = 0;
  let sessionsWithQuestions = 0;
  let sessionsWithNA = 0;

  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;
  let hasAccuracy = false;

  for (const s of sessions) {
    if (selectedSubjectIds && !selectedSubjectIds.has(s.subjectId)) continue;
    const mode = getEffectiveStudyMode(s);
    const subName = subjectNames.get(s.subjectId) ?? s.subjectName;

    // 1. Duration split accurately across midnight
    const segs = splitSessionByDay(s);
    for (const seg of segs) {
      if (seg.dateKey < startKey || seg.dateKey > endKey) continue;
      if (mode === 'passive') passiveMs += seg.durationMs;
      else activeMs += seg.durationMs;

      let sEntry = subMap.get(s.subjectId);
      if (!sEntry) {
        sEntry = { name: subName, questions: 0, activeMs: 0, passiveMs: 0 };
        subMap.set(s.subjectId, sEntry);
      }
      if (mode === 'passive') sEntry.passiveMs += seg.durationMs;
      else sEntry.activeMs += seg.durationMs;

      if (mode === 'active') {
        const tk = `${s.subjectId}::${s.topicName}`;
        let tEntry = topMap.get(tk);
        if (!tEntry) {
          tEntry = { subjectName: subName, topicName: s.topicName, questions: 0, activeMs: 0 };
          topMap.set(tk, tEntry);
        }
        tEntry.activeMs += seg.durationMs;
      }
    }

    // 2. Question counts attributed once per session on its local start date
    const startKeyOfSession = toDateKey(s.startTime);
    if (startKeyOfSession >= startKey && startKeyOfSession <= endKey) {
      if (hasNumericQuestionCount(s)) {
        const q = s.questionsSolved!;
        totalQuestions += q;
        sessionsWithQuestions += 1;

        let sEntry = subMap.get(s.subjectId);
        if (!sEntry) {
          sEntry = { name: subName, questions: 0, activeMs: 0, passiveMs: 0 };
          subMap.set(s.subjectId, sEntry);
        }
        sEntry.questions += q;

        const tk = `${s.subjectId}::${s.topicName}`;
        let tEntry = topMap.get(tk);
        if (!tEntry) {
          tEntry = { subjectName: subName, topicName: s.topicName, questions: 0, activeMs: 0 };
          topMap.set(tk, tEntry);
        }
        tEntry.questions += q;
      } else {
        sessionsWithNA += 1;
      }

      if (s.accuracy && typeof s.accuracy.attempted === 'number' && s.accuracy.attempted > 0) {
        hasAccuracy = true;
        attempted += s.accuracy.attempted;
        correct += s.accuracy.correct ?? 0;
        incorrect += s.accuracy.incorrect ?? 0;
        unattempted += s.accuracy.unattempted ?? 0;
      }
    }
  }

  const totalDur = activeMs + passiveMs;
  const activeHours = activeMs / MS_PER_HOUR;

  const bySubject = Array.from(subMap.entries())
    .map(([subjectId, data]) => {
      const sActiveHrs = data.activeMs / MS_PER_HOUR;
      return {
        subjectId,
        subjectName: data.name,
        questions: data.questions,
        activeMs: data.activeMs,
        passiveMs: data.passiveMs,
        qPerActiveHour: sActiveHrs > 0 && data.questions > 0 ? data.questions / sActiveHrs : null,
      };
    })
    .sort((a, b) => b.questions - a.questions || b.activeMs + b.passiveMs - (a.activeMs + a.passiveMs));

  const byTopic = Array.from(topMap.entries())
    .map(([key, data]) => ({ key, ...data }))
    .filter((t) => t.questions > 0)
    .sort((a, b) => b.questions - a.questions);

  return {
    activeMs,
    passiveMs,
    activeSharePct: totalDur > 0 ? (activeMs / totalDur) * 100 : 0,
    passiveSharePct: totalDur > 0 ? (passiveMs / totalDur) * 100 : 0,
    totalQuestions,
    sessionsWithQuestions,
    sessionsWithNA,
    questionsPerActiveHour: activeHours > 0 && sessionsWithQuestions > 0 ? totalQuestions / activeHours : null,
    bySubject,
    byTopic,
    accuracy: {
      hasData: hasAccuracy,
      attempted,
      correct,
      incorrect,
      unattempted,
      accuracyPct: hasAccuracy && attempted > 0 ? (correct / attempted) * 100 : null,
    },
  };
}

export interface QuestionTrendPoint {
  label: string;
  questions: number;
  activeHours: number;
  passiveHours: number;
  qPerHour: number;
}

export function buildDailyQuestionSeries(
  sessions: StudySession[],
  startKey: string,
  endKey: string,
  selectedSubjectIds?: Set<string>
): QuestionTrendPoint[] {
  const keys = listDateKeys(startKey, endKey);
  const map = new Map<string, { questions: number; activeMs: number; passiveMs: number }>();
  for (const k of keys) map.set(k, { questions: 0, activeMs: 0, passiveMs: 0 });

  for (const s of sessions) {
    if (selectedSubjectIds && !selectedSubjectIds.has(s.subjectId)) continue;
    const mode = getEffectiveStudyMode(s);
    for (const seg of splitSessionByDay(s)) {
      const bucket = map.get(seg.dateKey);
      if (!bucket) continue;
      if (mode === 'passive') bucket.passiveMs += seg.durationMs;
      else bucket.activeMs += seg.durationMs;
    }
    const sk = toDateKey(s.startTime);
    const qBucket = map.get(sk);
    if (qBucket && hasNumericQuestionCount(s)) {
      qBucket.questions += s.questionsSolved!;
    }
  }

  return keys.map((dateKey) => {
    const b = map.get(dateKey)!;
    const d = parseDateKey(dateKey);
    const activeHours = b.activeMs / MS_PER_HOUR;
    return {
      label: keys.length <= 7 ? d.toLocaleDateString([], { weekday: 'short' }) : String(d.getDate()),
      questions: b.questions,
      activeHours: Number(activeHours.toFixed(2)),
      passiveHours: Number((b.passiveMs / MS_PER_HOUR).toFixed(2)),
      qPerHour: activeHours > 0 ? Number((b.questions / activeHours).toFixed(1)) : 0,
    };
  });
}

export function buildWeeklyQuestionSeries(
  sessions: StudySession[],
  numWeeks: number,
  todayKey: string,
  selectedSubjectIds?: Set<string>
): QuestionTrendPoint[] {
  const thisMon = getWeekStart(todayKey);
  const result: QuestionTrendPoint[] = [];
  for (let i = numWeeks - 1; i >= 0; i--) {
    const wStart = addDays(thisMon, -7 * i);
    const wEnd = getWeekEnd(wStart);
    const effEnd = wEnd > todayKey ? todayKey : wEnd;
    const sum = calculateModeAndQuestionSummary(sessions, [], wStart, effEnd, selectedSubjectIds);
    const d = parseDateKey(wStart);
    const activeHours = sum.activeMs / MS_PER_HOUR;
    result.push({
      label: `${d.getDate()} ${formatMonthShort(d.getMonth())}${wEnd > todayKey ? '*' : ''}`,
      questions: sum.totalQuestions,
      activeHours: Number(activeHours.toFixed(2)),
      passiveHours: Number((sum.passiveMs / MS_PER_HOUR).toFixed(2)),
      qPerHour: activeHours > 0 ? Number((sum.totalQuestions / activeHours).toFixed(1)) : 0,
    });
  }
  return result;
}

export function buildMonthlyQuestionSeries(
  sessions: StudySession[],
  year: number,
  selectedSubjectIds?: Set<string>
): QuestionTrendPoint[] {
  const result: QuestionTrendPoint[] = [];
  for (let m = 0; m < 12; m++) {
    const mStart = toDateKey(new Date(year, m, 1));
    const mEnd = getMonthEnd(mStart);
    const sum = calculateModeAndQuestionSummary(sessions, [], mStart, mEnd, selectedSubjectIds);
    const activeHours = sum.activeMs / MS_PER_HOUR;
    result.push({
      label: formatMonthShort(m),
      questions: sum.totalQuestions,
      activeHours: Number(activeHours.toFixed(2)),
      passiveHours: Number((sum.passiveMs / MS_PER_HOUR).toFixed(2)),
      qPerHour: activeHours > 0 ? Number((sum.totalQuestions / activeHours).toFixed(1)) : 0,
    });
  }
  return result;
}
