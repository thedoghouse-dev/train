# Daily Train JSON backups

Production runs `train-backup.timer` at 20:00 America/Denver. A persistent systemd timer catches up once after downtime. The oneshot service retries failures every five minutes with a limit of four starts per hour. Check the timer and the last service result separately.

```sh
systemctl list-timers train-backup.timer
systemctl show train-backup.service -p Result
journalctl -u train-backup.service -n 20
```

The root-only directory `/var/lib/train-backup/` contains timestamped `train-*.json` files (Mountain time) and a private owner binding. The export timestamp inside each file is UTC. The job retains prior files. Monitor free space and the 25 MB browser restore limit. Oversize files are retained and the service reports failure. Failures go to the system journal. No external notifications or off-server replication are configured by this job.

To recover, copy the desired JSON over a trusted SSH connection into a private folder outside Git. In the intended Train account use Settings → Export and restore → Restore from JSON. Train merges the file with existing data. Only synced data is available to the server. The JSON contains private health information and may include images.

## Native installation

1. Use the existing native Lucee deployment with the updated `server/Api.cfc` and `server/DailyBackup.cfc`. Install `deploy/native/scheduled-backup.cfm` beside the deployed API index under `public/api/v1/`. Keep the native Application.cfc. The job expects Lucee to have access to the protected runtime and state directories.
2. Install `deploy/native/export.py` at `/opt/train-backup/export.py` and both `train-backup.*` units under `/etc/systemd/system/`. Use Python 3.11+, curl and the site's valid HTTPS certificate. The service connects to the production hostname over loopback. Only a local POST carrying the current single-use ticket can trigger generation. The response never contains the export.
3. For first setup only, provision `/var/lib/train-backup` with mode 0700. Privately write a mode 0600 `bootstrap` file containing comma-separated SHA-256 hex digests of one to five distinct lowercase workout UUIDs from the owner's verified JSON export. Hash each UUID separately, without whitespace. A unique matching user is required. After initial verification the job stores a binding derived from the user ID, email and creation time and removes the bootstrap file. If the account changes, investigate a binding failure before provisioning again.
4. Run `systemctl daemon-reload`, then `systemctl start train-backup.service`. Confirm a new mode 0600 JSON file, compare the parsed data with a recent browser export excluding exportedAt, and repeat to check the owner binding. Enable with `systemctl enable --now train-backup.timer`. To suspend future runs use `systemctl disable --now train-backup.timer`.

The service validates the format, collection types, exercise and food references, timestamp and file readback before publishing a complete snapshot. When changing the backup format, update the field lists in `public/backup.js`, `server/DailyBackup.cfc` and `deploy/native/export.py` together.
