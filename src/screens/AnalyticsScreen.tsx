import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  buildDailySeries,
  buildMonthlySeries,
  buildWeeklySeries,
  calculatePercentChange,
  calculateRangeTotals,
  calculateSubjectBreakdown,
} from '../lib/analytics';
import {
  addDays,
  diffDays,
  formatDuration,
  formatHoursDecimal,
  formatMonthShort,
  formatShortDate,
  getDateRangeForPreset,
  getMonthEnd,
  getMonthStart,
  getWeekEnd,
  getWeekStart,
  getYearEnd,
  getYearStart,
  parseDateKey,
  toDateKey,
} from '../lib/dateUtils';
import { CHART_SHADES } from '../lib/seed';
import { DateRangePreset } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { QuestionAnalyticsSection } from '../components/analytics/QuestionAnalyticsSection';

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: '3M' },
  { id: 'last_6_months', label: '6M' },
  { id: 'this_year', label: 'Year' },
  { id: 'custom', label: 'Custom' },
];

type ChartTooltipProps = {
  active?: boolean;
  payload?: { value: number; payload: { label?: string; subjectName?: string; durationMs?: number } }[];
  label?: string;
};

const MonochromeTooltip: React.FC<ChartTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  const title = label || item.payload.label || item.payload.subjectName || '';
  const ms =
    typeof item.payload.durationMs === 'number'
      ? item.payload.durationMs
      : Number(item.value || 0) * 3_600_000;
  return (
    <div className="px-3 py-2 rounded-lg bg-bg-elevated border border-border-strong text-xs shadow-lg">
      <p className="font-medium text-text-primary">{title}</p>
      <p className="text-text-secondary tabular-nums mt-0.5">
        {formatDuration(ms)} ({formatHoursDecimal(ms)})
      </p>
    </div>
  );
};

