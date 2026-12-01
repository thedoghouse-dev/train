# Project guidance

Keep the browser app in `public/`, CFML API logic in `server/`, and numbered MariaDB migrations in `db/`. Keep workout calculations and ownership checks on the server. Use parameters for every external database value and preserve raw set measurements and tracking snapshots. Run the automated suite before changing the API contract. Update the docs when a contract or migration changes.
