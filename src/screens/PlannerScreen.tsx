import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit2,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { calculateStreaks } from '../lib/analytics';
import { formatDuration, formatShortDate, getWeekEnd, getWeekStart } from '../lib/dateUtils';
import {
  buildDailyTaskTrend,
  calculateSessionStreak,
  calculateTaskCompletionStreak,
  calculateTaskPerformance,
} from '../lib/plannerAnalytics';
import { RecurrenceType, StudyTask, TaskPriority, TaskStatus } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { SwipeableRow } from '../components/ui/SwipeableRow';
import { VocabularyPanel } from '../components/vocab/VocabularyPanel';

const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

type PlannerView = 'today' | 'upcoming' | 'overdue' | 'all';

export const PlannerScreen: React.FC = () => {
  const {
    todayKey,
    tasks,
    sessions,
    subjects,
    topics,
    createTask,
    updateTask,
    setTaskStatus,
    duplicateTask,
    deleteTask,
    openStartModal,
  } = useStudy();

  const [section, setSection] = useState<'tasks' | 'vocab'>('tasks');
  const [view, setView] = useState<PlannerView>('today');
  const [showPerf, setShowPerf] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudyTask | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(todayKey);
  const [plannedDurationMin, setPlannedDurationMin] = useState('60');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [notes, setNotes] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');

  const actualByTask = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.linkedTaskId) {
        map.set(s.linkedTaskId, (map.get(s.linkedTaskId) || 0) + s.focusedDurationMs);
      }
    }
    return map;
  }, [sessions]);

  const counts = useMemo(() => {
    const today = tasks.filter((t) => t.scheduledDate === todayKey).length;
    const upcoming = tasks.filter((t) => t.scheduledDate > todayKey).length;
    const overdue = tasks.filter(
      (t) => t.scheduledDate < todayKey && t.status !== 'completed' && t.status !== 'skipped'
    ).length;
    return { today, upcoming, overdue, all: tasks.length };
  }, [tasks, todayKey]);

  const weekStart = getWeekStart(todayKey);
  const weekEnd = getWeekEnd(todayKey);
  const weeklyPerf = useMemo(
    () => calculateTaskPerformance(tasks, sessions, weekStart, weekEnd, todayKey),
    [tasks, sessions, weekStart, weekEnd, todayKey]
  );
  const dailyTrend = useMemo(
    () => buildDailyTaskTrend(tasks, weekStart, weekEnd, todayKey),
    [tasks, weekStart, weekEnd, todayKey]
  );
  const studyDayStreak = useMemo(() => calculateStreaks(sessions, todayKey).currentStreak, [sessions, todayKey]);
  const taskStreak = useMemo(() => calculateTaskCompletionStreak(tasks, todayKey), [tasks, todayKey]);
  const sessionStreak = useMemo(() => calculateSessionStreak(sessions), [sessions]);

  const visibleTasks = useMemo(() => {
    let list = [...tasks];
    if (view === 'today') list = list.filter((t) => t.scheduledDate === todayKey);
    else if (view === 'upcoming') list = list.filter((t) => t.scheduledDate > todayKey);
    else if (view === 'overdue') {
      list = list.filter(
        (t) => t.scheduledDate < todayKey && t.status !== 'completed' && t.status !== 'skipped'
      );
    }
    return list.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  }, [tasks, view, todayKey]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    const firstSub = subjects[0]?.id || '';
    setSubjectId(firstSub);
    setTopicId(topics.find((t) => t.subjectId === firstSub)?.id || '');
    setScheduledDate(todayKey);
    setPlannedDurationMin('60');
    setPriority('medium');
    setNotes('');
    setRecurrence('none');
    setModalOpen(true);
  };

  const openEdit = (task: StudyTask) => {
    setEditing(task);
    setTitle(task.title);
    setSubjectId(task.subjectId);
    setTopicId(task.topicId);
    setScheduledDate(task.scheduledDate);
    setPlannedDurationMin(String(task.plannedDurationMin));
    setPriority(task.priority);
    setNotes(task.notes);
    setRecurrence(task.recurrence);
    setModalOpen(true);
  };

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId),
    [topics, subjectId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const finalTopicId = subjectTopics.some((t) => t.id === topicId)
      ? topicId
      : subjectTopics[0]?.id || '';
    const dur = Math.max(5, Number(plannedDurationMin) || 60);

    if (editing) {
      const sub = subjects.find((s) => s.id === subjectId);
      const top = topics.find((t) => t.id === finalTopicId);
      await updateTask({
        ...editing,
        title: title.trim(),
        subjectId,
        topicId: finalTopicId,
        subjectName: sub?.name ?? editing.subjectName,
        topicName: top?.name ?? editing.topicName,
        scheduledDate,
        plannedDurationMin: dur,
        priority,
        notes: notes.trim(),
        recurrence,
      });
    } else {
      await createTask({
        title,
        subjectId,
        topicId: finalTopicId,
        scheduledDate,
        plannedDurationMin: dur,
        priority,
        notes,
        recurrence,
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-4 pb-6 animate-fade-in">
      <header className="flex items-center justify-between pt-2 gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {section === 'tasks' ? 'Planner' : 'Vocabulary'}
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            {section === 'tasks' ? 'Plan targets & compare actual focus' : 'CAT VARC active recall & SRS'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex p-0.5 rounded-xl bg-bg-card border border-border-subtle">
            <button
              type="button"
              onClick={() => setSection('tasks')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                section === 'tasks' ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
              }`}
            >
              Tasks
            </button>
            <button
              type="button"
              onClick={() => setSection('vocab')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                section === 'vocab' ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
              }`}
            >
              Vocab
            </button>
          </div>

          {section === 'tasks' && (
            <button
              type="button"
              onClick={openCreate}
              className="p-2 rounded-xl bg-text-primary text-bg-primary pressable"
              aria-label="New Task"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {section === 'vocab' ? (
        <VocabularyPanel />
      ) : (
        <>

      {/* Weekly Task Performance (progressive disclosure) */}
      {tasks.length > 0 && (
        <section className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <button
            type="button"
            onClick={() => setShowPerf((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div>
              <p className="text-xs font-semibold text-text-primary">Weekly Completion</p>
              <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                {weeklyPerf.completed}/{weeklyPerf.totalDue} due ·{' '}
                {weeklyPerf.completionRatePct !== null
                  ? `${Math.round(weeklyPerf.completionRatePct)}%`
                  : '—'}
                {weeklyPerf.skipped > 0 ? ` · ${weeklyPerf.skipped} skipped` : ''}
                {weeklyPerf.overdue > 0 ? ` · ${weeklyPerf.overdue} overdue` : ''}
              </p>
            </div>
            {showPerf ? (
              <ChevronUp className="w-4 h-4 text-text-muted" />
            ) : (
              <ChevronDown className="w-4 h-4 text-text-muted" />
            )}
          </button>

          {showPerf && (
            <div className="mt-3 pt-3 border-t border-border-subtle space-y-3 animate-fade-in">
              {/* Distinct streaks (never merged) */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-bg-secondary border border-border-subtle">
                  <p className="text-[9px] uppercase tracking-wider text-text-muted">Study Days</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary mt-0.5">{studyDayStreak}d</p>
                </div>
                <div className="p-2 rounded-xl bg-bg-secondary border border-border-subtle">
                  <p className="text-[9px] uppercase tracking-wider text-text-muted">Task Streak</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary mt-0.5">{taskStreak.current}d</p>
                </div>
                <div className="p-2 rounded-xl bg-bg-secondary border border-border-subtle">
                  <p className="text-[9px] uppercase tracking-wider text-text-muted">Sessions</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary mt-0.5">{sessionStreak}</p>
                </div>
              </div>

              {/* Mon-Sun completion mini bars */}
              <div className="grid grid-cols-7 gap-1.5 items-end h-14 pt-1">
                {dailyTrend.map((pt) => (
                  <div key={pt.dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                    <div className="w-full max-w-[16px] h-9 rounded bg-bg-elevated overflow-hidden flex items-end">
                      <div
                        className="w-full bg-text-primary transition-all"
                        style={{ height: `${pt.due > 0 ? Math.max(8, pt.ratePct) : 0}%` }}
                      />
                    </div>
                    <span className="text-[9px] text-text-muted">{pt.label.slice(0, 1)}</span>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-text-muted tabular-nums">
                Formula: Completed due / Total due (incl. skipped &amp; overdue; excludes future). Planned: {weeklyPerf.plannedMinutesDue}m · Actual linked: {weeklyPerf.actualMinutesLinked}m.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Filter Tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-bg-card border border-border-subtle">
        {(
          [
            { id: 'today', label: 'Today', count: counts.today },
            { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
            { id: 'overdue', label: 'Overdue', count: counts.overdue },
            { id: 'all', label: 'All', count: counts.all },
          ] as const
        ).map((tab) => {
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setView(tab.id)}
              className={`py-2 px-1 rounded-lg text-[11px] font-medium transition-colors ${
                active ? 'bg-text-primary text-bg-primary' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
              <span className={`ml-1 tabular-nums ${active ? 'opacity-80' : 'text-text-muted'}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Task List */}
      {visibleTasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={`No ${view === 'all' ? '' : view + ' '}tasks`}
          description="Create study tasks with planned durations, priorities, and optional recurring schedules."
          action={
            <button
              onClick={openCreate}
              className="px-4 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
            >
              Create First Task
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleTasks.map((task) => {
            const actualMs = actualByTask.get(task.id) || 0;
            const plannedMs = task.plannedDurationMin * 60_000;
            const completionPct = plannedMs > 0 ? Math.min(100, Math.round((actualMs / plannedMs) * 100)) : 0;
            const remainingMs = Math.max(0, plannedMs - actualMs);

            return (
              <SwipeableRow
                key={task.id}
                completed={task.status === 'completed'}
                onSwipeComplete={() =>
                  setTaskStatus(task.id, task.status === 'completed' ? 'not_started' : 'completed')
                }
                onEdit={() => openEdit(task)}
                onDelete={() => deleteTask(task.id)}
              >
                <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3
                        className={`text-sm font-semibold ${
                          task.status === 'completed'
                            ? 'line-through text-text-muted'
                            : 'text-text-primary'
                        }`}
                      >
                        {task.title}
                      </h3>
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-border-strong text-text-secondary uppercase tracking-wider">
                        {PRIORITY_LABELS[task.priority]}
                      </span>
                      {task.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-text-muted">
                          <Repeat className="w-2.5 h-2.5" />
                          {task.recurrence}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary mt-0.5">
                      {task.subjectName} · {task.topicName}
                    </p>
                    <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                      {task.scheduledDate === todayKey ? 'Today' : formatShortDate(task.scheduledDate)} · Planned {task.plannedDurationMin}m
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
                    className="p-2 rounded-xl bg-text-primary text-bg-primary hover:opacity-90 shrink-0"
                    aria-label="Start session for task"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                </div>

                {task.notes && (
                  <p className="text-xs text-text-secondary bg-bg-elevated/60 rounded-lg px-3 py-2">
                    {task.notes}
                  </p>
                )}

                {/* Planned vs Actual */}
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] text-text-secondary mb-1 tabular-nums">
                    <span>
                      Actual {formatDuration(actualMs)} / {formatDuration(plannedMs)} ({completionPct}%)
                    </span>
                    <span className="text-text-muted">
                      {remainingMs > 0 ? `${formatDuration(remainingMs)} left` : 'Planned met'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
                    <div
                      className="h-full bg-text-primary transition-all"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>
                </div>

                {/* Status & Actions */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle">
                  <select
                    value={task.status}
                    onChange={(e) => setTaskStatus(task.id, e.target.value as TaskStatus)}
                    className="px-2.5 py-1.5 rounded-lg bg-bg-elevated border border-border-subtle text-[11px] font-medium text-text-primary focus:outline-none focus:border-text-primary"
                    aria-label="Task status"
                  >
                    {Object.entries(STATUS_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEdit(task)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                      aria-label="Edit task"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => duplicateTask(task)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                      aria-label="Duplicate task"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteTask(task.id)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated pressable"
                      aria-label="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                </div>
              </SwipeableRow>
            );
          })}
        </div>
      )}

      {/* Note about manual completion */}
      {tasks.length > 0 && (
        <p className="text-[11px] text-text-muted text-center">
          Tasks are never auto-completed when a timer stops—update status when you finish.
        </p>
      )}

      {/* Create / Edit Modal — centered in visual viewport with pinned actions */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Task' : 'New Study Task'}
        subtitle={editing ? 'Update schedule or planned duration' : 'Add a focused study task'}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary hover:text-text-primary pressable"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="planner-task-form"
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              {editing ? 'Save Task' : 'Create Task'}
            </button>
          </div>
        }
      >
        <form id="planner-task-form" onSubmit={handleSubmit} className="space-y-3.5">
          <label className="block">
            <span className="text-xs text-text-secondary">Task Title</span>
            <input
              type="text"
              required
              placeholder="e.g., Solve 25 Percentage PYQs"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-text-secondary">Subject</span>
              <select
                value={subjectId}
                onChange={(e) => {
                  const nextSub = e.target.value;
                  setSubjectId(nextSub);
                  setTopicId(topics.find((t) => t.subjectId === nextSub)?.id || '');
                }}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-text-secondary">Topic</span>
              <select
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              >
                {subjectTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-text-secondary">Scheduled Date</span>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              />
            </label>

            <label className="block">
              <span className="text-xs text-text-secondary">Planned (min)</span>
              <input
                type="number"
                min={5}
                max={600}
                value={plannedDurationMin}
                onChange={(e) => setPlannedDurationMin(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-text-secondary">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>

            {!editing && (
              <label className="block">
                <span className="text-xs text-text-secondary">Repeat</span>
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
                >
                  <option value="none">No repeat</option>
                  <option value="daily">Daily (7 days)</option>
                  <option value="weekdays">Weekdays (7 tasks)</option>
                  <option value="weekly">Weekly (4 weeks)</option>
                </select>
              </label>
            )}
          </div>

          <label className="block">
            <span className="text-xs text-text-secondary">Notes (optional)</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Resources, page numbers, goals..."
              className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary resize-none"
            />
          </label>
        </form>
      </Modal>
        </>
      )}
    </div>
  );
};
