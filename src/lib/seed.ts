import { AppSettings, PomodoroPreset, Subject, Topic } from '../types';

export const DEFAULT_SETTINGS: AppSettings = {
  displayName: 'Aspirant',
  dailyTargetHours: 6,
  theme: 'dark',
  pomodoroFocusMinutes: 50,
  pomodoroBreakMinutes: 10,
  countdownDefaultMinutes: 60,
  notificationsEnabled: true,
  soundAlertEnabled: true,
  hapticsEnabled: true,
  examLabel: 'CAT 2027',
  examDate: '2027-11-28',
  prepStage: 1,
  notificationSchedule: {
    studyRemindersEnabled: false,
    quoteRemindersEnabled: false,
    quietHoursEnabled: false,
    quietStartHour: 23,
    quietEndHour: 6,
  },
  showQuoteOnHome: false,
};

export const POMODORO_PRESETS: PomodoroPreset[] = [
  { id: '25-5', label: '25 / 5', focusMinutes: 25, breakMinutes: 5 },
  { id: '50-10', label: '50 / 10', focusMinutes: 50, breakMinutes: 10 },
  { id: '90-15', label: '90 / 15', focusMinutes: 90, breakMinutes: 15 },
];

export const DAILY_TARGET_OPTIONS = [2, 4, 6, 8, 10, 12];

export const DEFAULT_SUBJECTS: Subject[] = [
  { id: 'sub-quant', name: 'Quant', isDefault: true, isCoreCat: true, sortOrder: 1, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sub-varc', name: 'VARC', isDefault: true, isCoreCat: true, sortOrder: 2, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sub-dilr', name: 'DILR', isDefault: true, isCoreCat: true, sortOrder: 3, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sub-mock', name: 'Mock Test', isDefault: true, isCoreCat: false, sortOrder: 4, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sub-revision', name: 'Revision', isDefault: true, isCoreCat: false, sortOrder: 5, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sub-general', name: 'General Study', isDefault: true, isCoreCat: false, sortOrder: 6, createdAt: '2026-01-01T00:00:00.000Z' },
];

const topicSeed = (subjectId: string, prefix: string, names: string[]): Topic[] =>
  names.map((name, i) => ({
    id: `top-${prefix}-${i + 1}`,
    subjectId,
    name,
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  }));

export const DEFAULT_TOPICS: Topic[] = [
  ...topicSeed('sub-quant', 'quant', [
    'Percentages',
    'Profit and Loss',
    'Ratio and Proportion',
    'Averages',
    'Time and Work',
    'Time, Speed and Distance',
    'Number System',
    'Algebra',
    'Geometry',
    'Modern Mathematics',
  ]),
  ...topicSeed('sub-varc', 'varc', [
    'Reading Comprehension',
    'Para Jumbles',
    'Para Summary',
    'Odd One Out',
    'Vocabulary',
    'Reading Practice',
  ]),
  ...topicSeed('sub-dilr', 'dilr', [
    'Tables',
    'Bar Graphs',
    'Pie Charts',
    'Arrangements',
    'Games and Tournaments',
    'Logical Reasoning',
    'Caselets',
  ]),
  ...topicSeed('sub-mock', 'mock', [
    'Full Length Mock',
    'Sectional Mock - Quant',
    'Sectional Mock - VARC',
    'Sectional Mock - DILR',
    'Mock Analysis',
  ]),
  ...topicSeed('sub-revision', 'rev', [
    'Formula Revision',
    'Error Log Review',
    'Previous Year Questions',
    'Mixed Practice',
  ]),
  ...topicSeed('sub-general', 'gen', [
    'Study Planning',
    'Concept Lectures',
    'General Practice',
    'Speed Drills',
  ]),
];

// Strict monochrome palette for charts (high contrast on #161618 cards; no subject-specific colors)
export const CHART_SHADES = [
  '#FFFFFF',
  '#C8C8C8',
  '#8E8E8E',
  '#6E6E6E',
  '#4E4E4E',
  '#3A3A3A',
  '#E5E5E5',
];
