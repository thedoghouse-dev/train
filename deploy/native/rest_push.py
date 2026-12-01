"""Deliver due Train rest alerts. The Web Push message has an empty body."""
import base64
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

import requests
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

ROOT = Path("/var/lib/lift-log-rest")
HOST = re.compile(r"(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)")


def encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def setup():
    os.umask(0o077)
    (ROOT / "jobs").mkdir(parents=True, exist_ok=True)
    path = ROOT / "private.pem"
    if not path.exists():
        key = ec.generate_private_key(ec.SECP256R1())
        with path.open("xb") as output:
            output.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                           serialization.NoEncryption()))
    key = serialization.load_pem_private_key(path.read_bytes(), None)
    public = encode(key.public_key().public_bytes(serialization.Encoding.X962,
                                                  serialization.PublicFormat.UncompressedPoint))
    (ROOT / "public.key").write_text(public)
    return key, public


def deliver(endpoint, key, public):
    url = urlsplit(endpoint)
    if url.scheme != "https" or not HOST.fullmatch(url.netloc) or not url.path.startswith("/"):
        return True
    claims = {"aud": "https://" + url.netloc, "exp": int(time.time()) + 3600,
              "sub": "https://train.armandoluna.net/"}
    token = encode(b'{"typ":"JWT","alg":"ES256"}') + "." + encode(json.dumps(claims).encode())
    r, s = decode_dss_signature(key.sign(token.encode(), ec.ECDSA(hashes.SHA256())))
    signature = encode(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    headers = {"Authorization": f"vapid t={token}.{signature}, k={public}", "TTL": "15",
               "Urgency": "high", "Topic": "lift-log-rest"}
    response = requests.post(endpoint, headers=headers, timeout=4, allow_redirects=False)
    if not response.ok:
        print("Push service returned", response.status_code, flush=True)
    return response.status_code < 500 and response.status_code != 429


def tick(key, public):
    for path in (ROOT / "jobs").glob("*.json"):
        try:
            job = json.loads(path.read_text())
            version = str(job["revision"])
            due = job["due"]
            now = time.time()
            if not due or now < due or now - due > 20:
                continue
            marker = path.with_suffix(".sent")
            if marker.exists() and marker.read_text() == version:
                continue
            if deliver(job["endpoint"], key, public):
                marker.write_text(version)
        except (OSError, ValueError, KeyError, requests.RequestException):
            print("Could not process rest alert", flush=True)


if __name__ == "__main__":
    keys = setup()
    if "--setup" not in sys.argv:
        while True:
            tick(*keys)
            time.sleep(0.5)
