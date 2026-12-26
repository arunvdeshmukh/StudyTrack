import {
  ActiveSession,
  AppSettings,
  BackupMetadata,
  DailyTargetRecord,
  Quote,
  StudySession,
  StudyTask,
  Subject,
  Topic,
  VocabReviewLog,
  VocabWord,
} from '../types';

export interface HydratedDatabase {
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
  quotes: Quote[];
}

export interface StorageAdapter {
  readonly engine: 'sqlite' | 'indexeddb';
  init(): Promise<void>;
  loadAll(): Promise<HydratedDatabase>;

  saveSession(session: StudySession): Promise<void>;
  deleteSession(id: string): Promise<void>;

  saveActiveSession(session: ActiveSession | null): Promise<void>;

  saveSubject(subject: Subject): Promise<void>;
  deleteSubject(id: string): Promise<void>;

  saveTopic(topic: Topic): Promise<void>;
  deleteTopic(id: string): Promise<void>;

  saveTask(task: StudyTask): Promise<void>;
  saveTasksBulk(tasks: StudyTask[]): Promise<void>;
  deleteTask(id: string): Promise<void>;

  saveDailyTarget(record: DailyTargetRecord): Promise<void>;
  saveSettings(settings: AppSettings): Promise<void>;
  saveBackupMeta(meta: Partial<BackupMetadata>): Promise<void>;

  saveVocabWord(word: VocabWord): Promise<void>;
  saveVocabWordsBulk(words: VocabWord[]): Promise<void>;
  deleteVocabWord(id: string): Promise<void>;
  saveVocabReview(review: VocabReviewLog): Promise<void>;

  saveQuote(quote: Quote): Promise<void>;
  saveQuotesBulk(quotes: Quote[]): Promise<void>;
  deleteQuote(id: string): Promise<void>;

  replaceAllData(payload: {
    sessions: StudySession[];
    subjects: Subject[];
    topics: Topic[];
    tasks: StudyTask[];
    dailyTargets: DailyTargetRecord[];
    settings: AppSettings;
    vocabWords?: VocabWord[];
    vocabReviews?: VocabReviewLog[];
    quotes?: Quote[];
  }): Promise<void>;

  clearAllUserData(): Promise<void>;
}
