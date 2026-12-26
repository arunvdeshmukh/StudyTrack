import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Edit2,
  Plus,
  Quote as QuoteIcon,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  checkNotificationPermission,
  getActiveQuoteHours,
  getActiveStudyHours,
  NotificationPermissionState,
  requestNotificationPermission,
  sendTestNotification,
  syncNotificationSchedules,
} from '../../lib/notifications';
import { parseQuotesImport } from '../../lib/quotes';
import { DEFAULT_SETTINGS } from '../../lib/seed';
import { NotificationSettings, Quote } from '../../types';
import { Modal } from '../ui/Modal';

export const NotificationsAndQuotesSection: React.FC = () => {
  const {
    settings,
    quotes,
    updateSettings,
    addQuote,
    updateQuote,
    deleteQuote,
    importQuotes,
    showToast,
  } = useStudy();

  const fileRef = useRef<HTMLInputElement>(null);
  const [perm, setPerm] = useState<NotificationPermissionState>('prompt');
  const [showQuotes, setShowQuotes] = useState(false);
  const [search, setSearch] = useState('');
  const [newText, setNewText] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');

  const schedule: NotificationSettings = settings.notificationSchedule ?? DEFAULT_SETTINGS.notificationSchedule!;

  useEffect(() => {
    checkNotificationPermission().then(setPerm);
  }, []);

  const activeStudyHours = useMemo(() => getActiveStudyHours(schedule), [schedule]);
  const activeQuoteHours = useMemo(() => getActiveQuoteHours(schedule), [schedule]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotes;
    return quotes.filter(
      (item) => item.text.toLowerCase().includes(q) || item.author.toLowerCase().includes(q)
    );
  }, [quotes, search]);

  const updateSchedule = async (partial: Partial<NotificationSettings>) => {
    const next: NotificationSettings = { ...schedule, ...partial };
    await updateSettings({ notificationSchedule: next });

    if (next.studyRemindersEnabled || next.quoteRemindersEnabled) {
      let currentPerm = perm;
      if (currentPerm !== 'granted') {
        currentPerm = await requestNotificationPermission();
        setPerm(currentPerm);
      }
    }
    const res = await syncNotificationSchedules(next, quotes);
    showToast(res.message, res.ok ? 'default' : 'error');
  };

  const handleRequestPerm = async () => {
    const next = await requestNotificationPermission();
    setPerm(next);
    showToast(next === 'granted' ? 'Notifications allowed' : `Permission status: ${next}`);
  };

  const handleTest = async () => {
    const sample = quotes.length > 0 ? quotes[Math.floor(Math.random() * quotes.length)] : undefined;
    const res = await sendTestNotification(sample);
    showToast(res.message, res.ok ? 'default' : 'error');
  };

  const handleSaveQuote = async () => {
    if (editingQuote) {
      if (!newText.trim()) return;
      await updateQuote({ ...editingQuote, text: newText.trim(), author: newAuthor.trim() });
      setEditingQuote(null);
      setNewText('');
      setNewAuthor('');
      showToast('Quote updated');
      return;
    }
    const res = await addQuote(newText, newAuthor);
    if (res.ok) {
      setNewText('');
      setNewAuthor('');
    } else if (res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleImport = async (raw: string) => {
    setImportError('');
    const res = parseQuotesImport(raw, quotes);
    if (!res.valid) {
      setImportError(res.error || 'Import failed.');
      return;
    }
    if (res.quotes.length === 0) {
      setImportError(`All ${res.skipped} quotes were empty or duplicates.`);
      return;
    }
    await importQuotes(res.quotes);
    if (res.skipped > 0) showToast(`Imported ${res.quotes.length} (${res.skipped} skipped)`);
    setImportText('');
    setImportOpen(false);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await handleImport(await file.text());
  };

  return (
    <>
      {/* Notifications Schedule */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-text-primary" />
            <h2 className="text-sm font-semibold text-text-primary">Notifications</h2>
          </div>
          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border border-border-subtle text-text-muted">
            {perm}
          </span>
        </div>

        <p className="text-[11px] text-text-muted leading-relaxed">
          Active window: 6 AM – 11 PM (never scheduled at midnight). Android battery optimization may delay background delivery slightly.
        </p>

        {/* Study reminders toggle */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-text-primary">Study reminders (every 2h)</p>
            <p className="text-[10px] text-text-muted tabular-nums">
              6 AM, 8 AM, 10 AM … 10 PM ({activeStudyHours.length} active)
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSchedule({ studyRemindersEnabled: !schedule.studyRemindersEnabled })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border pressable ${
              schedule.studyRemindersEnabled
                ? 'bg-text-primary text-bg-primary border-text-primary'
                : 'border-border-subtle text-text-muted'
            }`}
          >
            {schedule.studyRemindersEnabled ? 'On' : 'Off'}
          </button>
        </div>

        {/* Hourly Quote reminders toggle */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-text-primary">Motivational quotes (hourly)</p>
            <p className="text-[10px] text-text-muted tabular-nums">
              6 AM – 11 PM ({activeQuoteHours.length} active · {quotes.length} saved)
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSchedule({ quoteRemindersEnabled: !schedule.quoteRemindersEnabled })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border pressable ${
              schedule.quoteRemindersEnabled
                ? 'bg-text-primary text-bg-primary border-text-primary'
                : 'border-border-subtle text-text-muted'
            }`}
          >
            {schedule.quoteRemindersEnabled ? 'On' : 'Off'}
          </button>
        </div>

        {/* Quiet Hours */}
        <div className="pt-2 border-t border-border-subtle space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-text-secondary">Quiet hours</span>
            <button
              type="button"
              onClick={() => updateSchedule({ quietHoursEnabled: !schedule.quietHoursEnabled })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                schedule.quietHoursEnabled
                  ? 'bg-text-primary text-bg-primary border-text-primary'
                  : 'border-border-subtle text-text-muted'
              }`}
            >
              {schedule.quietHoursEnabled ? 'On' : 'Off'}
            </button>
          </div>
          {schedule.quietHoursEnabled && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="block">
                <span className="text-[10px] text-text-muted">Start (0–23h)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={schedule.quietStartHour}
                  onChange={(e) => updateSchedule({ quietStartHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)) })}
                  className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-bg-primary border border-border-subtle tabular-nums text-text-primary"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-text-muted">End (0–23h)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={schedule.quietEndHour}
                  onChange={(e) => updateSchedule({ quietEndHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)) })}
                  className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-bg-primary border border-border-subtle tabular-nums text-text-primary"
                />
              </label>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={handleRequestPerm}
            className="py-2 rounded-xl border border-border-strong bg-bg-elevated text-xs font-medium text-text-primary pressable"
          >
            Check Permission
          </button>
          <button
            type="button"
            onClick={handleTest}
            className="py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
          >
            Test Notification
          </button>
        </div>
      </section>

      {/* Quotes Manager */}
      <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
        <button
          type="button"
          onClick={() => setShowQuotes((v) => !v)}
          className="w-full flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <QuoteIcon className="w-4 h-4 text-text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Quotes Collection</h2>
              <p className="text-[10px] text-text-muted tabular-nums">{quotes.length} saved</p>
            </div>
          </div>
          {showQuotes ? (
            <ChevronUp className="w-4 h-4 text-text-muted" />
          ) : (
            <ChevronDown className="w-4 h-4 text-text-muted" />
          )}
        </button>

        {showQuotes && (
          <div className="space-y-3 pt-2 border-t border-border-subtle animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-secondary">Show subtle quote on Home</span>
              <button
                type="button"
                onClick={() => updateSettings({ showQuoteOnHome: !settings.showQuoteOnHome })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                  settings.showQuoteOnHome
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'border-border-subtle text-text-muted'
                }`}
              >
                {settings.showQuoteOnHome ? 'On' : 'Off'}
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Quote text..."
                className="w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAuthor}
                  onChange={(e) => setNewAuthor(e.target.value)}
                  placeholder="Author (optional)"
                  className="flex-1 px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted"
                />
                <button
                  type="button"
                  onClick={handleSaveQuote}
                  className="px-3.5 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {editingQuote ? 'Save' : 'Add'}
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search quotes..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportError('');
                  setImportOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl border border-border-strong text-xs text-text-primary inline-flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" /> Import
              </button>
            </div>

            {filteredQuotes.length === 0 ? (
              <p className="text-[11px] text-text-muted py-2">
                No quotes saved yet. Add manually or bulk-import JSON/text lines.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {filteredQuotes.map((q) => (
                  <div
                    key={q.id}
                    className="p-2.5 rounded-xl bg-bg-secondary border border-border-subtle flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-text-primary leading-snug">&ldquo;{q.text}&rdquo;</p>
                      {q.author && <p className="text-[10px] text-text-muted mt-0.5">— {q.author}</p>}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQuote({ ...q, favorite: !q.favorite })}
                        className="p-1 text-text-muted hover:text-text-primary"
                        aria-label="Favourite quote"
                      >
                        <Star className={`w-3.5 h-3.5 ${q.favorite ? 'fill-text-primary text-text-primary' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuote(q);
                          setNewText(q.text);
                          setNewAuthor(q.author);
                        }}
                        className="p-1 text-text-muted hover:text-text-primary"
                        aria-label="Edit quote"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuote(q.id)}
                        className="p-1 text-text-muted hover:text-text-primary"
                        aria-label="Delete quote"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bulk Import Quotes Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Quotes"
        subtitle="Paste JSON, CSV, or one quote per line."
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-4 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-primary"
            >
              Choose File
            </button>
            <button
              type="button"
              onClick={() => handleImport(importText)}
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
            >
              Import Quotes
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {importError && (
            <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
              {importError}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,.txt"
            onChange={handleFileImport}
            className="hidden"
          />
          <textarea
            rows={6}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={`Discipline equals freedom — Jocko Willink\nWe are what we repeatedly do. — Aristotle`}
            className="w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted resize-none"
          />
          <p className="text-[10px] text-text-muted">
            Supports JSON arrays or plain lines formatted as <code className="text-text-secondary">Quote — Author</code>. Duplicates are skipped automatically.
          </p>
        </div>
      </Modal>
    </>
  );
};
