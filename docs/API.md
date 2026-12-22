# HTTP API v1

## OpenRouter key settings

Authenticated `PUT openrouter-key` accepts `{"key":"…"}` and saves or replaces the signed-in account's key. `DELETE openrouter-key` removes it. Both return boolean `personal` and `available` flags. State exposes `nutrition.personalKeySaved` and `nutrition.photoEnabled`. The server uses the personal key first, falling back to the optional server key when no personal key exists.

## Measured meals

`nutrition-items` accepts optional `servingGrams` per food serving or recipe portion. State includes the numeric gram basis (zero if unknown) and `nutrition.photoEnabled`. An owned item entry can use `grams` instead of `servings`. Grams require a known gram basis.

Authenticated `POST meal-photo` accepts `{image}`, a base64 JPEG data URL up to 700,000 characters, and returns `{foods:[name,...],estimate:{protein,carbs,fat}}` (an empty estimate means unavailable) without logging anything. Missing provider configuration returns 503 and upstream failures return 502. `POST confirmed-meal` takes `{requestId,loggedOn,foods:[{itemId,grams}|{itemId,servings},...]}`. Each of the 1–40 rows references an owned item or supplies a USDA `fdcId` with a measured quantity. The server calculates and commits them in one transaction. An identical retry with the same UUID returns success. Reusing it with a changed body returns 409.

## Meal times

Nutrition entry and confirmed-meal POST requests accept `eatenAt` as a local 24-hour `HH:mm` string alongside `loggedOn`. All foods in a confirmed meal share that time. Meal draft creation and updates accept the same field. Omitting it on an update or confirmation preserves the draft's saved time. State entries, draft summaries and draft details return the time, or an empty string when unknown. Within each day, entries are sorted by meal time descending, followed by entries without a time.

## Micronutrients

Package scans, saved foods and manual diary entries support an optional `micronutrients` array of `{name, amount, unit}` records. The supported names and units are listed in state under `nutrition.micronutrientCatalog`. Numeric values accept six decimal places. Each name/unit pair may appear once. Foods keep their entered unit. Recipes and diary snapshots scale recorded amounts by portions or grams and combine compatible mass units. Printed % DV and activity or equivalent units have separate totals. Missing quantities stay unknown. Daily totals include `micronutrients` when a recorded value exists.

## Packaged foods

Authenticated `POST package-scan` accepts `{photos:{label,cover?,ingredients?}}` as JPEG data URLs and transcribes per-serving label fields via OpenRouter. The label photo can include the ingredients. Scanning creates no library entry. `POST packaged-food` accepts the same photos, a UUID requestId, name, serving, protein, carbs and fat, plus optional servingGrams, calories, servingsPerPackage and ingredientText. The request limit is 1,000,000 characters. Retrying the same payload returns the existing food ID. State marks packaged items with `packaged:true`. Authenticated `GET packaged-food&id=ID` fetches the owner's photos and additional printed label details on demand. Logging the saved food uses the standard diary serving and macro calculations.

## Meal drafts

Authenticated `POST meal-draft` accepts `{id,loggedOn,image}` with a client UUID and resized JPEG. It returns the account-owned draft. `GET meal-draft&id=UUID` retrieves the image, date, details and revision. State includes summaries in `nutrition.drafts`. `PUT meal-draft` accepts `{id,revision,loggedOn,details}` and returns the new revision. Details contain suggested food labels, an optional estimate object and partial review rows (label, query, match, unit, amount). `POST discard-meal-draft` accepts `{id,revision}`. Stale changes return 409. To confirm, submit the draft ID as the confirmed meal requestId with draftRevision. Removal and diary entries commit together. Estimates remain outside diary totals.

Authenticated `GET beverage-reference` returns fixed USDA SR Legacy records keyed by FDC ID, with name, calories, protein, carbs, fat and available alcoholGrams per 100 g. Each portion is a [label, grams] pair. `POST meal-photo` with `mode:"beverage"` returns a suggested product name and a generic USDA search query. `POST confirmed-meal` accepts a beverage FDC ID, grams, and optional beverageName inside a food row. It saves the owned item, immutable USDA reference, quantity and consumption time atomically. Nutrition state includes beverageId on matched drinks and calories and alcoholGrams on relevant items, entries and day totals. Recipe energy includes its beverage ingredients.

Authenticated `GET food-reference` returns USDA SR Legacy food IDs mapped to [description, protein, carbohydrate, fat], per 100 g. Confirming a USDA match saves its basis in the account library.

## Nutrition

