# StudyTrack — Firebase Google Auth & Cloud Sync Setup

StudyTrack is **offline-first**: local SQLite (Android) / IndexedDB (web) always remain the primary cache, and manual JSON/CSV backup continues to work without any account.

To enable optional multi-device **Google Sign-In + Cloud Firestore synchronization**:

1. **Create a Firebase project** at [console.firebase.google.com](https://console.firebase.google.com/).
2. **Register a Web app** inside Project Settings → *Your apps* and copy the config values.
3. **Create `.env`** in the project root by copying `.env.example` and filling in:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   *(Never commit `.env` or any Firebase Admin/service-account JSON key!)*
4. **Enable Google Authentication**: Firebase Console → Authentication → Sign-in method → **Google** → Enable.
   - Add your authorized domain(s) under Authentication → Settings → Authorized domains (`localhost` is included by default).
5. **Create Cloud Firestore** in production mode, then deploy [`firestore.rules`](./firestore.rules) so every user can access **only** `users/{their-uid}/**`.
6. **Rebuild & sync**:
   ```bash
   npm run build
   npx cap sync android
   ```
7. **First-time migration safety**: When you sign in on a phone with existing local records, StudyTrack preserves your local DB, detects whether the cloud account is empty or populated, merges using last-write-wins timestamps without deleting local records, verifies record counts, and reports the sync status honestly.

> **Android WebView note:** For native Android Google Sign-In without browser-redirect issues on physical devices, consider adding `@capacitor-firebase/authentication` with your app's SHA-1 fingerprint registered in Firebase Console during Stage 3 polish.
