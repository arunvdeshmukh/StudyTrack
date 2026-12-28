import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  calculatePersonalRecords,
  calculateStreaks,
  generateInsights,
} from '../lib/analytics';
import {
  calculateAchievements,
  calculateMostQuestionsInOneDay,
  calculateXpAndLevel,
} from '../lib/gamification';
import { calculateBestWeeklyCompletionRate } from '../lib/plannerAnalytics';
import { BackupValidationResult, validateBackupJson } from '../lib/backup';
import {
  formatDuration,
  formatHoursDecimal,
  formatMonthYear,
  formatShortDate,
} from '../lib/dateUtils';
import { DAILY_TARGET_OPTIONS } from '../lib/seed';
import { Modal } from '../components/ui/Modal';
import { StudyTrackLogo } from '../components/ui/StudyTrackLogo';
import { NotificationsAndQuotesSection } from '../components/settings/NotificationsAndQuotesSection';
import { CloudSyncSection } from '../components/settings/CloudSyncSection';

export const ProfileScreen: React.FC = () => {
  const {
    todayKey,
    storageEngine,
    sessions,
    tasks,
    subjects,
    topics,
    settings,
    vocabReviews,
    backupMeta,
    updateSettings,
    setDailyTargetHours,
    addSubject,
    deleteSubject,
    addTopic,
    deleteTopic,
    exportJsonBackup,
    exportCsvSessions,
    restoreFromBackup,
    deleteAllData,
    showToast,
  } = useStudy();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [section, setSection] = useState<'profile' | 'settings'>('profile');
  const [showXpBreakdown, setShowXpBreakdown] = useState(false);

  // Custom subject/topic state
  const [newSubject, setNewSubject] = useState('');
  const [topicSubjectId, setTopicSubjectId] = useState(subjects[0]?.id || '');
  const [newTopic, setNewTopic] = useState('');

  // Restore backup modal
  const [pendingBackup, setPendingBackup] = useState<BackupValidationResult | null>(null);
  const [restoreError, setRestoreError] = useState('');

  // Delete all confirmation
  const [confirmWipe, setConfirmWipe] = useState(false);

  const validSessions = useMemo(
    () => sessions.filter((s) => s.focusedDurationMs > 0),
    [sessions]
  );

  const totalMs = useMemo(
    () => validSessions.reduce((acc, s) => acc + s.focusedDurationMs, 0),
    [validSessions]
  );

  const streaks = useMemo(() => calculateStreaks(validSessions, todayKey), [validSessions, todayKey]);
  const records = useMemo(
    () => calculatePersonalRecords(validSessions, subjects, todayKey),
    [validSessions, subjects, todayKey]
  );
  const mostQuestionsDay = useMemo(
    () => calculateMostQuestionsInOneDay(validSessions, todayKey),
    [validSessions, todayKey]
  );
  const bestWeeklyCompletion = useMemo(
    () => calculateBestWeeklyCompletionRate(tasks, validSessions, todayKey),
    [tasks, validSessions, todayKey]
  );
  const xp = useMemo(
    () => calculateXpAndLevel(validSessions, tasks, vocabReviews.length),
    [validSessions, tasks, vocabReviews.length]
  );
  const achievements = useMemo(
    () => calculateAchievements(validSessions, subjects, todayKey),
    [validSessions, subjects, todayKey]
  );
  const insights = useMemo(
    () => generateInsights(validSessions, subjects, todayKey),
    [validSessions, subjects, todayKey]
  );

  const avgDailyMs = streaks.totalStudyDays > 0 ? totalMs / streaks.totalStudyDays : 0;
  const avgSessionMs = validSessions.length > 0 ? totalMs / validSessions.length : 0;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError('');
    try {
      const text = await file.text();
      const result = validateBackupJson(text);
      if (!result.valid) {
        setRestoreError(result.error || 'Invalid backup file.');
        showToast(result.error || 'Invalid backup file.', 'error');
        return;
      }
      setPendingBackup(result);
    } catch {
      setRestoreError('Failed to read the selected file.');
      showToast('Failed to read file.', 'error');
    }
  };

  const handleAddSubject = async () => {
    const res = await addSubject(newSubject);
    if (res.ok) setNewSubject('');
    else if (res.error) showToast(res.error, 'error');
  };

  const handleAddTopic = async () => {
    const subId = topicSubjectId || subjects[0]?.id;
    if (!subId) return;
    const res = await addTopic(subId, newTopic);
    if (res.ok) setNewTopic('');
    else if (res.error) showToast(res.error, 'error');
  };

  const unlockedCount = achievements.filter((m) => m.unlocked).length;

  return (
    <div className="space-y-5 pb-6 animate-fade-in">
      <header className="pt-2 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {settings.displayName || 'Profile'}
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            {settings.examLabel} · Private local profile
          </p>
        </div>

        <div className="flex p-1 rounded-xl bg-bg-card border border-border-subtle">
          <button
            onClick={() => setSection('profile')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              section === 'profile' ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
            }`}
          >
            Records
          </button>
          <button
            onClick={() => setSection('settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              section === 'settings' ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
            }`}
          >
            Settings
          </button>
        </div>
      </header>

      {section === 'profile' ? (
        <>
          {/* Restrained Roman-Numeral Level & XP Card */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <button
              type="button"
              onClick={() => setShowXpBreakdown((v) => !v)}
              className="w-full flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-xl border bg-bg-elevated flex items-center justify-center font-semibold text-base tracking-wider ${xp.currentLevel.accentClass}`}
                >
                  {xp.currentLevel.roman}
                </div>
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    Level {xp.currentLevel.roman} · {xp.currentLevel.title}
                  </p>
                  <p className="text-[11px] text-text-secondary tabular-nums mt-0.5">
                    {xp.totalXp.toLocaleString()} XP
                    {xp.nextLevel ? ` · ${xp.nextLevel.minXp - xp.totalXp} XP to ${xp.nextLevel.roman}` : ' · Max level'}
                  </p>
                </div>
              </div>
              {showXpBreakdown ? (
                <ChevronUp className="w-4 h-4 text-text-muted" />
              ) : (
                <ChevronDown className="w-4 h-4 text-text-muted" />
              )}
            </button>

            <div className="h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
              <div
                className="h-full bg-text-primary transition-all duration-300"
                style={{ width: `${xp.progressPct}%` }}
              />
            </div>

            {showXpBreakdown && (
              <div className="pt-2 border-t border-border-subtle grid grid-cols-2 gap-1.5 text-[11px] tabular-nums animate-fade-in">
                <span className="text-text-muted">Active study</span>
                <span className="text-right text-text-primary">+{xp.activeStudyXp} XP</span>
                <span className="text-text-muted">Passive study</span>
                <span className="text-right text-text-primary">+{xp.passiveStudyXp} XP</span>
                <span className="text-text-muted">Questions solved</span>
                <span className="text-right text-text-primary">+{xp.questionsXp} XP</span>
                <span className="text-text-muted">Tasks completed</span>
                <span className="text-right text-text-primary">+{xp.tasksXp} XP</span>
                <span className="text-text-muted">Mock analysis bonus</span>
                <span className="text-right text-text-primary">+{xp.mockBonusXp} XP</span>
                <span className="text-text-muted">Vocabulary reviews</span>
                <span className="text-right text-text-primary">+{xp.vocabXp} XP</span>
              </div>
            )}
          </section>

          {/* Strava-style Career Totals */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Total Focused</p>
              <p className="text-xl font-bold tabular-nums text-text-primary mt-1">
                {formatDuration(totalMs)}
              </p>
              <p className="text-[10px] text-text-muted tabular-nums mt-0.5">
                {formatHoursDecimal(totalMs)} exact
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Total Sessions</p>
              <p className="text-2xl font-bold tabular-nums text-text-primary mt-1">
                {validSessions.length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Current Streak</p>
              <p className="text-2xl font-bold tabular-nums text-text-primary mt-1">
                {streaks.currentStreak}d
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Longest Streak</p>
              <p className="text-2xl font-bold tabular-nums text-text-primary mt-1">
                {streaks.longestStreak}d
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Avg / Active Day</p>
              <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
                {formatDuration(avgDailyMs)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Avg Session</p>
              <p className="text-lg font-bold tabular-nums text-text-primary mt-0.5">
                {formatDuration(avgSessionMs)}
              </p>
            </div>
          </section>

          <p className="text-[11px] text-text-muted px-1 tabular-nums">
            Total active study days: {streaks.totalStudyDays}
          </p>

          {/* Personal Records */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-300/85" />
              <h2 className="text-sm font-semibold text-text-primary">Personal Records</h2>
            </div>

            {validSessions.length === 0 ? (
              <p className="text-xs text-text-muted py-2">
                Records unlock automatically once you complete your first valid focused session.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle text-xs">
                <RecordRow
                  label="Longest Session"
                  value={records.longestSession ? formatDuration(records.longestSession.focusedDurationMs) : '—'}
                  sub={records.longestSession ? `${records.longestSession.subjectName} · ${records.longestSession.topicName}` : undefined}
                />
                <RecordRow
                  label="Highest Hours in One Day"
                  value={records.bestDay ? formatDuration(records.bestDay.durationMs) : '—'}
                  sub={records.bestDay ? formatShortDate(records.bestDay.dateKey) : undefined}
                />
                <RecordRow
                  label="Highest Hours in One Week"
                  value={records.bestWeek ? formatHoursDecimal(records.bestWeek.durationMs) : '—'}
                  sub={records.bestWeek ? `${formatShortDate(records.bestWeek.weekStart)} – ${formatShortDate(records.bestWeek.weekEnd)}` : undefined}
                />
                <RecordRow
                  label="Highest Hours in One Month"
                  value={records.bestMonth ? formatHoursDecimal(records.bestMonth.durationMs) : '—'}
                  sub={records.bestMonth ? formatMonthYear(`${records.bestMonth.monthKey}-01`) : undefined}
                />
                <RecordRow
                  label="Most Productive Subject"
                  value={records.mostProductiveSubject ? records.mostProductiveSubject.subjectName : '—'}
                  sub={records.mostProductiveSubject ? formatHoursDecimal(records.mostProductiveSubject.durationMs) : undefined}
                />
                <RecordRow
                  label="Most Sessions in One Day"
                  value={records.mostSessionsInOneDay ? `${records.mostSessionsInOneDay.count}` : '—'}
                  sub={records.mostSessionsInOneDay ? formatShortDate(records.mostSessionsInOneDay.dateKey) : undefined}
                />
                <RecordRow
                  label="Most Consistent Week"
                  value={records.mostConsistentWeek ? `${records.mostConsistentWeek.activeDays}/7 days` : '—'}
                  sub={
                    records.mostConsistentWeek
                      ? `${formatShortDate(records.mostConsistentWeek.weekStart)} · ${formatHoursDecimal(records.mostConsistentWeek.durationMs)}`
                      : undefined
                  }
                />
                {mostQuestionsDay && (
                  <RecordRow
                    label="Most Questions in One Day"
                    value={`${mostQuestionsDay.count} Qs`}
                    sub={formatShortDate(mostQuestionsDay.dateKey)}
                    isPr
                  />
                )}
                {bestWeeklyCompletion && (
                  <RecordRow
                    label="Best Weekly Task Rate"
                    value={`${bestWeeklyCompletion.ratePct}%`}
                    sub={`${formatShortDate(bestWeeklyCompletion.weekStart)} (${bestWeeklyCompletion.completed}/${bestWeeklyCompletion.totalDue})`}
                    isPr
                  />
                )}
              </div>
            )}
          </section>

          {/* Productivity Insights */}
          {insights.length > 0 && (
            <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-2.5">
              <h2 className="text-sm font-semibold text-text-primary">Productivity Insights</h2>
              <ul className="space-y-2">
                {insights.map((text, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-text-secondary bg-bg-secondary border border-border-subtle rounded-xl px-3 py-2.5 leading-relaxed"
                  >
                    {text}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Achievements */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-text-primary" />
                <h2 className="text-sm font-semibold text-text-primary">Achievements</h2>
              </div>
              <span className="text-xs text-text-muted tabular-nums">
                {unlockedCount} / {achievements.length}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {achievements.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    m.unlocked
                      ? 'bg-bg-elevated border-text-primary/40'
                      : 'bg-bg-secondary border-border-subtle opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-text-primary">{m.title}</span>
                    {m.unlocked ? (
                      <Check className="w-3.5 h-3.5 text-amber-300/90 shrink-0" />
                    ) : (
                      <Lock className="w-3 h-3 text-text-muted shrink-0" />
                    )}
                  </div>
                  <p className="text-[10px] text-text-muted mb-2">{m.requirement}</p>
                  <div className="h-1 w-full rounded-full bg-bg-card overflow-hidden">
                    <div
                      className="h-full bg-text-primary transition-all"
                      style={{ width: `${m.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        /* SETTINGS TAB */
        <div className="space-y-4">
          {/* General Preferences */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3.5">
            <h2 className="text-sm font-semibold text-text-primary">Preferences</h2>

            <label className="block">
              <span className="text-xs text-text-secondary">Display Name</span>
              <input
                type="text"
                value={settings.displayName}
                onChange={(e) => updateSettings({ displayName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              />
            </label>

            <label className="block">
              <span className="text-xs text-text-secondary">
                CAT 2027 Target Date <span className="text-text-muted">(editable assumption)</span>
              </span>
              <input
                type="date"
                value={settings.examDate}
                onChange={(e) => e.target.value && updateSettings({ examDate: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
              />
            </label>

            <div>
              <span className="text-xs text-text-secondary block mb-1.5">Daily Study Target</span>
              <div className="grid grid-cols-6 gap-1.5">
                {DAILY_TARGET_OPTIONS.map((h) => (
                  <button
                    key={h}
                    onClick={() => setDailyTargetHours(h)}
                    className={`py-2 rounded-lg text-xs font-semibold border tabular-nums ${
                      settings.dailyTargetHours === h
                        ? 'bg-text-primary text-bg-primary border-text-primary'
                        : 'border-border-subtle text-text-secondary'
                    }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-text-secondary">Theme</span>
              <div className="flex gap-1.5">
                {(['dark', 'light'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => updateSettings({ theme: t })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                      settings.theme === t
                        ? 'bg-text-primary text-bg-primary border-text-primary'
                        : 'border-border-subtle text-text-secondary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block">
                <span className="text-xs text-text-secondary">Pomodoro Focus (min)</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={settings.pomodoroFocusMinutes}
                  onChange={(e) =>
                    updateSettings({ pomodoroFocusMinutes: Math.max(1, Number(e.target.value) || 50) })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs text-text-secondary">Pomodoro Break (min)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={settings.pomodoroBreakMinutes}
                  onChange={(e) =>
                    updateSettings({ pomodoroBreakMinutes: Math.max(1, Number(e.target.value) || 10) })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary tabular-nums"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-text-secondary">Sound alerts on timer completion</span>
              <button
                type="button"
                onClick={() => updateSettings({ soundAlertEnabled: !settings.soundAlertEnabled })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border pressable ${
                  settings.soundAlertEnabled
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'border-border-subtle text-text-muted'
                }`}
              >
                {settings.soundAlertEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <div>
                <span className="text-xs text-text-secondary block">Haptic feedback</span>
                <span className="text-[10px] text-text-muted">Subtle vibration on key actions</span>
              </div>
              <button
                type="button"
                onClick={() => updateSettings({ hapticsEnabled: settings.hapticsEnabled === false })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border pressable ${
                  settings.hapticsEnabled !== false
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'border-border-subtle text-text-muted'
                }`}
              >
                {settings.hapticsEnabled !== false ? 'On' : 'Off'}
              </button>
            </div>
          </section>

          {/* Custom Subjects & Topics */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-4">
            <h2 className="text-sm font-semibold text-text-primary">Subjects &amp; Topics</h2>

            <div className="flex gap-2">
              <input
                type="text"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Add custom subject..."
                className="flex-1 px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted"
              />
              <button
                onClick={handleAddSubject}
                className="px-3.5 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {subjects.map((sub) => (
                <div
                  key={sub.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-bg-secondary border border-border-subtle text-xs text-text-primary"
                >
                  <span>{sub.name}</span>
                  {!sub.isDefault && (
                    <button
                      onClick={() => deleteSubject(sub.id)}
                      className="text-text-muted hover:text-text-primary"
                      aria-label={`Delete ${sub.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-border-subtle space-y-2.5">
              <span className="text-xs text-text-secondary block">Manage topics</span>
              <select
                value={topicSubjectId}
                onChange={(e) => setTopicSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="Add custom topic..."
                  className="flex-1 px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted"
                />
                <button
                  onClick={handleAddTopic}
                  className="px-3.5 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
                >
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {topics
                  .filter((t) => t.subjectId === (topicSubjectId || subjects[0]?.id))
                  .map((t) => (
                    <div
                      key={t.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-bg-elevated border border-border-subtle text-[11px] text-text-secondary"
                    >
                      <span>{t.name}</span>
                      {!t.isDefault && (
                        <button
                          onClick={() => deleteTopic(t.id)}
                          className="text-text-muted hover:text-text-primary"
                          aria-label={`Delete ${t.name}`}
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          </section>

          {/* Notifications & Quotes */}
          <NotificationsAndQuotesSection />

          {/* Google Auth & Cloud Sync */}
          <CloudSyncSection />

          {/* Local Backup & Restore */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-text-primary" />
                <h2 className="text-sm font-semibold text-text-primary">Backup &amp; Restore</h2>
              </div>
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border border-border-subtle text-text-muted">
                {storageEngine === 'sqlite' ? 'Android SQLite' : 'Browser IndexedDB'}
              </span>
            </div>

            <p className="text-[11px] text-text-muted leading-relaxed">
              100% offline local storage. Export JSON backups to save manually to Google Drive or Files using Android&apos;s share sheet.
            </p>

            {restoreError && (
              <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
                {restoreError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={exportJsonBackup}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON Backup
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-border-strong bg-bg-elevated text-xs font-medium text-text-primary"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore JSON
                </button>
                <button
                  onClick={exportCsvSessions}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-border-strong bg-bg-elevated text-xs font-medium text-text-primary"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {(backupMeta.lastExportAt || backupMeta.lastRestoreAt) && (
              <div className="text-[10px] text-text-muted pt-1 space-y-0.5 tabular-nums">
                {backupMeta.lastExportAt && (
                  <p>Last export: {new Date(backupMeta.lastExportAt).toLocaleString()}</p>
                )}
                {backupMeta.lastRestoreAt && (
                  <p>Last restore: {new Date(backupMeta.lastRestoreAt).toLocaleString()}</p>
                )}
              </div>
            )}
          </section>

          {/* Danger Zone */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">Data Management</h2>
            <button
              onClick={() => setConfirmWipe(true)}
              className="w-full py-2.5 rounded-xl border border-border-strong text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors"
            >
              Delete All Local Data
            </button>
          </section>

          {/* About */}
          <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle text-xs text-text-secondary space-y-2">
            <div className="flex items-center gap-3">
              <StudyTrackLogo size={36} className="border border-white/10" />
              <div>
                <p className="font-semibold text-text-primary text-sm">StudyTrack</p>
                <p className="text-[11px] text-text-muted">Track Your Effort. Measure Your Progress.</p>
              </div>
            </div>
            <p className="text-[11px] text-text-muted pt-1">
              Private single-user study tracker for CAT 2027. No ads, no trackers, no account required.
            </p>
          </section>
        </div>
      )}

      {/* Restore Mode Confirmation Modal */}
      <Modal
        open={Boolean(pendingBackup)}
        onClose={() => setPendingBackup(null)}
        title="Restore Backup"
        subtitle="Verified valid StudyTrack JSON backup."
      >
        {pendingBackup?.summary && pendingBackup.backup && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-bg-card border border-border-subtle text-xs space-y-1 tabular-nums">
              <p className="text-text-primary font-medium">
                Exported: {new Date(pendingBackup.summary.exportedAt).toLocaleString()}
              </p>
              <p className="text-text-secondary">
                {pendingBackup.summary.sessions} sessions · {pendingBackup.summary.tasks} tasks · {pendingBackup.summary.subjects} subjects
              </p>
            </div>

            <div className="space-y-2 text-xs text-text-secondary leading-relaxed">
              <p>
                <strong className="text-text-primary">Merge</strong> keeps your current data and skips duplicate sessions.
              </p>
              <p>
                <strong className="text-text-primary">Replace</strong> clears existing records and restores this backup exactly.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={async () => {
                  const b = pendingBackup.backup!;
                  setPendingBackup(null);
                  await restoreFromBackup(b, 'merge');
                }}
                className="py-3 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
              >
                Merge Safely
              </button>
              <button
                onClick={async () => {
                  const b = pendingBackup.backup!;
                  setPendingBackup(null);
                  await restoreFromBackup(b, 'replace');
                }}
                className="py-3 rounded-xl border border-border-strong bg-bg-elevated text-text-primary text-xs font-semibold"
              >
                Replace All
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Wipe All Confirmation (portal modal) */}
      <Modal
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title="Delete all study data?"
        subtitle="Export a JSON backup first if you want a recovery copy."
        maxWidthClass="max-w-sm"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmWipe(false)}
              className="flex-1 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmWipe(false);
                await deleteAllData();
              }}
              className="flex-1 py-2.5 rounded-xl bg-rose-500/85 text-white text-xs font-semibold pressable"
            >
              Delete All
            </button>
          </div>
        }
      >
        <p className="text-xs text-text-secondary leading-relaxed">
          This permanently removes all saved sessions, tasks, vocabulary, quotes, custom subjects, and targets from this device.
        </p>
      </Modal>
    </div>
  );
};

const RecordRow: React.FC<{ label: string; value: string; sub?: string; isPr?: boolean }> = ({
  label,
  value,
  sub,
  isPr = false,
}) => (
  <div className="flex items-center justify-between py-2.5 gap-3">
    <span className="text-text-secondary">{label}</span>
    <div className="text-right tabular-nums">
      <p className={`font-semibold ${isPr ? 'text-emerald-400' : 'text-text-primary'}`}>{value}</p>
      {sub && <p className="text-[10px] text-text-muted">{sub}</p>}
    </div>
  </div>
);