Authenticated `GET state` includes `nutrition.items` (private foods and recipes with macros per serving), `nutrition.entries` (dated snapshots), and `nutrition.days` (totals keyed by YYYY-MM-DD). Macro fields `protein`, `carbs`, and `fat` are grams.

| Method and route | JSON body or query |
| --- | --- |
| POST nutrition-items | Food: `{kind:"food", name, serving, protein, carbs, fat}`. Recipe: `{kind:"recipe", name, yieldServings, ingredients:[{itemId,servings}]}`. Each ingredient references an owned food. |
| POST nutrition-entries | Manual: `{loggedOn, name, protein, carbs, fat}`. From library: `{loggedOn, itemId, servings}`. The server scales the saved values. |
| DELETE nutrition-entries | Supply `id` in the query string to remove an owned diary entry. |

Creation returns `{id}`. Dates are local calendar dates. All three manual macro values are required (0–10,000 g). Serving counts and recipe yields accept 0.01–1,000. Quantities accept up to two decimal places. Recipes accept 1–100 ingredients. Nutrition is stored in MariaDB. Use the backup route for full records including photos.

Browser sessions can GET `mcp-access` to check token status, POST an empty JSON object to issue or rotate a read token, and DELETE to revoke it. The bearer token authenticates only to `/api/v1/mcp.cfm`. This stateless Streamable HTTP endpoint identifies itself as `train` and implements initialization, ping, tool discovery and five read tools. Workout and recovery lists support inclusive `from` and `to` dates. Progress and recommendations support an exercise-name substring. The read-only `get_recommendations` tool returns one row per available exercise, most recently trained first, with the same per-side targets as `state.recommendations`. Each row identifies the value unit (reps, seconds or meters), load convention and dumbbell count. A baseline without a target value calls for logging a working set. Lists accept `offset` and `limit` (default 10, maximum 50) and return `nextOffset` when more results exist. See the [MCP transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).

`state.recommendations` maps available exercise IDs to next working-set targets, one per logged side or one bilateral target. Each includes a reason and, when supported, a load and a rep, seconds or meters target. The optional `last` object identifies the contributing workout. These suggestions are derived when state loads.

The two latest completed sessions with ordinary working sets in the current setup supply the evidence. Each session contributes its heaviest inventory-matched working load and best performance there. A high-effort result (RIR ≤ 1 or RPE ≥ 9) or a drop at the same load prompts a repeat. Otherwise the target adds one rep, five seconds or up to five meters. Two sessions of at least 12 reps can suggest eight reps at the next confirmed weight if the jump is at most 20%.

Only enabled inventory with sufficient matching quantity contributes weights. Adjustable dumbbells contribute their recorded setting. Total-load setups use the recorded item weight times the quantity used. For barbells the matcher checks a bare bar and a symmetric plate pair (or the minimum required number of matching pairs). Ambiguous setups and unrecorded settings get a baseline or a conditional same-resistance target.

`state.progression` summarizes each exercise, setup and side using its latest three completed sessions with working sets, ordered by finish time. Each row includes the comparison metric, status and chronological session evidence with workout IDs. At a common top load it compares reps, seconds or meters. With changing loads it compares weight for equal results or compares higher-confidence estimated 1RMs. Three identical scores return `stalled`. A latest score above or below all preceding scores returns `improving` or `lower`. Other three-session patterns return `mixed`; unmatched loads or too little evidence return `insufficient`.

State includes `recoveryRotation.hours` (48 by default or 72 for a profile age of 65 or older), plus `recoveryRotation.preferOtherUntil` mapping each trained primary muscle to its last completed working-set session finish plus that interval in epoch milliseconds. Home uses this interval for exercise selection.

State includes `lastMuscleSessions` keyed by primary muscle ID (latest completed session finish in epoch milliseconds and working-set count), and dated `muscleSoreness` flags. PUT `muscle-soreness` with `muscle` and `loggedOn` sets a flag. DELETE with the same query parameters clears it. Both are account-scoped and idempotent. Settings accept an optional calendar date `birthday` (YYYY-MM-DD). Omission preserves a birthday and an empty string clears it. A birthday supersedes the legacy age. State includes the birthday when set and computes `age` in completed years each time settings load. Browser requests send `X-Training-UTC-Offset` in minutes east of UTC for the current local date. Other callers default to UTC. Backups include the saved birthday. Older clients and backups can supply age for accounts without a birthday.

