export type SessionType = 'stopwatch' | 'pomodoro' | 'countdown' | 'manual';

export type StudyMode = 'active' | 'passive';

export type FocusQuality = 1 | 2 | 3 | 4 | 5;

export interface QuestionAccuracyData {
  attempted?: number;
  correct?: number;
  incorrect?: number;
  unattempted?: number;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
}

export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export type RecurrenceType = 'none' | 'daily' | 'weekdays' | 'weekly';

export interface Subject {
  id: string;
  name: string;
  isDefault: boolean;
  isCoreCat: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Topic {
  id: string;
  subjectId: string;
  name: string;
  isDefault: boolean;
  createdAt: string;
}

export interface PauseInterval {
  pausedAt: number; // wall-clock ms
  resumedAt: number | null; // null while currently paused
  pausedMonotonicMs?: number | null;
  resumedMonotonicMs?: number | null;
}

export interface StudySession {
  id: string;
  subjectId: string;
  topicId: string;
  subjectName: string; // snapshot for resilience
  topicName: string;   // snapshot for resilience
  startTime: number;   // epoch ms
  endTime: number;     // epoch ms
  focusedDurationMs: number; // net focused ms (excludes pauses & breaks)
  pausedDurationMs: number;
  pauses: PauseInterval[];
  sessionType: SessionType;
  studyMode?: StudyMode;
  questionsSolved?: number | null; // null/undefined = N/A (not treated as 0)
  focusQuality?: FocusQuality | null;
  accuracy?: QuestionAccuracyData | null;
  notes: string;
  linkedTaskId?: string | null;
  createdAt: string;
  updatedAt: string;
  isManual: boolean;
}

export interface ActiveSession {
  id: string;
  subjectId: string;
  topicId: string;
  subjectName: string;
  topicName: string;
  sessionType: Exclude<SessionType, 'manual'>;
  studyMode?: StudyMode;
  startedAt: number; // wall-clock epoch ms
  startedMonotonicMs: number | null; // Android SystemClock.elapsedRealtime() at start
  isPaused: boolean;
  pauses: PauseInterval[];
  // Pomodoro / Countdown metadata
  targetDurationMs: number | null; // countdown duration OR pomodoro focus duration
  breakDurationMs: number | null;  // pomodoro break duration
  pomodoroPhase: 'focus' | 'break';
  pomodoroCycle: number;
  phaseStartedAt: number;
  phasePausedMs: number; // accumulated pause within current phase
  completedFocusMs: number; // accumulated completed focus ms across previous pomodoro cycles
  phaseElapsedAtPause?: number;
  linkedTaskId?: string | null;
  notes: string;
  alertFired?: boolean;
}

export interface StudyTask {
  id: string;
  title: string;
  subjectId: string;
  topicId: string;
  subjectName: string;
  topicName: string;
  scheduledDate: string; // YYYY-MM-DD local date
  plannedDurationMin: number;
  priority: TaskPriority;
  status: TaskStatus;
  notes: string;
  recurrence: RecurrenceType;
  recurrenceGroupId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyTargetRecord {
  date: string; // YYYY-MM-DD
  targetMinutes: number;
}

export interface PomodoroPreset {
  id: string;
  label: string;
  focusMinutes: number;
  breakMinutes: number;
}

export interface Quote {
  id: string;
  text: string;
  author: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationSettings {
  studyRemindersEnabled: boolean;
  quoteRemindersEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStartHour: number; // 0..23
  quietEndHour: number;   // 0..23
}

export interface AppSettings {
  displayName: string;
  dailyTargetHours: number;
  theme: 'dark' | 'light';
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
  countdownDefaultMinutes: number;
  notificationsEnabled: boolean;
  soundAlertEnabled: boolean;
  hapticsEnabled: boolean;
  examLabel: string;
  examDate: string; // YYYY-MM-DD optional target exam date
  prepStage?: 1 | 2 | 3 | 4 | 5; // Manual preparation stage (never auto-assumed from time)
  notificationSchedule?: NotificationSettings;
  showQuoteOnHome?: boolean;
}

export interface BackupMetadata {
  lastExportAt: string | null;
  lastRestoreAt: string | null;
  storageEngine: 'sqlite' | 'indexeddb';
}

export type VocabDifficulty = 'easy' | 'medium' | 'hard';
export type VocabReviewOutcome = 'again' | 'need_revision' | 'known';
export type VocabDuplicateMode = 'merge' | 'overwrite' | 'skip';

export interface VocabWord {
  id: string;
  word: string;
  meaning: string;
  pronunciation?: string;
  synonyms: string[];
  antonyms: string[];
  example: string;
  category?: string;
  difficulty: VocabDifficulty;
  /** True if created manually by the user (protected from batch deletion) */
  isManual?: boolean;
  // Spaced repetition state (SM-2 inspired)
  easeFactor: number; // default 2.5
  intervalDays: number; // 0 = new
  repetitions: number;
  lapses: number;
  dueDate: string; // YYYY-MM-DD
  status: 'new' | 'revision' | 'learned';
  lastReviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VocabImportBatch {
  id: string;
  sourceFileName: string;
  importedAt: string; // ISO
  wordCount: number; // unique normalized words present in this batch
  duplicateMode: VocabDuplicateMode;
}

export interface VocabBatchWord {
  id: string; // `${batchId}::${wordId}`
  batchId: string;
  wordId: string;
}

export interface VocabImportUndoSnapshot {
  batchId: string;
  sourceFileName: string;
  importedAt: string;
  addedWordIds: string[];
  addedMembershipIds: string[];
  overwrittenWordPreviousStates: Pick<
    VocabWord,
    'id' | 'word' | 'meaning' | 'pronunciation' | 'synonyms' | 'antonyms' | 'example' | 'category' | 'difficulty' | 'updatedAt'
  >[];
}

export interface VocabReviewLog {
  id: string;
  wordId: string;
  outcome: VocabReviewOutcome;
  reviewedAt: string; // ISO
  previousIntervalDays: number;
  newIntervalDays: number;
}

export interface StudyTrackBackup {
  app: 'StudyTrack';
  version: number;
  exportedAt: string;
  data: {
    sessions: StudySession[];
    subjects: Subject[];
    topics: Topic[];
    tasks: StudyTask[];
    dailyTargets: DailyTargetRecord[];
    settings: AppSettings;
    vocabWords?: VocabWord[];
    vocabReviews?: VocabReviewLog[];
    vocabBatches?: VocabImportBatch[];
    vocabBatchWords?: VocabBatchWord[];
    quotes?: Quote[];
  };
}

export type AppTab = 'home' | 'planner' | 'activity' | 'analytics' | 'profile';

export type DateRangePreset =
  | 'today'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'custom';

export interface SplitSegment {
  sessionId: string;
  dateKey: string; // YYYY-MM-DD local date
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  durationMs: number;
  startTime: number;
  endTime: number;
}
