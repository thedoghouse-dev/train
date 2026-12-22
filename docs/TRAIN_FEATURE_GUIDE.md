# Train — a field guide for another strength-training app

## Nutrition diary

Open **Nutrition** and choose **Log macros** to enter a meal's protein, carbohydrate, and fat in grams. The diary starts on the local date. Change **Diary date** to review another day or log a missed meal.

Use **Add food** to save a label's serving size and macros. **Create recipe** combines servings of those foods and divides their totals by the number of portions the batch makes. Choose **Log** beside a food or recipe and enter the quantity eaten, including fractional servings. The diary keeps the macros recorded for that meal. To correct an entry, delete it and log the corrected amount.

Train is a mobile-first, installable web app for someone training with their own equipment. It helps the lifter answer four questions: What can I do with the gear I have? What should I do today? What did I actually lift? What should I try next time? This guide describes the project as of December 1, 2026. All examples are illustrative.

## A workout from start to finish

Imagine someone with two 25 lb dumbbells and a flat bench, the starter inventory for a new account. On Monday, their dashboard offers exercises from their scheduled routine. They select a dumbbell press, check the form guide and log 12 reps at 25 lb per dumbbell. Train keeps the entered 25 lb, counts 50 lb of combined load, and adds 600 lb of external volume. Logging starts the rest countdown. Later, the lifter pauses the workout and returns to a list of exercises showing how many working sets remain. If the connection drops, they can finish on the phone. Once synced, that session contributes to their records, charts and next working-set suggestion.

## Choosing what to train

| Area | What the lifter can do |
| --- | --- |
| Exercise → Today (home screen) | Resume a session, review today's logged exercise blocks, choose a movement or swap a suggestion. See weekly and monthly workout counts, weekly volume, a monthly consistency calendar, muscles trained this week, recent activity, records, exercise performance and enabled equipment. |
| Exercise library | Browse 40 shared exercises plus personal exercises. Search and combine training-group, muscle and equipment filters. Training groups include Push, Pull, Upper body, Legs and Core. Star favorites, hide movements, or open an exercise for its recent performance, targets, chart and form guides. Open Dumbbell bench press, Standing dumbbell curl or Hammer curl and press play under Exercise details to watch the demonstration. The video streams on demand. Bundled exercise photos are available offline. Guide links identify the publisher and prioritize a matching ExRx guide where available. |
| Equipment | Add, edit, enable, disable or remove inventory by type, label, quantity and weight. Compatibility takes required quantities and substitutions into account. An adjustable bench can satisfy a flat-bench requirement. Adding one also makes incline dumbbell press available. |
| Custom exercises | Define a personal movement with its tracking and load conventions, muscle and equipment requirements. A custom guide URL can point directly to the form demonstration the lifter prefers. |
| Routines | Build named, categorized templates with ordered exercises. Reorder or substitute movements and specify set count, rep range, load, rest, target reps in reserve and notes. Assign one routine to multiple weekdays. Assigning a day to a different routine transfers just that day. |

**Scheduled days.** Home prioritizes available starred exercises in the day's routine. Every other week it can also highlight an unstarred movement from that routine. Favorites follow the account across devices, including stars edited offline and synced later.

**Open days.** Home can suggest movements using available equipment, muscles recently trained and upcoming routine days. Cards explain the pick in everyday terms, such as when the muscle was last trained and whether tomorrow's routine uses it. This choice of *exercise* serves a different question from the *load and reps* suggested for a particular exercise.

## Recording and correcting a session

- Start a workout from scratch or from a routine, or repeat a past workout. A session has a title, start and finish times, notes, ordered exercise entries and ordered sets. Each exercise can have its own notes and a copy of its planned targets.
- Log reps, seconds or meters according to the movement. Record load using the movement's convention, including weight per dumbbell and total external weight. A unilateral set belongs to the left or right side. The session overview counts remaining working sets on each side independently.
- Distinguish warm-ups, working sets and tested singles. A rep set can include reps in reserve (RIR), perceived effort (RPE) and tempo. Timed and distance sets can include RPE. A tempo such as `3-1-X-0` records the four phases with an explosive lifting phase. A set's performance time can differ from its upload time.
- Pause, resume, finish or cancel an open session. The server permits one active or paused session per account. Review and edit completed workouts, or remove a mistaken set or exercise. Removing the last set can remove the now-empty exercise and session. Records are rebuilt after a correction.
- Rest starts automatically after a new set. The default is 90 seconds, with a configurable account default, per-exercise routine overrides and a zero setting to disable automatic countdowns. Optional device-specific push alerts can reach a locked phone when the deployment includes the dispatcher. Delivery needs connectivity and notification permission. iPhone uses the Home Screen installation.

## Reading the training history

| View | What it measures |
| --- | --- |
| Workout history | Session details, exercise order, raw sets, load, side, effort, tempo and available set times. Pending local completions are labeled while waiting to sync. |
| Personal records | Heaviest working weight, most reps at a particular weight, highest set and session volume, longest duration, estimated one-rep maximum (1RM) and actual tested maximum where applicable. Records retain the workout where they were achieved. |
| Exercise charts | Date-filtered series from completed working sets. Depending on the movement, inspect weight, reps at a selected weight, volume, duration, distance, or estimated and tested maxima. Side and equipment setup distinguish comparable series. |
| Muscle groups | Sessions, sets and external volume by the exercise's saved primary muscle, over the last 7, 28, 90 or 365 local calendar days. Warm-ups count here. An unweighted set still counts toward training frequency. |
| Body measurements | One editable entry per calendar date, with any combination of body weight in pounds and waist, chest, left/right arm or left/right thigh in inches. Browse history, select a measurement and date range, and see the change from the first to last value. |
| Recovery | See the last completed session and working sets per primary muscle. Tap the soreness button to flag or clear a muscle for today. Enter your birthday once in Settings. Train calculates your current age when it loads your profile and uses it for recovery suggestions. Home sets aside exercises involving a primary or secondary muscle flagged sore today. It also favors other primary groups for 48 hours after a completed working-set session, or 72 hours from age 65. These are exercise rotation preferences. Saved routines remain available and show alternatives when all scheduled choices are set aside. The optional journal accepts one check-in per calendar date. Enter any combination of sleep, energy (1–5), soreness (0–5) and notes. Edit or delete entries and chart individual measures over a selected period. |

