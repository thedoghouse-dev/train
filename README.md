# Train

Train is a mobile-first strength training PWA for home workouts. It includes persistent accounts, a 40-exercise catalog, custom exercises, equipment management, workout history, personal records, exercise progress charts, reusable routines, and automatic rest timers. New accounts start with two fixed 25 lb dumbbells and a flat bench.

Open **Exercise** to see your routines. Choose **Exercise library** in that section and select a training group to browse Push, Pull, Upper body, Legs, or Core. Combine it with the muscle and equipment filters. Open an exercise for its form guides. Matching movements list **ExRx.net form guide** first. Each guide link names its publisher. Custom guide links show the site's hostname when the publisher is unrecognized. Custom exercises can use a guide URL of your choice.

## Exercise targets

Open an exercise from the library or tap its name in a workout to see **Next working set**. Targets use recent synced workouts and enabled weights from Settings. For adjustable dumbbells, the inventory weight represents a recorded setting.

## Recovery

Recovery check-ins are under **Progress → Recovery**. Log sleep in hours and minutes, rate energy and soreness, and use the date range and measure selectors to review trends.

When logging food, **Time eaten** defaults to the local time on your device. Adjust it for an earlier meal. Photo drafts carry their meal time into the diary when confirmed.

## Health measurements

Under **Progress → Body measurements**, use **Log measurement** for height, scale readings and tape measurements. Height carries forward to new forms. Standard BMI uses weight and height. Fat mass index and fat-free mass index use the scale’s estimated fat percentage to split BMI into two components. Scale-reported muscle readings are tracked separately. Use **Log blood pressure** or **Log blood oxygen** for timestamped cuff or oximeter readings, including optional pulse. You can record multiple readings per day.

## Packaged foods

Choose **Nutrition → Scan packaged food**. Follow the prompts for the package cover, Nutrition Facts panel, and ingredients. Each photo advances to the next step. Choose **Use nutrition label photo** if it also shows the ingredients. Review the photos and tap a thumbnail to retake it. Choose **Read package label** or enter the values manually. Review the per-serving values and save the food. In **My foods**, choose **View label** to see the photos or **Log** to record the servings eaten. The diary estimates calories from macros. The package record keeps printed calories separately. Review scanned vitamins and minerals under **Vitamins and minerals** or add them manually. Recorded quantities scale with servings, measured weights and recipe yields. The diary keeps printed percentages separate from absolute amounts.

## Measured meals and photos

In Nutrition, save a food using its label values per serving, or a recipe with its batch yield. Enter grams per serving from the label or scale. An existing serving named exactly like `100 g` also supports weighing. Match raw weights with raw food values and cooked weights with cooked values. For recipes, divide the finished batch weight by its number of portions.

Choose **Nutrition → Log beverage** to search a drink by name or identify a bottle, can, or glass from a photo with OpenRouter. Confirm the USDA reference, choose a pour size and quantity, and record the date and time. You can save a brand name alongside a generic reference. **My beverages** lists drinks for repeat logging. Drink calories include alcohol and use the published energy value for the chosen reference. The app bundles beverage values and portion weights from the [USDA SR Legacy dataset](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip).

Choose **Scan meal photo** to capture a meal and save it for later. **Identify foods** also requests a rough macro estimate. Reopen a photo under **Meal drafts** to correct food matches or enter portions. Both drafts and **Log measured meal** support saved recipes and searches across 7,793 foods from USDA FoodData Central SR Legacy (April 2018). Choose the preparation you ate and include oils or sauces. Confirming the meal calculates macros from each selected food and portion. Calories use 4 kcal/g for protein and carbohydrate and 9 kcal/g for fat.

In **Settings → Meal photo scanning**, enter your OpenRouter API key and choose **Save key**. You can replace or remove it there. Keys are stored in per-account files with owner-only access under `/var/lib/train-private/openrouter`, outside the web root and diary exports. Docker persists that directory in the `train-private` volume. Native installs need a private directory writable by the Lucee service. For an optional shared fallback in Docker, set `OPENROUTER_API_KEY` privately in the local ignored `.env` and recreate the app service. On the native host, provide it in the Lucee service environment and restart that service. `OPENROUTER_VISION_MODEL` defaults to `openai/gpt-4.1-mini` and can be set to another image-input model supporting structured outputs. Train keeps the resized image in your account until you log or discard the draft. Saving a photo works with an empty food library and without an API key. Only requesting an estimate sends the image to OpenRouter and its selected provider.

