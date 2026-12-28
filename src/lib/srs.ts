import {
  VocabBatchWord,
  VocabDifficulty,
  VocabDuplicateMode,
  VocabImportBatch,
  VocabImportUndoSnapshot,
  VocabReviewLog,
  VocabReviewOutcome,
  VocabWord,
} from '../types';
import { addDays, generateId, toDateKey } from './dateUtils';

/**
 * Canonical word normalization for duplicate detection:
 * trims surrounding whitespace, collapses repeated internal spaces, lowercases.
 * "Abundant", "abundant", "  ABUNDANT  " -> "abundant"
 */
export function normalizeVocabKey(word: string): string {
  return String(word || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function createVocabWord(
  input: {
    word: string;
    meaning: string;
    pronunciation?: string;
    synonyms?: string[];
    antonyms?: string[];
    example?: string;
    category?: string;
    difficulty?: VocabDifficulty;
    isManual?: boolean;
  },
  todayKey: string = toDateKey(Date.now())
): VocabWord {
  const nowIso = new Date().toISOString();
  return {
    id: generateId('voc'),
    word: input.word.trim().replace(/\s+/g, ' '),
    meaning: input.meaning.trim(),
    pronunciation: input.pronunciation?.trim() || '',
    synonyms: (input.synonyms || []).map((s) => s.trim()).filter(Boolean),
    antonyms: (input.antonyms || []).map((s) => s.trim()).filter(Boolean),
    example: input.example?.trim() || '',
    category: input.category?.trim() || '',
    difficulty: input.difficulty ?? 'medium',
    isManual: input.isManual ?? false,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueDate: todayKey,
    status: 'new',
    lastReviewedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * SM-2 inspired spaced repetition scheduler.
 * Outcomes:
 * - again: reset interval to 1 day (due tomorrow), mark revision, increment lapses.
 * - need_revision: keep short interval, gently lower ease factor.
 * - known: advance interval (1d -> 4d -> interval * easeFactor), mark learned at >= 2 reps.
 */
export function scheduleNextReview(
  word: VocabWord,
  outcome: VocabReviewOutcome,
  todayKey: string = toDateKey(Date.now())
): { updatedWord: VocabWord; reviewLog: VocabReviewLog } {
  const nowIso = new Date().toISOString();
  const prevInterval = word.intervalDays;
  let ease = word.easeFactor || 2.5;
  let reps = word.repetitions || 0;
  let lapses = word.lapses || 0;
  let interval = 1;
  let status: VocabWord['status'] = word.status;

  if (outcome === 'again') {
    reps = 0;
    lapses += 1;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    interval = 1;
    status = 'revision';
  } else if (outcome === 'need_revision') {
    ease = Math.max(1.3, Number((ease - 0.1).toFixed(2)));
    interval = reps <= 1 ? 1 : Math.max(1, Math.round(prevInterval * 0.6));
    status = 'revision';
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 4;
    else interval = Math.max(4, Math.round(prevInterval * ease));
    reps += 1;
    ease = Math.min(3.2, Number((ease + 0.08).toFixed(2)));
    status = reps >= 2 ? 'learned' : 'new';
  }

  const dueDate = addDays(todayKey, interval);
  const updatedWord: VocabWord = {
    ...word,
    easeFactor: ease,
    intervalDays: interval,
    repetitions: reps,
    lapses,
    dueDate,
    status,
    lastReviewedAt: nowIso,
    updatedAt: nowIso,
  };

  const reviewLog: VocabReviewLog = {
    id: generateId('vrv'),
    wordId: word.id,
    outcome,
    reviewedAt: nowIso,
    previousIntervalDays: prevInterval,
    newIntervalDays: interval,
  };

  return { updatedWord, reviewLog };
}

export function calculateVocabStats(
  words: VocabWord[],
  reviews: VocabReviewLog[],
  todayKey: string = toDateKey(Date.now())
) {
  const dueToday = words.filter((w) => w.dueDate <= todayKey).length;
  const learned = words.filter((w) => w.status === 'learned').length;
  const needRevision = words.filter((w) => w.status === 'revision').length;

  const sortedReviews = [...reviews].sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  let recallStreak = 0;
  for (const r of sortedReviews) {
    if (r.outcome === 'known') recallStreak++;
    else break;
  }

  return {
    total: words.length,
    learned,
    needRevision,
    dueToday,
    totalReviews: reviews.length,
    recallStreak,
  };
}

/** RFC-4180 CSV line splitter supporting quoted commas & escaped quotes */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function splitListField(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw !== 'string') return [];
  // Support semicolon, pipe, or comma separated synonym/antonym strings
  const sep = raw.includes(';') ? ';' : raw.includes('|') ? '|' : ',';
  return raw
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeDifficulty(raw: unknown): VocabDifficulty {
  const v = String(raw || '').toLowerCase().trim();
  if (v === 'easy' || v === 'hard') return v;
  return 'medium';
}

export interface ParsedVocabEntry {
  word: string;
  meaning: string;
  pronunciation: string;
  synonyms: string[];
  antonyms: string[];
  example: string;
  category: string;
  difficulty: VocabDifficulty;
}

export interface VocabParseResult {
  valid: boolean;
  error?: string;
  entries: ParsedVocabEntry[];
  invalidCount: number;
}

/** Parses JSON or CSV text into normalized candidate vocabulary entries without mutating existing data. */
export function parseRawVocabEntries(rawText: string): VocabParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) return { valid: false, error: 'Import file is empty.', entries: [], invalidCount: 0 };

  const entries: ParsedVocabEntry[] = [];
  let invalidCount = 0;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { valid: false, error: 'Invalid JSON syntax.', entries: [], invalidCount: 0 };
    }
    const items: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { words?: unknown[] })?.words)
      ? (parsed as { words: unknown[] }).words
      : [];

    if (items.length === 0) {
      return { valid: false, error: 'No vocabulary entries found in JSON.', entries: [], invalidCount: 0 };
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        invalidCount++;
        continue;
      }
      const obj = item as Record<string, unknown>;
      const word = String(obj.word ?? '').trim().replace(/\s+/g, ' ');
      const meaning = String(obj.meaning ?? '').trim();
      if (!word || !meaning) {
        invalidCount++;
        continue;
      }
      entries.push({
        word,
        meaning,
        pronunciation: String(obj.pronunciation ?? '').trim(),
        synonyms: splitListField(obj.synonyms),
        antonyms: splitListField(obj.antonyms),
        example: String(obj.example ?? '').trim(),
        category: String(obj.category ?? obj.root ?? '').trim(),
        difficulty: normalizeDifficulty(obj.difficulty),
      });
    }
    return { valid: true, entries, invalidCount };
  }

  // CSV mode
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { valid: false, error: 'CSV file is empty.', entries: [], invalidCount: 0 };

  const firstRow = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = firstRow.includes('word') && firstRow.includes('meaning');
  const startIdx = hasHeader ? 1 : 0;

  const colIdx = (names: string[], fallback: number) => {
    if (!hasHeader) return fallback;
    for (const n of names) {
      const idx = firstRow.indexOf(n);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const wCol = colIdx(['word'], 0);
  const mCol = colIdx(['meaning', 'definition'], 1);
  const pCol = colIdx(['pronunciation'], 2);
  const sCol = colIdx(['synonyms'], 3);
  const aCol = colIdx(['antonyms'], 4);
  const eCol = colIdx(['example', 'sentence'], 5);
  const cCol = colIdx(['category', 'root', 'root word'], 6);
  const dCol = colIdx(['difficulty'], 7);

  for (let i = startIdx; i < lines.length; i++) {
    const row = parseCsvLine(lines[i]);
    const word = (wCol >= 0 ? row[wCol] : '')?.trim().replace(/\s+/g, ' ') || '';
    const meaning = (mCol >= 0 ? row[mCol] : '')?.trim() || '';
    if (!word || !meaning) {
      invalidCount++;
      continue;
    }
    entries.push({
      word,
      meaning,
      pronunciation: pCol >= 0 ? (row[pCol] || '').trim() : '',
      synonyms: sCol >= 0 ? splitListField(row[sCol]) : [],
      antonyms: aCol >= 0 ? splitListField(row[aCol]) : [],
      example: eCol >= 0 ? (row[eCol] || '').trim() : '',
      category: cCol >= 0 ? (row[cCol] || '').trim() : '',
      difficulty: dCol >= 0 ? normalizeDifficulty(row[dCol]) : 'medium',
    });
  }

  return { valid: true, entries, invalidCount };
}

/** Backwards-compatible helper used by existing callers/tests */
export function parseVocabImport(
  rawText: string,
  existingWords: VocabWord[],
  todayKey: string = toDateKey(Date.now())
): { valid: boolean; error?: string; words: VocabWord[]; skipped: number } {
  const parsed = parseRawVocabEntries(rawText);
  if (!parsed.valid) return { valid: false, error: parsed.error, words: [], skipped: 0 };

  const existingKeys = new Set(existingWords.map((w) => normalizeVocabKey(w.word)));
  const words: VocabWord[] = [];
  let skipped = parsed.invalidCount;

  for (const e of parsed.entries) {
    const key = normalizeVocabKey(e.word);
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }
    existingKeys.add(key);
    words.push(createVocabWord({ ...e, isManual: false }, todayKey));
  }
  return { valid: true, words, skipped };
}

