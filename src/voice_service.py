"""
Voice Service - speech for the web server (no speakers, no keyboard).

voice_handler.py is built for the TERMINAL: it plays sound through this
computer's speakers (pygame) and records while you hold V (keyboard).
A web server can't do either: the person is in a browser. So here:

  - TextToSpeech  turns text into MP3 bytes; the server sends them to the
                  browser, which plays them.
  - SpeechToText  receives a recording made in the browser and turns it
                  into text with Groq Whisper.

Both use the same settings (.env / config.py) as the terminal voice.
"""

from typing import List, Optional

from config import Config
from voice_text import clean_text, limit_length, split_into_chunks


# The first piece is kept short: SAKI can't start talking until it has been
# converted, and converting ~300 characters took ~4.5 s in testing.
FIRST_PIECE_MAX = 120

# Whisper doesn't know the name "SAKI" (it heard "Socky"). A short prompt
# with the expected vocabulary makes it spell names correctly. (The text lives
# in config.py because the Hinglish setting changes it.)
STT_PROMPT = Config.STT_PROMPT


def prepare_speech(text: str) -> List[str]:
    """Reply text -> list of short, speakable pieces (same rules as the terminal)."""
    cleaned = limit_length(clean_text(text), Config.VOICE_MAX_CHARS)
    if not cleaned:
        return []
    pieces = split_into_chunks(cleaned, max_len=300)
    if len(pieces[0]) > FIRST_PIECE_MAX:
        pieces[:1] = split_into_chunks(pieces[0], max_len=FIRST_PIECE_MAX)
    return pieces


class TextToSpeech:
    """Fish Audio text-to-speech. Only created when FISH_API_KEY is set."""

    def __init__(self):
        from fishaudio import FishAudio  # imported here so the server runs without it
        self.client = FishAudio(api_key=Config.FISH_API_KEY)
        self.voice_id = Config.FISH_VOICE_ID or None
        self.model = Config.FISH_TTS_MODEL

    def synthesize(self, text: str) -> bytes:
        """Text -> MP3 audio bytes. Blocking network call (~1 s)."""
        params = {"text": text, "model": self.model, "format": "mp3"}
        if self.voice_id:
            params["reference_id"] = self.voice_id
        return self.client.tts.convert(**params)


class SpeechToText:
    """Groq Whisper speech-to-text (uses the same GROQ_API_KEY as chat)."""

    def __init__(self):
        from groq import Groq
        self.client = Groq(api_key=Config.GROQ_API_KEY)

    @staticmethod
    def guess_extension(audio: bytes) -> Optional[str]:
        """
        Work out the audio format from its first bytes ("magic numbers").
        Browsers record different formats (Chrome: webm, Firefox: ogg,
        Safari: mp4), and Whisper uses the file extension to decode it.
        Returns None for data that isn't a known audio format.
        """
        if audio.startswith(b"\x1a\x45\xdf\xa3"):
            return "webm"
        if audio.startswith(b"OggS"):
            return "ogg"
        if audio[4:8] == b"ftyp":
            return "mp4"
        if audio.startswith(b"RIFF") and audio[8:12] == b"WAVE":
            return "wav"
        if audio.startswith(b"ID3") or audio[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
            return "mp3"
        return None

    def transcribe(self, audio: bytes, extension: str) -> Optional[str]:
        """Audio bytes -> text (or None if nothing was understood). Blocking (~1 s)."""
        params = {
            "file": (f"speech.{extension}", audio),
            "model": Config.STT_MODEL,
            "response_format": "text",
            "prompt": STT_PROMPT,
        }
        if Config.STT_LANGUAGE:
            params["language"] = Config.STT_LANGUAGE

        result = self.client.audio.transcriptions.create(**params)
        transcript = result.strip() if isinstance(result, str) else result.text.strip()
        return transcript or None
