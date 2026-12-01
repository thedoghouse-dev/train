# Architecture

The mobile-first frontend uses native HTML, CSS, and JavaScript. Lucee serves the static app and a versioned JSON HTTP API from the same origin. MariaDB owns account, equipment, and workout data. The API owns validation, compatibility, strength estimates, and personal records. See [Lucee's Docker guide](https://docs.lucee.org/recipes/docker.html).

The service worker caches public app files. IndexedDB keeps a workout draft, rest deadline, and a queue of completed workouts per account. Finishing moves the draft into its own queue entry in one IndexedDB transaction. A workout has a client-generated UUID and a server version so retries and concurrent edits can be checked. The database stores the raw set, exercise tracking snapshot, and any routine targets copied into the workout. Authentication uses a persistent, opaque cookie with a hashed server-side token.

The page drains completed workouts on reconnect and on startup. The service worker uses the same queue when the browser delivers a Background Sync event. A sender stores the exact request before a retryable write and retains acknowledged local history until the canonical response is cached. Workouts needing conflict resolution remain local while independent jobs continue.

When releasing frontend changes, increment the asset version in the stylesheet, entry script, and import map in `public/index.html` and the matching release number in `public/sw.js`. Online navigation can then load the new assets even while a previous worker controls the tab, and the new worker precaches the same asset URLs for offline use.

## Decisions

- Start in pounds with a 25 lb pair and one flat bench. For unilateral movements each row represents exactly one side. Starting a set copies the last matching side when possible.
- A one-rep entry displays the recorded load. Explicitly tested singles get their own personal record. Multi-rep estimates above 10 reps are marked lower confidence. Epley, Lombardi, and O'Conner accept up to 30 reps and Brzycki accepts up to 36.
- Use local calendar boundaries for dashboard counts. Store workout times as epoch milliseconds.
- Local development uses Docker Compose and loopback HTTP. The production HTTPS host, backup schedule, account recovery, and multi-device offline merge UX remain open decisions.
- Phase 1 reads the catalog and a full account workspace in one request. Workout writes replace one aggregate transactionally. Pagination and incremental synchronization can be added when history size warrants it.
