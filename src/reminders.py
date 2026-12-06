"""
Reminders - things the user asked SAKI to remind them about.

HOW IT WORKS
------------
The user says "remind me to drink water in 20 minutes" or "remind me at 6pm
to call mom". The chat model calls one of the tools below (set_reminder,
list_reminders, cancel_reminder, snooze_reminder), the same way it calls the
PC-control tools in pc_control.py. The model already knows the current date
and time (ai_handler.current_time_line), so it turns "6pm" or "tomorrow
morning" into either a number of minutes or a clock time; this file only
checks and stores what it gets.

Reminders are saved in data/reminders.json, so they survive restarts. The
server (api_server.py) and the terminal app (main.py) both check for due
reminders every few seconds with claim_due(): it marks them as said and
saves the file in one step, so a reminder is said once, not twice.

Times are the PC's local time (the user's time), stored like
"2026-12-06T18:00:00".
"""

import json
import re
import threading
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Callable, Dict, List, Optional


class ReminderError(Exception):
    """Something the user should be told ("I can't find that reminder")."""


DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "reminders.json"

MAX_PENDING = 50              # protects the file (and the tool reply) from runaway lists
MAX_TEXT = 200
MAX_DAYS_AHEAD = 366
KEEP_FIRED_HOURS = 24         # said reminders are kept this long (for "snooze that")
SNOOZE_DEFAULT_MINUTES = 10
LATE_AFTER_SECONDS = 120      # said later than this = "this was due at ..."


def _now() -> datetime:
    return datetime.now().replace(microsecond=0)


def _fmt(when: datetime, now: Optional[datetime] = None) -> str:
    """'6:00 PM', 'tomorrow 9:30 AM' or 'Mon 14 Dec, 8:00 AM'."""
    now = now or _now()
    clock = when.strftime("%I:%M %p").lstrip("0")
    if when.date() == now.date():
        return clock
    if when.date() == (now + timedelta(days=1)).date():
        return f"tomorrow {clock}"
    return f"{when:%a %d %b}, {clock}"


_CLOCK = re.compile(r"^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m?\.?\s*$", re.IGNORECASE)


