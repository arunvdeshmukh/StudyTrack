import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Flame,
  Play,
  Plus,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  calculateRangeTotals,
  calculateStreaks,
  calculateSubjectBreakdown,
} from '../lib/analytics';
import {
  formatDuration,
  formatFullDate,
  formatHoursDecimal,
  formatShortDate,
  formatTimeOfDay,
  getWeekStart,
  MS_PER_MINUTE,
} from '../lib/dateUtils';
import { DAILY_TARGET_OPTIONS } from '../lib/seed';
import { ManualSessionModal } from '../components/timer/ManualSessionModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

export const HomeScreen: React.FC = () => {
  const {
    todayKey,
    sessions,
    subjects,
    tasks,
    settings,
    activeSession,
    openStartModal,
    setShowActiveTimer,
    setActiveTab,
    setDailyTargetHours,
    getTargetMinutesForDate,
  } = useStudy();

  const [showTargetModal, setShowTargetModal] = useState(false);
  const [customTarget, setCustomTarget] = useState(String(settings.dailyTargetHours));
  const [showManualModal, setShowManualModal] = useState(false);

  const todayStats = useMemo(
    () => calculateRangeTotals(sessions, todayKey, todayKey),
    [sessions, todayKey]
  );

  const weekStart = useMemo(() => getWeekStart(todayKey), [todayKey]);
  const weekStats = useMemo(
    () => calculateRangeTotals(sessions, weekStart, todayKey),
    [sessions, weekStart, todayKey]
  );

  const streaks = useMemo(
    () => calculateStreaks(sessions, todayKey),
    [sessions, todayKey]
  );

  const subjectDist = useMemo(
    () => calculateSubjectBreakdown(sessions, subjects, weekStart, todayKey),
    [sessions, subjects, weekStart, todayKey]
  );

  const targetMinutes = getTargetMinutesForDate(todayKey);
  const targetMs = targetMinutes * MS_PER_MINUTE;
  const completionPct = targetMs > 0 ? Math.min(999, Math.round((todayStats.totalMs / targetMs) * 100)) : 0;
  const barPct = Math.min(100, completionPct);

  const lastSession = sessions[0] ?? null;

  const upcomingTasks = useMemo(() => {
    return tasks
      .filter((t) => t.status !== 'completed' && t.status !== 'skipped' && t.scheduledDate >= todayKey)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
      .slice(0, 4);
  }, [tasks, todayKey]);

  const handleSaveCustomTarget = async () => {
    const num = Number(customTarget);
    if (!Number.isFinite(num) || num < 0.5 || num > 20) return;
    await setDailyTargetHours(num);
    setShowTargetModal(false);
  };

  return (
    <div className="space-y-5 pb-6 animate-fade-in">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-text-muted">
            {formatFullDate(todayKey)}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary mt-0.5">
            StudyTrack
          </h1>
        </div>
        <button
          onClick={() => setShowManualModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-border-subtle bg-bg-card text-xs font-medium text-text-secondary hover:text-text-primary hover:border-border-strong transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Log
        </button>
      </header>

      {/* Primary Hero Card: Today's Effort & Daily Target */}
      <section className="p-5 rounded-2xl bg-bg-card border border-border-subtle">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-text-secondary">Today&apos;s focused study</p>
            <div className="flex items-baseline gap-2.5 mt-1">
              <span className="text-4xl font-bold tracking-tight tabular-nums text-text-primary">
                {formatDuration(todayStats.totalMs)}
              </span>
              <span className="text-xs text-text-muted tabular-nums">
                / {settings.dailyTargetHours}h target
              </span>
            </div>
          </div>

          <button
            onClick={() => {
              setCustomTarget(String(settings.dailyTargetHours));
              setShowTargetModal(true);
            }}
            className="p-2 rounded-xl border border-border-subtle text-text-secondary hover:text-text-primary hover:border-border-strong transition-colors"
            aria-label="Configure daily target"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* Target progress bar */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-text-secondary inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" />
              Target completion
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
          onClick={() => (activeSession ? setShowActiveTimer(true) : openStartModal())}
          className="mt-5 w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-text-primary text-bg-primary text-sm font-semibold hover:opacity-90 active:scale-[0.99] transition-all"
        >
          <Play className="w-4 h-4 fill-current" />
          {activeSession ? `Resume ${activeSession.subjectName}` : 'Start Study'}
        </button>
      </section>

      {/* Core Metric Grid */}
      <section className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[11px] text-text-muted uppercase tracking-wider">Sessions Today</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {todayStats.sessionCount}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[11px] text-text-muted uppercase tracking-wider flex items-center gap-1">
            <Flame className="w-3 h-3" /> Streak
          </p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {streaks.currentStreak}
            <span className="text-xs font-medium text-text-muted ml-1">
              {streaks.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[11px] text-text-muted uppercase tracking-wider">This Week</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {formatHoursDecimal(weekStats.totalMs)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[11px] text-text-muted uppercase tracking-wider">Daily Average</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-text-primary mt-1">
            {formatDuration(weekStats.avgDailyMs)}
          </p>
        </div>
      </section>

      {/* Subject-wise Distribution (This Week) */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-text-primary">This Week by Subject</h2>
          <button
            onClick={() => setActiveTab('analytics')}
            className="text-xs text-text-secondary hover:text-text-primary inline-flex items-center gap-1"
          >
            Analytics <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {subjectDist.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No study sessions yet"
            description="Start your first timer or log a completed session to see real effort metrics and subject breakdown."
          />
        ) : (
          <div className="space-y-3">
            {subjectDist.map((item) => (
              <div key={item.subjectId}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-text-primary">{item.subjectName}</span>
                  <span className="text-text-secondary tabular-nums">
                    {formatDuration(item.durationMs)} · {Math.round(item.percentage)}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full bg-text-primary transition-all duration-300"
                    style={{ width: `${Math.max(2, item.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Last Completed Session */}
      {lastSession && (
        <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-text-primary">Last Session</h2>
            <button
              onClick={() => setActiveTab('activity')}
              className="text-xs text-text-secondary hover:text-text-primary inline-flex items-center gap-1"
            >
              History <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">{lastSession.subjectName}</p>
              <p className="text-xs text-text-secondary truncate">{lastSession.topicName}</p>
              <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                {formatTimeOfDay(lastSession.startTime)} – {formatTimeOfDay(lastSession.endTime)}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-lg font-bold tabular-nums text-text-primary">
                {formatDuration(lastSession.focusedDurationMs, true)}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-text-muted">
                {lastSession.sessionType}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Upcoming Tasks */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-text-primary">Upcoming Tasks</h2>
          <button
            onClick={() => setActiveTab('planner')}
            className="text-xs text-text-secondary hover:text-text-primary inline-flex items-center gap-1"
          >
            Planner <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {upcomingTasks.length === 0 ? (
          <p className="text-xs text-text-muted py-2">
            No upcoming tasks scheduled. Add tasks in Planner to track planned vs actual effort.
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {upcomingTasks.map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-primary truncate">{task.title}</p>
                  <p className="text-[11px] text-text-muted truncate">
                    {task.subjectName} · {task.scheduledDate === todayKey ? 'Today' : formatShortDate(task.scheduledDate)} · {task.plannedDurationMin}m
                  </p>
                </div>
                <button
                  onClick={() =>
                    openStartModal({
                      subjectId: task.subjectId,
                      topicId: task.topicId,
                      linkedTaskId: task.id,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-border-subtle text-[11px] font-medium text-text-primary hover:bg-bg-elevated shrink-0"
                >
                  Start
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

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
                onClick={async () => {
                  await setDailyTargetHours(h);
                  setShowTargetModal(false);
                }}
                className={`py-3 rounded-xl border text-sm font-semibold tabular-nums transition-colors ${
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
                  onClick={handleSaveCustomTarget}
                  className="px-5 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </label>
          </div>
        </div>
      </Modal>

      <ManualSessionModal open={showManualModal} onClose={() => setShowManualModal(false)} />
    </div>
  );
};
