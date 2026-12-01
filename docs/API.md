# HTTP API v1

Browser sessions can GET `mcp-access` to check token status, POST an empty JSON object to issue or rotate a read token, and DELETE to revoke it. The bearer token authenticates only to `/api/v1/mcp.cfm`. This stateless Streamable HTTP endpoint identifies itself as `train` and implements initialization, ping, tool discovery and five read tools. Workout and recovery lists support inclusive `from` and `to` dates. Progress and recommendations support an exercise-name substring. The read-only `get_recommendations` tool returns one row per available exercise, most recently trained first, with the same per-side targets as `state.recommendations`. Each row identifies the value unit (reps, seconds or meters), load convention and dumbbell count. A baseline without a target value calls for logging a working set. Lists accept `offset` and `limit` (default 10, maximum 50) and return `nextOffset` when more results exist. See the [MCP transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).

`state.recommendations` maps available exercise IDs to next working-set targets, one per logged side or one bilateral target. Each includes a reason and, when supported, a load and a rep, seconds or meters target. The optional `last` object identifies the contributing workout. These suggestions are derived when state loads.

The two latest completed sessions with ordinary working sets in the current setup supply the evidence. Each session contributes its heaviest inventory-matched working load and best performance there. A high-effort result (RIR ≤ 1 or RPE ≥ 9) or a drop at the same load prompts a repeat. Otherwise the target adds one rep, five seconds or up to five meters. Two sessions of at least 12 reps can suggest eight reps at the next confirmed weight if the jump is at most 20%.

Only enabled inventory with sufficient matching quantity contributes weights. Adjustable dumbbells contribute their recorded setting. Total-load setups use the recorded item weight times the quantity used. For barbells the matcher checks a bare bar and a symmetric plate pair (or the minimum required number of matching pairs). Ambiguous setups and unrecorded settings get a baseline or a conditional same-resistance target.

`state.progression` summarizes each exercise, setup and side using its latest three completed sessions with working sets, ordered by finish time. Each row includes the comparison metric, status and chronological session evidence with workout IDs. At a common top load it compares reps, seconds or meters. With changing loads it compares weight for equal results or compares higher-confidence estimated 1RMs. Three identical scores return `stalled`. A latest score above or below all preceding scores returns `improving` or `lower`. Other three-session patterns return `mixed`; unmatched loads or too little evidence return `insufficient`.

Recovery entries use a calendar date (`loggedOn`, YYYY-MM-DD) and at least one of `sleepMinutes` (0–1440), `energy` (1–5), `soreness` (0–5), or `notes` (up to 4000 characters). POST rejects an occupied date with 409. PUT replaces the entry at that date and clears omitted fields. Both return the saved entry. JSON backups include an optional `recovery` array. Restore adds missing dates and accepts earlier backups that omit the array.

Use `/api/v1/index.cfm?r=RESOURCE`. Read routes use GET, creation and session actions use POST, workout replacement and settings use PUT, and equipment removal uses DELETE. Send JSON request bodies and the same-origin session cookie. Write requests also require `X-Training-Client: 1`. Errors return `{"error":"message"}` with a 4xx or 5xx status.

| Route | Methods | Behavior |
| --- | --- | --- |
| health | GET | Database readiness |
| recovery | POST, PUT, DELETE | Create or edit a daily entry, or delete by the query parameter `loggedOn`. State includes the user's recovery history newest first. |
| restore | POST | Merge a version 1 Train JSON backup into the authenticated account in one transaction. Returns counts added for workouts, routines, measurements, equipment, custom exercises and recovery when included. |
| register | POST | Create user, default settings and starter equipment, then sign in. Private deployments also require a valid single-use `setupToken` in the JSON body. |
| login | POST | Authenticate with email and password |
| logout | POST | Revoke current session |
| state | GET | Account, settings, catalog with compatibility, equipment, workouts, records, routines, exercise progress, muscle group summaries, measurements and recovery |
| equipment | POST, DELETE | Create or update by optional numeric ID, or remove by query ID |
| exercises | POST | Create or update user exercise by optional ID |
| visibility | POST | Hide or show a shared or owned exercise |
| estimate | POST | Calculate an estimated maximum and combined set load/volume |
| workout | PUT | Save a full workout by UUID and version |
| settings | PUT | Update theme, preferred formula, and optional default rest seconds |
| routines | POST, DELETE | Create or replace an owned routine, or delete by ID. Optional weekdays is an array of days from 0 (Sunday) through 6 (Saturday). An empty array clears the schedule. Saving takes over only selected days. Omitting schedule fields preserves assignments. Legacy weekday requests remain supported. |
| measurements | POST, DELETE | Create or replace an owned measurement entry by optional numeric ID, or remove by query ID |