Recovery entries use a calendar date (`loggedOn`, YYYY-MM-DD) and at least one of `sleepMinutes` (0–1440), `energy` (1–5), `soreness` (0–5), or `notes` (up to 4000 characters). POST rejects an occupied date with 409. PUT replaces the entry at that date and clears omitted fields. Both return the saved entry. JSON backups include an optional `recovery` array. Restore adds missing dates and accepts earlier backups that omit the array.

Use `/api/v1/index.cfm?r=RESOURCE`. Read routes use GET, creation and session actions use POST, workout replacement and settings use PUT, and equipment removal uses DELETE. Send JSON request bodies and the same-origin session cookie. Write requests also require `X-Training-Client: 1`. Errors return `{"error":"message"}` with a 4xx or 5xx status.

| Route | Methods | Behavior |
| --- | --- | --- |
| health | GET | Database readiness |
| recovery | POST, PUT, DELETE | Create or edit a daily entry, or delete by the query parameter `loggedOn`. State includes the user's recovery history newest first. |
| backup | GET | Authenticated, non-cacheable account state for export. Send X-Training-Account to guard against account switches. Includes favoriteIds and a full nutrition snapshot in place of the usual summary. |
| restore | POST | Merge a version 1 Train JSON backup into the authenticated account in one transaction. Returns counts added for workouts, routines, measurements, equipment, custom exercises and optional collections including favorites, nutritionItems, nutritionEntries and mealDrafts. |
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

`muscleProgress` contains one observation per completed workout that has logged sets. Each has a finish timestamp `at` and `groups` keyed by the workout exercises' saved primary muscle IDs. Each group reports `sets` and `volume` (external load × reps), including both warm-up and working sets. Each group also includes an `exercises` object keyed by exercise ID with the saved exercise name (`name`) and logged set count (`sets`) for that workout. The client uses the timestamps to show rolling 7-, 28-, 90-, or 365-day totals in the device's local timezone.

Measurement entries use a calendar date `measuredOn` in `YYYY-MM-DD` format. A write requires that date and at least one positive value with up to two decimal places in `weightLb`, `waistIn`, `chestIn`, `leftArmIn`, `rightArmIn`, `leftThighIn`, or `rightThighIn`. Omitting a value on edit clears it. POST returns the saved entry, and state returns entries newest first. Creating or moving an entry onto an occupied date returns 409. Entries are visible and editable only to their owner.

### Phone rest notifications

Authenticated `GET rest-alerts` returns the server's VAPID public key. Authenticated `POST rest-alerts` accepts a device UUID, increasing revision, browser push endpoint, and remaining seconds (0�3600). Zero cancels a pending alert. Newer revisions replace older ones for the same account and device. An installation without the native dispatcher returns 503.

Workout sets support optional performedAt (Unix milliseconds). Timestamp-aware workout saves include setTimeVersion: 1. Times represent local entry or a user-supplied performance time, independent of upload time.

POST `remove-logged` corrects a completed session belonging to the signed-in account. Send its `id`, current `version`, `entryId`, and `position` (one-based set number, or zero for the entire logged exercise). It drops emptied entries and sessions, rebuilds personal records, and returns 409 on a stale session.

POST `cancel-session` takes the open session UUID `id` and saved `version`. Removes that active or paused session for the authenticated account, including its exercise entries and sets. An already absent session succeeds. A completed or changed session returns 409.

### Exercise favorites

Authenticated GET state and GET favorites include a numeric `favoriteIds` array. PUT favorites accepts `id` and `starred` and returns `{"ok":true}`. An optional `legacy: true` imports a device preference only if the account has no recorded decision for that exercise. Each write affects one accessible exercise for the signed-in account.

## Backup collections

The browser builds a `lift-log-backup` version 1 file from GET backup. Both new fields are optional on restore. Omitted fields leave existing records alone. JSON files are limited to 25 MB. CSV is export-only and excludes photos.

- `favoriteIds` contains starred exercise IDs from the file's exercises. Restore maps them to built-in and owned exercises and keeps existing stars.
- `nutrition` contains three arrays. `items` includes foods, beverages, recipe ingredients and optional package metadata with JPEGs. `entries` preserves dates, times, quantities, serving weights, nutrient snapshots and spoken sources. `drafts` includes open drafts and logged spoken captures with details and photos. Derived totals, key settings and credentials are excluded.
- Restore maps food IDs before recipes, diary entries and draft selections. Equal records match one-for-one. Existing draft UUIDs are retained. Invalid references roll back the import. Ordinary GET state continues to return summaries without image payloads.

## Device readings and body composition

