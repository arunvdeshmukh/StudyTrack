import React, { useEffect, useRef, useState } from 'react';
import { BottomNav, NAV_ORDER } from './components/BottomNav';
import { ActiveTimerMiniBar, ActiveTimerScreen } from './components/timer/ActiveTimerScreen';
import { SessionSummaryModal } from './components/timer/SessionSummaryModal';
import { StartStudyModal } from './components/timer/StartStudyModal';
import { StudyTrackLogo } from './components/ui/StudyTrackLogo';
import { StudyProvider, useStudy } from './context/StudyContext';
import { triggerHaptic } from './lib/sound';
import { ActivityScreen } from './screens/ActivityScreen';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlannerScreen } from './screens/PlannerScreen';
import { ProfileScreen } from './screens/ProfileScreen';

function isInsideInteractiveScroller(target: EventTarget | null): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body) {
    if (
      node.dataset.noTabSwipe === 'true' ||
      node.tagName === 'INPUT' ||
      node.tagName === 'TEXTAREA' ||
      node.tagName === 'SELECT' ||
      (node.tagName === 'BUTTON' && node.closest('[data-no-tab-swipe="true"]'))
    ) {
      return true;
    }
    const style = window.getComputedStyle(node);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 4
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

const StudyShell: React.FC = () => {
  const {
    ready,
    activeTab,
    setActiveTab,
    activeSession,
    showActiveTimer,
    showStartModal,
    lastFinishedSession,
    toast,
  } = useStudy();

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const gestureBlocked = useRef(false);
  const prevTabIdx = useRef(NAV_ORDER.indexOf(activeTab));
  const [tabAnimClass, setTabAnimClass] = useState('animate-fade-in');

  useEffect(() => {
    const nextIdx = NAV_ORDER.indexOf(activeTab);
    if (nextIdx > prevTabIdx.current) setTabAnimClass('animate-tab-next');
    else if (nextIdx < prevTabIdx.current) setTabAnimClass('animate-tab-prev');
    prevTabIdx.current = nextIdx;
  }, [activeTab]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (showActiveTimer || showStartModal || lastFinishedSession) {
      gestureBlocked.current = true;
      return;
    }
    if (
      document.querySelector('[data-modal-dialog="true"]') ||
      isInsideInteractiveScroller(e.target)
    ) {
      gestureBlocked.current = true;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    gestureBlocked.current = false;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (gestureBlocked.current || touchStartX.current === null || touchStartY.current === null) {
      touchStartX.current = null;
      touchStartY.current = null;
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX.current;
    const dy = touch.clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) < 76 || Math.abs(dx) < Math.abs(dy) * 2.2) return;

    const currentIdx = NAV_ORDER.indexOf(activeTab);
    if (dx < 0 && currentIdx < NAV_ORDER.length - 1) {
      triggerHaptic('selection');
      setActiveTab(NAV_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      triggerHaptic('selection');
      setActiveTab(NAV_ORDER[currentIdx - 1]);
    }
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center px-6">
        <StudyTrackLogo size={64} className="mb-4" />
        <p className="text-xs tracking-[0.22em] uppercase text-text-muted">StudyTrack</p>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-bg-primary text-text-primary safe-top overflow-x-clip"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <main
        key={activeTab}
        className={`max-w-lg mx-auto px-4 pt-2 ${tabAnimClass} ${
          activeSession && !showActiveTimer ? 'pb-40' : 'pb-28'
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
        <div className="fixed top-4 inset-x-0 z-[60] flex justify-center px-4 pointer-events-none safe-top">
          <div
            className={`px-4 py-2.5 rounded-full text-xs font-medium shadow-xl border animate-fade-in ${
              toast.tone === 'error'
                ? 'glass-panel border-rose-400/40 text-rose-200'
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
