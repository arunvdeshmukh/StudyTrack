import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Filter,
  Plus,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { buildDailyTotalsMap, buildYearHeatmap } from '../lib/analytics';
import {
  formatDuration,
  formatFullDate,
  formatHoursDecimal,
  formatTimeOfDay,
  MS_PER_MINUTE,
  parseDateKey,
  splitAllSessionsByDay,
  toDateKey,
} from '../lib/dateUtils';
import { SessionType, StudySession } from '../types';
import { ManualSessionModal } from '../components/timer/ManualSessionModal';
import { EmptyState } from '../components/ui/EmptyState';

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4 | 5 | 6, string> = {
  0: 'bg-[var(--heatmap-0)]',
  1: 'bg-[var(--heatmap-1)]',
  2: 'bg-[var(--heatmap-2)]',
  3: 'bg-[var(--heatmap-3)]',
  4: 'bg-[var(--heatmap-4)]',
  5: 'bg-[var(--heatmap-5)]',
  6: 'bg-[var(--heatmap-6)] heatmap-cell-glow',
};

const LEGEND_ITEMS: { level: 0 | 1 | 2 | 3 | 4 | 5 | 6; label: string }[] = [
  { level: 0, label: '0h' },
  { level: 1, label: '<1h' },
  { level: 2, label: '1–2h' },
  { level: 3, label: '2–4h' },
  { level: 4, label: '4–6h' },
  { level: 5, label: '6–8h' },
  { level: 6, label: '8h+' },
];