Measurements support optional heightIn, bodyFatPct, muscleMassLb, musclePct and skeletalMusclePct. Each stored height is a snapshot for that date. Responses include bmi when weight and height are present, and fmi and ffmi when the same entry also supplies body fat percentage. An optional muscleMassIndex divides device-reported muscle mass by height squared, using muscle percentage times weight when muscle mass is absent. All indices use kg/m². Derived values are recalculated from raw measurements.

Authenticated `POST health-reading` creates an account-owned UUID reading with measuredOn, measuredAt (HH:mm), device (cuff or oximeter), and optional pulse in bpm. Cuff entries require systolic and diastolic in mmHg. Oximeter entries require spo2 in percent. `PUT health-reading` replaces an owned reading, and `DELETE health-reading&id=UUID` removes it. State returns healthReadings in descending local date and time order. Backups may include this collection and restore missing UUIDs.

Daily energy settings use migrations 021, 026 and 027. PUT energy-settings accepts optional basalKcal (positive kcal/day or empty for automatic), baselineActivity (easy, active, vigorous) and bmrSex (male, female, or empty to clear). Omitted fields are preserved. The legacy exercise-inclusive activityLevel is retained independently. Baseline activity starts at easy and describes a day without training. State returns energy.day in the client time zone (X-Training-Time-Zone, with X-Training-UTC-Offset or UTC fallback), basal, source, factor, baseline, workoutKcal and total. State returns energy.bmr from [Mifflin–St Jeor](https://pubmed.ncbi.nlm.nih.gov/2305711/) using age, sex and the latest weight and height independently. A zero bmr signals incomplete inputs. Baseline uses unrounded BMR when available, otherwise a saved basal rate or a [Cunningham estimate](https://pubmed.ncbi.nlm.nih.gov/7435418/) from the latest weight/body-fat pair and applies a non-workout multiplier of 1.375, 1.55 or 1.725. Without either source, baseline and total are zero and baselineRange and referenceRange give illustrative baseline and combined totals using basal rates of 1290 and 1745 scaled and rounded to hundreds.

Completed sessions contribute time around logged sets within the current local day. Each set receives up to three minutes including recovery, or its logged seconds when longer. These windows end at the set timestamp and are clipped to session boundaries. Legacy sets without timestamps share a bounded window ending at session finish. Overlapping minutes count once. Workout calories use the latest recorded weight in kg times hours times 3.5 ([Compendium resistance training estimate](https://pacompendium.com/conditioning-exercise/)). State returns workoutBreakdown with the id, title, countedMs and gross kcal for each completed session intersecting today, including zero-time rows. The earliest starting window gets overlapping time first, with history order breaking ties. Cumulative rounding keeps row calories additive. baseline and baselineRange describe a full non-training day. normalDay and normalDayRange exclude the share of that baseline allocated to counted training hours. total or referenceRange adds gross workoutKcal to the adjusted normal day. restingKcal uses the rounded basal estimate up to the available normalDay calories. dailyActivity is the remaining non-workout burn above rest. Their sum plus workoutKcal equals total. Without a personalized basal estimate, restingRange and dailyActivityRange provide the same decomposition for each reference endpoint. When needsWorkoutWeight is true, exercise calories and the combined estimate are incomplete.


Spoken meals use migration 023. POST meal-draft accepts transcript in place of image. POST spoken-lookup takes id, revision, loggedOn, eatenAt and transcript, returning a saved draft with matches and any clarification in question. Menu matches retain consumed portions, HTTPS sources, calories and macros. POST spoken-log takes id and revision, accepts an optional boolean acceptShownItems to confirm the displayed matches when a clarification is pending, closes the draft and adds each item to the diary atomically. Identical retries are idempotent. POST repeat-spoken-item accepts entryId and loggedOn. It copies an owned spoken item, including the saved portion, time, nutrients and meal note, to the selected day once. Nutrition entries expose menuLookup (source, serving, calories, captureId) for newly confirmed spoken meals. PUT spoken-photos replaces the photo list on an owned spoken draft using {id, revision, photos} and returns the next revision. Each of up to six photos has a label and a JPEG data URL in image. GET meal-draft returns photos for spoken drafts. After logging, GET spoken-capture&id=UUID retrieves the transcript and photos shared by the meal entries. Deleting the last linked entry removes the note.

Spoken lookup reads saved photos with the transcript. Replacing photos invalidates previous matches. Photo drafts require a fresh successful lookup before logging. A printed-label match includes labelBasis with the photo number, printed serving, label and eaten quantities in the same unit, and unscaled nutrients. Its source is empty. Diary menuLookup retains this basis and scaled calories. Entry macros and micronutrients reflect the eaten quantity. Other matches keep their source URL.
