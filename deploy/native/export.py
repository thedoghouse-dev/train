"""Save the fixed Train account's JSON export, without a browser or login cookie."""
import datetime as dt
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
from zoneinfo import ZoneInfo

RUN = Path("/run/train-backup")
STORE = Path("/var/lib/train-backup")
ZONE = ZoneInfo("America/Denver")


def validate(doc):
    collections = ("equipment", "routines", "measurements", "exercises", "workouts",
                   "favoriteIds", "healthReadings", "muscleSoreness", "recovery")
    if (doc["format"] != "lift-log-backup" or doc["version"] != 1
            or not isinstance(doc["settings"], dict)
            or set(doc) != set(collections) | {"settings", "nutrition", "format", "version", "exportedAt"}
            or not all(isinstance(doc[k], list) for k in collections)
            or not all(isinstance(doc["nutrition"][k], list) for k in ("items", "entries", "drafts"))):
        raise ValueError("Invalid backup format")
    exercises = {row["id"] for row in doc["exercises"]}
    foods = {row["id"] for row in doc["nutrition"]["items"]}
    if not exercises or not set(doc["favoriteIds"]) <= exercises:
        raise ValueError("Missing exercise references")
    for entry in doc["nutrition"]["entries"]:
        if entry["itemId"] and entry["itemId"] not in foods:
            raise ValueError("Missing food reference")


def main():
    start = dt.datetime.now(dt.timezone.utc)
    token = secrets.token_hex(32)
    ticket = RUN / "ticket"
    result = RUN / "snapshot.json"
    with ticket.open("x") as out:
        out.write(token)
    try:
        subprocess.run([
            "/usr/bin/curl", "--silent", "--show-error", "--fail", "--max-time", "180",
            "--noproxy", "*", "--resolve", "train.armandoluna.net:443:127.0.0.1",
            "--request", "POST", "--header", "@-", "--output", "/dev/null",
            "https://train.armandoluna.net/api/v1/scheduled-backup.cfm"
        ], input=f"X-Train-Job: {token}\n", text=True, check=True)
    finally:
        ticket.unlink(missing_ok=True)
    doc = json.loads(result.read_bytes())
    validate(doc)
    when = dt.datetime.fromisoformat(doc["exportedAt"])
    if not start - dt.timedelta(seconds=1) <= when <= dt.datetime.now(dt.timezone.utc):
        raise ValueError("Unexpected export timestamp")
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    name = when.astimezone(ZONE).strftime("train-%Y-%m-%d-%H%M%S-%f.json")
    # Publish only complete files on the same filesystem. Never overwrite an earlier run.
    with tempfile.NamedTemporaryFile(dir=STORE) as tmp:
        tmp.write(payload)
        tmp.flush()
        os.fsync(tmp.fileno())
        tmp.seek(0)
        if tmp.read() != payload:
            raise IOError("Backup readback failed")
        os.link(tmp.name, STORE / name)
    if (RUN / "owner").exists():
        with (STORE / "owner").open("x") as binding:
            binding.write((RUN / "owner").read_text().strip())
        (STORE / "bootstrap").unlink()
    if len(payload) > 25_000_000:
        raise ValueError("Snapshot saved but exceeds Train's 25 MB restore limit")
    print("Verified", name, len(payload), "bytes")


if __name__ == "__main__":
    main()