**Strength estimates.** The lifter chooses Epley, Brzycki, Lombardi or O'Conner. Eligible ordinary weighted working sets produce estimates in the recorded weight convention. Estimates above ten reps carry a low-confidence flag, and each formula has a supported rep limit. A tested single supplies a distinct actual maximum. For a dumbbell press, this preserves the meaning of a per-dumbbell strength estimate even though training volume uses both dumbbells.

**Progression.** For each exercise, setup and side, the app looks at up to three recent completed sessions with working sets. At a common top load it compares reps, time or distance. When load changes, it can compare weight for equal results or compare higher-confidence estimated maxima. The view labels trends improving, lower, stalled, mixed or insufficient and links to the sessions behind the judgment. Three identical comparable scores qualify as stalled.

**Next working set.** A separate rule uses up to two recent completed sessions in the current setup and the weights the account actually has enabled. It considers the best performance at the heaviest matching working load. High effort (RIR at most one or RPE at least nine) or a performance drop at the same load favors repeating. Otherwise the suggestion can add one rep, five seconds or up to five meters. Two sessions of at least 12 reps can yield an eight-rep target at the next available weight if the jump is at most 20%. Adjustable dumbbells contribute recorded settings. Barbell matching checks the bar and matching plate pairs. Where the data are ambiguous, the app asks for a baseline working set or suggests a target conditional on using the same resistance. The lifter sees the reason alongside the target.

## Offline use, accounts and data portability

- **A phone in a gym with poor reception.** After a signed-in online visit, the service worker caches the app shell and IndexedDB holds the active draft and queued completions. The lifter can close and reopen the app, finish offline and log another session. Reconnection or reopening triggers upload. Supporting browsers can also deliver queued work in the background. Catalog and equipment management require a connection.
- **Two devices editing the same session.** A stable workout ID and version allow a lost-response retry without duplicating the workout. A stale edit stays in the queue so the lifter can choose the local or server copy. Other workouts continue syncing. Queued work belongs to the originating account and may require signing back into it.
- **Account preferences.** Persistent email/password accounts own their inventory, routines, logs and settings. Private deployments can require a single-use registration invite. Settings include light, dark or system appearance, strength formula, rest timing, installation and device alerts.
- **Export and restore.** Online JSON export creates a versioned, restorable backup of synced account data. CSV is for spreadsheets. Sync each device first to include queued sessions and exercise stars. JSON includes favorites, nutrition items, recipes, diary entries, drafts, spoken notes and package photos. Keep this file private. The JSON limit is 25 MB. CSV omits images. Restore merges missing workouts, routines, inventory, custom exercises, body measurements and recovery entries in one transaction. Existing workout IDs and occupied measurement dates are preserved. Restore also merges favorites and nutrition, remaps references to the destination account, and applies saved preferences and exercise visibility.
- **Read-only AI connection.** An account owner can issue, replace or revoke one bearer token in Settings. A Model Context Protocol (MCP) client can call `list_workouts`, `get_workout`, `list_recovery`, `get_progress` and `get_recommendations`. These tools expose synced completed sessions and their notes, recovery entries, progression evidence and equipment-aware targets. Lists support paging and relevant date or exercise filters. The token is shown at issuance and excluded from backups. A client could answer “Which lifts have stalled?” and cite the contributing workouts.

## Design ideas another agent can adapt

| Pattern | Why it matters | A concrete check for a similar app |
| --- | --- | --- |
| Snapshot the exercise when logging | Historical calculations depend on how a load was measured, how many implements were used, and which muscle and side were trained. | Change a custom exercise after logging it. Its old workout should still explain the original numbers. |
| Keep the plan beside the actual sets | A routine expresses intent. Recorded performance drives progress and records. | Plan three sets per side, then log two on the left and one on the right. Show one left and two right remaining. |
| Give each metric its own inclusion rule | The same warm-up contributes to weekly workload while progression uses comparable working sets. | Log a warm-up and a working set. Verify the weekly set count and exercise trend each use the intended inputs. |
| Explain a recommendation with evidence | A suggested weight is actionable only if the equipment exists and the recent sets justify it. | Give a lifter a pair of 25s and a pair of 40s. Crossing the rep threshold alone should never prescribe that 60% jump. |
| Treat offline completion as a real workflow | A lifter may finish several sessions before the phone gets a reliable connection. | Finish two workouts offline, interrupt the first upload after the server saves it, then reconnect. Both sessions should arrive once. |

The reference implementation uses a browser app in `public/`, a versioned JSON API in CFML on Lucee in `server/`, and MariaDB with numbered migrations in `db/`. The server owns workout calculations, validates ownership and uses parameterized database inputs. Browser and API tests exercise the user workflows against a running app. Another project can reuse the behaviors and checks above with its own stack.

Nutrition → Today’s calories shows resting burn, daily activity above rest, and logged exercise. Add those three rows to get the estimated full-day total. Counted workout time is excluded from everyday activity. Select **Logged exercise today** to see the time and calories attributed to each completed workout. Overlapping minutes count once. Under **Adjust estimate**, choose your non-workout activity and the sex used in the BMR equation. Height and weight are under Body measurements.