export const AnalyticsScreen: React.FC = () => {
  const { todayKey, sessions, subjects } = useStudy();
  const currentYear = parseDateKey(todayKey).getFullYear();

  const [preset, setPreset] = useState<DateRangePreset>('this_week');
  const [customStart, setCustomStart] = useState(() => addDays(todayKey, -13));
  const [customEnd, setCustomEnd] = useState(todayKey);
  const [excludedSubjectIds, setExcludedSubjectIds] = useState<Set<string>>(new Set());
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [drillSubjectId, setDrillSubjectId] = useState<string | null>(null);

  const selectedSubjectIds = useMemo(() => {
    const active = new Set<string>();
    for (const s of subjects) {
      if (!excludedSubjectIds.has(s.id)) active.add(s.id);
    }
    return active;
  }, [subjects, excludedSubjectIds]);

  const toggleSubject = (id: string) => {
    setExcludedSubjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (subjects.length - next.size > 1) next.add(id); // keep at least 1 selected
      return next;
    });
  };

  const range = useMemo(
    () => getDateRangeForPreset(preset, todayKey, customStart, customEnd),
    [preset, todayKey, customStart, customEnd]
  );

  const rangeTotals = useMemo(
    () => calculateRangeTotals(sessions, range.start, range.end, selectedSubjectIds),
    [sessions, range.start, range.end, selectedSubjectIds]
  );

  const subjectBreakdown = useMemo(
    () => calculateSubjectBreakdown(sessions, subjects, range.start, range.end, selectedSubjectIds),
    [sessions, subjects, range.start, range.end, selectedSubjectIds]
  );

  const catCoreBreakdown = useMemo(
    () => subjectBreakdown.filter((s) => s.isCoreCat),
    [subjectBreakdown]
  );

  // B. Daily study graph (Mon–Sun for current week)
  const thisMon = getWeekStart(todayKey);
  const thisSun = getWeekEnd(todayKey);
  const dailyWeekSeries = useMemo(
    () => buildDailySeries(sessions, thisMon, thisSun, selectedSubjectIds),
    [sessions, thisMon, thisSun, selectedSubjectIds]
  );
  const elapsedWeekDays = diffDays(thisMon, todayKey);
  const lastWeekEquivStart = addDays(thisMon, -7);
  const lastWeekEquivEnd = addDays(lastWeekEquivStart, elapsedWeekDays);
  const thisWeekTotals = useMemo(
    () => calculateRangeTotals(sessions, thisMon, todayKey, selectedSubjectIds),
    [sessions, thisMon, todayKey, selectedSubjectIds]
  );
  const lastWeekEquivTotals = useMemo(
    () => calculateRangeTotals(sessions, lastWeekEquivStart, lastWeekEquivEnd, selectedSubjectIds),
    [sessions, lastWeekEquivStart, lastWeekEquivEnd, selectedSubjectIds]
  );
  const weekPctChange = calculatePercentChange(thisWeekTotals.totalMs, lastWeekEquivTotals.totalMs);

  // C. Weekly comparison (last 8 weeks)
  const weeklySeries = useMemo(
    () => buildWeeklySeries(sessions, 8, todayKey, selectedSubjectIds),
    [sessions, todayKey, selectedSubjectIds]
  );

  // D. Monthly comparison (Jan–Dec)
  const monthlySeries = useMemo(
    () => buildMonthlySeries(sessions, selectedYear, todayKey, selectedSubjectIds),
    [sessions, selectedYear, todayKey, selectedSubjectIds]
  );
  const curMonthStart = getMonthStart(todayKey);
  const prevMonthDate = parseDateKey(curMonthStart);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStart = toDateKey(prevMonthDate);
  const prevMonthEnd = getMonthEnd(prevMonthStart);
  const curMonthTotals = useMemo(
    () => calculateRangeTotals(sessions, curMonthStart, todayKey, selectedSubjectIds),
    [sessions, curMonthStart, todayKey, selectedSubjectIds]
  );
  const prevMonthTotals = useMemo(
    () => calculateRangeTotals(sessions, prevMonthStart, prevMonthEnd, selectedSubjectIds),
    [sessions, prevMonthStart, prevMonthEnd, selectedSubjectIds]
  );
  const monthPctChange = calculatePercentChange(curMonthTotals.totalMs, prevMonthTotals.totalMs);

  // E. Yearly analytics
  const yearStart = getYearStart(selectedYear);
  const yearEnd = selectedYear === currentYear ? todayKey : getYearEnd(selectedYear);
  const yearTotals = useMemo(
    () => calculateRangeTotals(sessions, yearStart, yearEnd, selectedSubjectIds),
    [sessions, yearStart, yearEnd, selectedSubjectIds]
  );
  const bestMonth = useMemo(() => {
    const active = monthlySeries.filter((m) => m.durationMs > 0);
    if (active.length === 0) return null;
    return active.reduce((best, cur) => (cur.durationMs > best.durationMs ? cur : best));
  }, [monthlySeries]);
  const yearSubjectBreakdown = useMemo(
    () => calculateSubjectBreakdown(sessions, subjects, yearStart, yearEnd, selectedSubjectIds),
    [sessions, subjects, yearStart, yearEnd, selectedSubjectIds]
  );

  const drilledSessions = useMemo(() => {
    if (!drillSubjectId) return [];
    return sessions
      .filter((s) => {
        if (s.subjectId !== drillSubjectId) return false;
        const dKey = toDateKey(s.startTime);
        return dKey >= range.start && dKey <= range.end;
      })
      .slice(0, 6);
  }, [drillSubjectId, sessions, range.start, range.end]);

  return (
    <div className="space-y-5 pb-6 animate-fade-in">
      <header className="pt-2">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Analytics</h1>
        <p className="text-xs text-text-secondary mt-0.5">All charts generated from real saved records</p>
      </header>

      {/* Date Range Presets */}
      <div className="space-y-2.5">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                  active
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'bg-bg-card text-text-secondary border-border-subtle hover:border-border-strong'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={customStart}
              max={customEnd}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-2 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary"
            />
            <input
              type="date"
              value={customEnd}
              min={customStart}
              max={todayKey}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-2 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary"
            />
          </div>
        )}

        {/* Subject filter pills */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setExcludedSubjectIds(new Set())}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
              excludedSubjectIds.size === 0
                ? 'border-text-primary text-text-primary bg-bg-elevated'
                : 'border-border-subtle text-text-muted'
            }`}
          >
            All
          </button>
          <button
            onClick={() => {
              const ex = new Set<string>();
              for (const s of subjects) if (!s.isCoreCat) ex.add(s.id);
              setExcludedSubjectIds(ex);
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border-subtle text-text-secondary whitespace-nowrap hover:border-border-strong"
          >
            CAT Core
          </button>
          {subjects.map((s) => {
            const included = !excludedSubjectIds.has(s.id);
            return (
              <button
                key={s.id}
                onClick={() => toggleSubject(s.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors ${
                  included
                    ? 'border-border-strong text-text-primary bg-bg-card'
                    : 'border-border-subtle text-text-muted opacity-45 line-through'
                }`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Range Summary */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Total</p>
          <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
            {formatDuration(rangeTotals.totalMs)}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Sessions</p>
          <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
            {rangeTotals.sessionCount}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <p className="text-[10px] uppercase tracking-wider text-text-muted">Avg / Day</p>
          <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
            {formatDuration(rangeTotals.avgDailyMs)}
          </p>
        </div>
      </section>

      {sessions.length > 0 && (
        <QuestionAnalyticsSection
          sessions={sessions}
          subjects={subjects}
          rangeStart={range.start}
          rangeEnd={range.end}
          rangeLabel={range.label}
          todayKey={todayKey}
          selectedYear={selectedYear}
          selectedSubjectIds={selectedSubjectIds}
        />
      )}

      {sessions.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No analytics data yet"
          description="Complete your first study session to unlock subject comparisons, daily/weekly/monthly charts, and yearly trends."
        />
      ) : (
        <>
          {/* CAT Core Highlight */}
          {catCoreBreakdown.length > 0 && (
            <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
              <h2 className="text-sm font-semibold text-text-primary mb-3">
                CAT Core Comparison · {range.label}
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {['Quant', 'VARC', 'DILR'].map((name) => {
                  const found = catCoreBreakdown.find((b) => b.subjectName === name);
                  return (
                    <div
                      key={name}
                      className="p-3 rounded-xl bg-bg-secondary border border-border-subtle text-center min-w-0"
                    >
                      <p className="text-[11px] text-text-muted truncate">{name}</p>
                      <p className="text-sm font-bold tabular-nums text-text-primary mt-1 whitespace-nowrap">
                        {found ? formatDuration(found.durationMs) : '0m'}
                      </p>
                      <p className="text-[10px] text-text-secondary tabular-nums mt-0.5 whitespace-nowrap">
                        {found ? `${Math.round(found.percentage)}%` : '0%'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* A. Subject-wise Comparison + F. Donut Distribution */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Subject Distribution · {range.label}</h2>
              <p className="text-[11px] text-text-muted mt-0.5">Tap a row to drill into recent sessions</p>
            </div>

            {subjectBreakdown.length === 0 ? (
              <p className="text-xs text-text-muted py-4 text-center">No sessions in this date range.</p>
            ) : (
              <>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={subjectBreakdown}
                        dataKey="durationMs"
                        nameKey="subjectName"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={2}
                        stroke="var(--bg-card)"
                        strokeWidth={2}
                        isAnimationActive={false}
                      >
                        {subjectBreakdown.map((item, idx) => (
                          <Cell
                            key={`cell-${item.subjectId}`}
                            fill={CHART_SHADES[idx % CHART_SHADES.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip content={<MonochromeTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Aligned monochrome legend with crisp swatches & zero label overlap */}
                <div className="divide-y divide-border-subtle">
                  {subjectBreakdown.map((item, idx) => {
                    const shade = CHART_SHADES[idx % CHART_SHADES.length];
                    return (
                      <button
                        key={item.subjectId}
                        type="button"
                        onClick={() =>
                          setDrillSubjectId((prev) => (prev === item.subjectId ? null : item.subjectId))
                        }
                        className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-bg-elevated/40 px-1 rounded transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className="w-3 h-3 rounded-[3px] shrink-0 border border-white/25"
                            style={{ backgroundColor: shade }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-text-primary truncate">
                              {item.subjectName}
                            </p>
                            <p className="text-[10px] text-text-muted tabular-nums truncate">
                              {item.sessionCount} {item.sessionCount === 1 ? 'session' : 'sessions'} · avg {formatDuration(item.avgSessionMs)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums pl-2">
                          <p className="text-xs font-semibold text-text-primary whitespace-nowrap">
                            {formatDuration(item.durationMs)}
                          </p>
                          <p className="text-[10px] text-text-muted whitespace-nowrap">
                            {item.percentage.toFixed(1)}%
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {drillSubjectId && (
                  <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle space-y-1.5">
                    <p className="text-[11px] font-medium text-text-secondary">
                      Recent {subjects.find((s) => s.id === drillSubjectId)?.name} sessions in range
                    </p>
                    {drilledSessions.length === 0 ? (
                      <p className="text-[11px] text-text-muted">None directly starting in this range.</p>
                    ) : (
                      drilledSessions.map((ds) => (
                        <div key={ds.id} className="flex justify-between text-[11px] text-text-primary tabular-nums">
                          <span className="truncate pr-2">
                            {formatShortDate(toDateKey(ds.startTime))} · {ds.topicName}
                          </span>
                          <span className="text-text-secondary shrink-0">{formatDuration(ds.focusedDurationMs)}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* B. Daily Study Graph (Mon–Sun) */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text-primary">Daily Study (Mon–Sun)</h2>
                <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                  {formatDuration(thisWeekTotals.totalMs)} so far · avg {formatDuration(thisWeekTotals.avgDailyMs)}/day
                </p>
              </div>
              {weekPctChange !== null && (
                <span
                  className={`text-[11px] font-semibold px-2 py-1 rounded-lg bg-bg-elevated border border-border-subtle tabular-nums ${
                    weekPctChange > 0
                      ? 'text-emerald-400'
                      : weekPctChange < 0
                      ? 'text-rose-400'
                      : 'text-text-primary'
                  }`}
                >
                  {weekPctChange >= 0 ? '+' : ''}
                  {Math.round(weekPctChange)}% vs last wk
                </span>
              )}
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyWeekSeries} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<MonochromeTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar dataKey="hours" fill="var(--text-primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Best day</span>
                <p className="font-semibold text-text-primary tabular-nums mt-0.5">
                  {thisWeekTotals.bestDay
                    ? `${formatShortDate(thisWeekTotals.bestDay.dateKey)} (${formatDuration(thisWeekTotals.bestDay.durationMs)})`
                    : '—'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Lowest day</span>
                <p className="font-semibold text-text-primary tabular-nums mt-0.5">
                  {thisWeekTotals.lowestDay
                    ? `${formatShortDate(thisWeekTotals.lowestDay.dateKey)} (${formatDuration(thisWeekTotals.lowestDay.durationMs)})`
                    : '—'}
                </p>
              </div>
            </div>
          </section>

          {/* C. Weekly Comparison */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Weekly Comparison (8 Weeks)</h2>
              <p className="text-[11px] text-text-muted mt-0.5">
                *Current week is incomplete. Comparison uses equivalent elapsed days.
              </p>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklySeries} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<MonochromeTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar dataKey="hours" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {weeklySeries.map((entry) => (
                      <Cell
                        key={entry.weekStart}
                        fill={entry.isIncomplete ? '#a3a3a3' : '#ffffff'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-border-subtle tabular-nums">
              <span className="text-text-secondary">
                Equiv. diff: {thisWeekTotals.totalMs >= lastWeekEquivTotals.totalMs ? '+' : '−'}
                {formatDuration(Math.abs(thisWeekTotals.totalMs - lastWeekEquivTotals.totalMs))}
              </span>
              <span className="text-text-muted">
                Last wk same days: {formatDuration(lastWeekEquivTotals.totalMs)}
              </span>
            </div>
          </section>

          {/* D. Monthly Comparison (Jan–Dec) */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text-primary">Monthly Overview ({selectedYear})</h2>
                <p className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                  This month: {formatDuration(curMonthTotals.totalMs)} · avg {formatDuration(curMonthTotals.avgDailyMs)}/day
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setSelectedYear((y) => y - 1)}
                  className="px-2 py-1 rounded-lg border border-border-subtle text-[10px] text-text-secondary"
                >
                  {selectedYear - 1}
                </button>
                {selectedYear < currentYear && (
                  <button
                    onClick={() => setSelectedYear((y) => y + 1)}
                    className="px-2 py-1 rounded-lg border border-border-subtle text-[10px] text-text-secondary"
                  >
                    {selectedYear + 1}
                  </button>
                )}
              </div>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<MonochromeTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar dataKey="hours" fill="#d4d4d4" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {monthPctChange !== null && (
              <p className="text-[11px] text-text-secondary tabular-nums">
                {monthPctChange >= 0 ? '+' : ''}
                {Math.round(monthPctChange)}% compared to last month ({formatDuration(prevMonthTotals.totalMs)}).
              </p>
            )}
          </section>

          {/* E. Yearly Analytics Summary (single authoritative instance) */}
          <section
            key={`yearly-summary-${selectedYear}`}
            id="yearly-summary-section"
            data-section="yearly-summary"
            className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3"
          >
            <h2 className="text-sm font-semibold text-text-primary">{selectedYear} Yearly Summary</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Total Focused</span>
                <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
                  {formatDuration(yearTotals.totalMs)}
                </p>
                <p className="text-[10px] text-text-muted tabular-nums">
                  {formatHoursDecimal(yearTotals.totalMs)} exact
                </p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Total Sessions</span>
                <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
                  {yearTotals.sessionCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Best Month</span>
                <p className="font-semibold text-text-primary tabular-nums mt-0.5">
                  {bestMonth ? `${formatMonthShort(bestMonth.monthIndex)} (${formatDuration(bestMonth.durationMs)})` : '—'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle">
                <span className="text-text-muted">Best Day</span>
                <p className="font-semibold text-text-primary tabular-nums mt-0.5">
                  {yearTotals.bestDay
                    ? `${formatShortDate(yearTotals.bestDay.dateKey)} (${formatDuration(yearTotals.bestDay.durationMs)})`
                    : '—'}
                </p>
              </div>
            </div>

            {yearSubjectBreakdown.length > 0 && (
              <div className="pt-2 border-t border-border-subtle space-y-2">
                <p className="text-[11px] text-text-muted">Subject-wise Yearly Breakdown</p>
                {yearSubjectBreakdown.map((item) => (
                  <div key={`yr-sub-${item.subjectId}`} className="flex items-center justify-between gap-3 text-xs tabular-nums">
                    <span className="text-text-primary truncate">{item.subjectName}</span>
                    <span className="text-text-secondary shrink-0 whitespace-nowrap">
                      {formatDuration(item.durationMs)} ({Math.round(item.percentage)}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
