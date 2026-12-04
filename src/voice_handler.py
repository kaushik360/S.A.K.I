"""
Voice Handler - Text-to-speech and speech-to-text
TTS via Fish Audio API, STT via Groq Whisper API
"""

import re
import threading
import tempfile
import os
import sys
import io
import queue
import time
from fishaudio import FishAudio
from config import Config
from voice_text import clean_text, limit_length, split_into_chunks

# Try to import pygame for audio playback
try:
    import pygame
    PYGAME_AVAILABLE = True
except ImportError:
    PYGAME_AVAILABLE = False


class VoiceHandler:
    """
    Handles voice input/output for SAKI.
    TTS via Fish Audio API, STT via Groq Whisper API.
    """

    SILENCE_THRESHOLD = 500

    def __init__(self):
        self.client   = FishAudio(api_key=Config.FISH_API_KEY)
        self.voice_id = Config.FISH_VOICE_ID if Config.FISH_VOICE_ID else None
        self.model    = Config.FISH_TTS_MODEL

        self.groq_client = None

        self.speech_queue    = queue.Queue()
        self.worker_thread   = None
        self.worker_running  = False
        self.currently_playing = False
        self.prefetch_thread = None
        self._stop_requested = False

        self.pygame_ready = False
        if PYGAME_AVAILABLE:
            try:
                pygame.mixer.init(frequency=44100, size=-16, channels=2, buffer=2048)
                pygame.mixer.music.set_volume(1.0)
                self.pygame_ready = True
            except Exception as e:
                print(f"⚠️  pygame mixer init failed: {e}")

        if not self.pygame_ready:
            print("⚠️  Voice playback needs pygame: pip install pygame")
        else:
            self.worker_running = True
            self.worker_thread  = threading.Thread(target=self._worker, daemon=False)
            self.worker_thread.start()
            print("🎙️  Voice Handler initialized with Fish Audio")
            if self.voice_id:
                print(f"   Using voice ID: {self.voice_id[:16]}...")

    # ------------------------------------------------------------------ #
    # TTS
    # ------------------------------------------------------------------ #

    def speak(self, text: str):
        if not self.pygame_ready:
            return

        cleaned = self._clean_text(text)
        if not cleaned:
            return

        if Config.VOICE_MAX_CHARS > 0 and len(cleaned) > Config.VOICE_MAX_CHARS:
            cleaned = limit_length(cleaned, Config.VOICE_MAX_CHARS)
            print(f"🔇 Long reply: speaking the first {len(cleaned)} characters")

        chunks = self._split_into_chunks(cleaned, max_len=300)

        def prefetch_audio():
            for i, chunk_text in enumerate(chunks):
                if self._stop_requested:
                    return
                try:
                    tts_params = {"text": chunk_text, "model": self.model}
                    if self.voice_id:
                        tts_params["reference_id"] = self.voice_id
                    audio_bytes = self.client.tts.convert(**tts_params)
                    if self._stop_requested:
                        return
                    self.speech_queue.put((i, len(chunks), chunk_text, audio_bytes))
                except Exception as e:
                    print(f"⚠️  TTS generation failed for chunk {i + 1}: {e}")

        self._stop_requested = False
        self.prefetch_thread = threading.Thread(target=prefetch_audio, daemon=True)
        self.prefetch_thread.start()

    def stop(self):
        """Stop playback and cancel any pending prefetch."""
        if not self.pygame_ready:
            return

        self._stop_requested = True

        while not self.speech_queue.empty():
            try:
                self.speech_queue.get_nowait()
            except queue.Empty:
                break

        try:
            pygame.mixer.music.stop()
            pygame.mixer.music.unload()
        except Exception:
            pass

        self.currently_playing = False

    def wait_until_done(self, timeout=None):
        if not self.pygame_ready:
            return

        start_time = time.time()

        if self.prefetch_thread and self.prefetch_thread.is_alive():
            remaining = (timeout - (time.time() - start_time)) if timeout else None
            self.prefetch_thread.join(timeout=remaining or 5)

        while not self.speech_queue.empty():
            if timeout and (time.time() - start_time) > timeout:
                return
            time.sleep(0.1)

        while self.currently_playing:
            if timeout and (time.time() - start_time) > timeout:
                return
            time.sleep(0.1)

    def _worker(self):
        while self.worker_running:
            try:
                try:
                    chunk_num, total_chunks, text, audio_bytes = self.speech_queue.get(timeout=0.5)
                except queue.Empty:
                    continue
                self._play_audio(chunk_num, total_chunks, text, audio_bytes)
                self.speech_queue.task_done()
            except Exception as e:
                print(f"⚠️  Voice playback failed: {e}")
                self.currently_playing = False

    def _play_audio(self, chunk_num, total_chunks, text, audio_bytes):
        try:
            self.currently_playing = True

            if Config.VOICE_DEBUG:
                print(f"🎙️  Chunk {chunk_num+1}/{total_chunks}: {len(text)} chars")

            start_time = time.time()
            use_temp_file  = False
            temp_file_path = None

            try:
                audio_stream = io.BytesIO(audio_bytes)
                pygame.mixer.music.load(audio_stream, "mp3")
                pygame.mixer.music.play()
                time.sleep(0.05)
                if not pygame.mixer.music.get_busy():
                    pygame.mixer.music.stop()
                    pygame.mixer.music.unload()
                    raise Exception("BytesIO load failed")
            except Exception:
                use_temp_file = True
                tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.mp3')
                tmp.write(audio_bytes)
                tmp.flush()
                tmp.close()
                temp_file_path = tmp.name
                time.sleep(0.01)
                pygame.mixer.music.load(temp_file_path)
                pygame.mixer.music.play()

            start_time = time.time()
            pygame.mixer.music.play()
            clock = pygame.time.Clock()
            while pygame.mixer.music.get_busy():
                clock.tick(20)
                if (time.time() - start_time) > 120:
                    break

            pygame.mixer.music.unload()
            if use_temp_file and temp_file_path:
                try:
                    os.unlink(temp_file_path)
                except Exception:
                    pass

            self.currently_playing = False

        except Exception as e:
            print(f"⚠️  Voice playback failed: {e}")
            self.currently_playing = False

    # ------------------------------------------------------------------ #
    # STT helpers
    # ------------------------------------------------------------------ #

    def _transcribe(self, audio_data, sample_rate: int, channels: int):
        """Convert raw numpy audio to text via Groq Whisper."""
        import numpy as np
        import wave

        wav_buffer = io.BytesIO()
        with wave.open(wav_buffer, 'wb') as wf:
            wf.setnchannels(channels)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(audio_data.tobytes())

        transcribe_params = {
            "file": ("audio.wav", wav_buffer.getvalue()),
            "model": Config.STT_MODEL,
            "response_format": "text"
        }
        if Config.STT_LANGUAGE:
            transcribe_params["language"] = Config.STT_LANGUAGE
        if Config.HINGLISH:
            # Roman-letter hint so Hinglish comes back as "kya haal hai"
            transcribe_params["prompt"] = Config.STT_PROMPT

        result = self.groq_client.audio.transcriptions.create(**transcribe_params)
        transcript = result.strip() if isinstance(result, str) else result.text.strip()
        return transcript or None

    def _init_groq(self):
        if not self.groq_client:
            from groq import Groq
            self.groq_client = Groq(api_key=Config.GROQ_API_KEY)

    # ------------------------------------------------------------------ #
    # Push-to-talk (hold V to record)
    # ------------------------------------------------------------------ #

    def push_to_talk(self):
        """
        Record while V is held down, transcribe on release.
        Returns transcript string or None.
        """
        try:
            import sounddevice as sd
            import numpy as np
            import keyboard

            self._init_groq()
            self.stop()

            print("🔴 Recording... (release V to send)", end='\r', flush=True)

            sample_rate = 16000
            channels    = 1
            recording   = []
            rec_active  = threading.Event()
            rec_active.set()

            def audio_callback(indata, frames, time_info, status):
                if rec_active.is_set():
                    recording.append(indata.copy())

            stream = sd.InputStream(
                samplerate=sample_rate,
                channels=channels,
                callback=audio_callback,
                dtype=np.int16
            )
            stream.start()

            start = time.time()
            while keyboard.is_pressed('v'):
                if time.time() - start >= Config.STT_MAX_SECONDS:
                    print(f"\n⏱️  Auto-stopped at {Config.STT_MAX_SECONDS}s", flush=True)
                    break
                time.sleep(0.02)

            rec_active.clear()
            stream.stop()
            stream.close()

            # Clear recording line
            print(' ' * 45, end='\r', flush=True)

            if not recording:
                print("⚠️  No audio captured", flush=True)
                return None

            audio_data = np.concatenate(recording, axis=0)

            if len(audio_data) / sample_rate < 0.3:
                print("⚠️  Too short — hold V a bit longer", flush=True)
                return None

            rms = np.sqrt(np.mean(audio_data.astype(np.float32) ** 2))
            if rms < self.SILENCE_THRESHOLD:
                print("⚠️  No speech detected (too quiet)", flush=True)
                return None

            print("🔄 Transcribing...", end='\r', flush=True)
            transcript = self._transcribe(audio_data, sample_rate, channels)
            print(' ' * 25, end='\r', flush=True)

            if not transcript:
                print("⚠️  Nothing transcribed", flush=True)
            return transcript

        except ImportError as e:
            print(f"⚠️  Missing dependency: {e}")
            return None
        except OSError as e:
            if "no default input" in str(e).lower():
                print("⚠️  No microphone found")
            else:
                print(f"⚠️  Microphone error: {e}")
            return None
        except Exception as e:
            err = str(e).lower()
            if "rate_limit" in err or "429" in err:
                print("⏳ STT rate limit — try again shortly")
            else:
                print(f"⚠️  STT failed: {e}")
            return None

    # ------------------------------------------------------------------ #
    # Text cleaning & chunking
    # ------------------------------------------------------------------ #

    # The logic now lives in voice_text.py (shared with the web server).
    # These methods are kept so existing callers work unchanged.

    def _clean_text(self, text: str) -> str:
        return clean_text(text)

    def _split_into_chunks(self, text: str, max_len: int = 300) -> list:
        return split_into_chunks(text, max_len)

    def __del__(self):
        if self.worker_running:
            self.worker_running = False
            if self.worker_thread and self.worker_thread.is_alive():
                self.worker_thread.join(timeout=2)
