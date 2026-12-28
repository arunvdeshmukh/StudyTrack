import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Play,
  Plus,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  calculatePercentChange,
  calculateRangeTotals,
  calculateStreaks,
  calculateSubjectBreakdown,
  generateInsights,
} from '../lib/analytics';
import {
  addDays,
  diffDays,
  formatDuration,
  formatFullDate,
  formatShortDate,
  getWeekStart,
  MS_PER_MINUTE,
} from '../lib/dateUtils';
import { calculateTaskPerformance } from '../lib/plannerAnalytics';
import { calculateModeAndQuestionSummary } from '../lib/questionAnalytics';
import { DAILY_TARGET_OPTIONS } from '../lib/seed';
import { CatCountdownCard } from '../components/CatCountdownCard';
import { ManualSessionModal } from '../components/timer/ManualSessionModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { StudyTrackLogo } from '../components/ui/StudyTrackLogo';

export const HomeScreen: React.FC = () => {
  const {
    todayKey,
    sessions,
    subjects,
    tasks,
    quotes,
    settings,
    activeSession,
    openStartModal,
    setShowActiveTimer,
    setActiveTab,
    setDailyTargetHours,
    getTargetMinutesForDate,
    updateSettings,
  } = useStudy();

  const [showTargetModal, setShowTargetModal] = useState(false);
  const [customTarget, setCustomTarget] = useState(String(settings.dailyTargetHours));
  const [showManualModal, setShowManualModal] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const todayStats = useMemo(
    () => calculateRangeTotals(sessions, todayKey, todayKey),
    [sessions, todayKey]
  );

  const todayModeSummary = useMemo(
    () => calculateModeAndQuestionSummary(sessions, subjects, todayKey, todayKey),
    [sessions, subjects, todayKey]
  );

  const weekStart = useMemo(() => getWeekStart(todayKey), [todayKey]);
  const weekStats = useMemo(
    () => calculateRangeTotals(sessions, weekStart, todayKey),
    [sessions, weekStart, todayKey]
  );

  // Equivalent comparison with last week (no misleading partial-week comparison!)
  const elapsedWeekDays = diffDays(weekStart, todayKey);
  const lastWeekStart = addDays(weekStart, -7);
  const lastWeekEquiv = useMemo(
    () => calculateRangeTotals(sessions, lastWeekStart, addDays(lastWeekStart, elapsedWeekDays)),
    [sessions, lastWeekStart, elapsedWeekDays]
  );
  const weekPctChange = calculatePercentChange(weekStats.totalMs, lastWeekEquiv.totalMs);

  const streaks = useMemo(() => calculateStreaks(sessions, todayKey), [sessions, todayKey]);

  const todayTaskStats = useMemo(
    () => calculateTaskPerformance(tasks, sessions, todayKey, todayKey, todayKey),
    [tasks, sessions, todayKey]
  );

  const subjectDist = useMemo(
    () => calculateSubjectBreakdown(sessions, subjects, weekStart, todayKey),
    [sessions, subjects, weekStart, todayKey]
  );

  const primaryInsight = useMemo(() => {
    const list = generateInsights(sessions, subjects, todayKey);
    return list[0] ?? null;
  }, [sessions, subjects, todayKey]);

  const targetMinutes = getTargetMinutesForDate(todayKey);
  const targetMs = targetMinutes * MS_PER_MINUTE;
  const completionPct = targetMs > 0 ? Math.min(999, Math.round((todayStats.totalMs / targetMs) * 100)) : 0;
  const barPct = Math.min(100, completionPct);

  const todayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.scheduledDate === todayKey && t.status !== 'completed' && t.status !== 'skipped')
      .slice(0, 3);
  }, [tasks, todayKey]);

  const handleSaveCustomTarget = async () => {
    const num = Number(customTarget);
    if (!Number.isFinite(num) || num < 0.5 || num > 20) return;
    await setDailyTargetHours(num);
    setShowTargetModal(false);
  };

  return (
    <div className="space-y-4 pb-6 animate-fade-in">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-2.5">
          <StudyTrackLogo size={32} className="border border-white/10" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text-primary leading-tight">
              StudyTrack
            </h1>
            <p className="text-[10px] uppercase tracking-widest text-text-muted">
              {formatFullDate(todayKey)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowManualModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-border-subtle bg-bg-card text-xs font-medium text-text-secondary hover:text-text-primary hover:border-border-strong pressable"
        >
          <Plus className="w-3.5 h-3.5" />
          Log
        </button>
      </header>

      {/* Primary Hero Card: Today's Effort & Start Study CTA */}
      <section className="p-5 rounded-2xl bg-bg-card border border-border-subtle">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-text-secondary">Today&apos;s focused study</p>
            <div className="flex items-baseline gap-2.5 mt-1">
              <span className="text-4xl font-bold tracking-tight tabular-nums text-text-primary">
                {formatDuration(todayStats.totalMs)}
              </span>
              <span className="text-xs text-text-muted tabular-nums">
                / {settings.dailyTargetHours}h
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCustomTarget(String(settings.dailyTargetHours));
              setShowTargetModal(true);
            }}
            className="p-2 rounded-xl border border-border-subtle text-text-secondary hover:text-text-primary pressable"
            aria-label="Configure daily target"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* Target progress bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-text-secondary inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" />
              Daily target
            </span>
            <span className="font-semibold text-text-primary tabular-nums">{completionPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-bg-elevated overflow-hidden border border-border-subtle">
            <div
              className="h-full bg-text-primary transition-all duration-300"
              style={{ width: `${barPct}%` }}
            />
          </div>
        </div>

        {/* Prominent Start Study CTA */}
        <button
          type="button"
          onClick={() => (activeSession ? setShowActiveTimer(true) : openStartModal())}
          className="mt-5 w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-text-primary text-bg-primary text-sm font-semibold pressable"
        >
          <Play className="w-4 h-4 fill-current" />
          {activeSession ? `Resume ${activeSession.subjectName}` : 'Start Study'}
        </button>
      </section>

      {/* Calm 3-stat summary strip */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted flex items-center gap-1">
            <Flame className="w-3 h-3" /> Streak
          </p>
          <p className="text-xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {streaks.currentStreak}
            <span className="text-[10px] font-medium text-text-muted ml-0.5">d</span>
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Questions</p>
          <p className="text-xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {todayModeSummary.sessionsWithQuestions > 0 ? todayModeSummary.totalQuestions : '—'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('planner')}
          className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle text-left pressable"
        >
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Tasks</p>
          <p className="text-xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {todayTaskStats.totalDue > 0
              ? `${todayTaskStats.completed}/${todayTaskStats.totalDue}`
              : '0'}
          </p>
        </button>
      </section>

      {/* CAT 2027 Days Countdown */}
      <CatCountdownCard
        examLabel={settings.examLabel}
        examDate={settings.examDate}
        todayKey={todayKey}
        prepStage={(settings.prepStage ?? 1) as 1 | 2 | 3 | 4 | 5}
        onChangeStage={(stage) => updateSettings({ prepStage: stage })}
      />

      {/* Single Honest Study Insight + Weekly Comparison % (coloured strictly per rule) */}
      {(primaryInsight || weekPctChange !== null) && (
        <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle flex items-center justify-between gap-3">
          <p className="text-xs text-text-secondary leading-relaxed flex-1">
            {primaryInsight ?? `This week: ${formatDuration(weekStats.totalMs)} focused so far.`}
          </p>
          {weekPctChange !== null && (
            <span
              className={`text-xs font-semibold tabular-nums shrink-0 ${
                weekPctChange > 0
                  ? 'text-emerald-400'
                  : weekPctChange < 0
                  ? 'text-rose-400'
                  : 'text-text-secondary'
              }`}
            >
              {weekPctChange >= 0 ? '+' : ''}
              {Math.round(weekPctChange)}% wk
            </span>
          )}
        </section>
      )}

      {/* Today's Pending Tasks (compact) */}
      {todayTasks.length > 0 && (
        <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-sm font-semibold text-text-primary">Today&apos;s Tasks</h2>
            <button
              type="button"
              onClick={() => setActiveTab('planner')}
              className="text-xs text-text-secondary hover:text-text-primary inline-flex items-center gap-1"
            >
              Planner <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="divide-y divide-border-subtle">
            {todayTasks.map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-primary truncate">{task.title}</p>
                  <p className="text-[11px] text-text-muted truncate">
                    {task.subjectName} · {task.plannedDurationMin}m
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openStartModal({
                      subjectId: task.subjectId,
                      topicId: task.topicId,
                      linkedTaskId: task.id,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-border-subtle text-[11px] font-medium text-text-primary hover:bg-bg-elevated pressable shrink-0"
                >
                  Start
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Progressive Disclosure: Weekly Breakdown */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="w-full flex items-center justify-between text-left"
        >
          <div>
            <h2 className="text-sm font-semibold text-text-primary">This Week Breakdown</h2>
            <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
              {formatDuration(weekStats.totalMs)} total · avg {formatDuration(weekStats.avgDailyMs)}/day
            </p>
          </div>
          {showDetails ? (
            <ChevronUp className="w-4 h-4 text-text-muted" />
          ) : (
            <ChevronDown className="w-4 h-4 text-text-muted" />
          )}
        </button>

        {showDetails && (
          <div className="mt-4 pt-3 border-t border-border-subtle space-y-3 animate-fade-in">
            {subjectDist.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="No study sessions yet"
                description="Start your first timer or log a completed session to see real effort metrics."
              />
            ) : (
              subjectDist.map((item) => (
                <div key={item.subjectId}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-text-primary">{item.subjectName}</span>
                    <span className="text-text-secondary tabular-nums">
                      {formatDuration(item.durationMs)} · {Math.round(item.percentage)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
                    <div
                      className="h-full rounded-full bg-text-primary"
                      style={{ width: `${Math.max(2, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className="w-full py-2 rounded-xl border border-border-subtle text-xs text-text-secondary hover:text-text-primary inline-flex items-center justify-center gap-1"
            >
              Open Full Analytics <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </section>

      {/* Optional subtle user quote */}
      {settings.showQuoteOnHome && quotes.length > 0 && (
        <p className="text-[11px] text-text-muted italic text-center px-3 leading-relaxed">
          &ldquo;{quotes[0].text}&rdquo;
          {quotes[0].author ? <span className="not-italic"> — {quotes[0].author}</span> : null}
        </p>
      )}

      {/* Daily Target Modal */}
      <Modal
        open={showTargetModal}
        onClose={() => setShowTargetModal(false)}
        title="Daily Study Target"
        subtitle="Set your focused study goal for each day."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {DAILY_TARGET_OPTIONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={async () => {
                  await setDailyTargetHours(h);
                  setShowTargetModal(false);
                }}
                className={`py-3 rounded-xl border text-sm font-semibold tabular-nums pressable ${
                  settings.dailyTargetHours === h
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'bg-bg-card text-text-primary border-border-subtle hover:border-border-strong'
                }`}
              >
                {h}h
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-border-subtle">
            <label className="block">
              <span className="text-xs text-text-secondary">Custom target (hours)</span>
              <div className="flex gap-2 mt-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomTarget}
                  className="px-5 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
                >
                  Save
                </button>
              </div>
            </label>
          </div>
        </div>
      </Modal>

      <ManualSessionModal open={showManualModal} onClose={() => setShowManualModal(false)} />
      {/* Keep formatShortDate used only if future rows need it */}
      <span className="hidden">{formatShortDate(todayKey)}</span>
    </div>
  );
};
