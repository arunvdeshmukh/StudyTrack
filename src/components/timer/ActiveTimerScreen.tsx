import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Coffee,
  Pause,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getEstimatedMonotonicMs } from '../../lib/clock';
import { formatClock, formatTimeOfDay } from '../../lib/dateUtils';
import {
  calculateFocusedMs,
  calculatePausedDurationMs,
  calculateRemainingMs,
} from '../../lib/timerEngine';

/** Live tick hook driven strictly by persisted timestamps, never by setInterval accumulation */
function useLiveTimerTick(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

export const ActiveTimerMiniBar: React.FC = () => {
  const { activeSession, showActiveTimer, setShowActiveTimer, pauseTimer, resumeTimer } = useStudy();
  const now = useLiveTimerTick(Boolean(activeSession && !showActiveTimer));

  if (!activeSession || showActiveTimer) return null;

  const estMono = getEstimatedMonotonicMs();
  const focusedMs = calculateFocusedMs(activeSession, now, estMono);
  const remainingMs = calculateRemainingMs(activeSession, now);
  const displayMs = remainingMs !== null ? remainingMs : focusedMs;

  return (
    <div className="fixed bottom-16 inset-x-0 z-20 px-3 pb-2 safe-bottom">
      <div className="max-w-lg mx-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-bg-elevated border border-border-strong shadow-lg">
        <button
          onClick={() => setShowActiveTimer(true)}
          className="flex-1 flex items-center gap-3 text-left min-w-0"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              activeSession.isPaused ? 'bg-text-muted' : 'bg-text-primary'
            }`}
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-primary truncate">
              {activeSession.subjectName} · {activeSession.topicName}
            </p>
            <p className="text-[11px] text-text-secondary">
              {activeSession.isPaused
                ? 'Paused'
                : activeSession.sessionType === 'pomodoro' && activeSession.pomodoroPhase === 'break'
                ? 'Break (excluded)'
                : 'Active session'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-sm font-semibold tabular-nums text-text-primary">
            {formatClock(displayMs)}
          </span>
          <button
            onClick={() => (activeSession.isPaused ? resumeTimer() : pauseTimer())}
            className="w-8 h-8 rounded-full bg-text-primary text-bg-primary flex items-center justify-center"
            aria-label={activeSession.isPaused ? 'Resume' : 'Pause'}
          >
            {activeSession.isPaused ? (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            ) : (
              <Pause className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ActiveTimerScreen: React.FC = () => {
  const {
    activeSession,
    showActiveTimer,
    setShowActiveTimer,
    pauseTimer,
    resumeTimer,
    finishTimer,
    discardTimer,
    switchSubject,
    advancePomodoroPhase,
    updateActiveNotes,
  } = useStudy();

  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const now = useLiveTimerTick(Boolean(activeSession && showActiveTimer));

  useEffect(() => {
    if (activeSession) setNotesDraft(activeSession.notes || '');
  }, [activeSession?.id]);

  if (!activeSession || !showActiveTimer) return null;

  const estMono = getEstimatedMonotonicMs();
  const focusedMs = calculateFocusedMs(activeSession, now, estMono);
  const pausedMs = calculatePausedDurationMs(activeSession.pauses, now, estMono);
  const remainingMs = calculateRemainingMs(activeSession, now);
  const isBreak = activeSession.sessionType === 'pomodoro' && activeSession.pomodoroPhase === 'break';
  const mainClockMs = remainingMs !== null ? remainingMs : focusedMs;
  const phaseComplete = remainingMs !== null && remainingMs <= 0;

  return (
    <div className="fixed inset-0 z-40 bg-bg-primary flex flex-col safe-top safe-bottom animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
        <button
          onClick={() => setShowActiveTimer(false)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
        >
          <ChevronDown className="w-4 h-4" />
          Minimize
        </button>

        <span className="text-[11px] font-medium uppercase tracking-widest text-text-muted">
          {activeSession.sessionType === 'pomodoro'
            ? `Pomodoro · Cycle ${activeSession.pomodoroCycle}`
            : activeSession.sessionType === 'countdown'
            ? 'Countdown'
            : 'Stopwatch'}
        </span>

        <button
          onClick={() => setConfirmDiscard(true)}
          className="p-1.5 text-text-muted hover:text-text-primary transition-colors"
          aria-label="Discard session"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main distraction-free body */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center max-w-lg mx-auto w-full">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border-subtle bg-bg-card text-xs text-text-secondary mb-6">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              activeSession.isPaused
                ? 'bg-text-muted'
                : isBreak
                ? 'bg-text-secondary'
                : 'bg-text-primary'
            }`}
          />
          {activeSession.isPaused
            ? 'Paused'
            : isBreak
            ? 'Break Time (not counted)'
            : phaseComplete
            ? 'Target Time Reached'
            : 'Focused Session'}
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-text-primary">
          {activeSession.subjectName}
        </h1>
        <p className="text-sm text-text-secondary mt-1">{activeSession.topicName}</p>

        {/* Giant monochrome tabular timer */}
        <div className="my-10">
          <div className="font-mono text-6xl sm:text-7xl font-bold tracking-tight tabular-nums text-text-primary">
            {formatClock(mainClockMs)}
          </div>
          {remainingMs !== null && (
            <p className="text-xs text-text-muted mt-3 tabular-nums">
              Focused so far: {formatClock(focusedMs)}
            </p>
          )}
        </div>

        {/* Metadata row */}
        <div className="w-full grid grid-cols-2 gap-3 mb-6">
          <div className="p-3 rounded-xl bg-bg-card border border-border-subtle text-left">
            <p className="text-[11px] text-text-muted">Started at</p>
            <p className="text-sm font-medium text-text-primary mt-0.5 tabular-nums">
              {formatTimeOfDay(activeSession.startedAt)}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-bg-card border border-border-subtle text-left">
            <p className="text-[11px] text-text-muted">Paused time</p>
            <p className="text-sm font-medium text-text-primary mt-0.5 tabular-nums">
              {formatClock(pausedMs)}
            </p>
          </div>
        </div>

        {/* Notes input */}
        <input
          type="text"
          value={notesDraft}
          onChange={(e) => {
            setNotesDraft(e.target.value);
            updateActiveNotes(e.target.value);
          }}
          placeholder="Optional session note..."
          className="w-full px-4 py-2.5 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-border-strong mb-6"
        />

        {/* Pomodoro phase transition button */}
        {activeSession.sessionType === 'pomodoro' && (
          <button
            onClick={advancePomodoroPhase}
            className="w-full mb-3 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-border-strong bg-bg-elevated text-xs font-medium text-text-primary hover:bg-bg-card transition-colors"
          >
            <Coffee className="w-3.5 h-3.5" />
            {isBreak ? 'End Break & Start Next Focus' : 'Start Break'}
          </button>
        )}

        {/* Primary controls */}
        <div className="w-full grid grid-cols-2 gap-3">
          <button
            onClick={() => (activeSession.isPaused ? resumeTimer() : pauseTimer())}
            className="flex items-center justify-center gap-2 py-3.5 rounded-xl border border-border-strong bg-bg-card text-text-primary font-semibold text-sm hover:bg-bg-elevated transition-colors"
          >
            {activeSession.isPaused ? (
              <>
                <Play className="w-4 h-4 fill-current" />
                Resume
              </>
            ) : (
              <>
                <Pause className="w-4 h-4 fill-current" />
                Pause
              </>
            )}
          </button>

          <button
            onClick={() => finishTimer(notesDraft)}
            className="flex items-center justify-center gap-2 py-3.5 rounded-xl bg-text-primary text-bg-primary font-semibold text-sm hover:opacity-90 transition-opacity"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Finish Session
          </button>
        </div>

        {/* Switch Subject */}
        <button
          onClick={switchSubject}
          className="mt-5 inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Save & Switch Subject
        </button>

        <p className="mt-6 text-[11px] text-text-muted max-w-xs leading-relaxed">
          Timestamp-based tracking stays accurate while using other apps or when your screen is locked.
        </p>
      </div>

      {/* Discard confirmation */}
      {confirmDiscard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-6">
          <div className="w-full max-w-xs p-5 rounded-2xl bg-bg-secondary border border-border-strong space-y-4">
            <h3 className="text-sm font-semibold text-text-primary">Discard active session?</h3>
            <p className="text-xs text-text-secondary leading-relaxed">
              This will cancel the current timer without saving any study time.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDiscard(false)}
                className="flex-1 py-2.5 rounded-xl border border-border-subtle text-xs font-medium text-text-secondary"
              >
                Keep Timing
              </button>
              <button
                onClick={async () => {
                  setConfirmDiscard(false);
                  await discardTimer();
                }}
                className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
