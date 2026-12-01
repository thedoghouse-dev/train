# Train

Train is a mobile-first strength training PWA for home workouts. It includes persistent accounts, a 39-exercise catalog, custom exercises, equipment management, workout history, personal records, exercise progress charts, reusable routines, and automatic rest timers. New accounts start with two fixed 25 lb dumbbells and a flat bench.

Open **Exercises** and select a training group to browse Push, Pull, Upper body, Legs, or Core. Combine it with the muscle and equipment filters. Open an exercise for its form guides. Matching movements list **ExRx.net form guide** first. Each guide link names its publisher. Custom guide links show the site's hostname when the publisher is unrecognized. Custom exercises can use a guide URL of your choice.

## Exercise targets

Open an exercise from the library or tap its name in a workout to see **Next working set**. Targets use recent synced workouts and enabled weights from Settings. For adjustable dumbbells, the inventory weight represents a recorded setting.

## Recovery

Recovery check-ins are under **Progress → Recovery**. Log sleep in hours and minutes, rate energy and soreness, and use the date range and measure selectors to review trends.

## Backups

Open **Settings → Export and restore** while connected. Export JSON for a restorable backup or CSV for a spreadsheet. Sync any pending workouts on each device before exporting. Restore merges missing records into the signed-in account, keeps existing workout IDs and measurement dates, and applies the backup’s preferences and hidden exercises.

## Connect an AI client

In **Settings → AI access → Manage read-only connection**, copy the server URL and choose **Create token**. In a desktop MCP client that supports Streamable HTTP, use that URL and configure bearer authentication with the token. The default local endpoint is `http://localhost:8080/api/v1/mcp.cfm`. A client on another machine needs an HTTPS URL it can reach. The endpoint accepts server-to-server requests.

For Codex CLI, open PowerShell on the machine running Train and run the following. Paste the token when prompted. Launch Codex in that shell so it inherits the environment variable.

```powershell
$env:TRAIN_READ_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Train read token' -AsSecureString)).Password
codex mcp add train --url http://localhost:8080/api/v1/mcp.cfm --bearer-token-env-var TRAIN_READ_TOKEN
codex
```

Try “What should I aim for next time with my dumbbells?” or “Which exercises have stalled across my last three sessions?” or “Compare my sleep and soreness with the workouts I finished last week.” The client can read synced completed workouts (including notes and set details), dated recovery entries, exercise progression and equipment-aware next working-set targets. There is one read token per account. **Replace token** invalidates the previous one and **Revoke access** disconnects clients using it. The token is shown only when issued and is excluded from exports.

## Local setup

Install Docker with Docker Compose. Copy `.env.example` to `.env` and set unique values for `DB_PASSWORD` and `DB_ROOT_PASSWORD`. Then run:

```sh
docker compose up -d --wait
```

