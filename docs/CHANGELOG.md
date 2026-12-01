# Changelog

## 0.2.0

- Added the read-only MCP tool `get_recommendations` for equipment-aware working-set targets.

- Added a read-only MCP endpoint for workouts, recovery and progression with account-scoped token creation, rotation and revocation in Settings.

- Added a next working-set target to each exercise, based on recent completed sessions, recorded effort and enabled equipment.

- Added exercise progression to Progress with improving and possible-stall groups, dated results and links to the underlying workouts.

- Added daily recovery entries, history and trend charts to Progress, with JSON backup, restore and CSV export.

- Added spreadsheet CSV export and versioned JSON account backups with transactional restore in Settings.

- Added exercise progress charts with date, side, and weight filters.
- Added reusable routines with ordered exercises, substitutions, and training targets.
- Added automatic rest countdowns with a default duration and per-exercise routine overrides.
- Added incline dumbbell press to the shared library with an adjustable-bench requirement.
- Added optional RIR, RPE, and tempo to set logging, editing, and workout history.
- Added a weekly muscle group breakdown to Progress with sessions, sets, and external training volume.
- Added a persistent offline workout queue with automatic reconnect sync, retry protection, and conflict choices.
- Added dated body measurement entries, editable history, and trends with date filters.

## 0.1.0

- Added persistent accounts and a starter inventory of fixed dumbbells and a flat bench.
- Seeded 38 exercises and added account-owned exercises, equipment compatibility and exercise visibility.
- Added workout logging, pause and resume, history editing and repeat workouts.
- Added per-dumbbell and per-side tracking, four 1RM formulas, and personal records.
- Added a mobile dashboard, light and dark themes, an installable app shell and recoverable workout drafts.
- Added live API tests and a browser test for offline workout recovery and synchronization.
