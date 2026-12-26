/**
 * Reads optional Firebase web configuration strictly from Vite environment variables.
 * Never commit real credentials or service-account keys to Git.
 */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseWebConfig(): FirebaseWebConfig | null {
  const apiKey = import.meta.env?.VITE_FIREBASE_API_KEY?.trim() || '';
  const authDomain = import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '';
  const projectId = import.meta.env?.VITE_FIREBASE_PROJECT_ID?.trim() || '';
  const storageBucket = import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '';
  const messagingSenderId = import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
  const appId = import.meta.env?.VITE_FIREBASE_APP_ID?.trim() || '';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseWebConfig() !== null;
}
