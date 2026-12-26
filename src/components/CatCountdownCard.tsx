import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { diffDays } from '../lib/dateUtils';

export const PREP_STAGES: { id: 1 | 2 | 3 | 4 | 5; roman: string; title: string }[] = [
  { id: 1, roman: 'I', title: 'Foundation Building' },
  { id: 2, roman: 'II', title: 'Concept Mastery' },
  { id: 3, roman: 'III', title: 'Practice and Speed' },
  { id: 4, roman: 'IV', title: 'Mock Test Season' },
  { id: 5, roman: 'V', title: 'Final Revision' },
];

interface CatCountdownCardProps {
  examLabel: string;
  examDate: string; // YYYY-MM-DD
  todayKey: string;
  prepStage: 1 | 2 | 3 | 4 | 5;
  onChangeStage?: (stage: 1 | 2 | 3 | 4 | 5) => void;
}

/**
 * Calm, days-based CAT 2027 countdown (no continuously ticking clock).
 * Stage selection is manual so passing time is never mistaken for mastery.
 */
export const CatCountdownCard: React.FC<CatCountdownCardProps> = ({
  examLabel,
  examDate,
  todayKey,
  prepStage,
  onChangeStage,
}) => {
  const [expanded, setExpanded] = useState(false);
  const daysRemaining = Math.max(0, diffDays(todayKey, examDate));
  const currentStage = PREP_STAGES.find((s) => s.id === prepStage) ?? PREP_STAGES[0];

  return (
    <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 text-left pressable"
      >
        <div>
          <p className="text-[10px] uppercase tracking-widest text-text-muted">
            {examLabel} · Planning Target
          </p>
          <p className="text-xs font-medium text-text-secondary mt-0.5">
            Stage {currentStage.roman}: {currentStage.title}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="text-right tabular-nums">
            <span className="text-2xl font-bold tracking-tight text-text-primary">
              {daysRemaining}
            </span>
            <span className="text-[11px] text-text-muted ml-1">days</span>
          </div>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-text-muted" />
          ) : (
            <ChevronDown className="w-4 h-4 text-text-muted" />
          )}
        </div>
      </button>

      {/* Subtle 5-stage progress segments (manual stage) */}
      <div className="grid grid-cols-5 gap-1.5 mt-3">
        {PREP_STAGES.map((stage) => (
          <div
            key={stage.id}
            className={`h-1 rounded-full transition-colors ${
              stage.id <= prepStage ? 'bg-text-primary' : 'bg-bg-elevated border border-border-subtle'
            }`}
          />
        ))}
      </div>

      {expanded && (
        <div className="mt-4 pt-3 border-t border-border-subtle space-y-2 animate-fade-in">
          <p className="text-[11px] text-text-muted">
            Target date: <span className="text-text-secondary tabular-nums">{examDate}</span> (assumption — editable in Settings). Select your actual stage manually:
          </p>
          <div className="space-y-1.5">
            {PREP_STAGES.map((stage) => {
              const active = stage.id === prepStage;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onChangeStage?.(stage.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs pressable ${
                    active
                      ? 'bg-text-primary text-bg-primary border-text-primary font-semibold'
                      : 'bg-bg-secondary border-border-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span>
                    {stage.roman}. {stage.title}
                  </span>
                  {active && <span className="text-[10px] uppercase tracking-wider">Current</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
