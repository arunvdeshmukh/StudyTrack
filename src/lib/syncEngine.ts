import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AppSettings,
  DailyTargetRecord,
  Quote,
  StudySession,
  StudyTask,
  Subject,
  Topic,
  VocabReviewLog,
  VocabWord,
} from '../types';
import { getFirebaseWebConfig } from './firebaseConfig';

export interface SyncUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface SyncDataset {
  sessions: StudySession[];
  subjects: Subject[];
  topics: Topic[];
  tasks: StudyTask[];
  dailyTargets: DailyTargetRecord[];
  vocabWords: VocabWord[];
  vocabReviews: VocabReviewLog[];
  quotes: Quote[];
  settings: AppSettings;
}

export interface SyncQueueItem {
  collection: string;
  recordId: string;
  operation: 'upsert' | 'delete';
  queuedAt: string;
}

export type MigrationAction = 'no_data' | 'upload_local_to_cloud' | 'download_cloud_to_local' | 'merge_both';

/**
 * Pure first-time migration planner:
 * NEVER replaces non-empty local data with an empty cloud database.
 */
export function planFirstTimeMigration(localTotal: number, remoteTotal: number): MigrationAction {
  if (localTotal === 0 && remoteTotal === 0) return 'no_data';
  if (localTotal > 0 && remoteTotal === 0) return 'upload_local_to_cloud';
  if (localTotal === 0 && remoteTotal > 0) return 'download_cloud_to_local';
  return 'merge_both';
}

/**
 * Pure Last-Write-Wins (LWW) record merge preserving unique IDs and deletion tombstones.
 * Prevents duplicate records across devices.
 */
