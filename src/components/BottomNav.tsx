import React from 'react';
import { BarChart3, CalendarDays, CheckSquare, Home, User } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { triggerHaptic } from '../lib/sound';
import { AppTab } from '../types';

export const NAV_ORDER: AppTab[] = ['home', 'planner', 'activity', 'analytics', 'profile'];

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'planner', label: 'Planner', icon: CheckSquare },
  { id: 'activity', label: 'Activity', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab } = useStudy();
  const activeIdx = Math.max(0, NAV_ORDER.indexOf(activeTab));

  const handleSelect = (id: AppTab) => {
    if (id === activeTab) return;
    triggerHaptic('selection');
    setActiveTab(id);
  };

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-30 px-3 pb-2.5 pointer-events-none safe-bottom"
      aria-label="Primary navigation"
    >
      <div className="relative max-w-lg mx-auto glass-nav rounded-2xl p-1.5 pointer-events-auto">
        {/* Shared-element sliding active pill indicator */}
        <div
          className="absolute top-1.5 bottom-1.5 left-1.5 rounded-xl bg-[var(--glass-pill-active)] border border-white/[0.06] pointer-events-none"
          style={{
            width: 'calc((100% - 0.75rem) / 5)',
            transform: `translateX(${activeIdx * 100}%)`,
            transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          aria-hidden="true"
        />

        <div className="relative grid grid-cols-5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl pressable transition-colors ${
                  active ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.75} />
                <span
                  className={`text-[10px] tracking-tight leading-tight ${
                    active ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
