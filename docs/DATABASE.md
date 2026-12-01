# Database

MariaDB initializes numbered schema scripts followed by reference seeds on a fresh data volume. Apply subsequent migrations in numeric order on existing databases after taking a backup. Do not reset a volume to apply an upgrade. See the [MariaDB image documentation](https://github.com/MariaDB/mariadb-docker).

Users own settings, session tokens, inventory, custom exercises, workout aggregates, routines, records, and body measurements. The catalog contains shared exercises, primary and secondary muscles, and equipment requirements with minimum quantities. Equipment types and user inventory are separate. Recovery logs use an account and calendar date as their primary key. Sleep is stored in whole minutes, energy on a 1–5 scale and soreness on a 0–5 scale. Omitted ratings are stored as NULL.

Workouts use a UUID scoped to their owner. Each version stores ordered exercises and sets using composite foreign keys. Exercise tracking details are copied when first added. Deactivation and inventory changes preserve workout history. Weights are pounds, duration is seconds, distance is meters, and times are milliseconds since the Unix epoch. One unilateral set row stores one side. A two-dumbbell set row stores the weight per dumbbell and the number lifted together.

Personal records are a recomputable projection. They are rebuilt transactionally after completed workout changes or a formula preference change.

Migration `003_routines_and_rest.sql` adds the rest preference and nullable workout target snapshots, and seeds incline dumbbell press. Routines use the template and ordered template exercise tables. Editing or deleting a routine has no effect on workouts already started from it.

Body measurements use the original `body_measurements` table. Measurement values are nullable decimal columns in pounds or inches. The API locks the account row when creating an entry or changing its calendar date to prevent duplicate dates.
Migration 004 adds one revocable SHA-256 read-token digest per account in `mcp_access`. It is independent of login sessions and excluded from backups.

Migration 005 adds `setup_invites` for private registration. Each row contains the SHA-256 digest of the invitation token and its expiry in Unix milliseconds. Successful registration consumes the invitation in the account-creation transaction.

Migration 006 saves a nullable weekday on each routine. A unique index allows one Home suggestion per account and weekday. Existing Thursday and Friday suggestions are carried forward once. Backup restores retain existing assignments when a day is occupied.

Migration 007 moves single-day assignments into routine_days. Each account can assign one routine per weekday and multiple weekdays to the same routine.

Migration 008 stores optional set performance times in workout_sets.performed_at as Unix milliseconds. Older records have unknown times.

Migration 009 fills empty instructional media URLs on the 39 shared exercises. Custom exercises retain their own links.

Migration 010 changes the shared kickback and calf raise guides to versions that can be performed without a bench or step.

Migration 011 updates the shared alternate guides for the close-grip push-up, seated dumbbell shoulder press, and one-arm dumbbell row when they still point to their original catalog URLs.

Migration 012 updates the shared side plank guide to the ACE forearm variation when the exercise still uses the original catalog URL.

Migration 013 stores one exercise favorite preference per account and exercise. Explicit unstars prevent an older browser import from restoring a removed star.
