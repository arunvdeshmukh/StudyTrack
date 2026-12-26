import React from 'react';
import { BottomNav } from './components/BottomNav';
import { ActiveTimerMiniBar, ActiveTimerScreen } from './components/timer/ActiveTimerScreen';
import { SessionSummaryModal } from './components/timer/SessionSummaryModal';
import { StartStudyModal } from './components/timer/StartStudyModal';
import { StudyProvider, useStudy } from './context/StudyContext';
import { ActivityScreen } from './screens/ActivityScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlannerScreen } from './screens/PlannerScreen';
import { ProfileScreen } from './screens/ProfileScreen';

const StudyShell: React.FC = () => {
  const { ready, activeTab, activeSession, showActiveTimer, toast } = useStudy();

  if (!ready) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center px-6">
        <div className="w-8 h-8 rounded-full border-2 border-border-strong border-t-text-primary animate-spin mb-4" />
        <p className="text-xs tracking-widest uppercase text-text-muted">Loading StudyTrack</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary safe-top">
      <main
        className={`max-w-lg mx-auto px-4 pt-2 ${
          activeSession && !showActiveTimer ? 'pb-36' : 'pb-24'
        }`}
      >
        {activeTab === 'home' && <HomeScreen />}
        {activeTab === 'planner' && <PlannerScreen />}
        {activeTab === 'activity' && <ActivityScreen />}
        {activeTab === 'analytics' && <AnalyticsScreen />}
        {activeTab === 'profile' && <ProfileScreen />}
      </main>

      <ActiveTimerMiniBar />
      <BottomNav />

      {/* Overlays */}
      <StartStudyModal />
      <ActiveTimerScreen />
      <SessionSummaryModal />

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed top-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none safe-top">
          <div
            className={`px-4 py-2.5 rounded-full text-xs font-medium shadow-xl border animate-fade-in ${
              toast.tone === 'error'
                ? 'bg-bg-elevated border-text-primary text-text-primary'
                : 'bg-text-primary border-text-primary text-bg-primary'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <StudyProvider>
    <StudyShell />
  </StudyProvider>
);

export default App;
