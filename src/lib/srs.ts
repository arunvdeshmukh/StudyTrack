import { VocabDifficulty, VocabReviewLog, VocabReviewOutcome, VocabWord } from '../types';
import { addDays, generateId, toDateKey } from './dateUtils';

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
  },
  todayKey: string = toDateKey(Date.now())
): VocabWord {
  const nowIso = new Date().toISOString();
  return {
    id: generateId('voc'),
    word: input.word.trim(),
    meaning: input.meaning.trim(),
    pronunciation: input.pronunciation?.trim() || '',
    synonyms: (input.synonyms || []).map((s) => s.trim()).filter(Boolean),
    antonyms: (input.antonyms || []).map((s) => s.trim()).filter(Boolean),
    example: input.example?.trim() || '',
    category: input.category?.trim() || '',
    difficulty: input.difficulty ?? 'medium',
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
 * - need_revision: keep short interval (1–2 days), gently lower ease factor.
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
    // known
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

  // Correct recall streak (most recent consecutive 'known' outcomes)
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

/** Simple RFC-4180 CSV line splitter supporting quoted commas */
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
  return raw
    .split(/[;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeDifficulty(raw: unknown): VocabDifficulty {
  const v = String(raw || '').toLowerCase().trim();
  if (v === 'easy' || v === 'hard') return v;
  return 'medium';
}

export interface VocabImportResult {
  valid: boolean;
  error?: string;
  words: VocabWord[];
  skipped: number;
}

/**
 * Bulk imports vocabulary from JSON array or CSV text.
 * CSV headers supported: word,meaning,pronunciation,synonyms,antonyms,example,category,difficulty
 * Synonyms/antonyms in CSV can be separated by ';' or '|'.
 */
export function parseVocabImport(
  rawText: string,
  existingWords: VocabWord[],
  todayKey: string = toDateKey(Date.now())
): VocabImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) return { valid: false, error: 'Import file is empty.', words: [], skipped: 0 };

  const existingSet = new Set(existingWords.map((w) => w.word.trim().toLowerCase()));
  const words: VocabWord[] = [];
  let skipped = 0;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { valid: false, error: 'Invalid JSON syntax.', words: [], skipped: 0 };
    }
    const items: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { words?: unknown[] })?.words)
      ? (parsed as { words: unknown[] }).words
      : [];

    if (items.length === 0) {
      return { valid: false, error: 'No vocabulary entries found in JSON.', words: [], skipped: 0 };
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        skipped++;
        continue;
      }
      const obj = item as Record<string, unknown>;
      const w = String(obj.word ?? '').trim();
      const m = String(obj.meaning ?? '').trim();
      if (!w || !m || existingSet.has(w.toLowerCase())) {
        skipped++;
        continue;
      }
      existingSet.add(w.toLowerCase());
      words.push(
        createVocabWord(
          {
            word: w,
            meaning: m,
            pronunciation: String(obj.pronunciation ?? ''),
            synonyms: splitListField(obj.synonyms),
            antonyms: splitListField(obj.antonyms),
            example: String(obj.example ?? ''),
            category: String(obj.category ?? ''),
            difficulty: normalizeDifficulty(obj.difficulty),
          },
          todayKey
        )
      );
    }
    return { valid: true, words, skipped };
  }

  // CSV mode
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { valid: false, error: 'CSV file is empty.', words: [], skipped: 0 };

  const firstRow = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = firstRow.includes('word') && firstRow.includes('meaning');
  const startIdx = hasHeader ? 1 : 0;

  const colIdx = (name: string, fallback: number) => {
    if (!hasHeader) return fallback;
    return firstRow.indexOf(name);
  };

  const wCol = colIdx('word', 0);
  const mCol = colIdx('meaning', 1);
  const pCol = colIdx('pronunciation', 2);
  const sCol = colIdx('synonyms', 3);
  const aCol = colIdx('antonyms', 4);
  const eCol = colIdx('example', 5);
  const cCol = colIdx('category', 6);
  const dCol = colIdx('difficulty', 7);

  for (let i = startIdx; i < lines.length; i++) {
    const row = parseCsvLine(lines[i]);
    const w = (wCol >= 0 ? row[wCol] : '')?.trim() || '';
    const m = (mCol >= 0 ? row[mCol] : '')?.trim() || '';
    if (!w || !m || existingSet.has(w.toLowerCase())) {
      skipped++;
      continue;
    }
    existingSet.add(w.toLowerCase());
    words.push(
      createVocabWord(
        {
          word: w,
          meaning: m,
          pronunciation: pCol >= 0 ? row[pCol] : '',
          synonyms: sCol >= 0 ? splitListField(row[sCol]) : [],
          antonyms: aCol >= 0 ? splitListField(row[aCol]) : [],
          example: eCol >= 0 ? row[eCol] : '',
          category: cCol >= 0 ? row[cCol] : '',
          difficulty: dCol >= 0 ? normalizeDifficulty(row[dCol]) : 'medium',
        },
        todayKey
      )
    );
  }

  return { valid: true, words, skipped };
}