## Backups

Open **Settings → Export and restore** while connected. Export JSON for a restorable backup or CSV for a spreadsheet. Sync pending workouts and exercise stars on each device first. JSON includes exercise favorites, saved foods and beverages, recipes, diary entries, meal drafts, spoken meal notes, package labels and photos. Store the file privately. CSV omits images and cannot be restored. The JSON size limit is 25 MB.

Restore merges missing records into the signed-in account, keeps existing workout IDs, measurement dates and favorites, and applies the backup’s preferences and hidden exercises. Repeating an import preserves the original number of identical meals. Older files without nutrition or favorites leave those records alone. OpenRouter keys and access tokens stay out of exports.

The production server creates a private JSON backup of the configured account daily at 8 PM Mountain time. See [Server backups](docs/SERVER_BACKUPS.md) for verification and recovery.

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

### Create the database without Docker

Install MariaDB Server 11.4 and the `mariadb` command-line client. Start the database service. The steps below assume Lucee and MariaDB run on the same machine and you are setting up a fresh database.

1. Open a terminal in the repository root and connect as a MariaDB administrator, for example with `mariadb -u root -p`. On Linux installations that use socket authentication for root, use `sudo mariadb`.
2. At the MariaDB prompt, create the database and the application account. Replace the sample password with a unique password before running the SQL.

   ```sql
   CREATE DATABASE training CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'training'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_A_UNIQUE_PASSWORD';
   GRANT SELECT, INSERT, UPDATE, DELETE ON training.* TO 'training'@'127.0.0.1';
   USE training;
   ```

3. In the same administrator session, run the following scripts in order. The paths are relative to the directory where you launched the client. If a script reports an error, resolve it before continuing. For an existing installation, back up the database and run only the outstanding scripts.

   ```sql
   SOURCE db/001_schema.sql;
   SOURCE db/002_reference_data.sql;
   SOURCE db/003_routines_and_rest.sql;
   SOURCE db/004_mcp_access.sql;
   SOURCE db/005_private_setup.sql;
   SOURCE db/006_routine_weekday.sql;
   SOURCE db/007_routine_days.sql;
   SOURCE db/008_set_times.sql;
   SOURCE db/009_exercise_guides.sql;
   SOURCE db/010_equipment_matched_guides.sql;
   SOURCE db/011_alternate_form_guides.sql;
   SOURCE db/012_forearm_side_plank_guide.sql;
   SOURCE db/013_exercise_favorites.sql;
   SOURCE db/014_nutrition.sql;
   SOURCE db/015_measured_nutrition.sql;
   SOURCE db/016_meal_drafts.sql;
   SOURCE db/017_packaged_foods.sql;
   SOURCE db/018_micronutrients.sql;
   SOURCE db/019_meal_times.sql;
   SOURCE db/020_health_readings.sql;
   SOURCE db/021_energy_settings.sql;
   SOURCE db/022_muscle_recovery.sql;
   SOURCE db/023_spoken_meal_sources.sql;
   SOURCE db/024_profile_birthday.sql;
   SOURCE db/025_dumbbell_decline_bench_press.sql;
   SOURCE db/026_baseline_activity.sql;
   SOURCE db/027_bmr_sex.sql;
   ```

4. Exit the administrator session with `exit`. From the terminal, verify the application login and seed data. Enter the application password when prompted. The first query lists the tables and the second should return 40 exercises on a fresh install.

   ```sh
   mariadb -h 127.0.0.1 -u training -p training -e "SHOW TABLES; SELECT COUNT(*) FROM exercises;"
   ```

