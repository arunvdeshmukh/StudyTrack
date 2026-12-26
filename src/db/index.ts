import { Capacitor } from '@capacitor/core';
import { IndexedDbAdapter } from './indexedDbAdapter';
import { SqliteAdapter } from './sqliteAdapter';
import { StorageAdapter } from './types';

let adapterPromise: Promise<StorageAdapter> | null = null;

/**
 * Selects persistent SQLite on native Android, and IndexedDB on browser preview.
 * Clean separation ensures preview storage and Android storage never collide.
 */
export async function getStorage(): Promise<StorageAdapter> {
  if (!adapterPromise) {
    adapterPromise = (async () => {
      if (Capacitor.isNativePlatform()) {
        try {
          const sqlite = new SqliteAdapter();
          await sqlite.init();
          return sqlite;
        } catch (err) {
          console.error('[StudyTrack] SQLite init failed, falling back to IndexedDB:', err);
        }
      }
      const idb = new IndexedDbAdapter();
      await idb.init();
      return idb;
    })();
  }
  return adapterPromise;
}

export * from './types';
