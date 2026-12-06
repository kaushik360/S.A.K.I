"""
Expressions SAKI picks herself.

The model starts every reply with one mood tag, e.g. "[happy] Nice, you did it!".
split_mood() takes the tag off: the text that is shown, spoken, saved in the
history and used for memories never contains it; the mood goes to the avatar
separately (the "mood" field of assistant_message), which shows it on her face.

The moods are the VRM preset expressions every VRoid model has.
"""
import re
from typing import Optional, Tuple

MOODS = ("happy", "sad", "angry", "surprised", "relaxed", "neutral")

# Other words the model sometimes uses instead of the exact names.
ALIASES = {
    "joy": "happy", "excited": "happy", "laugh": "happy", "laughing": "happy", "playful": "happy",
    "cheerful": "happy", "proud": "happy", "smile": "happy", "smiling": "happy", "teasing": "happy",
    "worried": "sad", "sorry": "sad", "upset": "sad", "concerned": "sad", "disappointed": "sad",
    "annoyed": "angry", "mad": "angry", "grumpy": "angry", "pouting": "angry", "frustrated": "angry",
    "shocked": "surprised", "amazed": "surprised", "wow": "surprised", "curious": "surprised",
    "calm": "relaxed", "gentle": "relaxed", "warm": "relaxed", "caring": "relaxed", "soft": "relaxed",
    "sleepy": "relaxed", "content": "relaxed",
    "thinking": "neutral", "serious": "neutral", "normal": "neutral",
}

MOOD_PROMPT = (
    "FACE: Start every reply with exactly one tag for the face your avatar shows "
    "while you say it: [happy], [sad], [angry], [surprised], [relaxed] or [neutral]. "
    "Pick what fits the moment (happy for fun or good news, sad for bad news or "
    "sympathy, angry only for playful pouting, surprised for something unexpected, "
    "relaxed for calm or caring talk, neutral for plain facts). The tag is never "
    "read out or shown; don't mention it, and don't use it anywhere else in the reply."
)

# A tag at the very start, possibly after spaces or markdown asterisks:
# "[happy]", "[Mood: happy]", "**[happy]**".
_LEADING = re.compile(r"^\s*\**\s*\[\s*(?:mood\s*[:=]\s*)?([a-zA-Z]+)\s*\]\s*\**\s*", re.IGNORECASE)
# A stray tag anywhere else (only known mood words, so "[1]" or "[link]" stay).
_WORDS = "|".join(sorted(set(MOODS) | set(ALIASES), key=len, reverse=True))
_STRAY = re.compile(r"\s*\[\s*(?:mood\s*[:=]\s*)?(?:" + _WORDS + r")\s*\]", re.IGNORECASE)


def normalize(word: str) -> Optional[str]:
    word = (word or "").strip().lower()
    if word in MOODS:
        return word
    return ALIASES.get(word)


def split_mood(text: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """(mood or None, text without mood tags). None/empty text comes back unchanged."""
    if not text:
        return None, text
    mood = None
    match = _LEADING.match(text)
    if match and normalize(match.group(1)):
        mood = normalize(match.group(1))
        text = text[match.end():]
    text = _STRAY.sub("", text).strip()
    return mood, text


class Reply(str):
    """A reply's text (tag removed) that also remembers the mood she picked (.mood)."""
    mood: Optional[str] = None


def to_reply(text: Optional[str]):
    """Model output -> Reply with .mood (None/empty stays as it is)."""
    mood, clean = split_mood(text)
    if not clean:
        return clean
    reply = Reply(clean)
    reply.mood = mood
    return reply
