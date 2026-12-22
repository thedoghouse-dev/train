# Project guidance

Keep the browser app in `public/`, CFML API logic in `server/`, and numbered MariaDB migrations in `db/`. Keep workout calculations and ownership checks on the server. Use parameters for every external database value and preserve raw set measurements and tracking snapshots. Run the automated suite before changing the API contract. Update the docs when a contract or migration changes.

Deploy completed Train changes to production and verify the live release as part of each change.

Keep exercise demonstration drafts outside the repository and deployment paths. Check the exact movement against reliable form guidance and show the user the rendered clip. Publish only after the user explicitly approves that specific exercise and video version. Revisions require fresh approval.

## Conversation context

Train is a mobile-first home strength training app with offline workout logging, nutrition and health tracking. At the start of a new conversation, read [the project handoff](docs/HANDOFF.md) and check `git status --short` before editing. Preserve existing work.

After each project change, including documentation changes, update `## Current work` in `docs/HANDOFF.md` without waiting for a reminder. Do this before reporting completion or stopping with partially finished work. Record what changed, key decisions, verification and deployment results where applicable, and any blockers or next steps. Check that the entry reflects the final outcome. Keep it concise, preserve unresolved items and remove stale details. Omit credentials, private links and personal health data.

## GitHub sync

After each completed project change, including documentation changes, automatically commit and push without waiting for a reminder unless the user directs otherwise.

1. Finish relevant checks and update the handoff. Review the diff and stage only the work for this change, including the handoff. Exclude secrets, unrelated edits and generated local files.
2. Review the staged diff, run `git diff --cached --check`, and create a descriptive commit. Include the handoff in the same commit to avoid a separate sync cycle.
3. Push the current branch to its matching branch on GitHub (`origin`, normally `main`). Verify the remote branch tip matches local `HEAD` and check `git status --short --branch` before reporting completion.
4. If blocked, preserve local work and report what remains unsynced. Never force-push or overwrite someone else's changes.