For the [native Lucee deployment](#native-lucee-deployment), configure a Lucee datasource named `train` that connects to database `training` at `127.0.0.1` (default port `3306`) with the application account you just created.

### Upgrade an existing database

Apply the Phase 2 migration to an existing Phase 1 database after taking a backup. From PowerShell:

```powershell
Get-Content -Raw db/003_routines_and_rest.sql | docker compose exec -T db sh -c 'mariadb -u "$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'
Get-Content -Raw db/004_mcp_access.sql | docker compose exec -T db sh -c 'mariadb -u "$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'
```

Apply `db/005_private_setup.sql` , `db/006_routine_weekday.sql` through `db/027_bmr_sex.sql` in order using the same command with the filename changed. Fresh Docker databases apply the numbered scripts automatically. On existing installations, apply only outstanding migrations in order, then reload the app.

### Native Lucee deployment

The live site at `train.armandoluna.net` uses the Lucee datasource `train`. Serve `public/` as the HTTPS document root and keep `server/` beside it. Install `deploy/native/Application.cfc` as `public/api/v1/Application.cfc` in the deployed copy and set `data-registration="private"` on the root HTML element. The native configuration requires a one-time invitation for registration. Store the SHA-256 digest of a random 32-byte hex token in `setup_invites` with an expiry in Unix milliseconds. Give the owner the URL ending in `/#setup/<token>` privately.

## Log a workout

Train opens on **Exercise → Today**. From there, choose an exercise, and log a set. Weight is per dumbbell where indicated. For a two-dumbbell set at 25 lb each for 12 reps, the app records a 50 lb combined load and 600 lb of volume. Each unilateral set records a single side. Select the estimate formula and appearance in Settings.

Expand **Effort & tempo** when logging or editing a rep set to record reps in reserve (RIR), perceived effort (RPE), or a tempo such as `3-1-1-0`. Timed and distance sets show an **Effort** section for RPE. Saved values appear beside the set in workout history.

Open Train while signed in and connected before going offline. The browser saves your active workout and queued completions in IndexedDB. Finish a workout offline and choose **Log another workout** to start the next one. The **pending** link opens the sync queue, and queued workouts appear in Progress with a pending label.

The app uploads queued workouts when you reconnect or reopen it online. Browsers that support Background Sync can also deliver queued workouts while the app is closed. If the server reports a version conflict, the sync queue keeps the local workout and offers a choice between the local and server versions. Other workouts continue syncing. Sign in to the original account again if its session expires.

Open **Exercise → Routines** to browse exercises, star favorites, create a custom routine, or assign a routine to weekdays. On scheduled days, Home lists available starred exercises first. Every other week it also highlights an unstarred exercise from the same routine when one is available. Exercise stars sync with your account. Open the app on each previously used device to import its existing stars. Offline edits sync when the app reconnects. Exercises can be reordered or substituted, and each entry can have set, rep, weight, rest, and effort targets. An automatic rest timer starts after each new set. Its default is 90 seconds, adjustable in Settings. A routine can override that duration per exercise. Setting the global timer to zero turns off automatic countdowns.

Open an exercise to chart completed working sets by date range. Weighted rep exercises can show estimated and tested maximums, heaviest weight, volume, and reps at a selected weight. Unilateral sides have separate series. Incline dumbbell press becomes available after adding an adjustable bench in Settings.

Open **Progress → Muscle groups** to see how many sessions and sets you logged per primary muscle group and how much volume you lifted. The card opens on the last 7 days. Switch to the last 28 days, quarter (90 days), or year (365 days), including today. Tap a muscle on either figure or its name in the table to see exercises and logged sets for the selected range. Tap an exercise to see each set, grouped by workout with the newest session first. Tap a workout date to open that full session. Use Back to retrace the full workout, exercise set history, muscle exercise list, and diagram one level at a time with the same date range. From set history, tap **Back to exercise list** to return to that muscle’s exercises. From the exercise list, tap **Back to diagram** to return to the same range and scroll position. The front and back body diagram shades each primary muscle group by logged sets relative to the highest count in that range. Warm-ups count toward logged volume, and unweighted sets count toward training frequency.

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

Open **Nutrition → Today’s calories** for the daily intake and burn breakdown. Use **Nutrition > Speak a meal** to dictate foods, drinks, sizes and restaurant in one sentence. Train saves the transcript and looks up nutrition. Where browser speech recognition is unavailable, use keyboard dictation or type. Reopen saved descriptions under Meal drafts to clarify portions or retry. Say the portion you ate. Train reads attached photos together with your description, scales printed label values to your portion and asks for clarification when needed. Review the label basis and amounts before logging. Attach up to six meal or product photos, including a single photo for a combined label and ingredients list. Open View meal note on a logged diary item to see the transcript and photos. Use Previous day, Next day, Today, or the diary date calendar to choose a day. In the calendar, a dot and a shaded background mark dates with logged entries. Under Quick log, tap Log for this day to repeat a previously logged spoken item with its saved portion and time. Confirm with Log this meal to include the source-backed items in daily totals. If a lookup asks for clarification, choose Save shown items to diary to finish with just the listed items, or edit the description and look up again. Existing installations apply db/023_spoken_meal_sources.sql before deploying the update.
