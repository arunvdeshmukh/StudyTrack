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

type SyncState = 'not_configured' | 'not_connected' | 'syncing' | 'synced' | 'pending' | 'failed';

const STATUS_META: Record<SyncState, { label: string; toneClass: string }> = {
  not_configured: { label: 'Not configured', toneClass: 'text-text-muted border-border-subtle' },
  not_connected: { label: 'Not connected', toneClass: 'text-text-secondary border-border-subtle' },
  syncing: { label: 'Syncing', toneClass: 'text-amber-300/85 border-amber-400/25' },
  pending: { label: 'Pending', toneClass: 'text-amber-300/85 border-amber-400/25' },
  synced: { label: 'Synced', toneClass: 'text-emerald-400/85 border-emerald-400/25' },
  failed: { label: 'Failed', toneClass: 'text-rose-400/85 border-rose-400/25' },
};

/**
 * Clean, end-user Cloud Sync settings section.
 * Zero developer setup paths or environment variable names exposed in UI.
 */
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
    vocabBatches,
    vocabBatchWords,
    settings,
    restoreFromBackup,
    showToast,
  } = useStudy();

  const configured = isFirebaseConfigured();
  const [user, setUser] = useState<SyncUser | null>(null);
  const [syncState, setSyncState] = useState<SyncState>(configured ? 'not_connected' : 'not_configured');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!configured) {
      setSyncState('not_configured');
      return;
    }
    return subscribeAuthState((nextUser) => {
      setUser(nextUser);
      setSyncState((prev) => {
        if (!nextUser) return 'not_connected';
        return prev === 'synced' || prev === 'syncing' || prev === 'failed' ? prev : 'pending';
      });
    });
  }, [configured]);

  const handleSignIn = async () => {
    setStatusMessage('');
    try {
      const signedIn = await signInWithGoogle();
      setUser(signedIn);
      setSyncState('pending');
      showToast(`Signed in as ${signedIn.email || signedIn.displayName}`);
    } catch {
      setSyncState('failed');
      setStatusMessage('Unable to complete Google sign-in. Please try again.');
      showToast('Google sign-in failed.', 'error');
    }
  };

  const handleSyncNow = async () => {
    if (!user) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState('pending');
      setStatusMessage('Offline — changes are saved locally and will sync once connected.');
      return;
    }

    setSyncState('syncing');
    setStatusMessage('Syncing your records...');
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

      await restoreFromBackup(
        {
          app: 'StudyTrack',
          version: 3,
          exportedAt: res.syncedAt,
          data: {
            ...res.mergedData,
            vocabBatches,
            vocabBatchWords,
          },
        },
        'replace'
      );

      setSyncState('synced');
      setLastSyncedAt(res.syncedAt);
      setStatusMessage(`Up to date · ${res.uploadedCount} sent · ${res.downloadedCount} received`);
    } catch {
      setSyncState('failed');
      setStatusMessage('Sync could not be completed. Your local data remains safe.');
      showToast('Cloud sync failed.', 'error');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutCloud();
      setUser(null);
      setSyncState('not_connected');
      setStatusMessage('Signed out. Your study data remains on this device.');
    } catch {
      showToast('Sign-out failed.', 'error');
    }
  };

  const badge = STATUS_META[syncState];

  return (
    <section className="p-4 rounded-2xl bg-bg-card border border-border-subtle space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {configured ? (
            <Cloud className="w-4 h-4 text-text-primary" />
          ) : (
            <CloudOff className="w-4 h-4 text-text-muted" />
          )}
          <h2 className="text-sm font-semibold text-text-primary">Cloud Sync</h2>
        </div>
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${badge.toneClass}`}>
          {badge.label}
        </span>
      </div>

      {!configured ? (
        <p className="text-xs text-text-secondary leading-relaxed">
          Cloud sync is not available on this build yet. All your study data is safely stored on this device, and you can back it up anytime using JSON or CSV export below.
        </p>
      ) : !user ? (
        <div className="space-y-3">
          <p className="text-xs text-text-secondary leading-relaxed">
            Sign in with Google to back up and keep your study history synchronized across devices.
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
          <div className="py-2 border-y border-border-subtle text-xs">
            <p className="font-medium text-text-primary truncate">
              {user.displayName || 'Google Account'}
            </p>
            {user.email && <p className="text-[11px] text-text-muted truncate">{user.email}</p>}
          </div>

          {statusMessage && (
            <p className="text-[11px] text-text-secondary leading-relaxed">{statusMessage}</p>
          )}
          {lastSyncedAt && (
            <p className="text-[10px] text-text-muted tabular-nums">
              Last synced {new Date(lastSyncedAt).toLocaleString()}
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
              {syncState === 'syncing' ? 'Syncing…' : 'Sync Now'}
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
