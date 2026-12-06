"""
Pick up where you left off: the current conversation is auto-saved after
every reply, and a new connection (a refreshed tab, the desktop app, the
terminal app) continues it instead of starting empty.

One file, data/last_conversation.json (data/ is gitignored):
    {"saved_at": "2026-12-06T19:12:03", "history": [{"role": "user", "content": "..."}, ...]}

It is not one of the saved conversations (data/conversations/), so it never
shows up in the Save / load list. "clear" (New chat) deletes it. A conversation
older than Config.RESUME_MAX_HOURS is not resumed (but stays until replaced).
"""
import json
import os
import threading
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from config import Config

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "last_conversation.json"


def clean_history(history) -> List[Dict[str, str]]:
    """Only user/assistant text messages, at most MAX_HISTORY, starting with a user message."""
    if not isinstance(history, list):
        return []
    clean = [{"role": m["role"], "content": str(m["content"])}
             for m in history
             if isinstance(m, dict) and m.get("role") in ("user", "assistant")
             and isinstance(m.get("content"), str) and m["content"].strip()]
    clean = clean[-Config.MAX_HISTORY:]
    while clean and clean[0]["role"] != "user":
        clean = clean[1:]
    return clean


class LastConversation:
    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else DEFAULT_PATH
        self._lock = threading.Lock()    # the server saves from helper threads

    def save(self, history) -> None:
        """Remember this conversation (replaces the previous one). Empty = forget."""
        history = clean_history(history)
        if not history:
            self.clear()
            return
        data = {"saved_at": datetime.now().isoformat(timespec="seconds"), "history": history}
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(tmp, self.path)     # atomic: never a half-written file

    def load(self, max_hours: Optional[float] = None) -> Tuple[List[Dict[str, str]], Optional[datetime]]:
        """(history, saved_at) to continue, or ([], None) if none / too old / unreadable."""
        max_hours = Config.RESUME_MAX_HOURS if max_hours is None else max_hours
        with self._lock:
            try:
                data = json.loads(self.path.read_text(encoding="utf-8"))
                saved_at = datetime.fromisoformat(data["saved_at"])
            except (OSError, ValueError, KeyError, TypeError):
                return [], None
        if datetime.now() - saved_at > timedelta(hours=max_hours):
            return [], None
        history = clean_history(data.get("history"))
        return (history, saved_at) if history else ([], None)

    def clear(self) -> None:
        with self._lock:
            try:
                self.path.unlink()
            except FileNotFoundError:
                pass


def ago(saved_at: datetime) -> str:
    """'5 minutes ago', '3 hours ago', 'yesterday'... for the "picked up" notice."""
    minutes = int((datetime.now() - saved_at).total_seconds() // 60)
    if minutes < 1:
        return "just now"
    if minutes < 60:
        return f"{minutes} minute{'s' if minutes != 1 else ''} ago"
    hours = minutes // 60
    if hours < 24:
        return f"{hours} hour{'s' if hours != 1 else ''} ago"
    return "yesterday" if hours < 48 else f"{hours // 24} days ago"
