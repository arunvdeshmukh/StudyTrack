import { Quote } from '../types';
import { generateId } from './dateUtils';

export function createQuote(text: string, author = ''): Quote {
  const now = new Date().toISOString();
  return {
    id: generateId('quo'),
    text: text.trim(),
    author: author.trim(),
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };
}

export interface QuoteImportResult {
  valid: boolean;
  error?: string;
  quotes: Quote[];
  skipped: number;
}

/**
 * Bulk imports quotes from:
 * - JSON array of `{ text, author? }` or strings
 * - Line-separated plain text (`Quote text — Author` or `Quote text | Author` or `Quote text`)
 * Deduplicates case-insensitively against existing quotes.
 */
export function parseQuotesImport(rawText: string, existing: Quote[]): QuoteImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) return { valid: false, error: 'Import input is empty.', quotes: [], skipped: 0 };

  const seen = new Set(existing.map((q) => q.text.trim().toLowerCase()));
  const quotes: Quote[] = [];
  let skipped = 0;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { valid: false, error: 'Invalid JSON syntax.', quotes: [], skipped: 0 };
    }
    const items: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { quotes?: unknown[] })?.quotes)
      ? (parsed as { quotes: unknown[] }).quotes
      : [];

    for (const item of items) {
      let text = '';
      let author = '';
      if (typeof item === 'string') {
        text = item.trim();
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        text = String(obj.text ?? obj.quote ?? '').trim();
        author = String(obj.author ?? '').trim();
      }
      if (!text || seen.has(text.toLowerCase())) {
        skipped++;
        continue;
      }
      seen.add(text.toLowerCase());
      quotes.push(createQuote(text, author));
    }
    return { valid: true, quotes, skipped };
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Skip CSV header row if present
    if (line.toLowerCase() === 'text,author' || line.toLowerCase() === 'quote,author') continue;

    let text = line;
    let author = '';
    if (line.includes(' — ')) {
      [text, author] = line.split(' — ', 2);
    } else if (line.includes(' | ')) {
      [text, author] = line.split(' | ', 2);
    } else if (line.includes('","')) {
      const m = line.match(/^"([^"]+)"\s*,\s*"([^"]*)"$/);
      if (m) {
        text = m[1];
        author = m[2];
      }
    }
    text = text.trim();
    author = (author || '').trim();
    if (!text || seen.has(text.toLowerCase())) {
      skipped++;
      continue;
    }
    seen.add(text.toLowerCase());
    quotes.push(createQuote(text, author));
  }

  return { valid: true, quotes, skipped };
}

/** Pick a deterministic or random non-repeating sequence of quotes */
export function buildNonRepeatingQuoteQueue(quotes: Quote[], count: number): Quote[] {
  if (quotes.length === 0 || count <= 0) return [];
  const result: Quote[] = [];
  let pool: Quote[] = [];
  while (result.length < count) {
    if (pool.length === 0) {
      pool = [...quotes].sort(() => Math.random() - 0.5);
    }
    const next = pool.pop()!;
    if (result.length > 0 && quotes.length > 1 && result[result.length - 1].id === next.id) {
      pool.unshift(next);
      continue;
    }
    result.push(next);
  }
  return result;
}
