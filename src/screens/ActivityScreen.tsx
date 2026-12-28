import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit2,
  Filter,
  Plus,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { buildDailyTotalsMap, buildYearHeatmap, getHeatmapLevel } from '../lib/analytics';
import {
  formatDuration,
  formatFullDate,
  formatHoursDecimal,
  formatTimeOfDay,
  getMonthEnd,
  listDateKeys,
  MS_PER_MINUTE,
  parseDateKey,
  splitAllSessionsByDay,
  toDateKey,
} from '../lib/dateUtils';
import { SessionType, StudySession } from '../types';
import { ManualSessionModal } from '../components/timer/ManualSessionModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

// Strict monochrome intensity progression (#161618 -> #212124 -> #6E6E73 -> #FFFFFF)
const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4 | 5 | 6, string> = {
  0: 'bg-[#161618] border border-white/[0.05]',
  1: 'bg-[#212124] border border-white/[0.08]',
  2: 'bg-[#3A3A3D]',
  3: 'bg-[#6E6E73]',
  4: 'bg-[#98989D]',
  5: 'bg-[#D1D1D6]',
  6: 'bg-[#FFFFFF] heatmap-cell-glow',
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

const WEEKDAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface MonthMatrixProps {
  year: number;
  monthIndex: number;
  dailyMap: ReturnType<typeof buildDailyTotalsMap>;
  selectedDate: string;
  todayKey: string;
  onSelect: (dateKey: string) => void;
}

/** Full-width touch-friendly monochrome calendar matrix for a single month */
const MonthCalendarMatrix: React.FC<MonthMatrixProps> = ({
  year,
  monthIndex,
  dailyMap,
  selectedDate,
  todayKey,
  onSelect,
}) => {
  const firstDate = new Date(year, monthIndex, 1);
  const monthLabel = firstDate.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const startKey = toDateKey(firstDate);
  const endKey = getMonthEnd(startKey);
  const dayKeys = listDateKeys(startKey, endKey);

  // Align Monday = 0 .. Sunday = 6
  const startWeekday = firstDate.getDay();
  const leadingBlanks = startWeekday === 0 ? 6 : startWeekday - 1;

  const monthTotalMs = dayKeys.reduce((acc, k) => acc + (dailyMap.get(k)?.durationMs || 0), 0);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-text-primary tracking-tight">{monthLabel}</h3>
        <span className="text-[11px] text-text-muted tabular-nums">
          {monthTotalMs > 0 ? formatDuration(monthTotalMs) : '0m'}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAY_HEADERS.map((wd, i) => (
          <span key={`${monthLabel}-wd-${i}`} className="text-[9px] font-medium text-text-muted pb-0.5">
            {wd}
          </span>
        ))}
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`${monthLabel}-blank-${i}`} className="aspect-square" />
        ))}
        {dayKeys.map((dk) => {
          const entry = dailyMap.get(dk);
          const durMs = entry?.durationMs || 0;
          const level = getHeatmapLevel(durMs);
          const dayNum = parseDateKey(dk).getDate();
          const isSelected = dk === selectedDate;
          const isToday = dk === todayKey;
          const isFuture = dk > todayKey;
          const textTone = level >= 4 ? 'text-black font-semibold' : level >= 2 ? 'text-white/90' : 'text-text-muted';

          return (
            <button
              key={dk}
              type="button"
              onClick={() => onSelect(dk)}
              aria-label={`${dk}: ${formatDuration(durMs)}`}
              title={`${dk}: ${formatDuration(durMs)}`}
              className={`aspect-square w-full min-h-[28px] rounded-[7px] flex items-center justify-center text-[10px] tabular-nums transition-transform pressable ${
                isFuture ? 'bg-[#111113] opacity-35' : LEVEL_STYLES[level]
              } ${
                isSelected
                  ? 'ring-[1.5px] ring-white ring-offset-1 ring-offset-[#161618]'
                  : isToday
                  ? 'ring-1 ring-white/40'
                  : ''
              } ${textTone}`}
            >
              {dayNum}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ActivityScreen: React.FC = () => {
  const {
    todayKey,
    sessions,
    subjects,
    topics,
    deleteSession,
    getTargetMinutesForDate,
  } = useStudy();

  const todayDate = parseDateKey(todayKey);
  const currentYear = todayDate.getFullYear();
  const currentMonth = todayDate.getMonth();

  const [anchorYear, setAnchorYear] = useState(currentYear);
  const [anchorMonth, setAnchorMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [showYearMatrix, setShowYearMatrix] = useState(false);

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

  const segments = useMemo(() => splitAllSessionsByDay(sessions), [sessions]);
  const dailyMap = useMemo(() => buildDailyTotalsMap(segments), [segments]);
  const yearHeatmap = useMemo(() => buildYearHeatmap(sessions, anchorYear), [sessions, anchorYear]);

  // Previous month relative to anchor month
  const prevMonthDate = new Date(anchorYear, anchorMonth - 1, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();

  const canGoNext = anchorYear < currentYear || (anchorYear === currentYear && anchorMonth < currentMonth);

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(anchorYear, anchorMonth + delta, 1);
    setAnchorYear(next.getFullYear());
    setAnchorMonth(next.getMonth());
  };

  const jumpToday = () => {
    setAnchorYear(currentYear);
    setAnchorMonth(currentMonth);
    setSelectedDate(todayKey);
  };

  const dailyDetails = useMemo(() => {
    const entry = dailyMap.get(selectedDate);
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
  }, [dailyMap, selectedDate, subjects, getTargetMinutesForDate]);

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
          <p className="text-xs text-text-secondary mt-0.5">Consistency &amp; session history</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingSession(null);
            setManualOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </header>

      {/* Prominent Full-Width Current + Previous Month Heatmap */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">{anchorYear} Consistency</h2>
            <p className="text-[11px] text-text-secondary tabular-nums mt-0.5">
              {formatDuration(yearHeatmap.totalMs)} ({formatHoursDecimal(yearHeatmap.totalMs)}) · {yearHeatmap.activeDays} active days
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={jumpToday}
              className="px-2.5 py-1 rounded-lg border border-border-subtle bg-bg-secondary text-[11px] font-medium text-text-secondary hover:text-text-primary pressable"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg border border-border-subtle text-text-secondary hover:text-text-primary pressable"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg border border-border-subtle text-text-secondary hover:text-text-primary disabled:opacity-30 pressable"
              aria-label="Next month"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Larger Current Month Matrix */}
        <MonthCalendarMatrix
          year={anchorYear}
          monthIndex={anchorMonth}
          dailyMap={dailyMap}
          selectedDate={selectedDate}
          todayKey={todayKey}
          onSelect={setSelectedDate}
        />

        <div className="border-t border-border-subtle pt-4">
          <MonthCalendarMatrix
            year={prevYear}
            monthIndex={prevMonth}
            dailyMap={dailyMap}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onSelect={setSelectedDate}
          />
        </div>

        {/* Strictly Horizontal Intensity Legend (never wraps into a vertical strip) */}
        <div className="pt-3 border-t border-border-subtle">
          <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[10px] text-text-muted shrink-0">Less</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {LEGEND_ITEMS.map(({ level, label }) => (
                <div key={level} className="flex items-center gap-1 shrink-0">
                  <span
                    className={`w-3 h-3 rounded-[3px] shrink-0 ${LEVEL_STYLES[level]}`}
                    title={label}
                    aria-hidden="true"
                  />
                  <span className="text-[9px] text-text-muted whitespace-nowrap hidden sm:inline">
                    {label}
                  </span>
                </div>
              ))}
            </div>
            <span className="text-[10px] text-text-muted shrink-0">More</span>
          </div>
          <p className="text-[9px] text-text-muted text-center mt-1.5 sm:hidden tracking-wide">
            0h · &lt;1h · 1–2h · 2–4h · 4–6h · 6–8h · 8h+
          </p>
        </div>

        {/* Selected Day Drill-Down */}
        <div className="pt-3 border-t border-border-subtle space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-text-primary">{formatFullDate(selectedDate)}</p>
              {dailyDetails ? (
                <p className="text-[11px] text-text-secondary mt-0.5 tabular-nums">
                  {dailyDetails.sessionCount} {dailyDetails.sessionCount === 1 ? 'session' : 'sessions'} · {dailyDetails.targetPct}% of target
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
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {dailyDetails.subjectRows.map((sr) => (
                  <span
                    key={sr.id}
                    className="px-2 py-0.5 rounded-md bg-bg-secondary border border-border-subtle text-[11px] text-text-primary tabular-nums"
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

        {/* Progressive Disclosure: Full-Year Scrollable Matrix */}
        <div className="pt-2 border-t border-border-subtle">
          <button
            type="button"
            onClick={() => setShowYearMatrix((v) => !v)}
            className="w-full flex items-center justify-between text-xs text-text-secondary hover:text-text-primary py-1"
          >
            <span>Full {anchorYear} Overview</span>
            {showYearMatrix ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showYearMatrix && (
            <div className="mt-2.5 overflow-x-auto no-scrollbar pb-1" data-no-tab-swipe="true">
              <div className="w-max">
                <div className="flex gap-[3px] mb-1 text-[9px] text-text-muted">
                  {yearHeatmap.weeks.map((_, idx) => {
                    const m = yearHeatmap.monthLabels.find((x) => x.colIndex === idx);
                    return (
                      <div key={`yl-${idx}`} className="w-[12px] shrink-0 overflow-visible whitespace-nowrap">
                        {m ? m.label : ''}
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-[3px]">
                  {yearHeatmap.weeks.map((week, wIdx) => (
                    <div key={`yw-${wIdx}`} className="flex flex-col gap-[3px] shrink-0">
                      {week.map((cell, dIdx) =>
                        cell ? (
                          <button
                            key={cell.dateKey}
                            type="button"
                            onClick={() => setSelectedDate(cell.dateKey)}
                            title={`${cell.dateKey}: ${formatDuration(cell.durationMs)}`}
                            aria-label={`${cell.dateKey}: ${formatDuration(cell.durationMs)}`}
                            className={`w-[12px] h-[12px] rounded-[2px] shrink-0 ${LEVEL_STYLES[cell.level]} ${
                              cell.dateKey === selectedDate ? 'ring-1 ring-white' : ''
                            }`}
                          />
                        ) : (
                          <div key={`ye-${wIdx}-${dIdx}`} className="w-[12px] h-[12px] shrink-0" />
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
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
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors pressable ${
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
                  type="button"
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
          <div className="divide-y divide-border-subtle border-y border-border-subtle">
            {filteredSessions.map((session) => {
              const crossesMidnight = toDateKey(session.startTime) !== toDateKey(session.endTime);
              return (
                <div key={session.id} className="py-3.5 px-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-text-primary">
                          {session.subjectName}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-text-muted">
                          {session.sessionType} · {session.studyMode === 'passive' ? 'Passive' : 'Active'}
                        </span>
                        {typeof session.questionsSolved === 'number' && (
                          <span className="text-[10px] tabular-nums text-text-secondary">
                            · {session.questionsSolved} Qs
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5 truncate">{session.topicName}</p>
                      <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                        {formatFullDate(toDateKey(session.startTime))} · {formatTimeOfDay(session.startTime)} – {formatTimeOfDay(session.endTime)}
                        {crossesMidnight ? ' · Split across midnight' : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-base font-bold tabular-nums text-text-primary whitespace-nowrap">
                        {formatDuration(session.focusedDurationMs, true)}
                      </p>
                      <div className="flex items-center justify-end gap-0.5 mt-1">
                        <button
                          type="button"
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
                          type="button"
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
                    <p className="mt-2 text-xs text-text-secondary border-l border-border-strong pl-2.5">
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

      {/* Delete confirmation modal (portal) */}
      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="Delete this session?"
        subtitle="Totals, heatmap, streaks and analytics will recalculate automatically."
        maxWidthClass="max-w-sm"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteId(null)}
              className="flex-1 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (confirmDeleteId) await deleteSession(confirmDeleteId);
                setConfirmDeleteId(null);
              }}
              className="flex-1 py-2.5 rounded-xl bg-rose-500/85 text-white text-xs font-semibold pressable"
            >
              Delete
            </button>
          </div>
        }
      >
        <p className="text-xs text-text-secondary leading-relaxed">
          This action removes the selected session permanently from your local device.
        </p>
      </Modal>
    </div>
  );
};
