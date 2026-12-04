"""
Vision - SAKI's eyes (camera snapshots from the browser).

HOW IT WORKS
------------
SAKI's chat model (gpt-oss) can only read text. So seeing is a two-step job:

  1. LOOK:   a vision model on Groq (Config.VISION_MODEL) gets the camera
             frame AND what the user just said, and writes a few short notes
             about what is RELEVANT to that message (not a full description
             of the room - that is what made the "AI waifu vision" video feel
             like spyware).
  2. REPLY:  SAKI's normal chat model answers, with those notes added to its
             system prompt. Her personality, memories and Hinglish stay the same.

WHEN SHE LOOKS
--------------
The browser attaches the current camera frame whenever the camera is on.
SAKI only actually looks when:
  - the user pressed the Look button (look=True), or
  - the message is about seeing ("what am I holding?", "how do I look?",
    "dekho", ...) - see wants_to_look().
Every other message ignores the frame: no extra cost, no extra delay.

PRIVACY
-------
Frames are only held in memory for the length of one request. They are never
written to disk, never put in the conversation history (so never in saved
conversations), and the notes are kept out of long-term memory extraction.
"""

import base64
import re
from typing import Optional, Tuple

from config import Config


# A 768px JPEG from the browser is ~50-120 KB. 3 MB leaves lots of room.
MAX_IMAGE_BYTES = 3 * 1024 * 1024

# Phrases that mean "use your eyes". Matched case-insensitively as whole words.
# English + Hinglish (Roman letters), since SAKI can run in Hinglish mode.
_LOOK_PATTERNS = [
    # not "looking forward to", "see you", "let's see"
    r"\blook(ing)?\b(?! forward)", r"(?<!let's )(?<!lets )\bsee\b(?! (you|ya|u)\b)",
    r"\bseeing\b",
    r"\bholding\b", r"\bwearing\b", r"\bin my hand\b", r"\bshow(ing)? you\b",
    r"\bwhat('?s| is) (this|that)\b", r"\bwho('?s| is) (this|that)\b",
    r"\bhow do i look\b", r"\bdo i look\b", r"\bmy (face|outfit|shirt|hair|room|desk)\b",
    r"\bcamera\b", r"\bpicture\b", r"\bphoto\b", r"\bin front of me\b", r"\bbehind me\b",
    r"\b(my|the|this) screen\b", r"\bwhat do you notice\b",
    r"\bcolou?r is\b", r"\bread (this|that)\b",
    # Hinglish
    r"\bdekh(o|na|ke|kar|ti|ta|iye)?\b", r"\bdikh(a|ta|ti|e|raha|rahi)?\b",
    r"\bdikha(o|ya|na|u|un)?\b", r"\bkaisa lag\b", r"\bkaisi lag\b", r"\bkaise lag\b",
    r"\b(ye|yeh|isko|isse) kya\b", r"\bkya (hai|h) (ye|yeh)\b", r"\bpehn(a|e|i)\b",
    r"\bhaath (me|mein)\b",
]
_LOOK_RE = re.compile("|".join(_LOOK_PATTERNS), re.IGNORECASE)


def wants_to_look(text: str) -> bool:
    """Does this message ask SAKI to use her eyes? (Only used when the camera is on.)"""
    return bool(_LOOK_RE.search(text or ""))


def decode_image(data: object) -> Tuple[Optional[bytes], Optional[str]]:
    """
    Browser image (base64 or a data: URL) -> (bytes, mime type).
    Returns (None, None) for anything that isn't a reasonably sized JPEG/PNG/WebP,
    so a bad or huge payload can never reach the vision API.
    """
    if not isinstance(data, str) or not data:
        return None, None
    if data.startswith("data:"):
        data = data.split(",", 1)[-1]
    # base64 is 4/3 the size of the bytes: reject oversized input before decoding
    if len(data) > MAX_IMAGE_BYTES * 4 // 3 + 4:
        return None, None
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, TypeError):
        return None, None
    if raw.startswith(b"\xff\xd8\xff"):
        return raw, "image/jpeg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return raw, "image/png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return raw, "image/webp"
    return None, None


_LOOK_PROMPT = """You are the eyes of SAKI, an AI companion. This is a live frame from the user's webcam.
The user just said: "{message}"

Write short, factual notes (at most 5 bullet points) about what in the image is relevant
to what they said. Mention text you can read, objects, colours, expressions or gestures
only when they matter for the message. If the message isn't about anything specific,
give 2-3 bullets about the main subject only (the person and what they are doing).
Do not describe the room, background or unrelated objects unless asked.
Never guess who a person is, and never guess age, ethnicity or other sensitive traits.
If the image is too dark or blurry to tell, say so. No opinions, no greetings."""


# Live mode: a quick glance every few seconds, not tied to a question.
_GLANCE_PROMPT = """You are the eyes of SAKI, an AI companion. This is a live frame from the user's webcam.
In 2-4 short bullet points, note what the user is doing right now: their expression,
gesture, what they are holding or looking at, and anything that is clearly new or unusual.
Do not describe the room, background or furniture. Never guess who a person is, and never
guess age, ethnicity or other sensitive traits. If nobody is visible, say so in one bullet.
No opinions, no greetings."""


class Vision:
    """The look step. Only created when Config.VISION_MODEL is set."""

    def __init__(self):
        from groq import Groq  # same key and package as chat
        self.client = Groq(api_key=Config.GROQ_API_KEY)
        self.model = Config.VISION_MODEL
        # From Groq's response headers after each look (None = not known yet):
        # how many vision requests are left today, and when that count resets.
        self.remaining_requests: Optional[int] = None
        self.reset_requests: Optional[str] = None

    def look(self, image: bytes, mime: str, message: str) -> Optional[str]:
        """Image + what the user said -> short notes (or None). Blocking (~1 s)."""
        return self._ask(_LOOK_PROMPT.format(message=message[:500]), image, mime)

    def glance(self, image: bytes, mime: str) -> Optional[str]:
        """Live mode: what is the user doing right now? -> short notes (or None)."""
        return self._ask(_GLANCE_PROMPT, image, mime)

    def _ask(self, prompt: str, image: bytes, mime: str) -> Optional[str]:
        b64 = base64.b64encode(image).decode("ascii")
        # with_raw_response gives us the HTTP headers too (Groq's rate-limit counters).
        raw = self.client.chat.completions.with_raw_response.create(
            model=self.model,
            temperature=0.2,
            max_tokens=Config.VISION_MAX_TOKENS,
            messages=[{
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                ],
            }],
        )
        try:
            self.remaining_requests = int(raw.headers.get("x-ratelimit-remaining-requests"))
            self.reset_requests = raw.headers.get("x-ratelimit-reset-requests")
        except (TypeError, ValueError):
            pass
        response = raw.parse()
        notes = response.choices[0].message.content or ""
        # Some models write their reasoning in <think> tags: keep only the answer.
        notes = re.sub(r"<think>.*?</think>", "", notes, flags=re.DOTALL).strip()
        return notes or None