A workout contains title, status, start and finish epoch times, notes, and an ordered array of exercise objects containing a UUID, catalog ID, notes, and ordered raw sets. Save with version zero to create. A stale version returns 409 unless it matches an already saved payload. A refreshed state returns the authoritative version. The API enforces one active or paused workout per account.

The sync client sends `X-Training-Account` with the ID of the account that owns the queued work. An authenticated request for a different account receives 403. The existing session cookie is still required. Retrying the exact workout request after a lost response returns the saved version without creating a duplicate.

Sets accept optional `rir` (whole reps from 0 to 10), `rpe` (1 to 10 with up to one decimal), and `tempo` (four hyphen-separated single digits, such as `3-1-1-0`). Tempo also accepts `X` in the lifting phase. RIR and tempo apply to rep sets. An omitted, null, or empty optional value is stored as SQL NULL and omitted from the set in state responses.

A routine contains a name, category, and ordered exercises. Each exercise accepts `exerciseId`, `sets`, `repsMin`, `repsMax`, `weight`, `restSeconds`, `rir`, and `notes`. Weight uses the exercise measurement method. The response uses zero for unspecified rep targets and minus one for unspecified weight or RIR. A workout exercise can carry those numeric targets under `plan`. When a workout update omits that field, the original entry's targets are retained.

The `progress` object groups data by exercise ID and series key `tracking:measurement:dumbbellCount:side`. Each observation describes one completed workout and uses working sets. `at` is the finish time in milliseconds. `reps`, `weight`, `duration`, `distance`, `estimated`, and `tested` are session maxima when applicable. `volume` is the combined external rep volume for the series. `weights` maps a recorded weight to the most reps completed at that weight in that workout.

`muscleProgress` contains one observation per completed workout that has logged sets. Each has a finish timestamp `at` and `groups` keyed by the workout exercises' saved primary muscle IDs. Each group reports `sets` and `volume` (external load × reps), including both warm-up and working sets. The client uses the timestamps to show Monday–Sunday totals in the device's local timezone.

Measurement entries use a calendar date `measuredOn` in `YYYY-MM-DD` format. A write requires that date and at least one positive value with up to two decimal places in `weightLb`, `waistIn`, `chestIn`, `leftArmIn`, `rightArmIn`, `leftThighIn`, or `rightThighIn`. Omitting a value on edit clears it. POST returns the saved entry, and state returns entries newest first. Creating or moving an entry onto an occupied date returns 409. Entries are visible and editable only to their owner.

### Phone rest notifications

Authenticated `GET rest-alerts` returns the server's VAPID public key. Authenticated `POST rest-alerts` accepts a device UUID, increasing revision, browser push endpoint, and remaining seconds (0�3600). Zero cancels a pending alert. Newer revisions replace older ones for the same account and device. An installation without the native dispatcher returns 503.

Workout sets support optional performedAt (Unix milliseconds). Timestamp-aware workout saves include setTimeVersion: 1. Times represent local entry or a user-supplied performance time, independent of upload time.

POST `remove-logged` corrects a completed session belonging to the signed-in account. Send its `id`, current `version`, `entryId`, and `position` (one-based set number, or zero for the entire logged exercise). It drops emptied entries and sessions, rebuilds personal records, and returns 409 on a stale session.

POST `cancel-session` takes the open session UUID `id` and saved `version`. Removes that active or paused session for the authenticated account, including its exercise entries and sets. An already absent session succeeds. A completed or changed session returns 409.

### Exercise favorites

Authenticated GET state and GET favorites include a numeric `favoriteIds` array. PUT favorites accepts `id` and `starred` and returns `{"ok":true}`. An optional `legacy: true` imports a device preference only if the account has no recorded decision for that exercise. Each write affects one accessible exercise for the signed-in account.
