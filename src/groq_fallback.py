"""
Groq's free limits, handled: when a model's limit is used up, try another.

Groq's free tier limits each MODEL separately, per minute and per day
(e.g. openai/gpt-oss-20b: 200k tokens a day). When SAKI's model hits its
limit, create() retries the same request on Config.FALLBACK_MODELS (by
default openai/gpt-oss-120b: same features, its own allowance), and remembers
until when the first model is blocked, so the next messages go straight to
the fallback instead of failing first.

If every model is out, the error is raised as usual and friendly() turns it
into a message the user can act on ("free daily limit used up, try again in
about 7 minutes") instead of "SAKI couldn't produce a reply".
"""
import re
import threading
import time
from typing import Dict, Optional

from config import Config

_blocked: Dict[str, float] = {}      # model -> time.monotonic() when it may work again
_lock = threading.Lock()


def is_rate_limit(error: Exception) -> bool:
    return getattr(error, "status_code", None) == 429 or "rate_limit" in str(error)


def retry_seconds(error: Exception) -> Optional[float]:
    """Groq says 'Please try again in 6m33.984s' (or '1h2m', '12.5s', '350ms')."""
    match = re.search(r"try again in ((?:\d+h)?(?:\d+m(?!s))?(?:[\d.]+s)?(?:\d+ms)?)", str(error))
    if not match or not match.group(1):
        return None
    seconds = 0.0
    for value, unit in re.findall(r"([\d.]+)(h|ms|m|s)", match.group(1)):
        seconds += float(value) * {"h": 3600, "m": 60, "s": 1, "ms": 0.001}[unit]
    return seconds or None


def is_daily(error: Exception) -> bool:
    text = str(error)
    return "per day" in text or "(TPD)" in text or "(RPD)" in text


def create(client, **request):
    """client.chat.completions.create(**request), moving to a fallback model on a rate limit."""
    first = request["model"]
    models = [first] + [m for m in Config.FALLBACK_MODELS if m != first]
    last_error = None
    for i, model in enumerate(models):
        with _lock:
            blocked = _blocked.get(model, 0) > time.monotonic()
        if blocked and i < len(models) - 1:
            continue                       # known to be out: don't waste a call
        try:
            response = client.chat.completions.create(**{**request, "model": model})
        except Exception as e:
            if not is_rate_limit(e):
                raise
            last_error = e
            wait = retry_seconds(e) or (600 if is_daily(e) else 30)
            with _lock:
                _blocked[model] = time.monotonic() + wait
            if i < len(models) - 1:
                print(f"[groq] {model} hit Groq's {'daily' if is_daily(e) else 'per-minute'} limit; "
                      f"trying {models[i + 1]}")
            continue
        with _lock:
            _blocked.pop(model, None)
        return response
    raise last_error


def friendly(error: Exception) -> str:
    """What to tell the user when the AI call failed."""
    if is_rate_limit(error):
        wait = retry_seconds(error)
        if is_daily(error):
            when = f" Try again in about {max(1, round(wait / 60))} minutes." if wait else " Try again later."
            return "Groq's free daily limit for SAKI's AI is used up." + when
        return "Groq is busy for a moment (per-minute limit). Try again in a few seconds."
    if "401" in str(error) or "invalid_api_key" in str(error):
        return "The GROQ_API_KEY in .env isn't accepted by Groq."
    return "Couldn't reach SAKI's AI (Groq). Check the internet connection and try again."
