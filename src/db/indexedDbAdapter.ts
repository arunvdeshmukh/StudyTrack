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
  VocabBatchWord,
  VocabImportBatch,
  VocabImportUndoSnapshot,
  VocabReviewLog,
  VocabWord,
} from '../types';
import { DEFAULT_SETTINGS, DEFAULT_SUBJECTS, DEFAULT_TOPICS } from '../lib/seed';
import { HydratedDatabase, StorageAdapter } from './types';

const DB_NAME = 'studytrack_web_db';
const DB_VERSION = 4;

const STORES = {
  sessions: 'sessions',
  subjects: 'subjects',
  topics: 'topics',
  tasks: 'tasks',
  dailyTargets: 'daily_targets',
  kv: 'kv_store',
  vocabWords: 'vocab_words',
  vocabReviews: 'vocab_reviews',
  vocabBatches: 'vocab_batches',
  vocabBatchWords: 'vocab_batch_words',
  quotes: 'quotes',
} as const;

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export class IndexedDbAdapter implements StorageAdapter {
  readonly engine = 'indexeddb' as const;
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.sessions)) {
          db.createObjectStore(STORES.sessions, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.subjects)) {
          db.createObjectStore(STORES.subjects, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.topics)) {
          db.createObjectStore(STORES.topics, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.tasks)) {
          db.createObjectStore(STORES.tasks, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.dailyTargets)) {
          db.createObjectStore(STORES.dailyTargets, { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains(STORES.kv)) {
          db.createObjectStore(STORES.kv, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.vocabWords)) {
          db.createObjectStore(STORES.vocabWords, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.vocabReviews)) {
          db.createObjectStore(STORES.vocabReviews, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.vocabBatches)) {
          db.createObjectStore(STORES.vocabBatches, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.vocabBatchWords)) {
          db.createObjectStore(STORES.vocabBatchWords, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.quotes)) {
          db.createObjectStore(STORES.quotes, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    await this.ensureSeeded();
  }

  private getDb(): IDBDatabase {
    if (!this.db) throw new Error('IndexedDB not initialized');
    return this.db;
  }

  private async ensureSeeded(): Promise<void> {
    const db = this.getDb();
    const tx = db.transaction([STORES.subjects, STORES.topics, STORES.kv], 'readwrite');
    const existingSubjects = await reqToPromise(tx.objectStore(STORES.subjects).count());
    if (existingSubjects === 0) {
      for (const s of DEFAULT_SUBJECTS) tx.objectStore(STORES.subjects).put(s);
      for (const t of DEFAULT_TOPICS) tx.objectStore(STORES.topics).put(t);
    }
    const settingsRow = await reqToPromise(tx.objectStore(STORES.kv).get('settings'));
    if (!settingsRow) {
      tx.objectStore(STORES.kv).put({ key: 'settings', value: DEFAULT_SETTINGS });
    }
    await txDone(tx);
  }

  async loadAll(): Promise<HydratedDatabase> {
    const db = this.getDb();
    const tx = db.transaction(
      [
        STORES.sessions,
        STORES.subjects,
        STORES.topics,
        STORES.tasks,
        STORES.dailyTargets,
        STORES.kv,
        STORES.vocabWords,
        STORES.vocabReviews,
        STORES.vocabBatches,
        STORES.vocabBatchWords,
        STORES.quotes,
      ],
      'readonly'
    );

    const [
      sessions,
      subjects,
      topics,
      tasks,
      dailyTargets,
      activeRow,
      settingsRow,
      backupRow,
      undoRow,
      vocabWords,
      vocabReviews,
      vocabBatches,
      vocabBatchWords,
      quotes,
    ] = await Promise.all([
      reqToPromise<StudySession[]>(tx.objectStore(STORES.sessions).getAll()),
      reqToPromise<Subject[]>(tx.objectStore(STORES.subjects).getAll()),
      reqToPromise<Topic[]>(tx.objectStore(STORES.topics).getAll()),
      reqToPromise<StudyTask[]>(tx.objectStore(STORES.tasks).getAll()),
      reqToPromise<DailyTargetRecord[]>(tx.objectStore(STORES.dailyTargets).getAll()),
      reqToPromise<{ key: string; value: ActiveSession | null } | undefined>(
        tx.objectStore(STORES.kv).get('active_session')
      ),
      reqToPromise<{ key: string; value: AppSettings } | undefined>(tx.objectStore(STORES.kv).get('settings')),
      reqToPromise<{ key: string; value: BackupMetadata } | undefined>(tx.objectStore(STORES.kv).get('backup_meta')),
      reqToPromise<{ key: string; value: VocabImportUndoSnapshot | null } | undefined>(
        tx.objectStore(STORES.kv).get('last_vocab_import_undo')
      ),
      reqToPromise<VocabWord[]>(tx.objectStore(STORES.vocabWords).getAll()),
      reqToPromise<VocabReviewLog[]>(tx.objectStore(STORES.vocabReviews).getAll()),
      reqToPromise<VocabImportBatch[]>(tx.objectStore(STORES.vocabBatches).getAll()),
      reqToPromise<VocabBatchWord[]>(tx.objectStore(STORES.vocabBatchWords).getAll()),
      reqToPromise<Quote[]>(tx.objectStore(STORES.quotes).getAll()),
    ]);

    return {
      sessions: sessions.sort((a, b) => b.startTime - a.startTime),
      activeSession: activeRow?.value ?? null,
      subjects: subjects.sort((a, b) => a.sortOrder - b.sortOrder),
      topics,
      tasks,
      dailyTargets,
      settings: { ...DEFAULT_SETTINGS, ...(settingsRow?.value || {}) },
      backupMeta: {
        lastExportAt: backupRow?.value?.lastExportAt ?? null,
        lastRestoreAt: backupRow?.value?.lastRestoreAt ?? null,
        storageEngine: 'indexeddb',
      },
      vocabWords: vocabWords.sort((a, b) => a.word.localeCompare(b.word)),
      vocabReviews: vocabReviews.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)),
      vocabBatches: vocabBatches.sort((a, b) => b.importedAt.localeCompare(a.importedAt)),
      vocabBatchWords,
      lastVocabUndo: undoRow?.value ?? null,
      quotes: quotes.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  async saveSession(session: StudySession): Promise<void> {
    const tx = this.getDb().transaction(STORES.sessions, 'readwrite');
    tx.objectStore(STORES.sessions).put(session);
    await txDone(tx);
  }

  async deleteSession(id: string): Promise<void> {
    const tx = this.getDb().transaction(STORES.sessions, 'readwrite');
    tx.objectStore(STORES.sessions).delete(id);
    await txDone(tx);
  }

  async saveActiveSession(session: ActiveSession | null): Promise<void> {
    const tx = this.getDb().transaction(STORES.kv, 'readwrite');
    if (session === null) {
      tx.objectStore(STORES.kv).delete('active_session');
    } else {
      tx.objectStore(STORES.kv).put({ key: 'active_session', value: session });
    }
    await txDone(tx);
  }

  async saveSubject(subject: Subject): Promise<void> {
    const tx = this.getDb().transaction(STORES.subjects, 'readwrite');
    tx.objectStore(STORES.subjects).put(subject);
    await txDone(tx);
  }

  async deleteSubject(id: string): Promise<void> {
    const tx = this.getDb().transaction([STORES.subjects, STORES.topics], 'readwrite');
    tx.objectStore(STORES.subjects).delete(id);
    const topics = await reqToPromise<Topic[]>(tx.objectStore(STORES.topics).getAll());
    for (const t of topics) {
      if (t.subjectId === id) tx.objectStore(STORES.topics).delete(t.id);
    }
    await txDone(tx);
  }

  async saveTopic(topic: Topic): Promise<void> {
    const tx = this.getDb().transaction(STORES.topics, 'readwrite');
    tx.objectStore(STORES.topics).put(topic);
    await txDone(tx);
  }

  async deleteTopic(id: string): Promise<void> {
    const tx = this.getDb().transaction(STORES.topics, 'readwrite');
    tx.objectStore(STORES.topics).delete(id);
    await txDone(tx);
  }

  async saveTask(task: StudyTask): Promise<void> {
    const tx = this.getDb().transaction(STORES.tasks, 'readwrite');
    tx.objectStore(STORES.tasks).put(task);
    await txDone(tx);
  }

  async saveTasksBulk(tasks: StudyTask[]): Promise<void> {
    const tx = this.getDb().transaction(STORES.tasks, 'readwrite');
    const store = tx.objectStore(STORES.tasks);
    for (const task of tasks) store.put(task);
    await txDone(tx);
  }

  async deleteTask(id: string): Promise<void> {
    const tx = this.getDb().transaction(STORES.tasks, 'readwrite');
    tx.objectStore(STORES.tasks).delete(id);
    await txDone(tx);
  }

  async saveDailyTarget(record: DailyTargetRecord): Promise<void> {
    const tx = this.getDb().transaction(STORES.dailyTargets, 'readwrite');
    tx.objectStore(STORES.dailyTargets).put(record);
    await txDone(tx);
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    const tx = this.getDb().transaction(STORES.kv, 'readwrite');
    tx.objectStore(STORES.kv).put({ key: 'settings', value: settings });
    await txDone(tx);
  }

  async saveBackupMeta(meta: Partial<BackupMetadata>): Promise<void> {
    const tx = this.getDb().transaction(STORES.kv, 'readwrite');
    const store = tx.objectStore(STORES.kv);
    const existing = await reqToPromise<{ key: string; value: BackupMetadata } | undefined>(store.get('backup_meta'));
    const next: BackupMetadata = {
      lastExportAt: meta.lastExportAt ?? existing?.value?.lastExportAt ?? null,
      lastRestoreAt: meta.lastRestoreAt ?? existing?.value?.lastRestoreAt ?? null,
      storageEngine: 'indexeddb',
    };
    store.put({ key: 'backup_meta', value: next });
    await txDone(tx);
  }

  async saveVocabWord(word: VocabWord): Promise<void> {
    const tx = this.getDb().transaction(STORES.vocabWords, 'readwrite');
    tx.objectStore(STORES.vocabWords).put(word);
    await txDone(tx);
  }

  async saveVocabWordsBulk(words: VocabWord[]): Promise<void> {
    const tx = this.getDb().transaction(STORES.vocabWords, 'readwrite');
    const store = tx.objectStore(STORES.vocabWords);
    for (const w of words) store.put(w);
    await txDone(tx);
  }

  async deleteVocabWord(id: string): Promise<void> {
    const tx = this.getDb().transaction([STORES.vocabWords, STORES.vocabReviews], 'readwrite');
    tx.objectStore(STORES.vocabWords).delete(id);
    const reviews = await reqToPromise<VocabReviewLog[]>(tx.objectStore(STORES.vocabReviews).getAll());
    for (const r of reviews) {
      if (r.wordId === id) tx.objectStore(STORES.vocabReviews).delete(r.id);
    }
    await txDone(tx);
  }

  async saveVocabReview(review: VocabReviewLog): Promise<void> {
    const tx = this.getDb().transaction(STORES.vocabReviews, 'readwrite');
    tx.objectStore(STORES.vocabReviews).put(review);
    await txDone(tx);
  }

  async saveVocabBatch(batch: VocabImportBatch): Promise<void> {
    const tx = this.getDb().transaction(STORES.vocabBatches, 'readwrite');
    tx.objectStore(STORES.vocabBatches).put(batch);
    await txDone(tx);
  }

  async saveVocabBatchWordsBulk(items: VocabBatchWord[]): Promise<void> {
    const tx = this.getDb().transaction(STORES.vocabBatchWords, 'readwrite');
    const store = tx.objectStore(STORES.vocabBatchWords);
    for (const item of items) store.put(item);
    await txDone(tx);
  }

  async deleteVocabBatchRecord(batchId: string): Promise<void> {
    const tx = this.getDb().transaction([STORES.vocabBatches, STORES.vocabBatchWords], 'readwrite');
    tx.objectStore(STORES.vocabBatches).delete(batchId);
    const links = await reqToPromise<VocabBatchWord[]>(tx.objectStore(STORES.vocabBatchWords).getAll());
    for (const link of links) {
      if (link.batchId === batchId) tx.objectStore(STORES.vocabBatchWords).delete(link.id);
    }
    await txDone(tx);
  }

  async saveLastVocabUndo(snapshot: VocabImportUndoSnapshot | null): Promise<void> {
    const tx = this.getDb().transaction(STORES.kv, 'readwrite');
    if (snapshot === null) {
      tx.objectStore(STORES.kv).delete('last_vocab_import_undo');
    } else {
      tx.objectStore(STORES.kv).put({ key: 'last_vocab_import_undo', value: snapshot });
    }
    await txDone(tx);
  }

  async saveQuote(quote: Quote): Promise<void> {
    const tx = this.getDb().transaction(STORES.quotes, 'readwrite');
    tx.objectStore(STORES.quotes).put(quote);
    await txDone(tx);
  }

  async saveQuotesBulk(quotes: Quote[]): Promise<void> {
    const tx = this.getDb().transaction(STORES.quotes, 'readwrite');
    const store = tx.objectStore(STORES.quotes);
    for (const q of quotes) store.put(q);
    await txDone(tx);
  }

  async deleteQuote(id: string): Promise<void> {
    const tx = this.getDb().transaction(STORES.quotes, 'readwrite');
    tx.objectStore(STORES.quotes).delete(id);
    await txDone(tx);
  }

  async replaceAllData(payload: {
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
  }): Promise<void> {
    const tx = this.getDb().transaction(
      [
        STORES.sessions,
        STORES.subjects,
        STORES.topics,
        STORES.tasks,
        STORES.dailyTargets,
        STORES.kv,
        STORES.vocabWords,
        STORES.vocabReviews,
        STORES.vocabBatches,
        STORES.vocabBatchWords,
        STORES.quotes,
      ],
      'readwrite'
    );
    tx.objectStore(STORES.sessions).clear();
    tx.objectStore(STORES.subjects).clear();
    tx.objectStore(STORES.topics).clear();
    tx.objectStore(STORES.tasks).clear();
    tx.objectStore(STORES.dailyTargets).clear();
    tx.objectStore(STORES.vocabWords).clear();
    tx.objectStore(STORES.vocabReviews).clear();
    tx.objectStore(STORES.vocabBatches).clear();
    tx.objectStore(STORES.vocabBatchWords).clear();
    tx.objectStore(STORES.quotes).clear();

    for (const s of payload.sessions) tx.objectStore(STORES.sessions).put(s);
    for (const s of payload.subjects) tx.objectStore(STORES.subjects).put(s);
    for (const t of payload.topics) tx.objectStore(STORES.topics).put(t);
    for (const tk of payload.tasks) tx.objectStore(STORES.tasks).put(tk);
    for (const dt of payload.dailyTargets) tx.objectStore(STORES.dailyTargets).put(dt);
    for (const vw of payload.vocabWords || []) tx.objectStore(STORES.vocabWords).put(vw);
    for (const vr of payload.vocabReviews || []) tx.objectStore(STORES.vocabReviews).put(vr);
    for (const vb of payload.vocabBatches || []) tx.objectStore(STORES.vocabBatches).put(vb);
    for (const vbw of payload.vocabBatchWords || []) tx.objectStore(STORES.vocabBatchWords).put(vbw);
    for (const q of payload.quotes || []) tx.objectStore(STORES.quotes).put(q);
    tx.objectStore(STORES.kv).put({ key: 'settings', value: payload.settings });

    await txDone(tx);
  }

  async clearAllUserData(): Promise<void> {
    const tx = this.getDb().transaction(
      [
        STORES.sessions,
        STORES.subjects,
        STORES.topics,
        STORES.tasks,
        STORES.dailyTargets,
        STORES.kv,
        STORES.vocabWords,
        STORES.vocabReviews,
        STORES.vocabBatches,
        STORES.vocabBatchWords,
        STORES.quotes,
      ],
      'readwrite'
    );
    tx.objectStore(STORES.sessions).clear();
    tx.objectStore(STORES.subjects).clear();
    tx.objectStore(STORES.topics).clear();
    tx.objectStore(STORES.tasks).clear();
    tx.objectStore(STORES.dailyTargets).clear();
    tx.objectStore(STORES.vocabWords).clear();
    tx.objectStore(STORES.vocabReviews).clear();
    tx.objectStore(STORES.vocabBatches).clear();
    tx.objectStore(STORES.vocabBatchWords).clear();
    tx.objectStore(STORES.quotes).clear();
    tx.objectStore(STORES.kv).delete('active_session');
    tx.objectStore(STORES.kv).delete('last_vocab_import_undo');
    tx.objectStore(STORES.kv).put({ key: 'settings', value: DEFAULT_SETTINGS });
    for (const s of DEFAULT_SUBJECTS) tx.objectStore(STORES.subjects).put(s);
    for (const t of DEFAULT_TOPICS) tx.objectStore(STORES.topics).put(t);
    await txDone(tx);
  }
}
