import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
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

const DB_NAME = 'studytrack_native';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  subject_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  start_time INTEGER NOT NULL,
  end_time INTEGER NOT NULL,
  focused_duration_ms INTEGER NOT NULL,
  paused_duration_ms INTEGER NOT NULL,
  pauses_json TEXT NOT NULL,
  session_type TEXT NOT NULL,
  study_mode TEXT DEFAULT 'active',
  questions_solved INTEGER,
  focus_quality INTEGER,
  accuracy_json TEXT,
  notes TEXT NOT NULL,
  linked_task_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_manual INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL,
  is_core_cat INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY NOT NULL,
  subject_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  scheduled_date TEXT NOT NULL,
  planned_duration_min INTEGER NOT NULL,
  priority TEXT NOT NULL,
  status TEXT NOT NULL,
  notes TEXT NOT NULL,
  recurrence TEXT NOT NULL,
  recurrence_group_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_targets (
  date TEXT PRIMARY KEY NOT NULL,
  target_minutes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kv_store (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vocab_words (
  id TEXT PRIMARY KEY NOT NULL,
  word TEXT NOT NULL,
  meaning TEXT NOT NULL,
  pronunciation TEXT,
  synonyms_json TEXT NOT NULL,
  antonyms_json TEXT NOT NULL,
  example TEXT NOT NULL,
  category TEXT,
  difficulty TEXT NOT NULL,
  ease_factor REAL NOT NULL,
  interval_days INTEGER NOT NULL,
  repetitions INTEGER NOT NULL,
  lapses INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vocab_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  word_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  previous_interval_days INTEGER NOT NULL,
  new_interval_days INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vocab_batches (
  id TEXT PRIMARY KEY NOT NULL,
  source_file_name TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  duplicate_mode TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vocab_batch_words (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT NOT NULL,
  word_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY NOT NULL,
  text TEXT NOT NULL,
  author TEXT NOT NULL,
  favorite INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_start_time ON sessions(start_time);
CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(scheduled_date);
`;

export class SqliteAdapter implements StorageAdapter {
  readonly engine = 'sqlite' as const;
  private sqlite = new SQLiteConnection(CapacitorSQLite);
  private db: SQLiteDBConnection | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    const retCC = await this.sqlite.checkConnectionsConsistency();
    const isConn = (await this.sqlite.isConnection(DB_NAME, false)).result;

    if (retCC.result && isConn) {
      this.db = await this.sqlite.retrieveConnection(DB_NAME, false);
    } else {
      this.db = await this.sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
    }

    await this.db.open();
    await this.db.execute(SCHEMA_SQL);
    await this.runNonDestructiveMigrations();
    await this.ensureSeeded();
  }

  /** Safe non-destructive schema upgrades preserving all existing rows */
  private async runNonDestructiveMigrations(): Promise<void> {
    const db = this.getDb();
    const pragma = await db.query('PRAGMA table_info(sessions)');
    const existingCols = new Set((pragma.values || []).map((r) => String(r.name)));
    const additions: { col: string; ddl: string }[] = [
      { col: 'study_mode', ddl: "ALTER TABLE sessions ADD COLUMN study_mode TEXT DEFAULT 'active'" },
      { col: 'questions_solved', ddl: 'ALTER TABLE sessions ADD COLUMN questions_solved INTEGER' },
      { col: 'focus_quality', ddl: 'ALTER TABLE sessions ADD COLUMN focus_quality INTEGER' },
      { col: 'accuracy_json', ddl: 'ALTER TABLE sessions ADD COLUMN accuracy_json TEXT' },
    ];
    for (const { col, ddl } of additions) {
      if (!existingCols.has(col)) {
        await db.execute(ddl);
      }
    }
    // Safe additive migration for vocab_words.is_manual
    const vwPragma = await db.query('PRAGMA table_info(vocab_words)');
    const vwCols = new Set((vwPragma.values || []).map((r) => String(r.name)));
    if (!vwCols.has('is_manual')) {
      await db.execute('ALTER TABLE vocab_words ADD COLUMN is_manual INTEGER DEFAULT 0');
    }
  }

  private getDb(): SQLiteDBConnection {
    if (!this.db) throw new Error('SQLite database not initialized');
    return this.db;
  }

  private async ensureSeeded(): Promise<void> {
    const db = this.getDb();
    const countRes = await db.query('SELECT COUNT(*) AS cnt FROM subjects');
    const cnt = Number(countRes.values?.[0]?.cnt ?? 0);
    if (cnt === 0) {
      for (const s of DEFAULT_SUBJECTS) {
        await this.saveSubject(s);
      }
      for (const t of DEFAULT_TOPICS) {
        await this.saveTopic(t);
      }
    }
    const settingsRes = await db.query('SELECT value_json FROM kv_store WHERE key = ?', ['settings']);
    if (!settingsRes.values || settingsRes.values.length === 0) {
      await this.saveSettings(DEFAULT_SETTINGS);
    }
  }

  async loadAll(): Promise<HydratedDatabase> {
    const db = this.getDb();
    const [sesRes, subRes, topRes, taskRes, dtRes, kvRes, vwRes, vrRes, vbRes, vbwRes, qRes] = await Promise.all([
      db.query('SELECT * FROM sessions ORDER BY start_time DESC'),
      db.query('SELECT * FROM subjects ORDER BY sort_order ASC'),
      db.query('SELECT * FROM topics'),
      db.query('SELECT * FROM tasks'),
      db.query('SELECT * FROM daily_targets'),
      db.query('SELECT key, value_json FROM kv_store'),
      db.query('SELECT * FROM vocab_words ORDER BY word ASC'),
      db.query('SELECT * FROM vocab_reviews ORDER BY reviewed_at DESC'),
      db.query('SELECT * FROM vocab_batches ORDER BY imported_at DESC'),
      db.query('SELECT * FROM vocab_batch_words'),
      db.query('SELECT * FROM quotes ORDER BY created_at DESC'),
    ]);

    const sessions: StudySession[] = (sesRes.values || []).map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      topicId: r.topic_id,
      subjectName: r.subject_name,
      topicName: r.topic_name,
      startTime: Number(r.start_time),
      endTime: Number(r.end_time),
      focusedDurationMs: Number(r.focused_duration_ms),
      pausedDurationMs: Number(r.paused_duration_ms),
      pauses: JSON.parse(r.pauses_json || '[]'),
      sessionType: r.session_type,
      studyMode: r.study_mode === 'passive' ? 'passive' : 'active',
      questionsSolved:
        r.questions_solved === null || r.questions_solved === undefined
          ? null
          : Number(r.questions_solved),
      focusQuality:
        r.focus_quality === null || r.focus_quality === undefined
          ? null
          : (Number(r.focus_quality) as StudySession['focusQuality']),
      accuracy: r.accuracy_json ? JSON.parse(r.accuracy_json) : null,
      notes: r.notes || '',
      linkedTaskId: r.linked_task_id || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      isManual: Boolean(r.is_manual),
    }));

    const subjects: Subject[] = (subRes.values || []).map((r) => ({
      id: r.id,
      name: r.name,
      isDefault: Boolean(r.is_default),
      isCoreCat: Boolean(r.is_core_cat),
      sortOrder: Number(r.sort_order),
      createdAt: r.created_at,
    }));

    const topics: Topic[] = (topRes.values || []).map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      name: r.name,
      isDefault: Boolean(r.is_default),
      createdAt: r.created_at,
    }));

    const tasks: StudyTask[] = (taskRes.values || []).map((r) => ({
      id: r.id,
      title: r.title,
      subjectId: r.subject_id,
      topicId: r.topic_id,
      subjectName: r.subject_name,
      topicName: r.topic_name,
      scheduledDate: r.scheduled_date,
      plannedDurationMin: Number(r.planned_duration_min),
      priority: r.priority,
      status: r.status,
      notes: r.notes || '',
      recurrence: r.recurrence,
      recurrenceGroupId: r.recurrence_group_id || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const dailyTargets: DailyTargetRecord[] = (dtRes.values || []).map((r) => ({
      date: r.date,
      targetMinutes: Number(r.target_minutes),
    }));

    const kv = new Map<string, string>();
    for (const r of kvRes.values || []) kv.set(r.key, r.value_json);

    const activeRaw = kv.get('active_session');
    const settingsRaw = kv.get('settings');
    const metaRaw = kv.get('backup_meta');

    const activeSession: ActiveSession | null = activeRaw ? JSON.parse(activeRaw) : null;
    const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(settingsRaw ? JSON.parse(settingsRaw) : {}) };
    const parsedMeta: Partial<BackupMetadata> = metaRaw ? JSON.parse(metaRaw) : {};

    const vocabWords: VocabWord[] = (vwRes.values || []).map((r) => ({
      id: r.id,
      word: r.word,
      meaning: r.meaning,
      pronunciation: r.pronunciation || '',
      synonyms: JSON.parse(r.synonyms_json || '[]'),
      antonyms: JSON.parse(r.antonyms_json || '[]'),
      example: r.example || '',
      category: r.category || '',
      difficulty: r.difficulty || 'medium',
      isManual: Boolean(r.is_manual),
      easeFactor: Number(r.ease_factor ?? 2.5),
      intervalDays: Number(r.interval_days ?? 0),
      repetitions: Number(r.repetitions ?? 0),
      lapses: Number(r.lapses ?? 0),
      dueDate: r.due_date,
      status: r.status || 'new',
      lastReviewedAt: r.last_reviewed_at || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const vocabReviews: VocabReviewLog[] = (vrRes.values || []).map((r) => ({
      id: r.id,
      wordId: r.word_id,
      outcome: r.outcome,
      reviewedAt: r.reviewed_at,
      previousIntervalDays: Number(r.previous_interval_days ?? 0),
      newIntervalDays: Number(r.new_interval_days ?? 1),
    }));

    const quotes: Quote[] = (qRes.values || []).map((r) => ({
      id: r.id,
      text: r.text,
      author: r.author || '',
      favorite: Boolean(r.favorite),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const vocabBatches: VocabImportBatch[] = (vbRes.values || []).map((r) => ({
      id: r.id,
      sourceFileName: r.source_file_name,
      importedAt: r.imported_at,
      wordCount: Number(r.word_count ?? 0),
      duplicateMode: r.duplicate_mode || 'merge',
    }));

    const vocabBatchWords: VocabBatchWord[] = (vbwRes.values || []).map((r) => ({
      id: r.id,
      batchId: r.batch_id,
      wordId: r.word_id,
    }));

    const undoRaw = kv.get('last_vocab_import_undo');
    const lastVocabUndo: VocabImportUndoSnapshot | null = undoRaw ? JSON.parse(undoRaw) : null;

    return {
      sessions,
      activeSession,
      subjects,
      topics,
      tasks,
      dailyTargets,
      settings,
      backupMeta: {
        lastExportAt: parsedMeta.lastExportAt ?? null,
        lastRestoreAt: parsedMeta.lastRestoreAt ?? null,
        storageEngine: 'sqlite',
      },
      vocabWords,
      vocabReviews,
      vocabBatches,
      vocabBatchWords,
      lastVocabUndo,
      quotes,
    };
  }

  async saveSession(session: StudySession): Promise<void> {
    await this.getDb().run(
      `INSERT OR REPLACE INTO sessions (
        id, subject_id, topic_id, subject_name, topic_name, start_time, end_time,
        focused_duration_ms, paused_duration_ms, pauses_json, session_type,
        study_mode, questions_solved, focus_quality, accuracy_json, notes,
        linked_task_id, created_at, updated_at, is_manual
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.subjectId,
        session.topicId,
        session.subjectName,
        session.topicName,
        session.startTime,
        session.endTime,
        session.focusedDurationMs,
        session.pausedDurationMs,
        JSON.stringify(session.pauses || []),
        session.sessionType,
        session.studyMode ?? 'active',
        session.questionsSolved === undefined ? null : session.questionsSolved,
        session.focusQuality ?? null,
        session.accuracy ? JSON.stringify(session.accuracy) : null,
        session.notes || '',
        session.linkedTaskId ?? null,
        session.createdAt,
        session.updatedAt,
        session.isManual ? 1 : 0,
      ]
    );
  }

  async deleteSession(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM sessions WHERE id = ?', [id]);
  }

  async saveActiveSession(session: ActiveSession | null): Promise<void> {
    if (session === null) {
      await this.getDb().run('DELETE FROM kv_store WHERE key = ?', ['active_session']);
    } else {
      await this.getDb().run(
        'INSERT OR REPLACE INTO kv_store (key, value_json) VALUES (?, ?)',
        ['active_session', JSON.stringify(session)]
      );
    }
  }

  async saveSubject(subject: Subject): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO subjects (id, name, is_default, is_core_cat, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [subject.id, subject.name, subject.isDefault ? 1 : 0, subject.isCoreCat ? 1 : 0, subject.sortOrder, subject.createdAt]
    );
  }

  async deleteSubject(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM topics WHERE subject_id = ?', [id]);
    await this.getDb().run('DELETE FROM subjects WHERE id = ?', [id]);
  }

  async saveTopic(topic: Topic): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO topics (id, subject_id, name, is_default, created_at) VALUES (?, ?, ?, ?, ?)',
      [topic.id, topic.subjectId, topic.name, topic.isDefault ? 1 : 0, topic.createdAt]
    );
  }

  async deleteTopic(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM topics WHERE id = ?', [id]);
  }

  async saveTask(task: StudyTask): Promise<void> {
    await this.getDb().run(
      `INSERT OR REPLACE INTO tasks (
        id, title, subject_id, topic_id, subject_name, topic_name, scheduled_date,
        planned_duration_min, priority, status, notes, recurrence, recurrence_group_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.id,
        task.title,
        task.subjectId,
        task.topicId,
        task.subjectName,
        task.topicName,
        task.scheduledDate,
        task.plannedDurationMin,
        task.priority,
        task.status,
        task.notes || '',
        task.recurrence,
        task.recurrenceGroupId ?? null,
        task.createdAt,
        task.updatedAt,
      ]
    );
  }

  async saveTasksBulk(tasks: StudyTask[]): Promise<void> {
    for (const task of tasks) {
      await this.saveTask(task);
    }
  }

  async deleteTask(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM tasks WHERE id = ?', [id]);
  }

  async saveDailyTarget(record: DailyTargetRecord): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO daily_targets (date, target_minutes) VALUES (?, ?)',
      [record.date, record.targetMinutes]
    );
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO kv_store (key, value_json) VALUES (?, ?)',
      ['settings', JSON.stringify(settings)]
    );
  }

  async saveBackupMeta(meta: Partial<BackupMetadata>): Promise<void> {
    const res = await this.getDb().query('SELECT value_json FROM kv_store WHERE key = ?', ['backup_meta']);
    const existing: Partial<BackupMetadata> = res.values?.[0]?.value_json ? JSON.parse(res.values[0].value_json) : {};
    const next: BackupMetadata = {
      lastExportAt: meta.lastExportAt ?? existing.lastExportAt ?? null,
      lastRestoreAt: meta.lastRestoreAt ?? existing.lastRestoreAt ?? null,
      storageEngine: 'sqlite',
    };
    await this.getDb().run(
      'INSERT OR REPLACE INTO kv_store (key, value_json) VALUES (?, ?)',
      ['backup_meta', JSON.stringify(next)]
    );
  }

  async saveVocabWord(word: VocabWord): Promise<void> {
    await this.getDb().run(
      `INSERT OR REPLACE INTO vocab_words (
        id, word, meaning, pronunciation, synonyms_json, antonyms_json, example,
        category, difficulty, is_manual, ease_factor, interval_days, repetitions, lapses,
        due_date, status, last_reviewed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        word.id,
        word.word,
        word.meaning,
        word.pronunciation || '',
        JSON.stringify(word.synonyms || []),
        JSON.stringify(word.antonyms || []),
        word.example || '',
        word.category || '',
        word.difficulty,
        word.isManual ? 1 : 0,
        word.easeFactor,
        word.intervalDays,
        word.repetitions,
        word.lapses,
        word.dueDate,
        word.status,
        word.lastReviewedAt ?? null,
        word.createdAt,
        word.updatedAt,
      ]
    );
  }

  async saveVocabWordsBulk(words: VocabWord[]): Promise<void> {
    for (const w of words) await this.saveVocabWord(w);
  }

  async deleteVocabWord(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM vocab_reviews WHERE word_id = ?', [id]);
    await this.getDb().run('DELETE FROM vocab_words WHERE id = ?', [id]);
  }

  async saveVocabReview(review: VocabReviewLog): Promise<void> {
    await this.getDb().run(
      `INSERT OR REPLACE INTO vocab_reviews (
        id, word_id, outcome, reviewed_at, previous_interval_days, new_interval_days
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        review.id,
        review.wordId,
        review.outcome,
        review.reviewedAt,
        review.previousIntervalDays,
        review.newIntervalDays,
      ]
    );
  }

  async saveVocabBatch(batch: VocabImportBatch): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO vocab_batches (id, source_file_name, imported_at, word_count, duplicate_mode) VALUES (?, ?, ?, ?, ?)',
      [batch.id, batch.sourceFileName, batch.importedAt, batch.wordCount, batch.duplicateMode]
    );
  }

  async saveVocabBatchWordsBulk(items: VocabBatchWord[]): Promise<void> {
    for (const item of items) {
      await this.getDb().run(
        'INSERT OR REPLACE INTO vocab_batch_words (id, batch_id, word_id) VALUES (?, ?, ?)',
        [item.id, item.batchId, item.wordId]
      );
    }
  }

  async deleteVocabBatchRecord(batchId: string): Promise<void> {
    await this.getDb().run('DELETE FROM vocab_batch_words WHERE batch_id = ?', [batchId]);
    await this.getDb().run('DELETE FROM vocab_batches WHERE id = ?', [batchId]);
  }

  async saveLastVocabUndo(snapshot: VocabImportUndoSnapshot | null): Promise<void> {
    if (snapshot === null) {
      await this.getDb().run('DELETE FROM kv_store WHERE key = ?', ['last_vocab_import_undo']);
    } else {
      await this.getDb().run(
        'INSERT OR REPLACE INTO kv_store (key, value_json) VALUES (?, ?)',
        ['last_vocab_import_undo', JSON.stringify(snapshot)]
      );
    }
  }

  async saveQuote(quote: Quote): Promise<void> {
    await this.getDb().run(
      'INSERT OR REPLACE INTO quotes (id, text, author, favorite, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [quote.id, quote.text, quote.author || '', quote.favorite ? 1 : 0, quote.createdAt, quote.updatedAt]
    );
  }

  async saveQuotesBulk(quotes: Quote[]): Promise<void> {
    for (const q of quotes) await this.saveQuote(q);
  }

  async deleteQuote(id: string): Promise<void> {
    await this.getDb().run('DELETE FROM quotes WHERE id = ?', [id]);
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
    const db = this.getDb();
    await db.execute(
      'DELETE FROM sessions; DELETE FROM subjects; DELETE FROM topics; DELETE FROM tasks; DELETE FROM daily_targets; DELETE FROM vocab_words; DELETE FROM vocab_reviews; DELETE FROM vocab_batches; DELETE FROM vocab_batch_words; DELETE FROM quotes;'
    );
    for (const s of payload.sessions) await this.saveSession(s);
    for (const s of payload.subjects) await this.saveSubject(s);
    for (const t of payload.topics) await this.saveTopic(t);
    for (const tk of payload.tasks) await this.saveTask(tk);
    for (const dt of payload.dailyTargets) await this.saveDailyTarget(dt);
    for (const vw of payload.vocabWords || []) await this.saveVocabWord(vw);
    for (const vr of payload.vocabReviews || []) await this.saveVocabReview(vr);
    for (const vb of payload.vocabBatches || []) await this.saveVocabBatch(vb);
    if (payload.vocabBatchWords?.length) await this.saveVocabBatchWordsBulk(payload.vocabBatchWords);
    for (const q of payload.quotes || []) await this.saveQuote(q);
    await this.saveSettings(payload.settings);
  }

  async clearAllUserData(): Promise<void> {
    const db = this.getDb();
    await db.execute(
      "DELETE FROM sessions; DELETE FROM subjects; DELETE FROM topics; DELETE FROM tasks; DELETE FROM daily_targets; DELETE FROM vocab_words; DELETE FROM vocab_reviews; DELETE FROM vocab_batches; DELETE FROM vocab_batch_words; DELETE FROM quotes; DELETE FROM kv_store WHERE key IN ('active_session', 'last_vocab_import_undo');"
    );
    await this.saveSettings(DEFAULT_SETTINGS);
    for (const s of DEFAULT_SUBJECTS) await this.saveSubject(s);
    for (const t of DEFAULT_TOPICS) await this.saveTopic(t);
  }
}
