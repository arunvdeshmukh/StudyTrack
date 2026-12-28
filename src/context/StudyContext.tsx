import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { getStorage, StorageAdapter } from '../db';
import { getMonotonicMs } from '../lib/clock';
import {
  addDays,
  generateId,
  parseDateKey,
  toDateKey,
} from '../lib/dateUtils';
import {
  createBackupPayload,
  exportFile,
  generateSessionsCsv,
  mergeById,
  mergeSessionsDeduplicated,
} from '../lib/backup';
import { DEFAULT_SETTINGS } from '../lib/seed';
import { playCompletionTone, setHapticsEnabled, triggerHaptic } from '../lib/sound';
import {
  calculateRemainingMs,
  createActiveSession,
  finalizeActiveSession,
  isDuplicateSession,
  pauseActiveSession,
  resumeActiveSession,
  transitionPomodoroPhase,
} from '../lib/timerEngine';
import { createQuote } from '../lib/quotes';
import {
  analyzeBatchDeletion,
  BatchDeletionPreview,
  createVocabWord,
  normalizeVocabKey,
  planVocabBatchImport,
  scheduleNextReview,
  VocabBatchImportPlan,
} from '../lib/srs';
import {
  ActiveSession,
  AppSettings,
  AppTab,
  BackupMetadata,
  DailyTargetRecord,
  Quote,
  RecurrenceType,
  SessionType,
  StudyMode,
  StudySession,
  StudyTask,
  StudyTrackBackup,
  Subject,
  TaskPriority,
  TaskStatus,
  Topic,
  VocabBatchWord,
  VocabDifficulty,
  VocabDuplicateMode,
  VocabImportBatch,
  VocabImportUndoSnapshot,
  VocabReviewLog,
  VocabReviewOutcome,
  VocabWord,
} from '../types';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'error';
}

interface StartSessionOptions {
  subjectId: string;
  topicId: string;
  sessionType: Exclude<SessionType, 'manual'>;
  studyMode?: StudyMode;
  targetDurationMinutes?: number;
  breakDurationMinutes?: number;
  linkedTaskId?: string | null;
  notes?: string;
}

interface StudyContextValue {
  ready: boolean;
  storageEngine: 'sqlite' | 'indexeddb';
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  todayKey: string;

  sessions: StudySession[];
  activeSession: ActiveSession | null;
  subjects: Subject[];
  topics: Topic[];
  tasks: StudyTask[];
  dailyTargets: DailyTargetRecord[];
  settings: AppSettings;
  backupMeta: BackupMetadata;
  vocabWords: VocabWord[];
  vocabReviews: VocabReviewLog[];
  vocabBatches: VocabImportBatch[];
  vocabBatchWords: VocabBatchWord[];
  lastVocabUndo: VocabImportUndoSnapshot | null;
  quotes: Quote[];

  // Timer UI flow
  showStartModal: boolean;
  openStartModal: (preselect?: { subjectId?: string; topicId?: string; linkedTaskId?: string | null }) => void;
  closeStartModal: () => void;
  startModalPreselect: { subjectId?: string; topicId?: string; linkedTaskId?: string | null } | null;

  showActiveTimer: boolean;
  setShowActiveTimer: (show: boolean) => void;

  lastFinishedSession: StudySession | null;
  dismissFinishedSummary: () => void;

  // Actions: Timer
  startStudySession: (opts: StartSessionOptions) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  finishTimer: (notes?: string) => Promise<StudySession | null>;
  discardTimer: () => Promise<void>;
  switchSubject: () => Promise<void>;
  advancePomodoroPhase: () => Promise<void>;
  updateActiveNotes: (notes: string) => Promise<void>;

