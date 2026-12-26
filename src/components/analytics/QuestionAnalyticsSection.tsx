import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatDuration } from '../../lib/dateUtils';
import {
  buildDailyQuestionSeries,
  buildMonthlyQuestionSeries,
  buildWeeklyQuestionSeries,
  calculateModeAndQuestionSummary,
} from '../../lib/questionAnalytics';
import { StudySession, Subject } from '../../types';

interface QuestionAnalyticsSectionProps {
  sessions: StudySession[];
  subjects: Subject[];
  rangeStart: string;
  rangeEnd: string;
  rangeLabel: string;
  todayKey: string;
  selectedYear: number;
  selectedSubjectIds: Set<string>;
}

const TrendTooltip: React.FC<{ active?: boolean; payload?: { name: string; value: number }[]; label?: string }> = ({
  active,
  payload,
  label,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="px-3 py-2 rounded-lg bg-bg-elevated border border-border-strong text-xs shadow-lg">
      <p className="font-medium text-text-primary">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="text-text-secondary tabular-nums mt-0.5">
          {p.name}: {p.value}
        </p>
      ))}
    </div>
  );
};

export const QuestionAnalyticsSection: React.FC<QuestionAnalyticsSectionProps> = ({
  sessions,
  subjects,
  rangeStart,
  rangeEnd,
  rangeLabel,
  todayKey,
  selectedYear,
  selectedSubjectIds,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const summary = useMemo(
    () => calculateModeAndQuestionSummary(sessions, subjects, rangeStart, rangeEnd, selectedSubjectIds),
    [sessions, subjects, rangeStart, rangeEnd, selectedSubjectIds]
  );

  const trendSeries = useMemo(() => {
    if (trendMode === 'daily') {
      return buildDailyQuestionSeries(sessions, rangeStart, rangeEnd, selectedSubjectIds);
    }
    if (trendMode === 'weekly') {
      return buildWeeklyQuestionSeries(sessions, 8, todayKey, selectedSubjectIds);
    }
    return buildMonthlyQuestionSeries(sessions, selectedYear, selectedSubjectIds);
  }, [trendMode, sessions, rangeStart, rangeEnd, todayKey, selectedYear, selectedSubjectIds]);

  const totalDur = summary.activeMs + summary.passiveMs;

  return (
    <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">
            Active / Passive &amp; Questions
          </h2>
          <p className="text-[11px] text-text-muted mt-0.5">{rangeLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border-subtle text-[11px] text-text-secondary hover:text-text-primary pressable"
        >
          {expanded ? 'Less' : 'Details'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Compact Active vs Passive split bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] tabular-nums">
          <span className="text-text-primary font-medium">
            Active {formatDuration(summary.activeMs)} ({Math.round(summary.activeSharePct)}%)
          </span>
          <span className="text-text-secondary">
            Passive {formatDuration(summary.passiveMs)} ({Math.round(summary.passiveSharePct)}%)
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-bg-elevated overflow-hidden flex border border-border-subtle">
          {totalDur > 0 && (
            <>
              <div
                className="h-full bg-text-primary transition-all duration-300"
                style={{ width: `${summary.activeSharePct}%` }}
              />
              <div
                className="h-full bg-text-muted/50 transition-all duration-300"
                style={{ width: `${summary.passiveSharePct}%` }}
              />
            </>
          )}
        </div>
      </div>

      {/* Core question metrics */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Questions Solved</p>
          <p className="text-xl font-bold tabular-nums text-text-primary mt-0.5">
            {summary.sessionsWithQuestions > 0 ? summary.totalQuestions : '—'}
          </p>
          <p className="text-[10px] text-text-muted mt-0.5 tabular-nums">
            {summary.sessionsWithQuestions} logged · {summary.sessionsWithNA} N/A
          </p>
        </div>

        <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Q / Active Hour</p>
          <p className="text-xl font-bold tabular-nums text-text-primary mt-0.5">
            {summary.questionsPerActiveHour !== null
              ? summary.questionsPerActiveHour.toFixed(1)
              : '—'}
          </p>
          <p className="text-[10px] text-text-muted mt-0.5">
            Excludes passive &amp; N/A
          </p>
        </div>
      </div>

      {/* Progressive Disclosure: detailed charts & subject/topic tables */}
      {expanded && (
        <div className="space-y-4 pt-2 border-t border-border-subtle animate-fade-in">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Question Trend</span>
            <div className="flex p-0.5 rounded-lg bg-bg-secondary border border-border-subtle">
              {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={`px-2 py-1 rounded text-[10px] font-medium capitalize ${
                    trendMode === m ? 'bg-text-primary text-bg-primary' : 'text-text-muted'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendSeries} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip content={<TrendTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                <Bar dataKey="questions" name="Questions" fill="var(--text-primary)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Active vs Passive by duration */}
          <div>
            <p className="text-[11px] font-medium text-text-secondary mb-2">Active vs Passive Hours</p>
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendSeries} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<TrendTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar dataKey="activeHours" name="Active (h)" stackId="m" fill="#ffffff" isAnimationActive={false} />
                  <Bar dataKey="passiveHours" name="Passive (h)" stackId="m" fill="#52525b" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Subject-wise question table */}
          {summary.bySubject.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-border-subtle">
              <p className="text-[11px] text-text-muted">By Subject</p>
              {summary.bySubject.map((row) => (
                <div key={row.subjectId} className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-text-primary">{row.subjectName}</span>
                  <span className="text-text-secondary">
                    {row.questions} Qs · {formatDuration(row.activeMs)} act
                    {row.qPerActiveHour !== null ? ` · ${row.qPerActiveHour.toFixed(1)}/h` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Topic-wise question leaders */}
          {summary.byTopic.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-border-subtle">
              <p className="text-[11px] text-text-muted">Top Topics by Questions</p>
              {summary.byTopic.slice(0, 6).map((row) => (
                <div key={row.key} className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-text-primary truncate pr-2">
                    {row.subjectName} · {row.topicName}
                  </span>
                  <span className="text-text-secondary shrink-0">{row.questions} Qs</span>
                </div>
              ))}
            </div>
          )}

          {/* Honest future-compatible Accuracy slot */}
          <div className="p-3 rounded-xl bg-bg-secondary border border-dashed border-border-subtle text-[11px] text-text-muted">
            {summary.accuracy.hasData ? (
              <div className="flex items-center justify-between text-text-primary tabular-nums">
                <span>Accuracy ({summary.accuracy.correct}/{summary.accuracy.attempted})</span>
                <span className="font-semibold">
                  {summary.accuracy.accuracyPct?.toFixed(1)}%
                </span>
              </div>
            ) : (
              'Accuracy tracking ready — no attempted/correct records logged yet (never invented from question counts).'
            )}
          </div>
        </div>
      )}
    </section>
  );
};
