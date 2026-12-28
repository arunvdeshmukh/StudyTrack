import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  AppSettings,
  DailyTargetRecord,
  Quote,
  StudySession,
  StudyTask,
  StudyTrackBackup,
  Subject,
  Topic,
  VocabBatchWord,
  VocabImportBatch,
  VocabReviewLog,
  VocabWord,
} from '../types';
import { formatDuration, formatTimeOfDay, toDateKey } from './dateUtils';
import { DEFAULT_SETTINGS } from './seed';

export const BACKUP_VERSION = 3;

export function createBackupPayload(data: {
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
}): StudyTrackBackup {
  return {
    app: 'StudyTrack',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  backup?: StudyTrackBackup;
  summary?: {
    sessions: number;
    subjects: number;
    topics: number;
    tasks: number;
    exportedAt: string;
  };
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  if (!rawText || !rawText.trim()) {
    return { valid: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Please select a StudyTrack backup JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Backup file format is invalid.' };
  }

  const obj = parsed as Partial<StudyTrackBackup>;
  if (obj.app !== 'StudyTrack') {
    return { valid: false, error: 'This file is not a valid StudyTrack backup.' };
  }
  if (!obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Backup file is missing required data section.' };
  }

  const { sessions, subjects, topics, tasks, dailyTargets, settings } = obj.data;
  if (!Array.isArray(sessions) || !Array.isArray(subjects) || !Array.isArray(topics) || !Array.isArray(tasks)) {
    return { valid: false, error: 'Backup file contains corrupted collections.' };
  }

  // Validate essential session fields
  for (const s of sessions) {
    if (
      !s ||
      typeof s.id !== 'string' ||
      typeof s.startTime !== 'number' ||
      typeof s.endTime !== 'number' ||
      typeof s.focusedDurationMs !== 'number'
    ) {
      return { valid: false, error: 'One or more study session records in the backup are invalid.' };
    }
  }

  const normalized: StudyTrackBackup = {
    app: 'StudyTrack',
    version: typeof obj.version === 'number' ? obj.version : BACKUP_VERSION,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    data: {
      sessions,
      subjects,
      topics,
      tasks,
      dailyTargets: Array.isArray(dailyTargets) ? dailyTargets : [],
      settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
      vocabWords: Array.isArray(obj.data.vocabWords) ? obj.data.vocabWords : [],
      vocabReviews: Array.isArray(obj.data.vocabReviews) ? obj.data.vocabReviews : [],
      vocabBatches: Array.isArray(obj.data.vocabBatches) ? obj.data.vocabBatches : [],
      vocabBatchWords: Array.isArray(obj.data.vocabBatchWords) ? obj.data.vocabBatchWords : [],
      quotes: Array.isArray(obj.data.quotes) ? obj.data.quotes : [],
    },
  };

  return {
    valid: true,
    backup: normalized,
    summary: {
      sessions: sessions.length,
      subjects: subjects.length,
      topics: topics.length,
      tasks: tasks.length,
      exportedAt: normalized.exportedAt,
    },
  };
}

/** Merge two arrays by ID, avoiding duplicate records */
export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): { merged: T[]; added: number } {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  let added = 0;
  for (const item of incoming) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
      added++;
    }
  }
  return { merged: Array.from(map.values()), added };
}

/** Also prevent logical duplicate sessions (same subject/topic/start/end within 1 min) */
export function mergeSessionsDeduplicated(
  existing: StudySession[],
  incoming: StudySession[]
): { merged: StudySession[]; added: number } {
  const idSet = new Set(existing.map((s) => s.id));
  const merged = [...existing];
  let added = 0;

  for (const s of incoming) {
    if (idSet.has(s.id)) continue;
    const isLogicalDup = merged.some(
      (e) =>
        e.subjectId === s.subjectId &&
        e.topicId === s.topicId &&
        Math.abs(e.startTime - s.startTime) < 60_000 &&
        Math.abs(e.endTime - s.endTime) < 60_000
    );
    if (isLogicalDup) continue;
    merged.push(s);
    idSet.add(s.id);
    added++;
  }
  return { merged, added };
}

function csvEscape(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateSessionsCsv(sessions: StudySession[]): string {
  const headers = [
    'ID',
    'Date',
    'Subject',
    'Topic',
    'Session Type',
    'Study Mode',
    'Questions Solved',
    'Focus Quality',
    'Start Time',
    'End Time',
    'Focused Duration',
    'Focused Minutes',
    'Paused Minutes',
    'Manual Entry',
    'Notes',
  ];
  const sorted = [...sessions].sort((a, b) => b.startTime - a.startTime);
  const rows = sorted.map((s) => [
    s.id,
    toDateKey(s.startTime),
    s.subjectName,
    s.topicName,
    s.sessionType,
    s.studyMode ?? 'active',
    s.questionsSolved === null || s.questionsSolved === undefined ? 'N/A' : String(s.questionsSolved),
    s.focusQuality ?? '',
    formatTimeOfDay(s.startTime),
    formatTimeOfDay(s.endTime),
    formatDuration(s.focusedDurationMs),
    (s.focusedDurationMs / 60_000).toFixed(2),
    (s.pausedDurationMs / 60_000).toFixed(2),
    s.isManual ? 'Yes' : 'No',
    s.notes || '',
  ]);

  return [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

/**
 * Save/share an exported file.
 * On Android native: writes to Cache and opens the native Share Sheet so the user can save to Drive or Files.
 * On Web/browser preview: triggers a standard file download.
 */
export async function exportFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<{ method: 'share' | 'download'; filename: string }> {
  if (Capacitor.isNativePlatform()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: filename,
      text: 'StudyTrack backup export',
      url: saved.uri,
      dialogTitle: 'Save or Share StudyTrack Backup',
    });
    return { method: 'share', filename };
  }

  // Browser download
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { method: 'download', filename };
}
