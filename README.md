# StudyTrack

**Track Your Effort. Measure Your Progress.**

StudyTrack is a private, single-user, offline-first personal study performance tracker built for **CAT 2027** preparation, combining the minimalist monochromatic design of Twitter/X with the activity records, statistics, and yearly heatmap of Strava.

---

## Key Features

- **Monochromatic Black & White Theme** — Deep black background, charcoal secondary surfaces, grey-to-white charts & heatmap, Inter typography, Lucide icons, and optional light theme.
- **3-Step Study Timer** — Select Subject -> Select Topic (with inline custom subject/topic creation) -> Start immediately.
  - **Stopwatch**, **Pomodoro** (25/5, 50/10, 90/15, and custom focus/break durations), and **Countdown** modes.
  - Multiple pauses & resumes per session (paused time and Pomodoro breaks never count as focused time).
  - **Switch Subject** safely saves & closes the current session before starting the new subject.
  - **Manual Session Entry** by duration or start/end time, with validation and duplicate prevention.
- **Background-Accurate Timestamp Tracking**
  - Persists start timestamp, pause/resume intervals, and active session state in the local database (never relies on `setInterval` accumulation).
  - Uses a minimal native Android plugin (`StudyClockPlugin.java`) exposing `SystemClock.elapsedRealtime()` for monotonic elapsed-time measurement during device sleep, with automatic wall-clock recovery if the app is killed or the device reboots.
  - Restores active sessions automatically when the app reopens.
- **Midnight Session Splitting** — Sessions crossing midnight (e.g., 11:30 PM – 12:30 AM) are attributed accurately across both calendar days (30m / 30m) in daily, weekly, monthly, yearly totals, heatmaps, and subject analytics while keeping the original session intact.
- **Strava-Style Full-Year Heatmap** — Exact 7-level monochromatic intensity scale (`0h`, `>0–<1h`, `1–<2h`, `2–<4h`, `4–<6h`, `6–<8h`, `8h+` with subtle glow), year navigation, legend, and tap-to-inspect daily breakdown.
- **Advanced Analytics** — 9 date presets (`Today`, `This Week`, `Last Week`, `This Month`, `Last Month`, `3M`, `6M`, `Year`, `Custom`), subject include/exclude & CAT Core filters, Donut distribution chart with drill-down, Daily (Mon–Sun), Weekly (8 weeks with incomplete-week labeling & equivalent-range comparison), Monthly (Jan–Dec), and Yearly summaries.
- **Study Planner** — Tasks with Subject, Topic, Date, Planned Duration, Priority, Status (`Not started`, `In progress`, `Completed`, `Skipped`), Duplicate, Recurring tasks (daily, weekdays, weekly), Today/Upcoming/Overdue filters, and **Planned vs Actual** tracking without auto-completing tasks.
- **Profile, Streaks & Records** — Career stats, Current & Longest Streaks (local date, no future dates), 7 Personal Records including **Most Consistent Week** (highest active days, tie-break by total focused hours), 10 automatic Milestones, and transparent data-driven Productivity Insights.
- **Offline Local Storage & Manual Backup**
  - **Android**: SQLite via `@capacitor-community/sqlite` (`studytrack_native`).
  - **Browser Preview**: IndexedDB (`studytrack_web_db`).
  - Export/Restore **JSON backups** (with schema validation, Merge vs Replace options, and duplicate protection) + **CSV session export**.
  - On Android, exports open the native Share Sheet so you can save backups directly to Google Drive or Files.

---

## Development & Testing

```bash
npm install
npm run dev        # Start local dev server (IndexedDB storage)
npm test           # Run Vitest unit tests (13 tests)
npm run build      # Type-check (tsc --noEmit) & production build
```

---

## Android Project & APK Build

The Capacitor Android project lives in `android/` (`com.studytrack.app`).

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

Debug APK output path:
`android/app/build/outputs/apk/debug/app-debug.apk`

### Installing / Updating on Android
1. Copy `app-debug.apk` to your Android phone.
2. Open it and allow **Install unknown apps** if prompted.
3. Future debug APK builds with the same debug key update in place without erasing SQLite data.

### Optional Future Enhancement: Foreground Service Notification
v1 intentionally avoids a persistent foreground notification service, relying on timestamp-based tracking + `SystemClock.elapsedRealtime()`. If you later want a live lock-screen timer notification:
- Add a Kotlin/Java `Service` subclass calling `startForeground(...)` with a `NotificationChannel`.
- Add permissions `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, and `POST_NOTIFICATIONS` (Android 13+) in `AndroidManifest.xml`.
- Request notification runtime permission before starting the service.

---

## Physical Android Device Test Checklist

Automated unit tests cover math/logic, but the following **must be verified manually on a physical Android phone**:

- [ ] Start a VARC session -> switch to YouTube for 10+ minutes -> return to StudyTrack -> verify elapsed time matches wall clock minus pauses.
- [ ] Start a session -> switch to Chrome -> return and confirm accuracy.
- [ ] Start a session -> lock screen / turn screen off for 5–15 minutes -> unlock and verify timer accuracy.
- [ ] Start a session -> force-close/swipe away StudyTrack from Recents -> reopen -> confirm active session recovery prompt.
- [ ] Pause -> leave app for 5 minutes -> reopen -> confirm paused time did NOT increment focused time.
- [ ] Test JSON export via Android Share Sheet (save to Google Drive / Files) and restore back via Merge/Replace.
- [ ] Test CSV export opens cleanly in Google Sheets / Excel.
- [ ] Verify offline operation with Airplane Mode enabled (app opens, tracks, saves, and renders charts cleanly).
- [ ] Close and reopen app after saving a session -> verify SQLite persistence.
