"""
Check-ins - SAKI starting a short conversation on her own, now and then.

WHEN SHE CHECKS IN
------------------
- "morning": the first time you show up between CHECKIN_MORNING_START and
  CHECKIN_MORNING_END (and you haven't chatted yet today): a good-morning hello.
- "quiet": you've been quiet for CHECKIN_IDLE_MINUTES while SAKI is open.

Always: PROACTIVE=on, at least one dashboard / desktop / phone connected,
outside quiet hours (CHECKIN_QUIET_HOURS, e.g. 23-8 = 11 PM to 8 AM), at least
CHECKIN_MIN_GAP_MINUTES since the last check-in, and at most
CHECKIN_MAX_PER_DAY a day. The settings are in config.py / .env.

This file only DECIDES and remembers (data/proactive.json, so a restart
doesn't make her repeat herself). api_server.py asks it every minute,
writes the line with the chat model + memories, and sends it. Check-ins are
never stored as memories: they only reach the next chat turns as context
(SakiSession.add_proactive_line).
"""

import json
import threading
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional

from config import Config

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "proactive.json"


def in_quiet_hours(now: datetime, start: int, end: int) -> bool:
    """start=23, end=8 -> 23:00..07:59 is quiet. start == end = no quiet hours."""
    if start == end:
        return False
    if start < end:
        return start <= now.hour < end
    return now.hour >= start or now.hour < end


class CheckinPlanner:
    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else DEFAULT_PATH
        self._lock = threading.Lock()
        self.state = self._load()

    def _load(self) -> Dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self.state, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def _today(self, now: datetime) -> Dict:
        """Today's counters (reset when the date changes)."""
        day = now.date().isoformat()
        if self.state.get("day") != day:
            self.state.update({"day": day, "count": 0, "said_today": []})
        return self.state

    @staticmethod
    def _time(value) -> Optional[datetime]:
        try:
            return datetime.fromisoformat(value) if value else None
        except (TypeError, ValueError):
            return None

    # ---- events --------------------------------------------------------

    def note_user_activity(self, now: Optional[datetime] = None):
        """The user sent a message (any client)."""
        now = now or datetime.now()
        with self._lock:
            self.state["last_user_at"] = now.isoformat(timespec="seconds")
            self._save()

    def record(self, kind: str, text: str, now: Optional[datetime] = None):
        """A check-in was said."""
        now = now or datetime.now()
        with self._lock:
            state = self._today(now)
            state["count"] = state.get("count", 0) + 1
            state["last_checkin"] = now.isoformat(timespec="seconds")
            if text and not text.startswith("("):     # "(nothing)" = she had nothing to say
                state["said_today"] = (state.get("said_today", []) + [text[:200]])[-5:]
            if kind == "morning":
                state["morning_day"] = state["day"]
            self._save()

    def said_today(self) -> List[str]:
        return list(self.state.get("said_today", [])) if self.state.get("day") == datetime.now().date().isoformat() else []

    # ---- the decision --------------------------------------------------

    def due(self, now: datetime, idle_seconds: float, connected_seconds: float) -> Optional[str]:
        """
        "morning", "quiet" or None.
        idle_seconds: time since the last user message or proactive line (or
        since the server started); connected_seconds: how long a client has
        been connected without a break.
        """
        if not Config.PROACTIVE:
            return None
        if in_quiet_hours(now, Config.CHECKIN_QUIET_START, Config.CHECKIN_QUIET_END):
            return None
        with self._lock:
            state = self._today(now)
            if state.get("count", 0) >= Config.CHECKIN_MAX_PER_DAY:
                return None
            last = self._time(state.get("last_checkin"))
            if last and now - last < timedelta(minutes=Config.CHECKIN_MIN_GAP_MINUTES):
                return None
            last_user = self._time(state.get("last_user_at"))
            morning = (Config.CHECKIN_MORNING_START <= now.hour < Config.CHECKIN_MORNING_END
                       and state.get("morning_day") != state["day"]
                       and not (last_user and last_user.date() == now.date()))
        # Morning: give the page a moment to settle and the user a chance to speak first.
        if morning and connected_seconds >= 20 and idle_seconds >= 20:
            return "morning"
        if idle_seconds >= Config.CHECKIN_IDLE_MINUTES * 60:
            return "quiet"
        return None


CHECKIN_PROMPT = (
    "(Not a message from the user. You are starting a conversation on your own: {reason}. "
    "Write ONE or two short, warm sentences, like a friend sending a quick text: at most 30 words. "
    "If the information about the user mentions something coming up or just happened (an exam, "
    "interview, trip, deadline, event) and the timing fits today's date, ask how it's going. "
    "Otherwise say a light hello or give a small caring nudge (water, a stretch, a break). "
    "Don't say you are 'checking in', and never mention memories, timers or the user being quiet. "
    "{earlier}If nothing natural comes to mind, reply with just: -)"
)

REASONS = {
    "morning": "it's morning and the user has just come to the computer; wish them a good morning",
    "quiet": "the user hasn't said anything for a while; start a small chat",
}


def checkin_prompt(kind: str, said_today: List[str]) -> str:
    earlier = ""
    if said_today:
        earlier = "Don't repeat what you already said today: " + " | ".join(f'"{s}"' for s in said_today) + ". "
    return CHECKIN_PROMPT.format(reason=REASONS.get(kind, REASONS["quiet"]), earlier=earlier)