export interface VocabBatchImportPlan {
  valid: boolean;
  error?: string;
  batch: VocabImportBatch | null;
  newWords: VocabWord[];
  updatedWords: VocabWord[];
  newMemberships: VocabBatchWord[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  duplicateCount: number;
  undoSnapshot: VocabImportUndoSnapshot | null;
}

/**
 * Full batch-aware vocabulary import planner supporting:
 * - Normalized duplicate detection across casing & whitespace
 * - Many-to-many batch membership (`VocabBatchWord`)
 * - Modes:
 *   - `merge`: keep existing definitions, word ID, review history & SM-2 schedule; link to new batch
 *   - `overwrite`: update descriptive fields while preserving word ID, review history & SM-2 schedule!
 *   - `skip`: ignore existing words; add only genuinely new words
 * - Reversible `VocabImportUndoSnapshot` for safe Undo Last Import
 */
export function planVocabBatchImport(params: {
  rawText: string;
  sourceFileName: string;
  duplicateMode: VocabDuplicateMode;
  existingWords: VocabWord[];
  existingMemberships: VocabBatchWord[];
  todayKey?: string;
}): VocabBatchImportPlan {
  const todayKey = params.todayKey ?? toDateKey(Date.now());
  const parsed = parseRawVocabEntries(params.rawText);
  if (!parsed.valid) {
    return {
      valid: false,
      error: parsed.error,
      batch: null,
      newWords: [],
      updatedWords: [],
      newMemberships: [],
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      duplicateCount: 0,
      undoSnapshot: null,
    };
  }

  const nowIso = new Date().toISOString();
  const batchId = generateId('vbt');
  const existingByKey = new Map<string, VocabWord>();
  for (const w of params.existingWords) {
    existingByKey.set(normalizeVocabKey(w.word), w);
  }
  const existingMembershipIds = new Set(params.existingMemberships.map((m) => m.id));

  const newWords: VocabWord[] = [];
  const updatedWords: VocabWord[] = [];
  const newMemberships: VocabBatchWord[] = [];
  const batchWordIds = new Set<string>();
  const overwrittenPrev: VocabImportUndoSnapshot['overwrittenWordPreviousStates'] = [];
  const seenInFile = new Set<string>();

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = parsed.invalidCount;
  let duplicateCount = 0;

  const ensureMembership = (wordId: string) => {
    const mid = `${batchId}::${wordId}`;
    if (!existingMembershipIds.has(mid) && !batchWordIds.has(wordId)) {
      newMemberships.push({ id: mid, batchId, wordId });
    }
    batchWordIds.add(wordId);
  };

  for (const entry of parsed.entries) {
    const key = normalizeVocabKey(entry.word);
    if (seenInFile.has(key)) {
      // Duplicate inside the same uploaded file
      skippedCount++;
      duplicateCount++;
      continue;
    }
    seenInFile.add(key);

    const existing = existingByKey.get(key);
    if (!existing) {
      const created = createVocabWord({ ...entry, isManual: false }, todayKey);
      newWords.push(created);
      existingByKey.set(key, created);
      ensureMembership(created.id);
      addedCount++;
      continue;
    }

    // Duplicate detected against existing vocabulary
    duplicateCount++;
    if (params.duplicateMode === 'skip') {
      skippedCount++;
      continue;
    }

    if (params.duplicateMode === 'merge') {
      // Keep existing definition, ID, review history & SM-2 schedule; only attach batch ownership
      ensureMembership(existing.id);
      updatedCount++;
      continue;
    }

    // overwrite: update descriptive fields ONLY, preserve ID, isManual, review history & SM-2 schedule!
    overwrittenPrev.push({
      id: existing.id,
      word: existing.word,
      meaning: existing.meaning,
      pronunciation: existing.pronunciation,
      synonyms: [...existing.synonyms],
      antonyms: [...existing.antonyms],
      example: existing.example,
      category: existing.category,
      difficulty: existing.difficulty,
      updatedAt: existing.updatedAt,
    });
    const updated: VocabWord = {
      ...existing,
      word: entry.word,
      meaning: entry.meaning,
      pronunciation: entry.pronunciation || existing.pronunciation,
      synonyms: entry.synonyms.length > 0 ? entry.synonyms : existing.synonyms,
      antonyms: entry.antonyms.length > 0 ? entry.antonyms : existing.antonyms,
      example: entry.example || existing.example,
      category: entry.category || existing.category,
      difficulty: entry.difficulty,
      updatedAt: nowIso,
    };
    updatedWords.push(updated);
    existingByKey.set(key, updated);
    ensureMembership(existing.id);
    updatedCount++;
  }

  const batch: VocabImportBatch | null =
    batchWordIds.size > 0
      ? {
          id: batchId,
          sourceFileName: params.sourceFileName.trim() || 'Imported Vocabulary',
          importedAt: nowIso,
          wordCount: batchWordIds.size,
          duplicateMode: params.duplicateMode,
        }
      : null;

  const undoSnapshot: VocabImportUndoSnapshot | null = batch
    ? {
        batchId,
        sourceFileName: batch.sourceFileName,
        importedAt: nowIso,
        addedWordIds: newWords.map((w) => w.id),
        addedMembershipIds: newMemberships.map((m) => m.id),
        overwrittenWordPreviousStates: overwrittenPrev,
      }
    : null;

  return {
    valid: true,
    batch,
    newWords,
    updatedWords,
    newMemberships,
    addedCount,
    updatedCount,
    skippedCount,
    duplicateCount,
    undoSnapshot,
  };
}

export interface BatchDeletionPreview {
  batchId: string;
  totalInBatch: number;
  sharedWithOtherBatches: number;
  manualProtected: number;
  reviewedProtected: number;
  safeToDeleteIds: string[];
  retainedCount: number;
}

/**
 * Computes exact safe batch deletion plan BEFORE touching any record.
 * Never deletes words that:
 * - belong to another batch
 * - were created manually (`isManual === true`)
 * - have any review history / spaced repetition progress (`repetitions > 0 || lapses > 0 || status !== 'new' || review log exists`)
 */
export function analyzeBatchDeletion(
  batchId: string,
  words: VocabWord[],
  memberships: VocabBatchWord[],
  reviews: VocabReviewLog[]
): BatchDeletionPreview {
  const wordById = new Map(words.map((w) => [w.id, w]));
  const reviewedWordIds = new Set(reviews.map((r) => r.wordId));
  const targetWordIds = new Set(
    memberships.filter((m) => m.batchId === batchId).map((m) => m.wordId)
  );

  let sharedWithOtherBatches = 0;
  let manualProtected = 0;
  let reviewedProtected = 0;
  const safeToDeleteIds: string[] = [];

  for (const wid of targetWordIds) {
    const word = wordById.get(wid);
    if (!word) continue;

    const otherBatchExists = memberships.some((m) => m.wordId === wid && m.batchId !== batchId);
    const isReviewed =
      reviewedWordIds.has(wid) ||
      word.repetitions > 0 ||
      word.lapses > 0 ||
      word.status !== 'new' ||
      Boolean(word.lastReviewedAt);

    if (otherBatchExists) {
      sharedWithOtherBatches++;
      continue;
    }
    if (word.isManual) {
      manualProtected++;
      continue;
    }
    if (isReviewed) {
      reviewedProtected++;
      continue;
    }
    safeToDeleteIds.push(wid);
  }

  return {
    batchId,
    totalInBatch: targetWordIds.size,
    sharedWithOtherBatches,
    manualProtected,
    reviewedProtected,
    safeToDeleteIds,
    retainedCount: targetWordIds.size - safeToDeleteIds.length,
  };
}