Open [Train](http://localhost:8080/) and create an account. MariaDB initializes the schema and exercise catalog on first use. Its data lives in the `training-db` Docker volume. `docker compose stop` stops the app while preserving workout data. Changing the password environment variables after database initialization also requires changing the corresponding MariaDB accounts.

The default bind address is loopback. To use the app from Android or another device, serve it on a reachable HTTPS origin through a reverse proxy. Forward the app routes and block the Lucee administrator and diagnostics paths under `/lucee/`. Set `COOKIE_SECURE=true` for HTTPS and `ALLOW_REGISTRATION=false` after creating the desired accounts. Use the browser's app installation menu on Android or desktop.

### Upgrade an existing database

Apply the Phase 2 migration to an existing Phase 1 database after taking a backup. From PowerShell:

```powershell
Get-Content -Raw db/003_routines_and_rest.sql | docker compose exec -T db sh -c 'mariadb -u "$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'
Get-Content -Raw db/004_mcp_access.sql | docker compose exec -T db sh -c 'mariadb -u "$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'
```

Apply `db/005_private_setup.sql` , `db/006_routine_weekday.sql` through `db/013_exercise_favorites.sql` in order using the same command with the filename changed. Fresh Docker databases apply the numbered scripts automatically. On existing installations, apply only outstanding migrations in order, then reload the app.

### Native Lucee deployment

The live site at `train.armandoluna.net` uses the Lucee datasource `train`. Serve `public/` as the HTTPS document root and keep `server/` beside it. Install `deploy/native/Application.cfc` as `public/api/v1/Application.cfc` in the deployed copy and set `data-registration="private"` on the root HTML element. The native configuration requires a one-time invitation for registration. Store the SHA-256 digest of a random 32-byte hex token in `setup_invites` with an expiry in Unix milliseconds. Give the owner the URL ending in `/#setup/<token>` privately.

## Log a workout

Start from Home, choose an exercise, and log a set. Weight is per dumbbell where indicated. For a two-dumbbell set at 25 lb each for 12 reps, the app records a 50 lb combined load and 600 lb of volume. Each unilateral set records a single side. Select the estimate formula and appearance in Settings.

Expand **Effort & tempo** when logging or editing a rep set to record reps in reserve (RIR), perceived effort (RPE), or a tempo such as `3-1-1-0`. Timed and distance sets show an **Effort** section for RPE. Saved values appear beside the set in workout history.

Open Train while signed in and connected before going offline. The browser saves your active workout and queued completions in IndexedDB. Finish a workout offline and choose **Log another workout** to start the next one. The **pending** link opens the sync queue, and queued workouts appear in Progress with a pending label.

The app uploads queued workouts when you reconnect or reopen it online. Browsers that support Background Sync can also deliver queued workouts while the app is closed. If the server reports a version conflict, the sync queue keeps the local workout and offers a choice between the local and server versions. Other workouts continue syncing. Sign in to the original account again if its session expires.

Open **Routines** to browse exercises, star favorites, create a custom routine, or assign a routine to weekdays. On scheduled days, Home lists available starred exercises first. Every other week it also highlights an unstarred exercise from the same routine when one is available. Exercise stars sync with your account. Open the app on each previously used device to import its existing stars. Offline edits sync when the app reconnects. Exercises can be reordered or substituted, and each entry can have set, rep, weight, rest, and effort targets. An automatic rest timer starts after each new set. Its default is 90 seconds, adjustable in Settings. A routine can override that duration per exercise. Setting the global timer to zero turns off automatic countdowns.

Open an exercise to chart completed working sets by date range. Weighted rep exercises can show estimated and tested maximums, heaviest weight, volume, and reps at a selected weight. Unilateral sides have separate series. Incline dumbbell press becomes available after adding an adjustable bench in Settings.

Open **Progress → Muscle groups** to see how many sessions and sets you logged per primary muscle group and how much volume you lifted. Use the arrows to review earlier Monday–Sunday weeks. Warm-ups count toward logged volume, and unweighted sets count toward training frequency.

Open **Progress → Body measurements** to log body weight in pounds and waist, chest, arm, or thigh measurements in inches. Each date has one editable entry. Fill in whichever measurements you took. Choose a measurement and date range to see its trend and the change between the first and latest values in that range. Saving edits requires a connection.

## Automated checks

Install Node.js 22 or later and run `npm ci`. With a local app running and account registration enabled:

```sh
npm test
```

The API suite runs against live Lucee and MariaDB. The browser suite defaults to Microsoft Edge on Windows and Playwright Chromium elsewhere. Install Chromium with `npx playwright install chromium` if needed. Set `TRAINING_TEST_BROWSER=chromium` to use it on Windows. Use `npm run test:api` or `npm run test:browser` for one suite. `TRAINING_TEST_URL` overrides the base URL. Automated tests create separate accounts under `example.test`, so run them against a development database.

See [Architecture](docs/ARCHITECTURE.md), [Database](docs/DATABASE.md), [API](docs/API.md), [Roadmap](docs/ROADMAP.md), and [Changelog](docs/CHANGELOG.md).

### Phone rest alerts on the native VPS

Install `deploy/native/rest_push.py` at `/opt/lift-log-rest/rest_push.py` and the accompanying `lift-log-rest.service` in `/etc/systemd/system/`. The service uses Python 3 with the system cryptography and requests packages. Enable and start it with systemd. Its private state directory under `/var/lib/lift-log-rest` holds the VAPID key and one replaceable job per account and device. The native Lucee process needs access to the public key and jobs directory. Preserve the private key across upgrades so existing subscriptions keep working.

In Settings, enable phone alerts on each device. On iPhone, use the Home Screen installation. Scheduling and delivery require connectivity. Notification sound and lock-screen visibility follow the phone's settings.

Exercise photos from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) are bundled in the offline shell.
