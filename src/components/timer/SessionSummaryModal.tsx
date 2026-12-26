import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { formatDuration, formatTimeOfDay } from '../../lib/dateUtils';
import { Modal } from '../ui/Modal';

export const SessionSummaryModal: React.FC = () => {
  const { lastFinishedSession, dismissFinishedSummary, updateSession } = useStudy();
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setNotes(lastFinishedSession?.notes || '');
  }, [lastFinishedSession?.id, lastFinishedSession?.notes]);

  if (!lastFinishedSession) return null;

  const handleSaveNotesAndClose = async () => {
    if (notes.trim() !== (lastFinishedSession.notes || '').trim()) {
      await updateSession({ ...lastFinishedSession, notes: notes.trim() });
    }
    dismissFinishedSummary();
  };

  return (
    <Modal
      open={Boolean(lastFinishedSession)}
      onClose={dismissFinishedSummary}
      title="Session Saved"
      subtitle="All totals, streaks, and analytics updated."
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center py-4 border border-border-subtle rounded-xl bg-bg-card">
          <CheckCircle2 className="w-7 h-7 text-text-primary mb-2" />
          <p className="text-3xl font-bold tracking-tight tabular-nums text-text-primary">
            {formatDuration(lastFinishedSession.focusedDurationMs, true)}
          </p>
          <p className="text-xs text-text-secondary mt-1">Focused study time</p>
        </div>

        <div className="divide-y divide-border-subtle border border-border-subtle rounded-xl bg-bg-card">
          <div className="flex justify-between px-4 py-2.5 text-xs">
            <span className="text-text-muted">Subject</span>
            <span className="font-medium text-text-primary">{lastFinishedSession.subjectName}</span>
          </div>
          <div className="flex justify-between px-4 py-2.5 text-xs">
            <span className="text-text-muted">Topic</span>
            <span className="font-medium text-text-primary">{lastFinishedSession.topicName}</span>
          </div>
          <div className="flex justify-between px-4 py-2.5 text-xs">
            <span className="text-text-muted">Start Time</span>
            <span className="font-medium text-text-primary tabular-nums">
              {formatTimeOfDay(lastFinishedSession.startTime)}
            </span>
          </div>
          <div className="flex justify-between px-4 py-2.5 text-xs">
            <span className="text-text-muted">End Time</span>
            <span className="font-medium text-text-primary tabular-nums">
              {formatTimeOfDay(lastFinishedSession.endTime)}
            </span>
          </div>
          {lastFinishedSession.pausedDurationMs > 0 && (
            <div className="flex justify-between px-4 py-2.5 text-xs">
              <span className="text-text-muted">Paused Time</span>
              <span className="font-medium text-text-secondary tabular-nums">
                {formatDuration(lastFinishedSession.pausedDurationMs, true)}
              </span>
            </div>
          )}
        </div>

        <label className="block">
          <span className="text-xs font-medium text-text-secondary">Notes (optional)</span>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways, mistakes to revisit, questions solved..."
            className="mt-1.5 w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary resize-none"
          />
        </label>

        <button
          onClick={handleSaveNotesAndClose}
          className="w-full py-3 rounded-xl bg-text-primary text-bg-primary text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Done
        </button>
      </div>
    </Modal>
  );
};
