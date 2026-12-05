"""
Devices - pairing phones (and other devices) with SAKI.

WHY
---
SAKI can read your memories and control your PC, so only devices YOU paired
may use her remotely. Your PC's own browser (http://localhost:5173) never
needs pairing; everything coming through Tailscale does.

HOW PAIRING WORKS
-----------------
1. On the PC you press "Pair a phone": SAKI makes a 6-digit code that works
   for 5 minutes and at most 5 tries (start_pairing).
2. You type it on the phone. If it matches, the phone gets a long random
   secret key, kept in the phone browser's storage (pair).
3. Next time the phone connects it shows that key (check). You can remove
   a device any time on the PC (revoke): its key stops working at once.

Only a SHA-256 hash of each key is stored on disk (data/devices.json), so
the file itself can't be used to log in.
"""

import hashlib
import hmac
import json
import secrets
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

PAIRING_SECONDS = 5 * 60
PAIRING_MAX_TRIES = 5


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class DeviceRegistry:
    def __init__(self, path: Optional[Path] = None):
        self.path = path or Path(__file__).resolve().parent.parent / "data" / "devices.json"
        self._lock = threading.Lock()
        self._devices: List[Dict] = self._load()
        self._code: Optional[str] = None
        self._code_expires = 0.0
        self._code_tries = 0

    # ---- storage -------------------------------------------------------

    def _load(self) -> List[Dict]:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return [d for d in data.get("devices", []) if d.get("id") and d.get("token_hash")]
        except (OSError, ValueError, AttributeError):
            return []

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps({"devices": self._devices}, indent=2), encoding="utf-8")
        tmp.replace(self.path)

    # ---- pairing -------------------------------------------------------

    def start_pairing(self) -> Dict:
        """New 6-digit code (replaces any earlier one). Only call this for the PC's own browser."""
        with self._lock:
            self._code = f"{secrets.randbelow(10**6):06d}"
            self._code_expires = time.monotonic() + PAIRING_SECONDS
            self._code_tries = 0
            return {"code": self._code, "expires_in": PAIRING_SECONDS}

    def cancel_pairing(self):
        with self._lock:
            self._code = None

    def pair(self, code: object, name: object) -> Optional[Dict]:
        """Code from the phone -> {"id", "token"} if it matches, else None."""
        with self._lock:
            if not self._code or time.monotonic() > self._code_expires:
                self._code = None
                return None
            self._code_tries += 1
            if self._code_tries > PAIRING_MAX_TRIES:
                self._code = None          # too many guesses: make a new code on the PC
                return None
            if not isinstance(code, str) or not hmac.compare_digest(code.strip(), self._code):
                return None
            self._code = None              # one code, one device
            token = secrets.token_urlsafe(32)
            device = {
                "id": secrets.token_hex(4),
                "name": (name.strip()[:40] if isinstance(name, str) and name.strip() else "Phone"),
                "token_hash": _hash(token),
                "paired_at": datetime.now().isoformat(timespec="seconds"),
                "last_seen": datetime.now().isoformat(timespec="seconds"),
            }
            self._devices.append(device)
            self._save()
            return {"id": device["id"], "token": token}

    def check(self, token: object) -> Optional[Dict]:
        """A device's key -> that device (or None). Updates 'last seen'."""
        if not isinstance(token, str) or len(token) > 200:
            return None
        wanted = _hash(token)
        with self._lock:
            for device in self._devices:
                if hmac.compare_digest(device["token_hash"], wanted):
                    device["last_seen"] = datetime.now().isoformat(timespec="seconds")
                    self._save()
                    return dict(device)
        return None

    # ---- managing ------------------------------------------------------

    def list(self) -> List[Dict]:
        """Paired devices, without their key hashes."""
        with self._lock:
            return [{k: d[k] for k in ("id", "name", "paired_at", "last_seen")} for d in self._devices]

    def revoke(self, device_id: object) -> bool:
        with self._lock:
            before = len(self._devices)
            self._devices = [d for d in self._devices if d["id"] != device_id]
            if len(self._devices) == before:
                return False
            self._save()
            return True