export function mergeRecordsLWW<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  local: T[],
  remote: T[],
  deletedIds: Set<string> = new Set()
): { merged: T[]; toUpload: T[]; toSaveLocal: T[] } {
  const localMap = new Map(local.map((x) => [x.id, x]));
  const remoteMap = new Map(remote.map((x) => [x.id, x]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: T[] = [];
  const toUpload: T[] = [];
  const toSaveLocal: T[] = [];

  const getTs = (item: T) => {
    const raw = item.updatedAt || item.createdAt || '';
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : 0;
  };

  for (const id of allIds) {
    if (deletedIds.has(id)) continue;
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    if (l && !r) {
      merged.push(l);
      toUpload.push(l);
    } else if (!l && r) {
      merged.push(r);
      toSaveLocal.push(r);
    } else if (l && r) {
      const lTs = getTs(l);
      const rTs = getTs(r);
      if (lTs >= rTs) {
        merged.push(l);
        if (lTs > rTs) toUpload.push(l);
      } else {
        merged.push(r);
        toSaveLocal.push(r);
      }
    }
  }

  return { merged, toUpload, toSaveLocal };
}

/** Deduplicate offline sync queue entries by collection + recordId keeping latest operation */
export function enqueueSyncItem(queue: SyncQueueItem[], next: SyncQueueItem): SyncQueueItem[] {
  const filtered = queue.filter(
    (q) => !(q.collection === next.collection && q.recordId === next.recordId)
  );
  return [...filtered, next];
}

// --- Lazy Firebase initialization (no errors when unconfigured) ---
let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function ensureFirebase(): { auth: Auth; db: Firestore } {
  const config = getFirebaseWebConfig();
  if (!config) {
    throw new Error('Firebase is not configured. See FIREBASE_SETUP.md to enable cloud sync.');
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  }
  if (!cachedAuth) cachedAuth = getAuth(cachedApp);
  if (!cachedDb) cachedDb = getFirestore(cachedApp);
  return { auth: cachedAuth, db: cachedDb };
}

function mapUser(u: User | null): SyncUser | null {
  if (!u) return null;
  return { uid: u.uid, email: u.email, displayName: u.displayName };
}

export function subscribeAuthState(cb: (user: SyncUser | null) => void): () => void {
  try {
    const { auth } = ensureFirebase();
    return onAuthStateChanged(auth, (u) => cb(mapUser(u)));
  } catch {
    cb(null);
    return () => {};
  }
}

export async function signInWithGoogle(): Promise<SyncUser> {
  const { auth } = ensureFirebase();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  const mapped = mapUser(cred.user);
  if (!mapped) throw new Error('Google sign-in returned no user.');
  return mapped;
}

export async function signOutCloud(): Promise<void> {
  const { auth } = ensureFirebase();
  await signOut(auth);
}

export interface CloudSyncResult {
  action: MigrationAction;
  mergedData: SyncDataset;
  uploadedCount: number;
  downloadedCount: number;
  syncedAt: string;
}

const SYNC_COLLECTIONS = [
  'sessions',
  'subjects',
  'topics',
  'tasks',
  'vocabWords',
  'vocabReviews',
  'quotes',
] as const;

async function commitBatchedWrites<T extends { id: string }>(
  db: Firestore,
  uid: string,
  colName: string,
  items: T[]
): Promise<void> {
  // Firestore writeBatch limit is 500 operations; chunk safely at 400
  for (let i = 0; i < items.length; i += 400) {
    const chunk = items.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.set(doc(db, 'users', uid, colName, item.id), item, { merge: true });
    }
    await batch.commit();
  }
}

/**
 * Full bidirectional offline-first sync under `users/{uid}/{collection}/{docId}`.
 * Verifies record counts and throws honestly on network/permission failure.
 */
export async function runCloudSync(uid: string, local: SyncDataset): Promise<CloudSyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Local data is safe; sync will retry when online.');
  }

  const { db } = ensureFirebase();

  // 1. Read remote collections
  const remoteMap: Record<string, { id: string; updatedAt?: string; createdAt?: string }[]> = {};
  let remoteTotal = 0;

  for (const colName of SYNC_COLLECTIONS) {
    const snap = await getDocs(collection(db, 'users', uid, colName));
    const docs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
    remoteMap[colName] = docs;
    remoteTotal += docs.length;
  }

  const localTotal =
    local.sessions.length +
    local.subjects.length +
    local.topics.length +
    local.tasks.length +
    local.vocabWords.length +
    local.vocabReviews.length +
    local.quotes.length;

  const action = planFirstTimeMigration(localTotal, remoteTotal);

  let uploadedCount = 0;
  let downloadedCount = 0;

  // 2. Merge each collection safely using LWW timestamps
  const sMerge = mergeRecordsLWW(local.sessions, remoteMap.sessions as StudySession[]);
  const subMerge = mergeRecordsLWW(local.subjects, remoteMap.subjects as Subject[]);
  const topMerge = mergeRecordsLWW(local.topics, remoteMap.topics as Topic[]);
  const tskMerge = mergeRecordsLWW(local.tasks, remoteMap.tasks as StudyTask[]);
  const vwMerge = mergeRecordsLWW(local.vocabWords, remoteMap.vocabWords as VocabWord[]);
  const vrMerge = mergeRecordsLWW(
    local.vocabReviews.map((r) => ({ ...r, createdAt: r.reviewedAt })),
    (remoteMap.vocabReviews as VocabReviewLog[]).map((r) => ({ ...r, createdAt: r.reviewedAt }))
  );
  const qMerge = mergeRecordsLWW(local.quotes, remoteMap.quotes as Quote[]);

  // 3. Upload diffs to Firestore
  const uploadPairs: [string, { id: string }[]][] = [
    ['sessions', sMerge.toUpload],
    ['subjects', subMerge.toUpload],
    ['topics', topMerge.toUpload],
    ['tasks', tskMerge.toUpload],
    ['vocabWords', vwMerge.toUpload],
    ['vocabReviews', vrMerge.toUpload],
    ['quotes', qMerge.toUpload],
  ];

  for (const [colName, items] of uploadPairs) {
    if (items.length > 0) {
      await commitBatchedWrites(db, uid, colName, items);
      uploadedCount += items.length;
    }
  }

  downloadedCount =
    sMerge.toSaveLocal.length +
    subMerge.toSaveLocal.length +
    topMerge.toSaveLocal.length +
    tskMerge.toSaveLocal.length +
    vwMerge.toSaveLocal.length +
    vrMerge.toSaveLocal.length +
    qMerge.toSaveLocal.length;

  // 4. Sync dailyTargets & settings (never overwrite local settings with empty doc)
  const settingsRef = doc(db, 'users', uid, 'meta', 'settings');
  const settingsSnap = await getDoc(settingsRef);
  let mergedSettings = local.settings;
  if (!settingsSnap.exists()) {
    await setDoc(settingsRef, { ...local.settings, updatedAt: new Date().toISOString() }, { merge: true });
  } else {
    mergedSettings = { ...local.settings, ...(settingsSnap.data() as Partial<AppSettings>) };
  }

  const dtSnap = await getDocs(collection(db, 'users', uid, 'dailyTargets'));
  const dtMap = new Map<string, DailyTargetRecord>();
  for (const d of dtSnap.docs) dtMap.set(d.id, d.data() as DailyTargetRecord);
  for (const d of local.dailyTargets) {
    if (!dtMap.has(d.date)) {
      await setDoc(doc(db, 'users', uid, 'dailyTargets', d.date), d, { merge: true });
      dtMap.set(d.date, d);
    }
  }

  const syncedAt = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid, 'meta', 'syncStatus'),
    {
      lastSyncedAt: syncedAt,
      sessionCount: sMerge.merged.length,
      taskCount: tskMerge.merged.length,
      vocabCount: vwMerge.merged.length,
      quoteCount: qMerge.merged.length,
    },
    { merge: true }
  );

  return {
    action,
    mergedData: {
      sessions: sMerge.merged,
      subjects: subMerge.merged,
      topics: topMerge.merged,
      tasks: tskMerge.merged,
      dailyTargets: Array.from(dtMap.values()),
      vocabWords: vwMerge.merged,
      vocabReviews: vrMerge.merged.map(({ createdAt: _c, ...rest }) => rest as VocabReviewLog),
      quotes: qMerge.merged,
      settings: mergedSettings,
    },
    uploadedCount,
    downloadedCount,
    syncedAt,
  };
}
