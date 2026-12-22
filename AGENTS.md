# Project guidance

Keep the browser app in `public/`, CFML API logic in `server/`, and numbered MariaDB migrations in `db/`. Keep workout calculations and ownership checks on the server. Use parameters for every external database value and preserve raw set measurements and tracking snapshots. Run the automated suite before changing the API contract. Update the docs when a contract or migration changes.

Deploy completed Train changes to production and verify the live release as part of each change.

## Conversation context

Train is a mobile-first home strength training app with offline workout logging, nutrition and health tracking. At the start of a new conversation, read [the project handoff](docs/HANDOFF.md) and check `git status --short` before editing. Preserve existing work.

After each project change, including documentation changes, update `## Current work` in `docs/HANDOFF.md` without waiting for a reminder. Do this before reporting completion or stopping with partially finished work. Record what changed, key decisions, verification and deployment results where applicable, and any blockers or next steps. Check that the entry reflects the final outcome. Keep it concise, preserve unresolved items and remove stale details. Omit credentials, private links and personal health data.
