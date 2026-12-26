import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Clock, Play, Plus, Timer, Hourglass } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { POMODORO_PRESETS } from '../../lib/seed';
import { SessionType, StudyMode } from '../../types';
import { Modal } from '../ui/Modal';

export const StartStudyModal: React.FC = () => {
  const {
    showStartModal,
    closeStartModal,
    startModalPreselect,
    subjects,
    topics,
    settings,
    startStudySession,
    addTopic,
    addSubject,
  } = useStudy();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [subjectId, setSubjectId] = useState<string>('');
  const [topicId, setTopicId] = useState<string>('');
  const [mode, setMode] = useState<Exclude<SessionType, 'manual'>>('stopwatch');
  const [studyMode, setStudyMode] = useState<StudyMode>('active');
  const [pomoFocus, setPomoFocus] = useState<number>(settings.pomodoroFocusMinutes);
  const [pomoBreak, setPomoBreak] = useState<number>(settings.pomodoroBreakMinutes);
  const [countdownMin, setCountdownMin] = useState<number>(settings.countdownDefaultMinutes);
  const [newTopicName, setNewTopicName] = useState('');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);
  const [addingTopic, setAddingTopic] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!showStartModal) return;
    setError('');
    setNewTopicName('');
    setNewSubjectName('');
    setAddingSubject(false);
    setAddingTopic(false);
    setPomoFocus(settings.pomodoroFocusMinutes);
    setPomoBreak(settings.pomodoroBreakMinutes);
    setCountdownMin(settings.countdownDefaultMinutes);
    setMode('stopwatch');
    setStudyMode('active');

    if (startModalPreselect?.subjectId && startModalPreselect?.topicId) {
      setSubjectId(startModalPreselect.subjectId);
      setTopicId(startModalPreselect.topicId);
      setStep(3);
    } else if (startModalPreselect?.subjectId) {
      setSubjectId(startModalPreselect.subjectId);
      setTopicId('');
      setStep(2);
    } else {
      setSubjectId('');
      setTopicId('');
      setStep(1);
    }
  }, [showStartModal, startModalPreselect, settings.pomodoroFocusMinutes, settings.pomodoroBreakMinutes, settings.countdownDefaultMinutes]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? null,
    [subjects, subjectId]
  );

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId),
    [topics, subjectId]
  );

  const selectedTopic = useMemo(
    () => subjectTopics.find((t) => t.id === topicId) ?? null,
    [subjectTopics, topicId]
  );

  const handleSelectSubject = (id: string) => {
    setSubjectId(id);
    setTopicId('');
    setError('');
    setStep(2);
  };

  const handleSelectTopic = (id: string) => {
    setTopicId(id);
    setError('');
    setStep(3);
  };

  const handleCreateSubject = async () => {
    const res = await addSubject(newSubjectName);
    if (!res.ok) {
      setError(res.error || 'Could not add subject.');
      return;
    }
    setNewSubjectName('');
    setAddingSubject(false);
    setError('');
    if (res.subject) handleSelectSubject(res.subject.id);
  };

  const handleCreateTopic = async () => {
    if (!subjectId) return;
    const res = await addTopic(subjectId, newTopicName);
    if (!res.ok) {
      setError(res.error || 'Could not add topic.');
      return;
    }
    setNewTopicName('');
    setAddingTopic(false);
    setError('');
    if (res.topic) handleSelectTopic(res.topic.id);
  };

  const handleStart = async () => {
    if (!subjectId || !topicId) {
      setError('Select a subject and topic.');
      return;
    }
    await startStudySession({
      subjectId,
      topicId,
      sessionType: mode,
      studyMode,
      targetDurationMinutes: mode === 'pomodoro' ? pomoFocus : mode === 'countdown' ? countdownMin : undefined,
      breakDurationMinutes: mode === 'pomodoro' ? pomoBreak : undefined,
      linkedTaskId: startModalPreselect?.linkedTaskId ?? null,
    });
  };

  return (
    <Modal
      open={showStartModal}
      onClose={closeStartModal}
      title={
        step === 1
          ? 'Select Subject'
          : step === 2
          ? selectedSubject?.name || 'Select Topic'
          : 'Start Session'
      }
      subtitle={`Step ${step} of 3${
        step === 2 ? ' · Choose a topic' : step === 3 && selectedTopic ? ` · ${selectedTopic.name}` : ' · What are you studying?'
      }`}
    >
      {/* Minimal step progress indicator */}
      <div className="flex items-center gap-1.5 mb-4">
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            className={`h-1 flex-1 rounded-full transition-colors ${
              s <= step ? 'bg-text-primary' : 'bg-border-strong'
            }`}
          />
        ))}
      </div>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
          {error}
        </div>
      )}

      {/* STEP 1: Subject */}
      {step === 1 && (
        <div className="space-y-2">
          {subjects.map((sub) => {
            const count = topics.filter((t) => t.subjectId === sub.id).length;
            return (
              <button
                key={sub.id}
                onClick={() => handleSelectSubject(sub.id)}
                className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-bg-card border border-border-subtle hover:border-border-strong hover:bg-bg-elevated transition-colors text-left"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-text-primary">{sub.name}</span>
                    {sub.isCoreCat && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-border-strong text-text-secondary">
                        CAT
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted mt-0.5">{count} topics</p>
                </div>
                <ChevronRight className="w-4 h-4 text-text-muted" />
              </button>
            );
          })}

          {addingSubject ? (
            <div className="p-3 rounded-xl border border-border-strong bg-bg-card space-y-2">
              <input
                type="text"
                autoFocus
                placeholder="Custom subject name..."
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateSubject()}
                className="w-full px-3 py-2 rounded-lg bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleCreateSubject}
                  className="flex-1 py-2 rounded-lg bg-text-primary text-bg-primary text-xs font-semibold"
                >
                  Add & Select
                </button>
                <button
                  onClick={() => setAddingSubject(false)}
                  className="px-4 py-2 rounded-lg border border-border-subtle text-xs text-text-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setAddingSubject(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-border-strong text-xs font-medium text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Subject
            </button>
          )}
        </div>
      )}

      {/* STEP 2: Topic */}
      {step === 2 && (
        <div className="space-y-2">
          <button
            onClick={() => setStep(1)}
            className="inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Change Subject
          </button>

          <div className="grid grid-cols-1 gap-2">
            {subjectTopics.map((topic) => (
              <button
                key={topic.id}
                onClick={() => handleSelectTopic(topic.id)}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-bg-card border border-border-subtle hover:border-border-strong hover:bg-bg-elevated transition-colors text-left"
              >
                <span className="text-sm font-medium text-text-primary">{topic.name}</span>
                <ChevronRight className="w-4 h-4 text-text-muted" />
              </button>
            ))}
          </div>

          {addingTopic ? (
            <div className="p-3 rounded-xl border border-border-strong bg-bg-card space-y-2">
              <input
                type="text"
                autoFocus
                placeholder={`New ${selectedSubject?.name} topic...`}
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateTopic()}
                className="w-full px-3 py-2 rounded-lg bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleCreateTopic}
                  className="flex-1 py-2 rounded-lg bg-text-primary text-bg-primary text-xs font-semibold"
                >
                  Add & Select
                </button>
                <button
                  onClick={() => setAddingTopic(false)}
                  className="px-4 py-2 rounded-lg border border-border-subtle text-xs text-text-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setAddingTopic(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-border-strong text-xs font-medium text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Topic
            </button>
          )}
        </div>
      )}

      {/* STEP 3: Mode & Start */}
      {step === 3 && (
        <div className="space-y-4">
          <button
            onClick={() => setStep(2)}
            className="inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Change Topic
          </button>

          <div className="p-4 rounded-xl bg-bg-card border border-border-subtle">
            <p className="text-[11px] uppercase tracking-wider text-text-muted">Ready to focus</p>
            <p className="text-lg font-semibold text-text-primary mt-1">{selectedSubject?.name}</p>
            <p className="text-sm text-text-secondary">{selectedTopic?.name}</p>
          </div>

          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Study Type</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'active' as const, label: 'Active', sub: 'Solving / practice' },
                { id: 'passive' as const, label: 'Passive', sub: 'Lectures / videos' },
              ]).map((item) => {
                const active = studyMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStudyMode(item.id)}
                    className={`py-2.5 px-3 rounded-xl border text-left transition-colors pressable ${
                      active
                        ? 'bg-text-primary text-bg-primary border-text-primary'
                        : 'bg-bg-card text-text-secondary border-border-subtle hover:border-border-strong'
                    }`}
                  >
                    <p className="text-xs font-semibold">{item.label}</p>
                    <p className={`text-[10px] mt-0.5 ${active ? 'opacity-75' : 'text-text-muted'}`}>
                      {item.sub}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Timer Mode</p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'stopwatch' as const, label: 'Stopwatch', icon: Clock },
                { id: 'pomodoro' as const, label: 'Pomodoro', icon: Timer },
                { id: 'countdown' as const, label: 'Countdown', icon: Hourglass },
              ].map(({ id, label, icon: Icon }) => {
                const active = mode === id;
                return (
                  <button
                    key={id}
                    onClick={() => setMode(id)}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-text-primary text-bg-primary border-text-primary'
                        : 'bg-bg-card text-text-secondary border-border-subtle hover:border-border-strong'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'pomodoro' && (
            <div className="p-3.5 rounded-xl bg-bg-card border border-border-subtle space-y-3">
              <div className="flex gap-2">
                {POMODORO_PRESETS.map((preset) => {
                  const isSel = pomoFocus === preset.focusMinutes && pomoBreak === preset.breakMinutes;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => {
                        setPomoFocus(preset.focusMinutes);
                        setPomoBreak(preset.breakMinutes);
                      }}
                      className={`flex-1 py-2 rounded-lg border text-xs font-medium transition-colors ${
                        isSel
                          ? 'border-text-primary bg-bg-elevated text-text-primary'
                          : 'border-border-subtle text-text-secondary hover:border-border-strong'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[11px] text-text-muted">Focus (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={pomoFocus}
                    onChange={(e) => setPomoFocus(Math.max(1, Number(e.target.value) || 25))}
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-bg-primary border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-text-muted">Break (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={pomoBreak}
                    onChange={(e) => setPomoBreak(Math.max(1, Number(e.target.value) || 5))}
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-bg-primary border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                  />
                </label>
              </div>
              <p className="text-[11px] text-text-muted">Break time is excluded from focused study totals.</p>
            </div>
          )}

          {mode === 'countdown' && (
            <div className="p-3.5 rounded-xl bg-bg-card border border-border-subtle space-y-2">
              <div className="flex gap-2">
                {[30, 45, 60, 90, 120].map((m) => (
                  <button
                    key={m}
                    onClick={() => setCountdownMin(m)}
                    className={`flex-1 py-1.5 rounded-lg border text-xs font-medium ${
                      countdownMin === m
                        ? 'border-text-primary bg-bg-elevated text-text-primary'
                        : 'border-border-subtle text-text-secondary'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <label className="block pt-1">
                <span className="text-[11px] text-text-muted">Custom duration (minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={480}
                  value={countdownMin}
                  onChange={(e) => setCountdownMin(Math.max(1, Number(e.target.value) || 30))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-bg-primary border border-border-subtle text-sm text-text-primary tabular-nums focus:outline-none focus:border-text-primary"
                />
              </label>
            </div>
          )}

          <button
            onClick={handleStart}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-text-primary text-bg-primary font-semibold text-sm hover:opacity-90 active:scale-[0.99] transition-all"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Timer
          </button>
        </div>
      )}
    </Modal>
  );
};
