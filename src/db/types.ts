import {
  ActiveSession,
  AppSettings,
  BackupMetadata,
  DailyTargetRecord,
  StudySession,
  StudyTask,
  Subject,
  Topic,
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

  replaceAllData(payload: {
    sessions: StudySession[];
    subjects: Subject[];
    topics: Topic[];
    tasks: StudyTask[];
    dailyTargets: DailyTargetRecord[];
    settings: AppSettings;
  }): Promise<void>;

  clearAllUserData(): Promise<void>;
}
