import React from 'react';
import { BarChart3, CalendarDays, CheckSquare, Home, User } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { AppTab } from '../types';

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'planner', label: 'Planner', icon: CheckSquare },
  { id: 'activity', label: 'Activity', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab } = useStudy();

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-30 bg-bg-primary/95 backdrop-blur-md border-t border-border-subtle safe-bottom"
      aria-label="Primary navigation"
    >
      <div className="max-w-lg mx-auto grid grid-cols-5 h-16">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.75} />
              <span className={`text-[10px] tracking-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
