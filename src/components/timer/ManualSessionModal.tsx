import React, { useEffect, useMemo, useState } from 'react';
import { useStudy } from '../../context/StudyContext';
import { parseDateKey, toDateKey } from '../../lib/dateUtils';
import { StudySession } from '../../types';
import { Modal } from '../ui/Modal';

interface ManualSessionModalProps {
  open: boolean;
  onClose: () => void;
  editingSession?: StudySession | null;
}

function toTimeInput(epochMs: number): string {
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const ManualSessionModal: React.FC<ManualSessionModalProps> = ({
  open,
  onClose,
  editingSession = null,
}) => {
  const { subjects, topics, tasks, todayKey, addManualSession, updateSession } = useStudy();

  const [date, setDate] = useState(todayKey);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [entryMode, setEntryMode] = useState<'range' | 'duration'>('duration');
  const [startTimeStr, setStartTimeStr] = useState('09:00');
  const [endTimeStr, setEndTimeStr] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [notes, setNotes] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingSession) {
      setDate(toDateKey(editingSession.startTime));
      setSubjectId(editingSession.subjectId);
      setTopicId(editingSession.topicId);
      setStartTimeStr(toTimeInput(editingSession.startTime));
      setEndTimeStr(toTimeInput(editingSession.endTime));
      setDurationMinutes(String(Math.max(1, Math.round(editingSession.focusedDurationMs / 60_000))));
      setNotes(editingSession.notes || '');
      setLinkedTaskId(editingSession.linkedTaskId || '');
      setEntryMode('range');
    } else {
      setDate(todayKey);
      const firstSub = subjects[0]?.id || '';
      setSubjectId(firstSub);
      const firstTop = topics.find((t) => t.subjectId === firstSub)?.id || '';
      setTopicId(firstTop);
      setStartTimeStr('09:00');
      setEndTimeStr('10:00');
      setDurationMinutes('60');
      setNotes('');
      setLinkedTaskId('');
      setEntryMode('duration');
    }
  }, [open, editingSession, todayKey, subjects, topics]);

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId),
    [topics, subjectId]
  );

  useEffect(() => {
    if (!subjectTopics.some((t) => t.id === topicId)) {
      setTopicId(subjectTopics[0]?.id || '');
    }
  }, [subjectTopics, topicId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const subject = subjects.find((s) => s.id === subjectId);
    const topic = topics.find((t) => t.id === topicId);
    if (!subject || !topic) {
      setError('Please select both subject and topic.');
      return;
    }

    const baseDate = parseDateKey(date);
    const [sh, sm] = startTimeStr.split(':').map(Number);
    const startMs = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      sh || 0,
      sm || 0,
      0,
      0
    ).getTime();

    let endMs = startMs;
    let focusedMs = 0;

    if (entryMode === 'range') {
      const [eh, em] = endTimeStr.split(':').map(Number);
      endMs = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate(),
        eh || 0,
        em || 0,
        0,
        0
      ).getTime();
      // Support overnight manual sessions cleanly (e.g., 23:30 to 00:30)
      if (endMs <= startMs) {
        endMs += 24 * 60 * 60 * 1000;
      }
      focusedMs = endMs - startMs;
    } else {
      const mins = Number(durationMinutes);
      if (!Number.isFinite(mins) || mins < 1 || mins > 1440) {
        setError('Duration must be between 1 and 1440 minutes.');
        return;
      }
      focusedMs = Math.round(mins * 60_000);
      endMs = startMs + focusedMs;
    }

    if (focusedMs < 60_000) {
      setError('Session duration must be at least 1 minute.');
      return;
    }
    if (focusedMs > 18 * 60 * 60 * 1000) {
      setError('Single session cannot exceed 18 hours.');
      return;
    }

    if (editingSession) {
      await updateSession({
        ...editingSession,
        subjectId: subject.id,
        topicId: topic.id,
        subjectName: subject.name,
        topicName: topic.name,
        startTime: startMs,
        endTime: endMs,
        focusedDurationMs: focusedMs,
        pausedDurationMs: Math.max(0, endMs - startMs - focusedMs),
        notes: notes.trim(),
        linkedTaskId: linkedTaskId || null,
      });
      onClose();
      return;
    }

    const res = await addManualSession({
      subjectId: subject.id,
      topicId: topic.id,
      subjectName: subject.name,
      topicName: topic.name,
      startTime: startMs,
      endTime: endMs,
      focusedDurationMs: focusedMs,
      pausedDurationMs: 0,
      pauses: [],
      sessionType: 'manual',
      notes: notes.trim(),
      linkedTaskId: linkedTaskId || null,
    });

    if (!res.ok) {
      setError(res.error || 'Could not save manual session.');
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingSession ? 'Edit Session' : 'Manual Entry'}
      subtitle={editingSession ? 'All analytics and records will recalculate automatically.' : 'Log a completed study session.'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <label className="block">
            <span className="text-xs text-text-secondary">Date</span>
            <input
              type="date"
              value={date}
              max={todayKey}
              onChange={(e) => setDate(e.target.value)}
              required
              className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-text-secondary">Subject</span>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-text-secondary">Topic</span>
              <select
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
              >
                {subjectTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Toggle Duration vs Start/End */}
        <div>
          <div className="grid grid-cols-2 gap-2 mb-3">
            <button
              type="button"
              onClick={() => setEntryMode('duration')}
              className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                entryMode === 'duration'
                  ? 'bg-text-primary text-bg-primary border-text-primary'
                  : 'bg-bg-card text-text-secondary border-border-subtle'
              }`}
            >
              By Duration
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('range')}
              className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                entryMode === 'range'
                  ? 'bg-text-primary text-bg-primary border-text-primary'
                  : 'bg-bg-card text-text-secondary border-border-subtle'
              }`}
            >
              Start & End Time
            </button>
          </div>

          {entryMode === 'duration' ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-text-secondary">Start Time</span>
                <input
                  type="time"
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
              </label>
              <label className="block">
                <span className="text-xs text-text-secondary">Duration (min)</span>
                <input
                  type="number"
                  min={1}
                  max={1080}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-text-secondary">Start Time</span>
                <input
                  type="time"
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
              </label>
              <label className="block">
                <span className="text-xs text-text-secondary">End Time</span>
                <input
                  type="time"
                  value={endTimeStr}
                  onChange={(e) => setEndTimeStr(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
              </label>
            </div>
          )}
          <p className="text-[11px] text-text-muted mt-1.5">
            Sessions crossing midnight are automatically split between both calendar days.
          </p>
        </div>

        {tasks.length > 0 && (
          <label className="block">
            <span className="text-xs text-text-secondary">Link to Planner Task (optional)</span>
            <select
              value={linkedTaskId}
              onChange={(e) => setLinkedTaskId(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-text-primary"
            >
              <option value="">None</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.scheduledDate})
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block">
          <span className="text-xs text-text-secondary">Notes (optional)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Questions solved, concepts covered..."
            className="mt-1 w-full px-3 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary resize-none"
          />
        </label>

        <button
          type="submit"
          className="w-full py-3 rounded-xl bg-text-primary text-bg-primary text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          {editingSession ? 'Save Changes' : 'Add Session'}
        </button>
      </form>
    </Modal>
  );
};
