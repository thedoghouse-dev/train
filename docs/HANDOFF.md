# Train handoff

Train is a mobile-first strength training PWA for home workouts. It also tracks recovery, body measurements, health readings, meals, beverages and energy needs. Start with [the README](../README.md) for setup and [the feature guide](TRAIN_FEATURE_GUIDE.md) for user workflows.

## Finding the code

- The browser uses native HTML, CSS and JavaScript. Start at `public/index.html` and `public/app.js`. For offline workouts, read [Architecture](ARCHITECTURE.md) before changing `public/storage.js` or `public/sw.js`. Drafts and queued saves are account-specific and retries must preserve workout identity.
- Lucee serves the same-origin API. Trace requests from `server/Api.cfc` to the relevant component. Check [API](API.md) and [Database](DATABASE.md) alongside the code and numbered SQL files.
- For local development, follow README setup, then use `docker compose up -d --wait` and http://localhost:8080/. With Node 22+, dependencies installed and registration enabled, run `npm test`. Check that `TRAINING_TEST_URL` points to development if set. Tests create accounts.
- For frontend releases, keep the asset versions in `public/index.html` and `public/sw.js` aligned. Follow the README's native Lucee deployment instructions for train.armandoluna.net, including private registration. Verify the affected behavior on the live site.

## Implemented features

- **Planning.** Persistent accounts own equipment, custom exercises and routines. The library has 40 shared movements, form guides, filters and synced favorites. Home uses weekday routines, available equipment, recent muscle work, soreness and upcoming sessions to suggest exercises. Routines support substitutions, ordered sets, load, rep, effort and rest targets.
- **Training.** Start, repeat, pause, resume, cancel or edit sessions. Sets retain timestamps, per-dumbbell and per-side measurements, effort, tempo and exercise snapshots. Automatic rest timers support overrides and optional phone alerts via the native push service in `deploy/native/`. Offline completions retry on reconnect or background sync. Resolve conflicts per workout.
- **Progress and recovery.** History, charts, four estimated 1RM formulas, tested singles, records, muscle diagrams and progression trends use logged performance. Next-set suggestions use recent comparable working sets and enabled weights. Daily sleep, energy, soreness and notes complement per-muscle flags and birthday-based recovery estimates.
- **Measurements and energy.** Track weight, height, tape and body composition trends plus timestamped blood pressure, oxygen and pulse. `server/Energy.cfc` prefers Mifflin-St Jeor when the profile is complete, then manual basal calories, then body composition. Everyday activity excludes workouts. Logged training contributes separately.
- **Nutrition.** `public/nutrition.js` covers diary dates and meal times, manual macros, saved foods, recipes, weighed portions, USDA foods and beverages, alcohol and micronutrients. Meal drafts, package labels and spoken or typed descriptions support photos, clarification, review and repeat logging. Keep source evidence and confirmed portions distinct from estimates. OpenRouter keys stay outside the web root and exports.
- **Data access.** Settings supports read-only MCP access with token rotation and revocation. Sync each device before JSON backup or CSV export. JSON restore merges account data. GET backup supplies full nutrition records and favoriteIds for JSON, including package photos, drafts and spoken notes. Restore maps account-local IDs and matches repeated records one-for-one inside the existing transaction. Older backups without these collections still work. CSV omits photos. JSON files have a 25 MB limit.

## Migration history

- **001–013** cover the base schema and catalog, routines, rest, MCP, private setup, scheduling, set times, guides and favorites.
- **014–019** add nutrition, measured portions, meal drafts, packaged foods, micronutrients and meal times.
- **020–027** add device readings, energy settings, muscle recovery, spoken meal sources, birthday, dumbbell decline bench press, baseline activity and BMR sex, respectively.

See [Database](DATABASE.md) and the numbered files in `db/`. Docker initializes an empty volume. For an existing database, verify its state and back it up before applying missing migrations in order. The README upgrade examples cover only early migrations.

## Current work

- **Weekly guide audit (December 28).** Checked 80 known URLs. ExRx Hammer curl still teaches alternating arms first. All 40 release 135 client mappings matched. Sign-in is needed to verify database pairings and discover new exercises. Preserved the November 29 clean snapshot.

- **Release 135.** Published approved Dumbbell bench press v1 for the flat bench only. All five live files matched, including the approved MP4. Verified private registration, range requests and mobile seeking with sample data in the live view. No signed-in production test. Development passed 47/48 tests including all three demos and incline/decline exclusions. The nutrition diary test timed out again and passed on isolated retry.

- **Video review queue.** Daily 10 a.m. Mountain device task has 37 exercises left, starting with Dumbbell floor press. One private draft at a time. Require approval for each version before publishing. The scheduled task never publishes.

- **Server backups.** Production's persistent `train-backup.timer` runs at 20:00 America/Denver. The desktop automation is paused. Two server exports matched the browser JSON except for the timestamp. Verified all six deployment files, private permissions, external denial and ticket replay protection. Restored a synthetic export in development. All 48 tests passed in isolation. No database changes. See [server backup operations](SERVER_BACKUPS.md) for recovery and limits. Files remain on the same host. Monitor disk space, service failures and the 25 MB restore ceiling.

- **Release 133.** Published the user-approved Hammer curl v4 under Exercise details with an inline player and poster. Video streams on demand. Future revisions still require individual approval. The weekly external guide audit is unchanged. All 48 tests passed in isolated development. Verified six live files byte for byte, private registration, range requests and mobile playback through the grip close-up using sample data with the live view. No signed-in production test.

- **Release 132.** Added nutrition and exercise favorites to backups and restores, including custom stars, recipes, diary snapshots, label images and meal notes. See `server/NutritionBackup.cfc` and [API](API.md). No schema migration needed. New backups are required to capture these collections.

- **Git checkpoint.** Commit `2f5f0c1`, pushed to GitHub and verified on `thedoghouse-dev/train` (`main`), includes migrations 014–027, nutrition, USDA data, health and energy features, recovery updates, tests, fixtures and project guidance. The changelog and roadmap are partial histories.
- **Live check.** Deployed release 132. Verified all 12 deployed files and fetched all six changed browser files over HTTPS, including private registration. Health returned 200 and unauthenticated backup and restore returned 401. Signed-in round trips were tested only in development.
- **Tests.** Before API changes, all 47 baseline tests passed. All 48 updated tests passed against a fresh isolated Docker stack, including cross-account remapping, rollback, retries and browser download/restore. Repeated runs against the same test database can hit the registration rate limit.
- **Open items.** The [guide review log](exercise-guide-run-history.jsonl) recorded 80 reachable destinations on 2026-12-21. The ExRx hammer curl guide demonstrates alternating arms and mentions simultaneous curls only in comments. The [roadmap](ROADMAP.md) still lists offline catalog and equipment management and side-by-side conflict comparison. No implementation task was selected during this review.