  // Actions: Sessions
  addManualSession: (input: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt' | 'isManual'>) => Promise<{ ok: boolean; error?: string }>;
  updateSession: (session: StudySession) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;

  // Actions: Subjects & Topics
  addSubject: (name: string) => Promise<{ ok: boolean; error?: string; subject?: Subject }>;
  deleteSubject: (id: string) => Promise<void>;
  addTopic: (subjectId: string, name: string) => Promise<{ ok: boolean; error?: string; topic?: Topic }>;
  deleteTopic: (id: string) => Promise<void>;

  // Actions: Tasks
  createTask: (input: {
    title: string;
    subjectId: string;
    topicId: string;
    scheduledDate: string;
    plannedDurationMin: number;
    priority: TaskPriority;
    notes: string;
    recurrence: RecurrenceType;
  }) => Promise<void>;
  updateTask: (task: StudyTask) => Promise<void>;
  setTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  duplicateTask: (task: StudyTask) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;

  // Actions: Vocabulary
  addVocabWord: (input: {
    word: string;
    meaning: string;
    pronunciation?: string;
    synonyms?: string[];
    antonyms?: string[];
    example?: string;
    category?: string;
    difficulty?: VocabDifficulty;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateVocabWord: (word: VocabWord) => Promise<void>;
  deleteVocabWord: (id: string) => Promise<void>;
  importVocabWords: (words: VocabWord[]) => Promise<void>;
  executeVocabBatchImport: (params: {
    rawText: string;
    sourceFileName: string;
    duplicateMode: VocabDuplicateMode;
  }) => Promise<VocabBatchImportPlan>;
  previewDeleteVocabBatch: (batchId: string) => BatchDeletionPreview;
  deleteVocabBatchSafely: (batchId: string) => Promise<BatchDeletionPreview>;
  undoLastVocabImport: () => Promise<{ ok: boolean; message: string }>;
  reviewVocabWord: (wordId: string, outcome: VocabReviewOutcome) => Promise<VocabWord | null>;

  // Actions: Quotes
  addQuote: (text: string, author?: string) => Promise<{ ok: boolean; error?: string }>;
  updateQuote: (quote: Quote) => Promise<void>;
  deleteQuote: (id: string) => Promise<void>;
  importQuotes: (quotes: Quote[]) => Promise<void>;

  // Actions: Settings & Backup
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  setDailyTargetHours: (hours: number) => Promise<void>;
  getTargetMinutesForDate: (dateKey: string) => number;
  exportJsonBackup: () => Promise<void>;
  exportCsvSessions: () => Promise<void>;
  restoreFromBackup: (backup: StudyTrackBackup, mode: 'replace' | 'merge') => Promise<{ addedSessions: number }>;
  deleteAllData: () => Promise<void>;

  // Toast
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'default' | 'error') => void;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const storageRef = useRef<StorageAdapter | null>(null);
  const [ready, setReady] = useState(false);
  const [storageEngine, setStorageEngine] = useState<'sqlite' | 'indexeddb'>('indexeddb');
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [todayKey, setTodayKey] = useState(() => toDateKey(Date.now()));

  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [dailyTargets, setDailyTargets] = useState<DailyTargetRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [vocabWords, setVocabWords] = useState<VocabWord[]>([]);
  const [vocabReviews, setVocabReviews] = useState<VocabReviewLog[]>([]);
  const [vocabBatches, setVocabBatches] = useState<VocabImportBatch[]>([]);
  const [vocabBatchWords, setVocabBatchWords] = useState<VocabBatchWord[]>([]);
  const [lastVocabUndo, setLastVocabUndo] = useState<VocabImportUndoSnapshot | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [backupMeta, setBackupMeta] = useState<BackupMetadata>({
    lastExportAt: null,
    lastRestoreAt: null,
    storageEngine: 'indexeddb',
  });

  const [showStartModal, setShowStartModal] = useState(false);
  const [startModalPreselect, setStartModalPreselect] = useState<{
    subjectId?: string;
    topicId?: string;
    linkedTaskId?: string | null;
  } | null>(null);
  const [showActiveTimer, setShowActiveTimer] = useState(false);
  const [lastFinishedSession, setLastFinishedSession] = useState<StudySession | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const activeSessionRef = useRef<ActiveSession | null>(null);
  activeSessionRef.current = activeSession;

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const showToast = useCallback((text: string, tone: 'default' | 'error' = 'default') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: generateId('toast'), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  // Apply theme class to document element
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
  }, [settings.theme]);

  // Keep global haptic engine synced with user setting
  useEffect(() => {
    setHapticsEnabled(settings.hapticsEnabled !== false);
  }, [settings.hapticsEnabled]);

  // Keep todayKey accurate if app stays open past midnight
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = toDateKey(Date.now());
      setTodayKey((prev) => (prev !== next ? next : prev));
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Hydrate persistent storage
  useEffect(() => {
    let mounted = true;
    (async () => {
      const adapter = await getStorage();
      storageRef.current = adapter;
      const data = await adapter.loadAll();
      if (!mounted) return;
      setStorageEngine(adapter.engine);
      setSessions(data.sessions);
      setActiveSession(data.activeSession);
      setSubjects(data.subjects);
      setTopics(data.topics);
      setTasks(data.tasks);
      setDailyTargets(data.dailyTargets);
      setSettings(data.settings);
      setVocabWords(data.vocabWords || []);
      setVocabReviews(data.vocabReviews || []);
      setVocabBatches(data.vocabBatches || []);
      setVocabBatchWords(data.vocabBatchWords || []);
      setLastVocabUndo(data.lastVocabUndo ?? null);
      setQuotes(data.quotes || []);
      setBackupMeta(data.backupMeta);
      setReady(true);

      // If an active session survived an app close/kill, prompt user by reopening the timer banner/view
      if (data.activeSession) {
        setShowActiveTimer(true);
        showToast(`Recovered active ${data.activeSession.subjectName} session`);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showToast]);

  // Handle app resume (Android background -> foreground & browser tab visibility)
  useEffect(() => {
    const handleResume = async () => {
      setTodayKey(toDateKey(Date.now()));
      if (!storageRef.current) return;
      await getMonotonicMs(); // refresh monotonic offset on resume
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleResume();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let capListener: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) handleResume();
      }).then((handle) => {
        capListener = handle;
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      capListener?.remove().catch(() => {});
    };
  }, []);

  // Background check for Pomodoro / Countdown completion alert while app is open
  useEffect(() => {
    if (!activeSession || activeSession.isPaused || activeSession.sessionType === 'stopwatch') return;
    const interval = window.setInterval(async () => {
      const cur = activeSessionRef.current;
      if (!cur || cur.isPaused || cur.sessionType === 'stopwatch' || cur.alertFired) return;
      const remaining = calculateRemainingMs(cur, Date.now());
      if (remaining !== null && remaining <= 0) {
        const updated: ActiveSession = { ...cur, alertFired: true };
        setActiveSession(updated);
        await storageRef.current?.saveActiveSession(updated);
        if (settingsRef.current.soundAlertEnabled) {
          playCompletionTone();
        }
        triggerHaptic(80);
        if (cur.sessionType === 'countdown') {
          showToast('Countdown complete! Ready to save session.');
        } else if (cur.pomodoroPhase === 'focus') {
          showToast('Focus block complete! Time for a break.');
        } else {
          showToast('Break complete! Ready for next focus block.');
        }
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeSession, showToast]);

  const openStartModal = useCallback(
    (preselect?: { subjectId?: string; topicId?: string; linkedTaskId?: string | null }) => {
      setStartModalPreselect(preselect ?? null);
      setShowStartModal(true);
    },
    []
  );

  const closeStartModal = useCallback(() => {
    setShowStartModal(false);
    setStartModalPreselect(null);
  }, []);

  const dismissFinishedSummary = useCallback(() => {
    setLastFinishedSession(null);
  }, []);

  const startStudySession = useCallback(
    async (opts: StartSessionOptions) => {
      const adapter = storageRef.current;
      if (!adapter) return;
      const subject = subjects.find((s) => s.id === opts.subjectId);
      const topic = topics.find((t) => t.id === opts.topicId);
      if (!subject || !topic) {
        showToast('Please select a valid subject and topic.', 'error');
        return;
      }

      // Guard: if another session was somehow active, finalize & save it first (never combine subjects)
      if (activeSessionRef.current) {
        const now = Date.now();
        const mono = await getMonotonicMs();
        const finalized = finalizeActiveSession(activeSessionRef.current, now, mono);
        if (finalized.focusedDurationMs >= 1000) {
          await adapter.saveSession(finalized);
          setSessions((prev) =>
            [finalized, ...prev.filter((s) => s.id !== finalized.id)].sort((a, b) => b.startTime - a.startTime)
          );
        }
      }

      const now = Date.now();
      const mono = await getMonotonicMs();

      const targetMs =
        opts.sessionType === 'stopwatch'
          ? null
          : Math.max(1, opts.targetDurationMinutes ?? (opts.sessionType === 'pomodoro' ? settings.pomodoroFocusMinutes : settings.countdownDefaultMinutes)) * 60_000;

      const breakMs =
        opts.sessionType === 'pomodoro'
          ? Math.max(1, opts.breakDurationMinutes ?? settings.pomodoroBreakMinutes) * 60_000
          : null;

      const session = createActiveSession({
        subjectId: subject.id,
        topicId: topic.id,
        subjectName: subject.name,
        topicName: topic.name,
        sessionType: opts.sessionType,
        studyMode: opts.studyMode ?? 'active',
        nowMs: now,
        monotonicMs: mono,
        targetDurationMs: targetMs,
        breakDurationMs: breakMs,
        linkedTaskId: opts.linkedTaskId ?? null,
        notes: opts.notes ?? '',
      });

      await adapter.saveActiveSession(session);
      setActiveSession(session);
      setShowStartModal(false);
      setStartModalPreselect(null);
      setShowActiveTimer(true);
      triggerHaptic('medium');
    },
    [subjects, topics, settings.pomodoroFocusMinutes, settings.pomodoroBreakMinutes, settings.countdownDefaultMinutes, showToast]
  );

  const pauseTimer = useCallback(async () => {
    const cur = activeSessionRef.current;
    if (!cur || cur.isPaused || !storageRef.current) return;
    const mono = await getMonotonicMs();
    const updated = pauseActiveSession(cur, Date.now(), mono);
    await storageRef.current.saveActiveSession(updated);
    setActiveSession(updated);
    triggerHaptic('light');
  }, []);

  const resumeTimer = useCallback(async () => {
    const cur = activeSessionRef.current;
    if (!cur || !cur.isPaused || !storageRef.current) return;
    const mono = await getMonotonicMs();
    const updated = resumeActiveSession(cur, Date.now(), mono);
    await storageRef.current.saveActiveSession(updated);
    setActiveSession(updated);
    triggerHaptic('light');
  }, []);

  const advancePomodoroPhase = useCallback(async () => {
    const cur = activeSessionRef.current;
    if (!cur || cur.sessionType !== 'pomodoro' || !storageRef.current) return;
    const updated = transitionPomodoroPhase(cur, Date.now());
    await storageRef.current.saveActiveSession(updated);
    setActiveSession(updated);
    triggerHaptic('medium');
    showToast(updated.pomodoroPhase === 'break' ? 'Break started (not counted as focus)' : `Focus cycle ${updated.pomodoroCycle} started`);
  }, [showToast]);

  const updateActiveNotes = useCallback(async (notes: string) => {
    const cur = activeSessionRef.current;
    if (!cur || !storageRef.current) return;
    const updated = { ...cur, notes };
    setActiveSession(updated);
    await storageRef.current.saveActiveSession(updated);
  }, []);

  const finishTimer = useCallback(
    async (notesOverride?: string): Promise<StudySession | null> => {
      const cur = activeSessionRef.current;
      const adapter = storageRef.current;
      if (!cur || !adapter) return null;

      const mono = await getMonotonicMs();
      const finalized = finalizeActiveSession(cur, Date.now(), mono, notesOverride);

      // Clear active session atomically first to prevent duplicate saves
      await adapter.saveActiveSession(null);
      setActiveSession(null);
      setShowActiveTimer(false);

      if (finalized.focusedDurationMs < 1000) {
        showToast('Session under 1 second was discarded.');
        return null;
      }

      await adapter.saveSession(finalized);
      setSessions((prev) =>
        [finalized, ...prev.filter((s) => s.id !== finalized.id)].sort((a, b) => b.startTime - a.startTime)
      );
      setLastFinishedSession(finalized);
      triggerHaptic('success');
      return finalized;
    },
    [showToast]
  );

  const discardTimer = useCallback(async () => {
    if (!storageRef.current) return;
    await storageRef.current.saveActiveSession(null);
    setActiveSession(null);
    setShowActiveTimer(false);
    showToast('Active session discarded');
  }, [showToast]);

  const switchSubject = useCallback(async () => {
    const cur = activeSessionRef.current;
    if (cur) {
      await finishTimer();
      showToast(`${cur.subjectName} saved. Pick your next subject.`);
    }
    setLastFinishedSession(null);
    openStartModal();
  }, [finishTimer, openStartModal, showToast]);

  const addManualSession = useCallback(
    async (input: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt' | 'isManual'>) => {
      const adapter = storageRef.current;
      if (!adapter) return { ok: false, error: 'Storage not ready.' };

      const iso = new Date().toISOString();
      const record: StudySession = {
        ...input,
        id: generateId('ses'),
        createdAt: iso,
        updatedAt: iso,
        isManual: true,
      };

      if (isDuplicateSession(record, sessions)) {
        return { ok: false, error: 'A matching session already exists at this time.' };
      }

      await adapter.saveSession(record);
      setSessions((prev) => [record, ...prev].sort((a, b) => b.startTime - a.startTime));
      showToast('Manual session added');
      return { ok: true };
    },
    [sessions, showToast]
  );

  const updateSession = useCallback(
    async (session: StudySession) => {
      const adapter = storageRef.current;
      if (!adapter) return;
      const updated = { ...session, updatedAt: new Date().toISOString() };
      await adapter.saveSession(updated);
      setSessions((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s)).sort((a, b) => b.startTime - a.startTime)
      );
      if (lastFinishedSession?.id === updated.id) {
        setLastFinishedSession(updated);
      }
      showToast('Session updated');
    },
    [lastFinishedSession?.id, showToast]
  );

  const deleteSession = useCallback(
    async (id: string) => {
      const adapter = storageRef.current;
      if (!adapter) return;
      await adapter.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (lastFinishedSession?.id === id) setLastFinishedSession(null);
      showToast('Session deleted');
    },
    [lastFinishedSession?.id, showToast]
  );

  const addSubject = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: 'Enter a subject name.' };
      if (subjects.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
        return { ok: false, error: 'Subject already exists.' };
      }
      const subject: Subject = {
        id: generateId('sub'),
        name: trimmed,
        isDefault: false,
        isCoreCat: false,
        sortOrder: subjects.length + 1,
        createdAt: new Date().toISOString(),
      };
      const defaultTopic: Topic = {
        id: generateId('top'),
        subjectId: subject.id,
        name: 'General',
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      await storageRef.current?.saveSubject(subject);
      await storageRef.current?.saveTopic(defaultTopic);
      setSubjects((prev) => [...prev, subject]);
      setTopics((prev) => [...prev, defaultTopic]);
      showToast(`Added subject "${trimmed}"`);
      return { ok: true, subject };
    },
    [subjects, showToast]
  );

  const deleteSubject = useCallback(
    async (id: string) => {
      const target = subjects.find((s) => s.id === id);
      if (!target || target.isDefault) return;
      await storageRef.current?.deleteSubject(id);
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      setTopics((prev) => prev.filter((t) => t.subjectId !== id));
      showToast(`Removed subject "${target.name}"`);
    },
    [subjects, showToast]
  );

  const addTopic = useCallback(
    async (subjectId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: 'Enter a topic name.' };
      if (topics.some((t) => t.subjectId === subjectId && t.name.toLowerCase() === trimmed.toLowerCase())) {
        return { ok: false, error: 'Topic already exists for this subject.' };
      }
      const topic: Topic = {
        id: generateId('top'),
        subjectId,
        name: trimmed,
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      await storageRef.current?.saveTopic(topic);
      setTopics((prev) => [...prev, topic]);
      showToast(`Added topic "${trimmed}"`);
      return { ok: true, topic };
    },
    [topics, showToast]
  );

  const deleteTopic = useCallback(
    async (id: string) => {
      await storageRef.current?.deleteTopic(id);
      setTopics((prev) => prev.filter((t) => t.id !== id));
      showToast('Topic deleted');
    },
    [showToast]
  );

  const createTask = useCallback(
    async (input: {
      title: string;
      subjectId: string;
      topicId: string;
      scheduledDate: string;
      plannedDurationMin: number;
      priority: TaskPriority;
      notes: string;
      recurrence: RecurrenceType;
    }) => {
      const adapter = storageRef.current;
      if (!adapter) return;
      const subject = subjects.find((s) => s.id === input.subjectId);
      const topic = topics.find((t) => t.id === input.topicId);
      const nowIso = new Date().toISOString();
      const groupId = input.recurrence !== 'none' ? generateId('rec') : null;

      const dates: string[] = [input.scheduledDate];
      if (input.recurrence === 'daily') {
        for (let i = 1; i < 7; i++) dates.push(addDays(input.scheduledDate, i));
      } else if (input.recurrence === 'weekdays') {
        let cursor = input.scheduledDate;
        while (dates.length < 7) {
          cursor = addDays(cursor, 1);
          const wd = parseDateKey(cursor).getDay();
          if (wd >= 1 && wd <= 5) dates.push(cursor);
        }
      } else if (input.recurrence === 'weekly') {
        for (let i = 1; i < 4; i++) dates.push(addDays(input.scheduledDate, i * 7));
      }

      const newTasks: StudyTask[] = dates.map((scheduledDate) => ({
        id: generateId('tsk'),
        title: input.title.trim(),
        subjectId: input.subjectId,
        topicId: input.topicId,
        subjectName: subject?.name ?? 'General Study',
        topicName: topic?.name ?? 'General',
        scheduledDate,
        plannedDurationMin: Math.max(5, Math.round(input.plannedDurationMin)),
        priority: input.priority,
        status: 'not_started',
        notes: input.notes.trim(),
        recurrence: input.recurrence,
        recurrenceGroupId: groupId,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      await adapter.saveTasksBulk(newTasks);
      setTasks((prev) => [...prev, ...newTasks]);
      triggerHaptic('light');
      showToast(newTasks.length > 1 ? `Created ${newTasks.length} recurring tasks` : 'Task created');
    },
    [subjects, topics, showToast]
  );

  const updateTask = useCallback(
    async (task: StudyTask) => {
      const updated = { ...task, updatedAt: new Date().toISOString() };
      await storageRef.current?.saveTask(updated);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      showToast('Task updated');
    },
    [showToast]
  );

  const setTaskStatus = useCallback(async (id: string, status: TaskStatus) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const updated = { ...target, status, updatedAt: new Date().toISOString() };
    await storageRef.current?.saveTask(updated);
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    triggerHaptic(status === 'completed' ? 'success' : 'selection');
  }, [tasks]);

  const duplicateTask = useCallback(
    async (task: StudyTask) => {
      const nowIso = new Date().toISOString();
      const copy: StudyTask = {
        ...task,
        id: generateId('tsk'),
        title: `${task.title} (Copy)`,
        status: 'not_started',
        recurrenceGroupId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await storageRef.current?.saveTask(copy);
      setTasks((prev) => [...prev, copy]);
      showToast('Task duplicated');
    },
    [showToast]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      await storageRef.current?.deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      triggerHaptic('warning');
      showToast('Task deleted');
    },
    [showToast]
  );

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next = { ...settingsRef.current, ...partial };
      setSettings(next);
      await storageRef.current?.saveSettings(next);
    },
    []
  );

  const setDailyTargetHours = useCallback(
    async (hours: number) => {
      const clamped = Math.max(0.5, Math.min(20, hours));
      const nextSettings = { ...settingsRef.current, dailyTargetHours: clamped };
      const rec: DailyTargetRecord = { date: todayKey, targetMinutes: Math.round(clamped * 60) };
      setSettings(nextSettings);
      setDailyTargets((prev) => {
        const filtered = prev.filter((d) => d.date !== todayKey);
        return [...filtered, rec];
      });
      await storageRef.current?.saveSettings(nextSettings);
      await storageRef.current?.saveDailyTarget(rec);
      showToast(`Daily target set to ${clamped}h`);
    },
    [todayKey, showToast]
  );

  const getTargetMinutesForDate = useCallback(
    (dateKey: string) => {
      const exact = dailyTargets.find((d) => d.date === dateKey);
      if (exact) return exact.targetMinutes;
      return Math.round(settings.dailyTargetHours * 60);
    },
    [dailyTargets, settings.dailyTargetHours]
  );

  const addVocabWord = useCallback(
    async (input: {
      word: string;
      meaning: string;
      pronunciation?: string;
      synonyms?: string[];
      antonyms?: string[];
      example?: string;
      category?: string;
      difficulty?: VocabDifficulty;
    }) => {
      const adapter = storageRef.current;
      if (!adapter) return { ok: false, error: 'Storage unavailable' };
      const w = input.word.trim();
      const m = input.meaning.trim();
      if (!w || !m) return { ok: false, error: 'Word and meaning are required.' };
      if (vocabWords.some((x) => normalizeVocabKey(x.word) === normalizeVocabKey(w))) {
        return { ok: false, error: 'This word already exists in your vocabulary.' };
      }
      const created = createVocabWord({ ...input, word: w, meaning: m, isManual: true }, todayKey);
      await adapter.saveVocabWord(created);
      setVocabWords((prev) => [...prev, created].sort((a, b) => a.word.localeCompare(b.word)));
      triggerHaptic('light');
      showToast(`Added "${created.word}"`);
      return { ok: true };
    },
    [vocabWords, todayKey, showToast]
  );

  const updateVocabWord = useCallback(
    async (word: VocabWord) => {
      const updated = { ...word, updatedAt: new Date().toISOString() };
      await storageRef.current?.saveVocabWord(updated);
      setVocabWords((prev) =>
        prev.map((w) => (w.id === updated.id ? updated : w)).sort((a, b) => a.word.localeCompare(b.word))
      );
      showToast('Word updated');
    },
    [showToast]
  );

  const deleteVocabWord = useCallback(
    async (id: string) => {
      await storageRef.current?.deleteVocabWord(id);
      setVocabWords((prev) => prev.filter((w) => w.id !== id));
      setVocabReviews((prev) => prev.filter((r) => r.wordId !== id));
      triggerHaptic('warning');
      showToast('Word deleted');
    },
    [showToast]
  );

  const importVocabWords = useCallback(
    async (incoming: VocabWord[]) => {
      if (incoming.length === 0) return;
      await storageRef.current?.saveVocabWordsBulk(incoming);
      setVocabWords((prev) => [...prev, ...incoming].sort((a, b) => a.word.localeCompare(b.word)));
      triggerHaptic('success');
      showToast(`Imported ${incoming.length} words`);
    },
    [showToast]
  );

  const executeVocabBatchImport = useCallback(
    async (params: {
      rawText: string;
      sourceFileName: string;
      duplicateMode: VocabDuplicateMode;
    }): Promise<VocabBatchImportPlan> => {
      const adapter = storageRef.current;
      const plan = planVocabBatchImport({
        ...params,
        existingWords: vocabWords,
        existingMemberships: vocabBatchWords,
        todayKey,
      });
      if (!plan.valid || !adapter) return plan;

      const toPersistWords = [...plan.newWords, ...plan.updatedWords];
      if (toPersistWords.length > 0) {
        await adapter.saveVocabWordsBulk(toPersistWords);
      }
      if (plan.batch) {
        await adapter.saveVocabBatch(plan.batch);
      }
      if (plan.newMemberships.length > 0) {
        await adapter.saveVocabBatchWordsBulk(plan.newMemberships);
      }
      if (plan.undoSnapshot) {
        await adapter.saveLastVocabUndo(plan.undoSnapshot);
        setLastVocabUndo(plan.undoSnapshot);
      }

      if (toPersistWords.length > 0) {
        const updatedMap = new Map(plan.updatedWords.map((w) => [w.id, w]));
        setVocabWords((prev) =>
          [...prev.map((w) => updatedMap.get(w.id) ?? w), ...plan.newWords].sort((a, b) =>
            a.word.localeCompare(b.word)
          )
        );
      }
      if (plan.batch) {
        setVocabBatches((prev) => [plan.batch!, ...prev]);
      }
      if (plan.newMemberships.length > 0) {
        setVocabBatchWords((prev) => [...prev, ...plan.newMemberships]);
      }

      triggerHaptic('success');
      showToast(
        `Added ${plan.addedCount} · Updated ${plan.updatedCount} · Skipped ${plan.skippedCount}`
      );
      return plan;
    },
    [vocabWords, vocabBatchWords, todayKey, showToast]
  );

  const previewDeleteVocabBatch = useCallback(
    (batchId: string): BatchDeletionPreview =>
      analyzeBatchDeletion(batchId, vocabWords, vocabBatchWords, vocabReviews),
    [vocabWords, vocabBatchWords, vocabReviews]
  );

  const deleteVocabBatchSafely = useCallback(
    async (batchId: string): Promise<BatchDeletionPreview> => {
      const adapter = storageRef.current;
      const preview = analyzeBatchDeletion(batchId, vocabWords, vocabBatchWords, vocabReviews);
      if (!adapter) return preview;

      await adapter.deleteVocabBatchRecord(batchId);
      for (const wordId of preview.safeToDeleteIds) {
        await adapter.deleteVocabWord(wordId);
      }

      const deletedSet = new Set(preview.safeToDeleteIds);
      setVocabBatches((prev) => prev.filter((b) => b.id !== batchId));
      setVocabBatchWords((prev) => prev.filter((m) => m.batchId !== batchId));
      if (deletedSet.size > 0) {
        setVocabWords((prev) => prev.filter((w) => !deletedSet.has(w.id)));
      }
      if (lastVocabUndo?.batchId === batchId) {
        await adapter.saveLastVocabUndo(null);
        setLastVocabUndo(null);
      }
      triggerHaptic('warning');
      showToast(
        `Batch removed · ${preview.safeToDeleteIds.length} deleted · ${preview.retainedCount} protected`
      );
      return preview;
    },
    [vocabWords, vocabBatchWords, vocabReviews, lastVocabUndo, showToast]
  );

  const undoLastVocabImport = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const adapter = storageRef.current;
    if (!adapter || !lastVocabUndo) {
      return { ok: false, message: 'No recent import is available to undo.' };
    }
    const snap = lastVocabUndo;
    const reviewedIds = new Set(vocabReviews.map((r) => r.wordId));
    const otherMembershipWordIds = new Set(
      vocabBatchWords.filter((m) => m.batchId !== snap.batchId).map((m) => m.wordId)
    );

    // 1. Remove only the batch & memberships added by that import
    await adapter.deleteVocabBatchRecord(snap.batchId);

    // 2. Restore previous definitions for overwritten words (never touching review schedules!)
    const restoredWords: VocabWord[] = [];
    const wordMap = new Map(vocabWords.map((w) => [w.id, w]));
    for (const prev of snap.overwrittenWordPreviousStates) {
      const cur = wordMap.get(prev.id);
      if (!cur) continue;
      const reverted: VocabWord = {
        ...cur,
        word: prev.word,
        meaning: prev.meaning,
        pronunciation: prev.pronunciation,
        synonyms: prev.synonyms,
        antonyms: prev.antonyms,
        example: prev.example,
        category: prev.category,
        difficulty: prev.difficulty,
        updatedAt: prev.updatedAt,
      };
      restoredWords.push(reverted);
    }
    if (restoredWords.length > 0) {
      await adapter.saveVocabWordsBulk(restoredWords);
    }

    // 3. Delete ONLY newly added words that are still unreviewed, not manual, and not in another batch
    const toRemoveIds: string[] = [];
    let protectedCount = 0;
    for (const wid of snap.addedWordIds) {
      const cur = wordMap.get(wid);
      if (!cur) continue;
      const isReviewed =
        reviewedIds.has(wid) || cur.repetitions > 0 || cur.lapses > 0 || cur.status !== 'new';
      if (isReviewed || cur.isManual || otherMembershipWordIds.has(wid)) {
        protectedCount++;
        continue;
      }
      await adapter.deleteVocabWord(wid);
      toRemoveIds.push(wid);
    }

    await adapter.saveLastVocabUndo(null);
    setLastVocabUndo(null);
    setVocabBatches((prev) => prev.filter((b) => b.id !== snap.batchId));
    setVocabBatchWords((prev) => prev.filter((m) => m.batchId !== snap.batchId));
    const removeSet = new Set(toRemoveIds);
    const restoredMap = new Map(restoredWords.map((w) => [w.id, w]));
    setVocabWords((prev) =>
      prev
        .filter((w) => !removeSet.has(w.id))
        .map((w) => restoredMap.get(w.id) ?? w)
        .sort((a, b) => a.word.localeCompare(b.word))
    );

    const msg =
      protectedCount > 0
        ? `Undid "${snap.sourceFileName}" · ${toRemoveIds.length} removed · ${protectedCount} protected`
        : `Undid "${snap.sourceFileName}" · ${toRemoveIds.length} removed · ${restoredWords.length} restored`;
    triggerHaptic('light');
    showToast(msg);
    return { ok: true, message: msg };
  }, [lastVocabUndo, vocabReviews, vocabBatchWords, vocabWords, showToast]);

  const reviewVocabWord = useCallback(
    async (wordId: string, outcome: VocabReviewOutcome): Promise<VocabWord | null> => {
      const target = vocabWords.find((w) => w.id === wordId);
      const adapter = storageRef.current;
      if (!target || !adapter) return null;
      const { updatedWord, reviewLog } = scheduleNextReview(target, outcome, todayKey);
      await adapter.saveVocabWord(updatedWord);
      await adapter.saveVocabReview(reviewLog);
      setVocabWords((prev) => prev.map((w) => (w.id === updatedWord.id ? updatedWord : w)));
      setVocabReviews((prev) => [reviewLog, ...prev]);
      triggerHaptic(outcome === 'known' ? 'success' : 'light');
      return updatedWord;
    },
    [vocabWords, todayKey]
  );

  const addQuote = useCallback(
    async (text: string, author = '') => {
      const adapter = storageRef.current;
      if (!adapter) return { ok: false, error: 'Storage unavailable' };
      const t = text.trim();
      if (!t) return { ok: false, error: 'Quote text is required.' };
      if (quotes.some((q) => q.text.toLowerCase() === t.toLowerCase())) {
        return { ok: false, error: 'This quote already exists.' };
      }
      const created = createQuote(t, author);
      await adapter.saveQuote(created);
      setQuotes((prev) => [created, ...prev]);
      triggerHaptic('light');
      showToast('Quote added');
      return { ok: true };
    },
    [quotes, showToast]
  );

  const updateQuote = useCallback(
    async (quote: Quote) => {
      const updated = { ...quote, updatedAt: new Date().toISOString() };
      await storageRef.current?.saveQuote(updated);
      setQuotes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    },
    []
  );

  const deleteQuote = useCallback(
    async (id: string) => {
      await storageRef.current?.deleteQuote(id);
      setQuotes((prev) => prev.filter((q) => q.id !== id));
      triggerHaptic('warning');
      showToast('Quote deleted');
    },
    [showToast]
  );

  const importQuotes = useCallback(
    async (incoming: Quote[]) => {
      if (incoming.length === 0) return;
      await storageRef.current?.saveQuotesBulk(incoming);
      setQuotes((prev) => [...incoming, ...prev]);
      triggerHaptic('success');
      showToast(`Imported ${incoming.length} quotes`);
    },
    [showToast]
  );

  const exportJsonBackup = useCallback(async () => {
    try {
      const payload = createBackupPayload({
        sessions,
        subjects,
        topics,
        tasks,
        dailyTargets,
        settings,
        vocabWords,
        vocabReviews,
        vocabBatches,
        vocabBatchWords,
        quotes,
      });
      const filename = `studytrack-backup-${todayKey}.json`;
      const res = await exportFile(filename, JSON.stringify(payload, null, 2), 'application/json');
      const nowIso = new Date().toISOString();
      await storageRef.current?.saveBackupMeta({ lastExportAt: nowIso });
      setBackupMeta((prev) => ({ ...prev, lastExportAt: nowIso }));
      showToast(res.method === 'share' ? 'Backup ready to share or save' : `Downloaded ${filename}`);
    } catch (err) {
      console.error(err);
      showToast('Failed to export backup.', 'error');
    }
  }, [sessions, subjects, topics, tasks, dailyTargets, settings, vocabWords, vocabReviews, vocabBatches, vocabBatchWords, quotes, todayKey, showToast]);

  const exportCsvSessions = useCallback(async () => {
    try {
      const csv = generateSessionsCsv(sessions);
      const filename = `studytrack-sessions-${todayKey}.csv`;
      const res = await exportFile(filename, csv, 'text/csv;charset=utf-8');
      showToast(res.method === 'share' ? 'CSV ready to share or save' : `Downloaded ${filename}`);
    } catch (err) {
      console.error(err);
      showToast('Failed to export CSV.', 'error');
    }
  }, [sessions, todayKey, showToast]);

  const restoreFromBackup = useCallback(
    async (backup: StudyTrackBackup, mode: 'replace' | 'merge') => {
      const adapter = storageRef.current;
      if (!adapter) throw new Error('Storage unavailable');

      let addedSessions = 0;
      if (mode === 'replace') {
        await adapter.replaceAllData(backup.data);
        setSessions([...backup.data.sessions].sort((a, b) => b.startTime - a.startTime));
        setSubjects([...backup.data.subjects].sort((a, b) => a.sortOrder - b.sortOrder));
        setTopics(backup.data.topics);
        setTasks(backup.data.tasks);
        setDailyTargets(backup.data.dailyTargets);
        setSettings(backup.data.settings);
        setVocabWords(backup.data.vocabWords || []);
        setVocabReviews(backup.data.vocabReviews || []);
        setVocabBatches(backup.data.vocabBatches || []);
        setVocabBatchWords(backup.data.vocabBatchWords || []);
        setQuotes(backup.data.quotes || []);
        addedSessions = backup.data.sessions.length;
      } else {
        const subMerge = mergeById(subjects, backup.data.subjects);
        const topMerge = mergeById(topics, backup.data.topics);
        const tskMerge = mergeById(tasks, backup.data.tasks);
        const sesMerge = mergeSessionsDeduplicated(sessions, backup.data.sessions);
        const vwMerge = mergeById(vocabWords, backup.data.vocabWords || []);
        const vrMerge = mergeById(vocabReviews, backup.data.vocabReviews || []);
        const vbMerge = mergeById(vocabBatches, backup.data.vocabBatches || []);
        const vbwMerge = mergeById(vocabBatchWords, backup.data.vocabBatchWords || []);
        const qMerge = mergeById(quotes, backup.data.quotes || []);

        const dtMap = new Map<string, DailyTargetRecord>();
        for (const d of dailyTargets) dtMap.set(d.date, d);
        for (const d of backup.data.dailyTargets) if (!dtMap.has(d.date)) dtMap.set(d.date, d);
        const dtMerged = Array.from(dtMap.values());

        await adapter.replaceAllData({
          sessions: sesMerge.merged,
          subjects: subMerge.merged,
          topics: topMerge.merged,
          tasks: tskMerge.merged,
          dailyTargets: dtMerged,
          settings,
          vocabWords: vwMerge.merged,
          vocabReviews: vrMerge.merged,
          vocabBatches: vbMerge.merged,
          vocabBatchWords: vbwMerge.merged,
          quotes: qMerge.merged,
        });

        setSessions([...sesMerge.merged].sort((a, b) => b.startTime - a.startTime));
        setSubjects([...subMerge.merged].sort((a, b) => a.sortOrder - b.sortOrder));
        setTopics(topMerge.merged);
        setTasks(tskMerge.merged);
        setDailyTargets(dtMerged);
        setVocabWords(vwMerge.merged.sort((a, b) => a.word.localeCompare(b.word)));
        setVocabReviews(vrMerge.merged.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)));
        setVocabBatches(vbMerge.merged.sort((a, b) => b.importedAt.localeCompare(a.importedAt)));
        setVocabBatchWords(vbwMerge.merged);
        setQuotes(qMerge.merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        addedSessions = sesMerge.added;
      }

      const nowIso = new Date().toISOString();
      await adapter.saveBackupMeta({ lastRestoreAt: nowIso });
      setBackupMeta((prev) => ({ ...prev, lastRestoreAt: nowIso }));
      showToast(mode === 'replace' ? `Restored ${addedSessions} sessions` : `Merged ${addedSessions} new sessions`);
      return { addedSessions };
    },
    [sessions, subjects, topics, tasks, dailyTargets, settings, vocabWords, vocabReviews, vocabBatches, vocabBatchWords, quotes, showToast]
  );

