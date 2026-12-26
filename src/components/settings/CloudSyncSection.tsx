import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { isFirebaseConfigured } from '../../lib/firebaseConfig';
import {
  runCloudSync,
  signInWithGoogle,
  signOutCloud,
  subscribeAuthState,
  SyncUser,
} from '../../lib/syncEngine';

type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export const CloudSyncSection: React.FC = () => {
  const {
    sessions,
    subjects,
    topics,
    tasks,
    dailyTargets,
    vocabWords,
    vocabReviews,
    quotes,
    settings,
    restoreFromBackup,
    showToast,
  } = useStudy();

  const configured = isFirebaseConfigured();
  const [user, setUser] = useState<SyncUser | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!configured) return;
    return subscribeAuthState(setUser);
  }, [configured]);

  const handleSignIn = async () => {
    setStatusMessage('');
    try {
      const signedIn = await signInWithGoogle();
      setUser(signedIn);
      showToast(`Signed in as ${signedIn.email || signedIn.displayName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setSyncState('error');
      setStatusMessage(msg);
      showToast(msg, 'error');
    }
  };

  const handleSyncNow = async () => {
    if (!user) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState('offline');
      setStatusMessage('Offline — local data is safe. Retry when connected.');
      return;
    }

    setSyncState('syncing');
    setStatusMessage('Verifying & syncing records...');
    try {
      const res = await runCloudSync(user.uid, {
        sessions,
        subjects,
        topics,
        tasks,
        dailyTargets,
        vocabWords,
        vocabReviews,
        quotes,
        settings,
      });

      // Persist merged dataset safely back into local DB (preserves all records)
      await restoreFromBackup(
        {
          app: 'StudyTrack',
          version: 2,
          exportedAt: res.syncedAt,
          data: res.mergedData,
        },
        'replace'
      );

      setSyncState('synced');
      setLastSyncedAt(res.syncedAt);
      setStatusMessage(
        `Verified · ↑${res.uploadedCount} uploaded · ↓${res.downloadedCount} downloaded`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
      setSyncState('error');
      setStatusMessage(msg);
      showToast(msg, 'error');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutCloud();
      setUser(null);
      setSyncState('idle');
      setStatusMessage('Signed out. All local data remains intact on this device.');
    } catch {
      showToast('Sign-out failed.', 'error');
    }
  };

  return (
    <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {configured ? (
            <Cloud className="w-4 h-4 text-text-primary" />
          ) : (
            <CloudOff className="w-4 h-4 text-text-muted" />
          )}
          <h2 className="text-sm font-semibold text-text-primary">Google Cloud Sync</h2>
        </div>
        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border border-border-subtle text-text-muted">
          {!configured ? 'Setup needed' : user ? syncState : 'Signed out'}
        </span>
      </div>

      {!configured ? (
        <div className="space-y-2 text-[11px] text-text-muted leading-relaxed">
          <p>
            Cloud sync is offline-first and ready for Firebase Auth + Cloud Firestore. Add your <code className="text-text-secondary">VITE_FIREBASE_*</code> keys to a gitignored <code className="text-text-secondary">.env</code> file to activate real Google sign-in and cross-device sync.
          </p>
          <p className="text-text-secondary">
            See <code className="font-mono">FIREBASE_SETUP.md</code> and <code className="font-mono">firestore.rules</code> in the project root. Local SQLite/IndexedDB &amp; JSON backups continue working without an account.
          </p>
        </div>
      ) : !user ? (
        <div className="space-y-2.5">
          <p className="text-[11px] text-text-muted leading-relaxed">
            First-time sign-in preserves your existing local database, safely uploads records to your private Firestore subtree, and verifies counts.
          </p>
          <button
            type="button"
            onClick={handleSignIn}
            className="w-full py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
          >
            Sign in with Google
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="p-2.5 rounded-xl bg-bg-secondary border border-border-subtle text-xs">
            <p className="font-medium text-text-primary truncate">
              {user.displayName || 'StudyTrack User'}
            </p>
            {user.email && <p className="text-[11px] text-text-muted truncate">{user.email}</p>}
          </div>

          {statusMessage && (
            <p className="text-[11px] text-text-secondary leading-relaxed">{statusMessage}</p>
          )}
          {lastSyncedAt && (
            <p className="text-[10px] text-text-muted tabular-nums">
              Last synced: {new Date(lastSyncedAt).toLocaleString()}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={syncState === 'syncing'}
              onClick={handleSyncNow}
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 pressable"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
              {syncState === 'syncing' ? 'Syncing...' : 'Sync Now'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2.5 rounded-xl border border-border-strong bg-bg-elevated text-xs text-text-secondary hover:text-text-primary inline-flex items-center gap-1"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