export const ActivityScreen: React.FC = () => {
  const {
    todayKey,
    sessions,
    subjects,
    topics,
    deleteSession,
    getTargetMinutesForDate,
  } = useStudy();

  const currentYear = parseDateKey(todayKey).getFullYear();
  const currentMonth = parseDateKey(todayKey).getMonth();
  const [year, setYear] = useState(currentYear);
  const [focusMonth, setFocusMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const heatmapScrollRef = useRef<HTMLDivElement>(null);

  // History filters
  const [showFilters, setShowFilters] = useState(false);
  const [filterSubject, setFilterSubject] = useState('');
  const [filterTopic, setFilterTopic] = useState('');
  const [filterType, setFilterType] = useState<'' | SessionType>('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  // Manual entry / Edit
  const [manualOpen, setManualOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const heatmap = useMemo(() => buildYearHeatmap(sessions, year), [sessions, year]);

  // Column pitch = 11px cell + 3px gap = 14px
  const scrollToMonth = useCallback(
    (targetMonth: number, behavior: ScrollBehavior = 'smooth') => {
      const scroller = heatmapScrollRef.current;
      if (!scroller) return;
      const monthEntry = heatmap.monthLabels[targetMonth];
      if (!monthEntry) return;
      // Show previous month alongside the focused month for calm context
      const prevEntry = targetMonth > 0 ? heatmap.monthLabels[targetMonth - 1] : null;
      const startCol = prevEntry ? prevEntry.colIndex : monthEntry.colIndex;
      const targetLeft = Math.max(0, startCol * 14 - 4);
      scroller.scrollTo({ left: targetLeft, behavior });
    },
    [heatmap.monthLabels]
  );

  // Immediately focus current + previous month on mount and whenever year switches
  useEffect(() => {
    const targetMonth = year === currentYear ? currentMonth : 11;
    setFocusMonth(targetMonth);
    const id = requestAnimationFrame(() => scrollToMonth(targetMonth, 'auto'));
    return () => cancelAnimationFrame(id);
  }, [year, currentYear, currentMonth, scrollToMonth]);

  const handleJumpToday = () => {
    setYear(currentYear);
    setFocusMonth(currentMonth);
    setSelectedDate(todayKey);
    requestAnimationFrame(() => scrollToMonth(currentMonth, 'smooth'));
  };

  const handleShiftMonth = (delta: -1 | 1) => {
    const next = Math.max(0, Math.min(year === currentYear ? currentMonth : 11, focusMonth + delta));
    setFocusMonth(next);
    scrollToMonth(next, 'smooth');
  };

  const dailyDetails = useMemo(() => {
    const segments = splitAllSessionsByDay(sessions);
    const map = buildDailyTotalsMap(segments);
    const entry = map.get(selectedDate);
    if (!entry) return null;

    const subjectRows = Array.from(entry.bySubject.entries())
      .map(([id, ms]) => ({
        id,
        name: subjects.find((s) => s.id === id)?.name || 'Subject',
        ms,
      }))
      .sort((a, b) => b.ms - a.ms);

    const topicRows = Array.from(entry.byTopic.entries())
      .map(([label, ms]) => ({ label, ms }))
      .sort((a, b) => b.ms - a.ms);

    const targetMs = getTargetMinutesForDate(selectedDate) * MS_PER_MINUTE;
    const targetPct = targetMs > 0 ? Math.round((entry.durationMs / targetMs) * 100) : 0;

    return {
      durationMs: entry.durationMs,
      sessionCount: entry.sessionIds.size,
      subjectRows,
      topicRows,
      targetPct,
    };
  }, [sessions, selectedDate, subjects, getTargetMinutesForDate]);

  const filterTopicsList = useMemo(
    () => (filterSubject ? topics.filter((t) => t.subjectId === filterSubject) : topics),
    [topics, filterSubject]
  );

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filterSubject && s.subjectId !== filterSubject) return false;
      if (filterTopic && s.topicId !== filterTopic) return false;
      if (filterType && s.sessionType !== filterType) return false;
      const dKey = toDateKey(s.startTime);
      if (filterFrom && dKey < filterFrom) return false;
      if (filterTo && dKey > filterTo) return false;
      return true;
    });
  }, [sessions, filterSubject, filterTopic, filterType, filterFrom, filterTo]);

  const hasActiveFilter = Boolean(filterSubject || filterTopic || filterType || filterFrom || filterTo);

  return (
    <div className="space-y-5 pb-6 animate-fade-in">
      <header className="flex items-center justify-between pt-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Activity</h1>
          <p className="text-xs text-text-secondary mt-0.5">Heatmap &amp; session history</p>
        </div>
        <button
          onClick={() => {
            setEditingSession(null);
            setManualOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </header>

      {/* Strava-style Full-Year Heatmap */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">{year} Consistency</h2>
            <p className="text-[11px] text-text-secondary tabular-nums mt-0.5">
              {formatHoursDecimal(heatmap.totalMs)} total · {heatmap.activeDays} active days
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setYear((y) => y - 1)}
              className="p-1.5 rounded-lg border border-border-subtle text-text-secondary hover:text-text-primary"
              aria-label="Previous year"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setYear((y) => y + 1)}
              disabled={year >= currentYear}
              className="p-1.5 rounded-lg border border-border-subtle text-text-secondary hover:text-text-primary disabled:opacity-30"
              aria-label="Next year"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Month focus navigation & Today shortcut */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-bg-secondary px-1 py-0.5">
            <button
              type="button"
              onClick={() => handleShiftMonth(-1)}
              disabled={focusMonth <= 0}
              className="p-1 rounded-lg text-text-secondary hover:text-text-primary disabled:opacity-30 pressable"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-medium text-text-primary px-1.5 min-w-[68px] text-center">
              {heatmap.monthLabels[focusMonth]?.label ?? ''} {year}
            </span>
            <button
              type="button"
              onClick={() => handleShiftMonth(1)}
              disabled={focusMonth >= (year === currentYear ? currentMonth : 11)}
              className="p-1 rounded-lg text-text-secondary hover:text-text-primary disabled:opacity-30 pressable"
              aria-label="Next month"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleJumpToday}
            className="px-2.5 py-1 rounded-lg border border-border-subtle bg-bg-secondary text-[11px] font-medium text-text-secondary hover:text-text-primary hover:border-border-strong pressable"
          >
            Today
          </button>
        </div>

        {/* Scrollable 53-week grid (opens focused on previous + current month) */}
        <div
          ref={heatmapScrollRef}
          data-no-tab-swipe="true"
          className="overflow-x-auto no-scrollbar pb-1"
        >
          <div className="inline-block min-w-full">
            {/* Month labels */}
            <div className="flex gap-[3px] mb-1.5 text-[9px] text-text-muted pl-0.5">
              {heatmap.weeks.map((_, idx) => {
                const labelObj = heatmap.monthLabels.find((m) => m.colIndex === idx);
                return (
                  <div key={idx} className="w-[11px] shrink-0 overflow-visible whitespace-nowrap">
                    {labelObj ? labelObj.label : ''}
                  </div>
                );
              })}
            </div>

            {/* Weeks x 7 days */}
            <div className="flex gap-[3px]">
              {heatmap.weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-[3px]">
                  {week.map((cell, dIdx) => {
                    if (!cell) {
                      return <div key={`empty-${wIdx}-${dIdx}`} className="w-[11px] h-[11px]" />;
                    }
                    const isSelected = cell.dateKey === selectedDate;
                    return (
                      <button
                        key={cell.dateKey}
                        onClick={() => setSelectedDate(cell.dateKey)}
                        title={`${cell.dateKey}: ${formatDuration(cell.durationMs)}`}
                        aria-label={`${cell.dateKey}: ${formatDuration(cell.durationMs)}`}
                        className={`w-[11px] h-[11px] rounded-[2px] transition-transform ${
                          LEVEL_STYLES[cell.level]
                        } ${isSelected ? 'ring-1 ring-text-primary ring-offset-1 ring-offset-bg-card scale-110' : ''}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Exact Intensity Legend */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle flex-wrap">
          <span className="text-[10px] text-text-muted">Intensity</span>
          <div className="flex items-center gap-2 flex-wrap">
            {LEGEND_ITEMS.map(({ level, label }) => (
              <div key={level} className="flex items-center gap-1">
                <span className={`w-2.5 h-2.5 rounded-[2px] border border-border-subtle ${LEVEL_STYLES[level]}`} />
                <span className="text-[9px] text-text-muted">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Selected Day Drill-Down */}
        <div className="p-3.5 rounded-xl bg-bg-secondary border border-border-subtle">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-text-primary">{formatFullDate(selectedDate)}</p>
              {dailyDetails ? (
                <p className="text-[11px] text-text-secondary mt-0.5 tabular-nums">
                  {dailyDetails.sessionCount} {dailyDetails.sessionCount === 1 ? 'session' : 'sessions'} · {dailyDetails.targetPct}% of daily target
                </p>
              ) : (
                <p className="text-[11px] text-text-muted mt-0.5">No focused study recorded.</p>
              )}
            </div>
            <p className="text-lg font-bold tabular-nums text-text-primary">
              {dailyDetails ? formatDuration(dailyDetails.durationMs) : '0m'}
            </p>
          </div>

          {dailyDetails && (
            <div className="mt-3 pt-3 border-t border-border-subtle space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {dailyDetails.subjectRows.map((sr) => (
                  <span
                    key={sr.id}
                    className="px-2 py-1 rounded-lg bg-bg-card border border-border-subtle text-[11px] text-text-primary tabular-nums"
                  >
                    {sr.name}: {formatDuration(sr.ms)}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-text-muted">
                Topics: {dailyDetails.topicRows.map((t) => `${t.label} (${formatDuration(t.ms)})`).join(', ')}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Session History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">
            Session History
            <span className="ml-1.5 text-xs font-normal text-text-muted tabular-nums">
              ({filteredSessions.length})
            </span>
          </h2>
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              showFilters || hasActiveFilter
                ? 'border-text-primary text-text-primary bg-bg-elevated'
                : 'border-border-subtle text-text-secondary bg-bg-card'
            }`}
          >
            <Filter className="w-3 h-3" />
            Filter
          </button>
        </div>

        {showFilters && (
          <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={filterSubject}
                onChange={(e) => {
                  setFilterSubject(e.target.value);
                  setFilterTopic('');
                }}
                className="px-2.5 py-2 rounded-lg bg-bg-primary border border-border-subtle text-xs text-text-primary"
              >
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={filterTopic}
                onChange={(e) => setFilterTopic(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-bg-primary border border-border-subtle text-xs text-text-primary"
              >
                <option value="">All topics</option>
                {filterTopicsList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-bg-primary border border-border-subtle text-xs text-text-primary"
                aria-label="From date"
              />
              <input
                type="date"
                value={filterTo}
                onChange={(e) => setFilterTo(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-bg-primary border border-border-subtle text-xs text-text-primary"
                aria-label="To date"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as '' | SessionType)}
                className="flex-1 px-2.5 py-2 rounded-lg bg-bg-primary border border-border-subtle text-xs text-text-primary"
              >
                <option value="">All types</option>
                <option value="stopwatch">Stopwatch</option>
                <option value="pomodoro">Pomodoro</option>
                <option value="countdown">Countdown</option>
                <option value="manual">Manual</option>
              </select>
              {hasActiveFilter && (
                <button
                  onClick={() => {
                    setFilterSubject('');
                    setFilterTopic('');
                    setFilterType('');
                    setFilterFrom('');
                    setFilterTo('');
                  }}
                  className="px-3 py-2 rounded-lg border border-border-subtle text-xs text-text-secondary hover:text-text-primary"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {filteredSessions.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={hasActiveFilter ? 'No matching sessions' : 'No recorded sessions yet'}
            description={
              hasActiveFilter
                ? 'Try clearing one or more filters to view your study history.'
                : 'Completed timer sessions and manual entries will appear here chronologically.'
            }
          />
        ) : (
          <div className="space-y-2.5">
            {filteredSessions.map((session) => {
              const crossesMidnight = toDateKey(session.startTime) !== toDateKey(session.endTime);
              return (
                <div
                  key={session.id}
                  className="p-4 rounded-2xl bg-bg-card border border-border-subtle"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-text-primary">{session.subjectName}</span>
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-border-subtle text-text-muted">
                          {session.sessionType}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-bg-elevated text-text-secondary">
                          {session.studyMode === 'passive' ? 'Passive' : 'Active'}
                        </span>
                        {typeof session.questionsSolved === 'number' && (
                          <span className="text-[10px] tabular-nums px-1.5 py-0.5 rounded border border-border-strong text-text-primary">
                            {session.questionsSolved} Qs
                          </span>
                        )}
                        {crossesMidnight && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-elevated text-text-secondary">
                            Split across midnight
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5">{session.topicName}</p>
                      <p className="text-[11px] text-text-muted mt-1 tabular-nums">
                        {formatFullDate(toDateKey(session.startTime))} · {formatTimeOfDay(session.startTime)} – {formatTimeOfDay(session.endTime)}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-lg font-bold tabular-nums text-text-primary">
                        {formatDuration(session.focusedDurationMs, true)}
                      </p>
                      <div className="flex items-center justify-end gap-1 mt-1">
                        <button
                          onClick={() => {
                            setEditingSession(session);
                            setManualOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                          aria-label="Edit session"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(session.id)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                          aria-label="Delete session"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  {session.notes && (
                    <p className="mt-2.5 text-xs text-text-secondary bg-bg-elevated/60 rounded-lg px-3 py-2">
                      {session.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ManualSessionModal
        open={manualOpen}
        onClose={() => {
          setManualOpen(false);
          setEditingSession(null);
        }}
        editingSession={editingSession}
      />

      {/* Delete confirm */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-6">
          <div className="w-full max-w-xs p-5 rounded-2xl bg-bg-secondary border border-border-strong space-y-4">
            <h3 className="text-sm font-semibold text-text-primary">Delete this session?</h3>
            <p className="text-xs text-text-secondary leading-relaxed">
              All daily totals, heatmap squares, streaks, and analytics will be recalculated.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 py-2.5 rounded-xl border border-border-subtle text-xs text-text-secondary"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await deleteSession(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
