"""
SAKI Configuration Module

This file loads all configuration settings, especially secret API keys.
It reads from the .env file to keep secrets safe.
"""

from dotenv import load_dotenv
import os
import textwrap

# Load environment variables from .env file
load_dotenv()

class Config:
    """
    Configuration class for SAKI.
    
    This class holds all settings that SAKI needs to run.
    It's organized as a class so we can access settings easily
    from anywhere in the project.
    """
    
    # AI Model Configuration
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")
    MODEL_NAME = "openai/gpt-oss-20b"  # GPT-OSS 20B model (2026 current)
    # Groq's free limits are per model (gpt-oss-20b: 200k tokens a day). When a
    # model's limit is used up, SAKI moves to these (src/groq_fallback.py).
    # Comma-separated; empty = no fallback. gpt-oss-120b has the same features
    # (tools, browser search) and its own allowance.
    FALLBACK_MODELS = [m.strip() for m in os.getenv("FALLBACK_MODELS", "openai/gpt-oss-120b").split(",") if m.strip()]
    
    # Memory search (src/memory_search.py): "semantic" finds memories by meaning
    # with a small local embedding model (CPU, free, downloaded once into
    # data/models/); "keyword" = the old word matching. Falls back to keywords
    # by itself while the model loads or if it can't.
    MEMORY_SEARCH = "keyword" if os.getenv("MEMORY_SEARCH", "semantic").strip().lower() == "keyword" else "semantic"
    MEMORY_EMBED_MODEL = (os.getenv("MEMORY_EMBED_MODEL", "").strip()
                          or "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
    # How far above the typical memory a memory must score to count (higher = stricter).
    MEMORY_MIN_GAP = float(os.getenv("MEMORY_MIN_GAP", "0.15"))
    MEMORY_LIMIT = 5             # at most this many memories per message

    # Token budgets for reasoning model (gpt-oss-20b uses reasoning tokens)
    CHAT_MAX_TOKENS = 2000
    EXTRACTION_MAX_TOKENS = 1500
    
    # Voice Configuration (Fish Audio API)
    FISH_API_KEY = os.getenv("FISH_API_KEY")
    FISH_VOICE_ID = os.getenv("FISH_VOICE_ID", "")
    FISH_TTS_MODEL = os.getenv("FISH_TTS_MODEL", "s2.1-pro-free")
    VOICE_ENABLED_DEFAULT = False
    VOICE_MAX_CHARS = int(os.getenv("VOICE_MAX_CHARS", "2000"))  # 0 = unlimited
    VOICE_DEBUG = os.getenv("VOICE_DEBUG", "").lower() in ("true", "1", "yes")
    
    # Language: "en" (default) or "hinglish" (Hindi + English mixed, written in
    # Roman letters: "Kaise ho? Aaj ka plan kya hai?"). Set SAKI_LANGUAGE in .env.
    SAKI_LANGUAGE = os.getenv("SAKI_LANGUAGE", "en").strip().lower()
    HINGLISH = SAKI_LANGUAGE == "hinglish"          # your speech input (STT)
    # The language of her replies (and so her voice). Defaults to SAKI_LANGUAGE;
    # SAKI_REPLY_LANGUAGE=en keeps Hinglish speech input but makes her answer in English.
    SAKI_REPLY_LANGUAGE = os.getenv("SAKI_REPLY_LANGUAGE", SAKI_LANGUAGE).strip().lower()
    HINGLISH_REPLIES = SAKI_REPLY_LANGUAGE == "hinglish"

    # Speech-to-Text Configuration (Groq Whisper API)
    STT_MODEL = "whisper-large-v3-turbo"
    # Hinglish switches between two languages mid-sentence, so Whisper must be
    # free to detect the language itself: a forced language would mangle the
    # other half. Otherwise: "en" by default (empty string = auto-detect).
    STT_LANGUAGE = "" if HINGLISH else os.getenv("STT_LANGUAGE", "en")
    STT_MAX_SECONDS = 60
    # A hint for Whisper about names and spelling. The Hinglish one is written in
    # Roman letters on purpose: Whisper copies the style of its prompt, so this
    # makes it answer "kya haal hai" instead of Devanagari.
    STT_PROMPT = (
        "Yaar SAKI, aaj ka plan kya hai? Mujhe meeting ke liye ready hona hai, "
        "thoda help kar do. SAKI is my personal AI companion."
        if HINGLISH else
        "The user is talking to SAKI, their personal AI companion."
    )
    
    # Vision (camera) - a vision model on Groq looks at camera frames for SAKI
    # (see src/vision.py). Empty VISION_MODEL in .env turns vision off.
    VISION_MODEL = os.getenv("VISION_MODEL", "qwen/qwen3.8-27b").strip()
    VISION_MAX_TOKENS = 1000   # generous, in case the model thinks before answering
    # Live mode (camera watching continuously). The browser only sends a frame
    # when the picture changed; the server also allows at most one glance per
    # LIVE_MIN_SECONDS, and pauses live mode when fewer than LIVE_RESERVE
    # requests are left for today (kept for questions). Groq's free tier
    # allowed this model 1000 requests/day and 8000 tokens/minute (Dec 2026).
    LIVE_MIN_SECONDS = 10
    LIVE_RESERVE = 100

    # PC control (src/pc_control.py): open/close apps, browser tabs, volume,
    # media, folders, power. PC_CONTROL=off in .env turns it off.
    PC_CONTROL = os.getenv("PC_CONTROL", "on").strip().lower() not in ("off", "false", "0", "no")
    # How long a Yes/No card for a risky action stays valid.
    ACTION_CONFIRM_SECONDS = 120

    # Web lookup (src/web_lookup.py): SAKI searches the web herself for current
    # facts (news, prices, scores, weather...) with Groq's built-in browser
    # search, same key. WEB_LOOKUP=off in .env turns it off. One lookup reads
    # ~5k tokens of search results (counts against Groq's per-minute limit).
    WEB_LOOKUP = os.getenv("WEB_LOOKUP", "on").strip().lower() not in ("off", "false", "0", "no")
    # Must be a Groq model with browser_search (openai/gpt-oss-20b or -120b).
    WEB_LOOKUP_MODEL = os.getenv("WEB_LOOKUP_MODEL", "openai/gpt-oss-20b").strip()
    WEB_LOOKUP_MAX_TOKENS = 3000

    # Pick up where you left off (src/last_conversation.py): the conversation
    # is auto-saved after every reply and continued when you reconnect, unless
    # it's older than RESUME_MAX_HOURS. RESUME_CONVERSATION=off = always fresh.
    RESUME_CONVERSATION = os.getenv("RESUME_CONVERSATION", "on").strip().lower() not in ("off", "false", "0", "no")
    RESUME_MAX_HOURS = 24

    # Google Calendar + Gmail, read-only (src/google_services.py, setup in
    # docs/GOOGLE_SETUP.md). Only used once connected; GOOGLE=off = never.
    GOOGLE = os.getenv("GOOGLE", "on").strip().lower() not in ("off", "false", "0", "no")

    # Morning briefing (src/briefing.py): weather + news (one web lookup),
    # today's reminders, calendar and unread mail. Said by her morning check-in
    # and when you ask ("good morning", "what's my day?"). BRIEFING=off = never.
    BRIEFING = os.getenv("BRIEFING", "on").strip().lower() not in ("off", "false", "0", "no")
    BRIEFING_CITY = os.getenv("BRIEFING_CITY", "").strip()        # for the weather; empty = no weather
    BRIEFING_NEWS = os.getenv("BRIEFING_NEWS", "India").strip()   # whose headlines; empty = no news

    # Desktop app: SAKI comments now and then on the app you switch to
    # (opt-in in her menu; only the window title and app name are sent).
    # At most one comment per COMMENT_MIN_SECONDS per connection.
    COMMENT_MIN_SECONDS = 180

    # Reminders (src/reminders.py): always on; due reminders are checked
    # every REMINDER_CHECK_SECONDS (saved in data/reminders.json).
    REMINDER_CHECK_SECONDS = 5
    # How long, after a reminder or check-in, SAKI's next replies still know
    # what she said on her own (so "snooze it" / "yes, it went well" make sense).
    PROACTIVE_CONTEXT_MINUTES = 30

    # Check-ins (src/proactive.py): SAKI starts a short chat on her own now
    # and then. PROACTIVE=off in .env turns check-ins off (reminders still work).
    PROACTIVE = os.getenv("PROACTIVE", "on").strip().lower() not in ("off", "false", "0", "no")
    # Quiet hours "23-8" = no check-ins from 11 PM to 8 AM ("0-0" = none).
    _quiet = os.getenv("CHECKIN_QUIET_HOURS", "23-8").replace(" ", "").split("-")
    try:
        CHECKIN_QUIET_START, CHECKIN_QUIET_END = int(_quiet[0]) % 24, int(_quiet[1]) % 24
    except (ValueError, IndexError):
        CHECKIN_QUIET_START, CHECKIN_QUIET_END = 23, 8
    CHECKIN_IDLE_MINUTES = float(os.getenv("CHECKIN_IDLE_MINUTES", "120"))      # quiet this long -> check in
    CHECKIN_MIN_GAP_MINUTES = float(os.getenv("CHECKIN_MIN_GAP_MINUTES", "180"))  # between two check-ins
    CHECKIN_MAX_PER_DAY = int(os.getenv("CHECKIN_MAX_PER_DAY", "3"))
    # The good-morning hello: first visit between these hours (if you haven't chatted yet today).
    CHECKIN_MORNING_START = 6
    CHECKIN_MORNING_END = 11

    # SAKI Personality
    SAKI_NAME = "SAKI"
    SYSTEM_PROMPT = textwrap.dedent("""
        You are SAKI, a personal AI companion. You are helpful, 
        friendly, and slightly humorous. You provide accurate information while 
        maintaining a casual, approachable personality.
        
        IMPORTANT: You have access to a long-term memory system. When relevant information 
        about the user is provided in your context, use it naturally in your responses. 
        If asked what you remember or know about the user, reference the specific 
        information provided in the "Relevant Information About User" section if present.
    """).strip()

    if HINGLISH and not HINGLISH_REPLIES:
        SYSTEM_PROMPT += "\n\n" + textwrap.dedent("""
            LANGUAGE: The user often talks in Hinglish (Hindi mixed with English, in
            Roman letters). Understand it, but always reply in English.
        """).strip()

    if HINGLISH_REPLIES:
        SYSTEM_PROMPT += "\n\n" + textwrap.dedent("""
            LANGUAGE: Talk to the user in Hinglish: natural Hindi mixed with English,
            the way friends chat in India. Always write it in Roman (English) letters,
            never in Devanagari, for example "Haan bilkul, main help karti hoon. Pehle
            batao, kya chahiye?". Keep technical words in English. If the user writes
            in plain English, you may answer with a lighter Hinglish mix. Keep
            sentences short and easy to speak aloud.
        """).strip()

    # Conversation Settings
    MAX_HISTORY = 10  # Keep exactly 10 messages for context
    
    # Validate that API key exists
    @staticmethod
    def validate():
        """
        Check if all required configuration is present.
        If something is missing, tell the user clearly.
        """
        if not Config.GROQ_API_KEY:
            raise ValueError(
                "❌ GROQ_API_KEY not found!\n"
                "Please create a .env file with your API key.\n"
                "See .env.example for the template."
            )
        print("✅ Configuration loaded successfully!")

# Run validation when this file is imported
if __name__ == "__main__":
    Config.validate()
    print(f"🤖 SAKI configured with model: {Config.MODEL_NAME}")
