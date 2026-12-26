import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { formatDuration, formatTimeOfDay } from '../../lib/dateUtils';
import { triggerHaptic } from '../../lib/sound';
import { FocusQuality, StudyMode } from '../../types';
import { Modal } from '../ui/Modal';

export const SessionSummaryModal: React.FC = () => {
  const { lastFinishedSession, dismissFinishedSummary, updateSession } = useStudy();
  const [studyMode, setStudyMode] = useState<StudyMode>('active');
  const [questionsMode, setQuestionsMode] = useState<'na' | 'count'>('na');
  const [questionsInput, setQuestionsInput] = useState('');
  const [focusQuality, setFocusQuality] = useState<FocusQuality | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!lastFinishedSession) return;
    const mode: StudyMode = lastFinishedSession.studyMode === 'passive' ? 'passive' : 'active';
    setStudyMode(mode);
    setNotes(lastFinishedSession.notes || '');
    setFocusQuality(lastFinishedSession.focusQuality ?? null);
    setError('');

    if (typeof lastFinishedSession.questionsSolved === 'number' && lastFinishedSession.questionsSolved >= 0) {
      setQuestionsMode('count');
      setQuestionsInput(String(lastFinishedSession.questionsSolved));
    } else {
      // Passive sessions always default to N/A; never silently coerce N/A to 0
      setQuestionsMode('na');
      setQuestionsInput('');
    }
  }, [lastFinishedSession]);

  if (!lastFinishedSession) return null;

  const handleModeChange = (next: StudyMode) => {
    setStudyMode(next);
    triggerHaptic('selection');
    if (next === 'passive') {
      setQuestionsMode('na');
      setQuestionsInput('');
    }
  };

  const handleSaveAndClose = async () => {
    setError('');
    let questionsSolved: number | null = null;
    if (questionsMode === 'count' && questionsInput.trim() !== '') {
      const parsed = Number(questionsInput.trim());
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 5000) {
        setError('Enter a whole number between 0 and 5000, or choose N/A.');
        return;
      }
      questionsSolved = parsed;
    }

    await updateSession({
      ...lastFinishedSession,
      studyMode,
      questionsSolved,
      focusQuality,
      notes: notes.trim(),
    });
    dismissFinishedSummary();
  };

  return (
    <Modal
      open={Boolean(lastFinishedSession)}
      onClose={dismissFinishedSummary}
      title="Session Saved"
      subtitle="Classify study mode & optional question count."
      footer={
        <button
          type="button"
          onClick={handleSaveAndClose}
          className="w-full py-3 rounded-xl bg-text-primary text-bg-primary text-sm font-semibold pressable"
        >
          Done
        </button>
      }
    >
      <div className="space-y-4">
        {/* Compact Hero */}
        <div className="flex items-center justify-between px-4 py-3.5 rounded-xl bg-bg-card border border-border-subtle">
          <div>
            <p className="text-xs font-medium text-text-primary">{lastFinishedSession.subjectName}</p>
            <p className="text-[11px] text-text-secondary">{lastFinishedSession.topicName}</p>
            <p className="text-[10px] text-text-muted mt-1 tabular-nums">
              {formatTimeOfDay(lastFinishedSession.startTime)} – {formatTimeOfDay(lastFinishedSession.endTime)}
              {lastFinishedSession.pausedDurationMs > 0
                ? ` · ${formatDuration(lastFinishedSession.pausedDurationMs, true)} paused`
                : ''}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="flex items-center justify-end gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-text-primary" />
              <p className="text-2xl font-bold tracking-tight tabular-nums text-text-primary">
                {formatDuration(lastFinishedSession.focusedDurationMs, true)}
              </p>
            </div>
            <p className="text-[10px] uppercase tracking-wider text-text-muted mt-0.5">
              {lastFinishedSession.sessionType}
            </p>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
            {error}
          </div>
        )}

        {/* Active / Passive Classification */}
        <div>
          <span className="text-xs font-medium text-text-secondary block mb-1.5">Study Mode</span>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'active' as const, label: 'ACTIVE', sub: 'Solving & practice' },
              { id: 'passive' as const, label: 'PASSIVE', sub: 'Lectures & videos' },
            ]).map((item) => {
              const active = studyMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleModeChange(item.id)}
                  className={`py-2.5 px-3 rounded-xl border text-left pressable ${
                    active
                      ? 'bg-text-primary text-bg-primary border-text-primary'
                      : 'bg-bg-card text-text-secondary border-border-subtle'
                  }`}
                >
                  <p className="text-xs font-semibold tracking-wider">{item.label}</p>
                  <p className={`text-[10px] mt-0.5 ${active ? 'opacity-75' : 'text-text-muted'}`}>
                    {item.sub}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Questions Solved (Integer / 0 / N/A) */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-text-secondary">Questions Solved</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuestionsMode('na');
                  setQuestionsInput('');
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border pressable ${
                  questionsMode === 'na'
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'border-border-subtle text-text-secondary'
                }`}
              >
                N/A
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuestionsMode('count');
                  setQuestionsInput('0');
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border tabular-nums pressable ${
                  questionsMode === 'count' && questionsInput === '0'
                    ? 'bg-text-primary text-bg-primary border-text-primary'
                    : 'border-border-subtle text-text-secondary'
                }`}
              >
                0
              </button>
            </div>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={5000}
            step={1}
            placeholder={studyMode === 'passive' ? 'N/A (lecture / passive study)' : 'Enter count or leave N/A'}
            value={questionsMode === 'count' ? questionsInput : ''}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '') {
                setQuestionsMode('na');
                setQuestionsInput('');
              } else {
                setQuestionsMode('count');
                setQuestionsInput(v);
              }
            }}
            className="w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted tabular-nums focus:outline-none focus:border-text-primary"
          />
          <p className="text-[10px] text-text-muted mt-1">
            N/A is kept separate from 0 so lectures never distort solving rate.
          </p>
        </div>

        {/* Optional Focus Quality */}
        <div>
          <span className="text-xs font-medium text-text-secondary block mb-1.5">
            Focus Quality <span className="text-text-muted font-normal">(optional)</span>
          </span>
          <div className="grid grid-cols-5 gap-1.5">
            {([1, 2, 3, 4, 5] as const).map((rating) => {
              const active = focusQuality === rating;
              return (
                <button
                  key={rating}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setFocusQuality(active ? null : rating);
                  }}
                  className={`py-2 rounded-xl border text-xs font-semibold tabular-nums pressable ${
                    active
                      ? 'bg-text-primary text-bg-primary border-text-primary'
                      : 'bg-bg-card border-border-subtle text-text-secondary'
                  }`}
                >
                  {rating}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Notes */}
        <label className="block">
          <span className="text-xs font-medium text-text-secondary">Notes (optional)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways, mistakes to revisit..."
            className="mt-1.5 w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary resize-none"
          />
        </label>
      </div>
    </Modal>
  );
};