  const deleteAllData = useCallback(async () => {
    const adapter = storageRef.current;
    if (!adapter) return;
    await adapter.clearAllUserData();
    const fresh = await adapter.loadAll();
    setSessions(fresh.sessions);
    setActiveSession(null);
    setShowActiveTimer(false);
    setLastFinishedSession(null);
    setSubjects(fresh.subjects);
    setTopics(fresh.topics);
    setTasks(fresh.tasks);
    setDailyTargets(fresh.dailyTargets);
    setSettings(fresh.settings);
    setVocabWords(fresh.vocabWords || []);
    setVocabReviews(fresh.vocabReviews || []);
    setVocabBatches(fresh.vocabBatches || []);
    setVocabBatchWords(fresh.vocabBatchWords || []);
    setLastVocabUndo(null);
    setQuotes(fresh.quotes || []);
    showToast('All study data deleted');
  }, [showToast]);

  const value = useMemo<StudyContextValue>(
    () => ({
      ready,
      storageEngine,
      activeTab,
      setActiveTab,
      todayKey,
      sessions,
      activeSession,
      subjects,
      topics,
      tasks,
      dailyTargets,
      settings,
      backupMeta,
      vocabWords,
      vocabReviews,
      vocabBatches,
      vocabBatchWords,
      lastVocabUndo,
      quotes,
      showStartModal,
      openStartModal,
      closeStartModal,
      startModalPreselect,
      showActiveTimer,
      setShowActiveTimer,
      lastFinishedSession,
      dismissFinishedSummary,
      startStudySession,
      pauseTimer,
      resumeTimer,
      finishTimer,
      discardTimer,
      switchSubject,
      advancePomodoroPhase,
      updateActiveNotes,
      addManualSession,
      updateSession,
      deleteSession,
      addSubject,
      deleteSubject,
      addTopic,
      deleteTopic,
      createTask,
      updateTask,
      setTaskStatus,
      duplicateTask,
      deleteTask,
      addVocabWord,
      updateVocabWord,
      deleteVocabWord,
      importVocabWords,
      executeVocabBatchImport,
      previewDeleteVocabBatch,
      deleteVocabBatchSafely,
      undoLastVocabImport,
      reviewVocabWord,
      addQuote,
      updateQuote,
      deleteQuote,
      importQuotes,
      updateSettings,
      setDailyTargetHours,
      getTargetMinutesForDate,
      exportJsonBackup,
      exportCsvSessions,
      restoreFromBackup,
      deleteAllData,
      toast,
      showToast,
    }),
    [
      ready,
      storageEngine,
      activeTab,
      todayKey,
      sessions,
      activeSession,
      subjects,
      topics,
      tasks,
      dailyTargets,
      settings,
      backupMeta,
      vocabWords,
      vocabReviews,
      vocabBatches,
      vocabBatchWords,
      lastVocabUndo,
      quotes,
      showStartModal,
      openStartModal,
      closeStartModal,
      startModalPreselect,
      showActiveTimer,
      lastFinishedSession,
      dismissFinishedSummary,
      startStudySession,
      pauseTimer,
      resumeTimer,
      finishTimer,
      discardTimer,
      switchSubject,
      advancePomodoroPhase,
      updateActiveNotes,
      addManualSession,
      updateSession,
      deleteSession,
      addSubject,
      deleteSubject,
      addTopic,
      deleteTopic,
      createTask,
      updateTask,
      setTaskStatus,
      duplicateTask,
      deleteTask,
      addVocabWord,
      updateVocabWord,
      deleteVocabWord,
      importVocabWords,
      executeVocabBatchImport,
      previewDeleteVocabBatch,
      deleteVocabBatchSafely,
      undoLastVocabImport,
      reviewVocabWord,
      addQuote,
      updateQuote,
      deleteQuote,
      importQuotes,
      updateSettings,
      setDailyTargetHours,
      getTargetMinutesForDate,
      exportJsonBackup,
      exportCsvSessions,
      restoreFromBackup,
      deleteAllData,
      toast,
      showToast,
    ]
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
};

export function useStudy(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used within StudyProvider');
  return ctx;
}