def parse_time(at: str, now: Optional[datetime] = None) -> datetime:
    """
    A time from the model -> a datetime. Accepts "2026-12-06 18:00",
    "2026-12-06T18:00(:00)", "18:00" and "6pm" / "6:30 pm". A bare clock
    time means today, or tomorrow if that time has already passed.
    """
    now = now or _now()
    text = at.strip()
    for pattern in ("%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(text, pattern)
        except ValueError:
            pass
    clock = None
    try:
        clock = datetime.strptime(text, "%H:%M").time()
    except ValueError:
        match = _CLOCK.match(text)
        if match:
            hour, minute = int(match.group(1)), int(match.group(2) or 0)
            if not (1 <= hour <= 12 and minute < 60):
                raise ReminderError(f"'{at}' isn't a valid time")
            hour = hour % 12 + (12 if match.group(3).lower() == "p" else 0)
            clock = datetime.strptime(f"{hour}:{minute}", "%H:%M").time()
    if clock is None:
        raise ReminderError(f"I couldn't read the time '{at}' (use YYYY-MM-DD HH:MM)")
    when = datetime.combine(now.date(), clock)
    return when if when > now else when + timedelta(days=1)


class ReminderStore:
    """
    The saved reminders. Every operation re-reads the file first, because
    the terminal app and the server may both be running and changing it.
    """

    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else DEFAULT_PATH
        self._lock = threading.Lock()

    # ---- storage -------------------------------------------------------

    def _load(self) -> List[Dict]:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            items = data.get("reminders", [])
            return [r for r in items if isinstance(r, dict) and r.get("id") and r.get("due")]
        except (OSError, ValueError, AttributeError):
            return []

    def _save(self, items: List[Dict]):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps({"reminders": items}, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    @staticmethod
    def _prune(items: List[Dict], now: datetime) -> List[Dict]:
        """Forget reminders that were said more than KEEP_FIRED_HOURS ago."""
        keep = []
        for r in items:
            if r.get("status") == "fired":
                fired = datetime.fromisoformat(r.get("fired_at") or r["due"])
                if now - fired > timedelta(hours=KEEP_FIRED_HOURS):
                    continue
            keep.append(r)
        return keep

    # ---- operations ----------------------------------------------------

    def add(self, text: str, due: datetime) -> Dict:
        text = " ".join(text.split())[:MAX_TEXT]
        if not text:
            raise ReminderError("What should I remind you about?")
        now = _now()
        due = due.replace(microsecond=0)
        if due < now - timedelta(minutes=1):
            raise ReminderError(f"{_fmt(due, now)} has already passed")
        if due > now + timedelta(days=MAX_DAYS_AHEAD):
            raise ReminderError("That's more than a year away")
        with self._lock:
            items = self._prune(self._load(), now)
            if sum(1 for r in items if r.get("status") == "pending") >= MAX_PENDING:
                raise ReminderError(f"You already have {MAX_PENDING} reminders; cancel some first")
            reminder = {"id": uuid.uuid4().hex[:6], "text": text,
                        "due": max(due, now).isoformat(), "created_at": now.isoformat(),
                        "status": "pending", "fired_at": None}
            items.append(reminder)
            self._save(items)
        return reminder

    def pending(self) -> List[Dict]:
        with self._lock:
            items = self._load()
        return sorted((r for r in items if r.get("status") == "pending"), key=lambda r: r["due"])

    def find(self, which: str, include_fired: bool = False) -> Dict:
        """A reminder by id, or by words from its text. Raises ReminderError if none/ambiguous."""
        which = (which or "").strip().lower()
        with self._lock:
            items = self._load()
        if not include_fired:
            items = [r for r in items if r.get("status") == "pending"]
        for r in items:
            if r["id"] == which:
                return r
        words = [w for w in re.findall(r"\w+", which) if w not in ("the", "to", "my", "reminder", "a")]
        matches = [r for r in items if words and all(w in r["text"].lower() for w in words)]
        if len(matches) == 1:
            return matches[0]
        if not matches:
            raise ReminderError(f"I can't find a reminder matching '{which}'")
        raise ReminderError("More than one reminder matches: " +
                            "; ".join(f"[{r['id']}] {r['text']}" for r in matches[:5]))

    def cancel(self, reminder_id: str) -> Dict:
        with self._lock:
            items = self._load()
            for r in items:
                if r["id"] == reminder_id and r.get("status") == "pending":
                    items.remove(r)
                    self._save(items)
                    return r
        raise ReminderError("That reminder no longer exists")

    def snooze(self, reminder_id: str, minutes: int) -> Dict:
        """Push a reminder (pending or already said) to now + minutes."""
        now = _now()
        with self._lock:
            items = self._load()
            for r in items:
                if r["id"] == reminder_id:
                    r["due"] = (now + timedelta(minutes=minutes)).isoformat()
                    r["status"], r["fired_at"] = "pending", None
                    self._save(items)
                    return r
        raise ReminderError("That reminder no longer exists")

    def last_fired(self) -> Optional[Dict]:
        with self._lock:
            fired = [r for r in self._load() if r.get("status") == "fired"]
        return max(fired, key=lambda r: r.get("fired_at") or "", default=None)

    def claim_due(self, now: Optional[datetime] = None) -> List[Dict]:
        """
        The reminders that are due now, marked as said (and saved) in the same
        step, so the server and the terminal never both say the same one.
        """
        now = now or _now()
        with self._lock:
            items = self._load()
            due = [r for r in items
                   if r.get("status") == "pending" and datetime.fromisoformat(r["due"]) <= now]
            if not due:
                return []
            for r in due:
                r["status"], r["fired_at"] = "fired", now.isoformat()
            self._save(self._prune(items, now))
        return sorted(due, key=lambda r: r["due"])


def announcement(reminder: Dict, now: Optional[datetime] = None) -> str:
    """What SAKI says when a reminder is due."""
    now = now or _now()
    due = datetime.fromisoformat(reminder["due"])
    text = reminder["text"].rstrip(".!")
    if (now - due).total_seconds() > LATE_AFTER_SECONDS:
        return f"Sorry, I missed this one ({_fmt(due, now)}): {text}!"
    return f"Hey, reminder: {text}!"


# ---------------------------------------------------------------------- #
# The tools the chat model sees (same format as pc_control.ACTIONS)
# ---------------------------------------------------------------------- #

def _int(value, name: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ReminderError(f"'{name}' must be a number")
    value = int(round(value))
    if not low <= value <= high:
        raise ReminderError(f"'{name}' must be between {low} and {high}")
    return value


def _set(store: ReminderStore, args: Dict) -> str:
    text = args.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ReminderError("Missing 'text'")
    if args.get("in_minutes") is not None:
        due = _now() + timedelta(minutes=_int(args["in_minutes"], "in_minutes", 1, MAX_DAYS_AHEAD * 24 * 60))
    elif isinstance(args.get("at"), str) and args["at"].strip():
        due = parse_time(args["at"][:40])
    else:
        raise ReminderError("Say when: 'in_minutes' or 'at'")
    r = store.add(text, due)
    return f"Reminder set for {_fmt(datetime.fromisoformat(r['due']))}: {r['text']} [id {r['id']}]"


def _list(store: ReminderStore, args: Dict) -> str:
    items = store.pending()
    if not items:
        return "No reminders set."
    return "Reminders: " + "; ".join(
        f"[{r['id']}] {_fmt(datetime.fromisoformat(r['due']))}: {r['text']}" for r in items[:20])


def _which(args: Dict) -> str:
    which = args.get("which")
    if not isinstance(which, str) or not which.strip():
        raise ReminderError("Missing 'which' (an id from list_reminders, or words from the reminder)")
    return which[:MAX_TEXT]


def _cancel(store: ReminderStore, args: Dict) -> str:
    r = store.cancel(store.find(_which(args))["id"])
    return f"Cancelled the reminder: {r['text']}"


def _snooze(store: ReminderStore, args: Dict) -> str:
    minutes = SNOOZE_DEFAULT_MINUTES if args.get("minutes") is None else _int(args["minutes"], "minutes", 1, 24 * 60)
    which = args.get("which")
    if isinstance(which, str) and which.strip():
        target = store.find(which[:MAX_TEXT], include_fired=True)
    else:
        target = store.last_fired()
        if target is None:
            raise ReminderError("There's no reminder I just said to snooze; say which one")
    r = store.snooze(target["id"], minutes)
    return f"Snoozed for {minutes} min, I'll remind you at {_fmt(datetime.fromisoformat(r['due']))}: {r['text']}"


def _params(props: dict, required: List[str]) -> dict:
    return {"type": "object", "properties": props, "required": required, "additionalProperties": False}


@dataclass
class Tool:
    run: Callable[[ReminderStore, Dict], str]
    description: str
    parameters: dict = field(default_factory=lambda: {"type": "object", "properties": {}})


_WHICH = {"which": {"type": "string",
                    "description": "The reminder's id from list_reminders, or words from its text"}}

TOOLS: Dict[str, Tool] = {
    "set_reminder": Tool(_set, "Remind the user about something later. Give in_minutes OR at.", _params({
        "text": {"type": "string", "description": "What to remind them about, short, e.g. 'drink water'"},
        "in_minutes": {"type": "integer", "minimum": 1, "description": "Minutes from now (e.g. 20; 2 hours = 120)"},
        "at": {"type": "string", "description": "Local date and time, 'YYYY-MM-DD HH:MM' (24h), using the current date/time you know"},
    }, ["text"])),
    "list_reminders": Tool(_list, "List the reminders that are still waiting."),
    "cancel_reminder": Tool(_cancel, "Cancel (delete) a reminder that hasn't happened yet.", _params(_WHICH, ["which"])),
    "snooze_reminder": Tool(_snooze, "Snooze a reminder: remind again in some minutes (default 10). "
                                     "Without 'which' it snoozes the reminder you just said.", _params({
        **_WHICH, "minutes": {"type": "integer", "minimum": 1, "maximum": 1440}}, [])),
}

TOOL_NAMES = frozenset(TOOLS)


def tool_specs() -> List[dict]:
    return [{"type": "function", "function": {"name": name, "description": t.description,
                                               "parameters": t.parameters}}
            for name, t in TOOLS.items()]


def run(store: ReminderStore, name: str, args: object) -> str:
    """Run one reminder tool -> a short result sentence. Raises ReminderError for user-facing problems."""
    if name not in TOOLS:
        raise ReminderError(f"Unknown reminder tool '{name}'")
    if not isinstance(args, dict):
        raise ReminderError("Bad parameters")
    return TOOLS[name].run(store, args)


# Words that suggest a reminder request (English + Hinglish). Like
# pc_control.wants_pc_action: the tool list costs tokens, so it is only sent
# when a message looks like this (or right after a reminder was set or said).
_REMINDER_WORDS = re.compile(
    r"\b(remind\w*|reminder\w*|alarm\w*|timer\w*|snooze\w*|"
    r"yaad\s+dila\w*|yaad\s+kara\w*|don'?t\s+let\s+me\s+forget|ping\s+me|wake\s+me|alert\s+me|"
    r"in\s+\d+\s*(min\w*|hours?|hrs?|ghant\w*))\b",
    re.IGNORECASE)


def wants_reminder(text: str) -> bool:
    return bool(_REMINDER_WORDS.search(text or ""))
