"""
SAKI API Server - the bridge between the React frontend and SAKI's Python brain.

    React (browser)  <--WebSocket-->  this file (FastAPI)  -->  saki_core.SakiSession
                                                           -->  voice_service (TTS / STT)

Run from the project root:
    python src\\api_server.py

Then:
    http://127.0.0.1:8000/health   -> quick "is it alive?" check
    ws://127.0.0.1:8000/ws         -> chat connection

WHY A WEBSOCKET (and not plain HTTP)?
    HTTP is "ask once, get one answer". A WebSocket is a phone call that
    stays open: either side can talk at any time. SAKI needs that, because
    the server pushes several things per message ("thinking...", the reply,
    audio pieces, memory notices) without the browser asking for each.

MESSAGE FORMAT
    Text frames carry JSON with a "type". Binary frames carry microphone audio.

    Browser -> server:
        {"type": "user_message", "text": "Hi SAKI"}
        {"type": "user_message", "text": "What am I holding?",
         "image": "<base64 JPEG>", "look": true}     camera frame (optional). SAKI looks
                                                if look is true OR the text is about
                                                seeing (vision.wants_to_look)
        {"type": "camera_frame", "image": "<base64 JPEG>", "look": false}
                                                sent right BEFORE a voice recording:
                                                the frame for that spoken message
        Phone door (REMOTE_PORT) only, before anything else (server sends auth_required):
        {"type": "auth", "token": "..."}        -> authed | auth_failed
        {"type": "pair", "code": "123456", "name": "My phone"} -> paired {token} | auth_failed
        PC only (port PORT):
        {"type": "pair_start"} / {"type": "pair_cancel"}  -> pairing_code {code, expires_in, url}
        {"type": "list_devices"} / {"type": "revoke_device", "id": "..."} -> devices {items, url}
        {"type": "confirm_action", "id": "ab12", "approved": true}
                                                your Yes/No on a risky PC action -> action_result
        {"type": "live_mode", "enabled": true}  live mode on/off -> live_state
        {"type": "live_frame", "image": "<base64 JPEG>"}
                                                live mode: the picture changed. Glanced
                                                at in the background, at most once per
                                                Config.LIVE_MIN_SECONDS (extras are ignored)
        <binary frame>                          a voice recording (webm/ogg/mp4/wav/mp3)
        {"type": "window_comment", "app": "Code", "title": "main.js - SAKI"}
                                                desktop app: you switched to this window;
                                                SAKI may say one line about it (an
                                                assistant_message). Not added to history
                                                or memory; at most one per
                                                Config.COMMENT_MIN_SECONDS
        {"type": "hello", "client": "desktop"}  which app this is ("dashboard" | "desktop");
                                                decides who speaks a reminder out loud
        {"type": "set_voice", "enabled": true}  turn spoken replies on/off
        {"type": "stop_speech"}                 stop the current spoken reply
        {"type": "clear"}                       start a fresh conversation
        {"type": "ping"}                        connection check
        {"type": "get_memory_stats"}            -> memory_stats
        {"type": "list_memories"}               -> memories
        {"type": "delete_memory", "id": "..."}  -> memory_deleted (+ memory_stats)
        {"type": "list_conversations"}          -> conversations
        {"type": "save_conversation", "title": "optional"}   -> conversation_saved
        {"type": "load_conversation", "filename": "...json"} -> conversation_loaded
        {"type": "get_logs"} / {"type": "clear_logs"}           -> logs
        {"type": "get_environment"}             -> environment
    Server -> browser:
        {"type": "connected", "session_id": "ab12cd34",
         "voice_available": true, "stt_available": true}
        {"type": "status", "state": "transcribing" | "looking" | "thinking" | "idle"}
        {"type": "looked"}                      SAKI used the camera frame for this message
        {"type": "live_state", "enabled": true, "reason": "..."}   live mode confirmed /
                                                switched off (reason says why, if not asked)
        {"type": "live_seen", "remaining": 840} a live glance finished (requests left today)
        {"type": "action", "text": "Opened Spotify", "ok": true}   SAKI did something on the PC
        {"type": "action", "text": "🔎 Looked up: ...", "ok": true,
         "sources": [{"title": "...", "url": "https://...", "site": "bbc.com"}]}
                                                she searched the web (web_lookup.py)
        {"type": "action_confirm", "id": "ab12", "summary": "Close 2 windows: ...?"}
                                                a risky action waits for your Yes/No
        {"type": "action_result", "id": "ab12", "text": "...", "ok": true, "status": "done" | "declined" | "expired"}
        {"type": "transcript", "text": "what you said"}
        {"type": "assistant_message", "reply_id": 3, "text": "...", "memories_used": 2,
         "mood": "happy" | "sad" | "angry" | "surprised" | "relaxed" | "neutral" | null}
                                                mood = the face she picked for this reply
                                                (expressions.py; the tag is not in "text")
        {"type": "assistant_message", "reply_id": 4, "text": "Hey, reminder: drink water!",
         "memories_used": 0, "proactive": "reminder" | "checkin" | "briefing", "spoken": false,
         "reminder_id": "a1b2c3"}               SAKI on her own, pushed to EVERY open app
                                                (no user message first). Reminders: when
                                                due (reminders.py, data/reminders.json).
                                                Check-ins: rare, see proactive.py.
                                                spoken = this app gets audio_chunks for it
                                                (only one app speaks it); otherwise don't
                                                interrupt audio that's playing. Not stored
                                                in history or memory. Reminders are made,
                                                listed, cancelled and snoozed by chatting
                                                (tool calls -> "action" messages)
        {"type": "audio_chunk", "reply_id": 3, "index": 0,
         "mime": "audio/mpeg", "data": "<base64 mp3>"}
        {"type": "audio_end", "reply_id": 3}    no more audio for this reply
        {"type": "voice_state", "enabled": true}
        {"type": "memory_update", "stored": 1}  sent a bit AFTER the reply,
                                                only if new memories were saved
        {"type": "cleared"}
        {"type": "pong"}
        {"type": "memory_stats", "total": 12, "by_category": {"goals": 3, ...},
         "newest": "2026-11-20T21:47:00"}
        {"type": "memories", "items": [{"id", "content", "category", "created_at"}, ...]}
        {"type": "memory_deleted", "id": "..."}
        {"type": "conversations", "items": [{"filename", "title", "timestamp", "message_count"}]}
        {"type": "conversation_saved", "filename": "..."}
        {"type": "conversation_loaded", "filename": "...", "messages": [{"role", "content"}]}
        {"type": "conversation_resumed", "messages": [{"role", "content"}], "saved_at": "...",
         "ago": "2 hours ago"}                  right after connecting: the last conversation
                                                (auto-saved after every reply, last_conversation.py)
                                                continues; "clear" forgets it
        {"type": "logs", "items": [{"time", "level", "source", "message"}, ...]}
        {"type": "environment", "ai_model": "...", "keys": {"GROQ_API_KEY": true}, ...}
                                                (API keys are only reported as set / not set)
        {"type": "error", "message": "..."}
"""

import sys

# Windows consoles/log files often use the old "cp1252" encoding, which
# can't print emoji like ✅. SAKI's modules print emoji, so without this
# the server could crash at startup when its output is redirected.
# errors="replace" means: if a character still can't be shown, print "?"
# instead of crashing.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

import asyncio
import base64
import json
import re
import socket
import subprocess
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
from memory_manager import MemoryManager
from saki_core import SakiSession
from vision import Vision, decode_image, wants_to_look
import pc_control
from pc_control import ActionError
from voice_service import SpeechToText, TextToSpeech, prepare_speech
from devices import DeviceRegistry
import reminders
import web_lookup
from web_lookup import WebLookupError
import google_services
from google_services import GoogleError
import briefing
from memory_search import semantic_search
from last_conversation import LastConversation, ago as resumed_ago
from reminders import ReminderError, ReminderStore
from proactive import CheckinPlanner, checkin_prompt


# ---------------------------------------------------------------------- #
# Settings
# ---------------------------------------------------------------------- #

# 127.0.0.1 = only this computer can connect. (0.0.0.0 would expose SAKI,
# and your memories, to every device on your network.)
HOST = "127.0.0.1"
PORT = 8000
# The "phone door": Tailscale forwards your phone's connection here. Every
# connection on this port must show a paired device's key (devices.py).
# Still bound to 127.0.0.1: only Tailscale on this PC can forward to it.
REMOTE_PORT = 8100
# A device that connects on the phone door gets this long to authenticate.
AUTH_TIMEOUT = 120

# Web pages allowed to talk to SAKI: the Vite dev server.
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

# Reject absurdly long messages (protects your Groq quota).
MAX_MESSAGE_CHARS = 4000

# A 60-second browser recording is well under 1 MB; 5 MB leaves lots of room.
MAX_AUDIO_BYTES = 5 * 1024 * 1024

# Recent warnings/errors, shown in the frontend's "Error Logs" panel.
# Kept in memory only (cleared when the server restarts), newest last.
EVENT_LOG: deque = deque(maxlen=100)


def log_event(level: str, source: str, message: str):
    """Record a warning/error for the Error Logs panel, and print it as before."""
    EVENT_LOG.append({
        "time": datetime.now().isoformat(timespec="seconds"),
        "level": level,            # "error" | "warning" | "info"
        "source": source,          # e.g. "chat", "voice", "memory"
        "message": str(message)[:500],
    })
    icon = {"error": "❌", "warning": "⚠️ ", "info": "ℹ️ "}.get(level, "")
    print(f"{icon} [{source}] {message}")


# ---------------------------------------------------------------------- #
# Startup
# ---------------------------------------------------------------------- #

def build_shared_parts() -> dict:
    """
    Create the parts that every connection shares.

    There is ONE memory file on disk, so there must be ONE MemoryManager.
    If each browser tab had its own copy, they would overwrite each
    other's saves. Each connection still gets its own SakiSession (its
    own conversation history) built on top of these shared parts.
    """
    Config.validate()
    return {
        "ai_handler": AIHandler(),
        "memory_manager": MemoryManager(),
        "conversation_manager": ConversationManager(),
    }


def build_voice_parts() -> dict:
    """
    Create text-to-speech and speech-to-text, if possible.
    Voice is optional: if it can't start, SAKI still works as text chat.
    """
    tts = stt = None
    if Config.FISH_API_KEY:
        try:
            tts = TextToSpeech()
        except Exception as e:
            log_event("warning", "voice", f"Voice output disabled: {e}")
    else:
        log_event("info", "voice", "Voice output disabled (no FISH_API_KEY in .env)")
    try:
        stt = SpeechToText()
    except Exception as e:
        log_event("warning", "voice", f"Voice input disabled: {e}")
    return {"tts": tts, "stt": stt}


_remote_url_cache = {"url": None, "checked": 0.0}


def remote_url() -> str | None:
    """
    The phone address, e.g. https://my-pc.tail1234.ts.net, from Tailscale
    (None if Tailscale isn't installed/signed in). Re-checked at most once a
    minute, so installing Tailscale later works without restarting SAKI.
    """
    now = time.monotonic()
    if _remote_url_cache["checked"] and now - _remote_url_cache["checked"] < 60:
        return _remote_url_cache["url"]
    _remote_url_cache["checked"] = now
    url = None
    try:
        out = subprocess.run(["tailscale", "status", "--json"], capture_output=True, text=True,
                             encoding="utf-8", timeout=5, creationflags=subprocess.CREATE_NO_WINDOW)
        dns = (json.loads(out.stdout).get("Self") or {}).get("DNSName", "").rstrip(".")
        url = f"https://{dns}" if dns else None
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    _remote_url_cache["url"] = url
    return url


def build_vision():
    """SAKI's eyes (vision.py). Optional: without it, camera frames are ignored."""
    if not Config.VISION_MODEL:
        log_event("info", "vision", "Vision disabled (VISION_MODEL is empty in .env)")
        return None
    try:
        return Vision()
    except Exception as e:
        log_event("warning", "vision", f"Vision disabled: {e}")
        return None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs once when the server starts (before yield) and stops (after)."""
    app.state.parts = build_shared_parts()
    voice = build_voice_parts()
    app.state.tts = voice["tts"]
    app.state.stt = voice["stt"]
    app.state.vision = build_vision()
    # Paired phones (devices.py) and their open connections (to cut them off
    # immediately when a device is removed).
    app.state.devices = DeviceRegistry()
    app.state.remote_sockets = {}
    # PC control: the actions SAKI may take (None = turned off in .env).
    app.state.pc_tools = pc_control.tool_specs() if Config.PC_CONTROL else None
    if app.state.pc_tools:
        pc_control.warm_up()   # read the Start menu app list in the background
    # Only one memory extraction at a time may write the memory file.
    # (Chat replies don't write memories, so they don't need this lock.)
    app.state.memory_lock = asyncio.Lock()
    # Background jobs still running (see run_in_background).
    app.state.bg_tasks = set()
    app.state.connections = 0
    # Proactive SAKI: reminders (reminders.py) and check-ins (proactive.py).
    # clients = every open, authenticated connection (session_id -> dict),
    # so a due reminder can be pushed to all of them.
    app.state.reminders = ReminderStore()
    app.state.checkins = CheckinPlanner()
    app.state.reminder_tools = reminders.tool_specs()
    # Web lookup (web_lookup.py): Groq browser search, same key.
    app.state.lookup_tools = web_lookup.tool_specs() if Config.WEB_LOOKUP else None
    # Pick up where you left off (last_conversation.py): auto-saved chat.
    app.state.last_convo = LastConversation()
    # Google Calendar (read + add/delete events) and Gmail (read-only) (google_services.py), and the morning briefing (briefing.py).
    app.state.google_tools = google_services.tool_specs() if Config.GOOGLE else None
    app.state.briefing_tools = briefing.tool_specs() if Config.BRIEFING else None
    app.state.clients = {}
    app.state.last_activity = time.monotonic()   # last user message or proactive line
    app.state.checkin_busy = False
    scheduler = asyncio.create_task(proactive_loop())
    print(f"\n🤖 SAKI API Server Started on http://{HOST}:{PORT}")
    print(f"   WebSocket: ws://{HOST}:{PORT}/ws   (phone door, paired devices only: {HOST}:{REMOTE_PORT})")
    if remote_url():
        print(f"   Phone: {remote_url()}  (pair it from the dashboard's Devices panel)")
    print(f"   Voice output: {'on' if app.state.tts else 'off'} | "
          f"Voice input: {'on' if app.state.stt else 'off'} | "
          f"Vision: {'on' if app.state.vision else 'off'} | "
          f"PC control: {'on' if app.state.pc_tools else 'off'} | "
          f"Check-ins: {'on' if Config.PROACTIVE else 'off'}\n")

    yield

    scheduler.cancel()

    # On shutdown (Ctrl+C), let running jobs finish so no memory is lost.
    pending = list(app.state.bg_tasks)
    if pending:
        print(f"💭 Finishing {len(pending)} background job(s) before exit...")
        await asyncio.wait(pending, timeout=15)
    print("\n👋 SAKI API Server stopped\n")


app = FastAPI(title="SAKI API", lifespan=lifespan)

# CORS lets the frontend page call normal HTTP endpoints like /health.
# NOTE: browsers do NOT apply CORS to WebSockets - see the origin check below.
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------- #
# HTTP endpoint
# ---------------------------------------------------------------------- #

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "ai_model": Config.MODEL_NAME,
        "voice": app.state.tts is not None,
        "stt": app.state.stt is not None,
        "vision": app.state.vision is not None,
        "connections": app.state.connections,
    }


# ---------------------------------------------------------------------- #
# Helpers
# ---------------------------------------------------------------------- #

async def send(ws: WebSocket, msg_type: str, **data):
    """Send one JSON message: {"type": msg_type, ...data}."""
    await ws.send_json({"type": msg_type, **data})


async def safe_send(ws: WebSocket, conn: dict, msg_type: str, **data) -> bool:
    """send() for background jobs: the tab may have closed in the meantime. True = sent."""
    if not conn["open"]:
        return False
    try:
        await send(ws, msg_type, **data)
        return True
    except Exception:
        return False


def run_in_background(coro):
    """
    Start a job without waiting for it ("fire and forget"), but remember it
    so shutdown can wait for it. asyncio only keeps weak references to
    tasks, so without app.state.bg_tasks a task could vanish mid-run.
    """
    task = asyncio.create_task(coro)
    app.state.bg_tasks.add(task)
    task.add_done_callback(app.state.bg_tasks.discard)


# ---------------------------------------------------------------------- #
# WebSocket endpoint
# ---------------------------------------------------------------------- #

def is_remote(ws: WebSocket) -> bool:
    """
    Did this connection come in through the phone door (REMOTE_PORT)?
    That's the port the connection arrived on, which no client can fake.
    """
    server = ws.scope.get("server") or ("", PORT)
    return server[1] == REMOTE_PORT


async def authenticate(ws: WebSocket) -> dict | None:
    """
    Phone door: the device must show its key (auth) or pair with the code
    shown on the PC (pair) before it can do anything. Returns the device,
    or None if it disconnected / gave up.
    """
    await send(ws, "auth_required")
    while True:
        try:
            message = await asyncio.wait_for(ws.receive(), timeout=AUTH_TIMEOUT)
        except asyncio.TimeoutError:
            await ws.close(code=1008)
            return None
        if message["type"] == "websocket.disconnect":
            return None
        try:
            msg = json.loads(message.get("text") or "")
        except ValueError:
            msg = None
        if not isinstance(msg, dict):
            await send(ws, "auth_failed", message="Pair this device first")
            continue

        if msg.get("type") == "auth":
            device = app.state.devices.check(msg.get("token"))
            if device:
                await send(ws, "authed", device_id=device["id"], name=device["name"])
                return device
            await send(ws, "auth_failed", message="This device isn't paired (or was removed). Pair it again.",
                       forget_token=True)
        elif msg.get("type") == "pair":
            result = app.state.devices.pair(msg.get("code"), msg.get("name"))
            if result:
                device = {"id": result["id"], "name": msg.get("name") or "Phone"}
                log_event("info", "devices", f"Paired a new device: {device['name']}")
                await send(ws, "paired", token=result["token"], device_id=result["id"])
                return device
            log_event("warning", "devices", "Wrong or expired pairing code")
            await send(ws, "auth_failed", message="Wrong or expired code. Make a new one on the PC.")
        else:
            await send(ws, "auth_failed", message="Pair this device first")


@app.websocket("/ws")
@app.websocket("/")   # Tailscale may forward the phone door's /ws path as "/"
async def chat_socket(ws: WebSocket):
    remote = is_remote(ws)
    # SECURITY: any website open in your browser could try to connect to
    # ws://127.0.0.1:8000 and chat with SAKI (and read your memories).
    # Browsers always send an "Origin" header saying which page is
    # connecting, so we only accept our own frontend. Non-browser tools
    # (like a Python test script) send no Origin and are allowed.
    # The phone door doesn't need this check: it accepts nobody without a
    # paired device's key, which other websites can't read.
    origin = ws.headers.get("origin")
    if not remote and origin is not None and origin not in ALLOWED_ORIGINS:
        log_event("warning", "server", f"Rejected a connection from another website: {origin}")
        await ws.close(code=1008)  # 1008 = "policy violation"
        return

    await ws.accept()

    device = None
    if remote:
        device = await authenticate(ws)
        if device is None:
            return
        app.state.remote_sockets.setdefault(device["id"], set()).add(ws)

    session = SakiSession(**app.state.parts)
    # Per-connection state:
    #   open        - background jobs check this before sending
    #   voice       - does this tab want spoken replies?
    #   reply_id    - counter; every reply gets a new number
    #   speaking_id - the reply currently being spoken (None = silent).
    #                 Changing it tells a running speech job to stop.
    #   frame       - camera frame (bytes, mime, look) waiting for the next
    #                 voice recording; used once, then cleared
    #   live        - live mode on? live_notes = latest glance (text only),
    #                 live_busy = a glance is running, live_last = when it started
    #   pending_actions - risky PC actions waiting for the user's Yes/No:
    #                 id -> (name, args, summary, time asked)
    conn = {"open": True, "voice": False, "reply_id": 0, "speaking_id": None, "frame": None,
            "live": False, "live_notes": None, "live_busy": False, "live_last": 0.0,
            "pending_actions": {}, "acted_last_turn": False,
            "comment_busy": False, "comment_last": 0.0,
            # busy = a chat turn is running; client = "dashboard" | "desktop"
            # (from the hello message; decides who speaks a reminder);
            # reminder_followup = next turn gets the reminder tools ("snooze it")
            "busy": False, "client": "dashboard", "reminder_followup": False,
            # lookup_followup = she looked something up last turn ("and tomorrow?")
            "lookup_followup": False,
            # resumed_untouched = the chat was picked up from last time and
            # nothing was said since (don't extract its memories again on close)
            "resumed_untouched": False,
            # google_followup = she read the calendar/mail last turn ("and tomorrow?")
            "google_followup": False}
    session_id = uuid.uuid4().hex[:8]
    app.state.clients[session_id] = {"ws": ws, "conn": conn, "session": session,
                                     "remote": remote, "since": time.monotonic()}
    app.state.connections += 1
    print(f"🔌 Client connected   [{session_id}] ({app.state.connections} open)")
    try:
        # Inside the try: a tab that closes right away must still be removed
        # from app.state.clients (finally), or reminders would go to a dead socket.
        await send(ws, "connected", session_id=session_id, local=not remote,
                   voice_available=app.state.tts is not None,
                   stt_available=app.state.stt is not None,
                   vision_available=app.state.vision is not None)
        await resume_conversation(ws, session, conn)
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break

            # Binary frame = a voice recording from the microphone.
            if message.get("bytes") is not None:
                await handle_audio(ws, session, conn, message["bytes"])
                continue

            try:
                msg = json.loads(message.get("text") or "")
                if not isinstance(msg, dict):
                    raise ValueError
            except ValueError:
                await send(ws, "error", message="Messages must be JSON objects")
                continue

            await handle_message(ws, session, conn, msg, local=not remote)

    except WebSocketDisconnect:
        pass
    finally:
        conn["open"] = False
        conn["speaking_id"] = None
        app.state.clients.pop(session_id, None)
        if device:
            app.state.remote_sockets.get(device["id"], set()).discard(ws)
        app.state.connections -= 1
        print(f"🔌 Client disconnected [{session_id}] ({app.state.connections} open)")
        # Same idea as main.py's exit handler: don't lose facts from the
        # last exchange when the tab is closed. Run as a tracked background
        # job so that server shutdown waits for it instead of cancelling it.
        if session.history and not conn["resumed_untouched"]:
            async def final_extraction():
                try:
                    async with app.state.memory_lock:
                        await asyncio.to_thread(session.extract_from_last_exchange)
                except Exception as e:
                    log_event("error", "memory", f"Final memory extraction failed [{session_id}]: {e}")
            run_in_background(final_extraction())


def environment_info() -> dict:
    """
    SAKI's current settings for the Environment panel. Secrets are NEVER
    sent: for API keys we only say whether they are set.
    """
    return {
        "ai_model": Config.MODEL_NAME,
        "chat_max_tokens": Config.CHAT_MAX_TOKENS,
        "extraction_max_tokens": Config.EXTRACTION_MAX_TOKENS,
        "max_history": Config.MAX_HISTORY,
        "memory_search": semantic_search.status(),
        "stt_model": Config.STT_MODEL,
        "stt_language": ("Hinglish (auto-detect)" if Config.HINGLISH
                         else Config.STT_LANGUAGE or "auto-detect"),
        "tts_model": Config.FISH_TTS_MODEL,
        "voice_id_set": bool(Config.FISH_VOICE_ID),
        "voice_max_chars": Config.VOICE_MAX_CHARS,
        "vision_model": Config.VISION_MODEL or "off",
        "keys": {"GROQ_API_KEY": bool(Config.GROQ_API_KEY), "FISH_API_KEY": bool(Config.FISH_API_KEY)},
        "voice_output": app.state.tts is not None,
        "voice_input": app.state.stt is not None,
        "vision": app.state.vision is not None,
        "pc_control": app.state.pc_tools is not None,
        "web_lookup": Config.WEB_LOOKUP_MODEL if Config.WEB_LOOKUP else "off",
        "google": google_services.status(),
        "briefing": ("on" + (f", weather: {Config.BRIEFING_CITY}" if Config.BRIEFING_CITY else ", no weather city")
                     if Config.BRIEFING else "off"),
        "proactive": Config.PROACTIVE,
        "checkin_quiet_hours": f"{Config.CHECKIN_QUIET_START}-{Config.CHECKIN_QUIET_END}",
        "checkin_max_per_day": Config.CHECKIN_MAX_PER_DAY,
        "server": f"http://{HOST}:{PORT}",
        "allowed_origins": ALLOWED_ORIGINS,
        "python": sys.version.split()[0],
        "connections": app.state.connections,
    }


async def send_memory_stats(ws: WebSocket, session: SakiSession):
    stats = session.memory_stats()
    await send(ws, "memory_stats", total=stats["total_memories"],
               by_category=stats["by_category"], newest=stats["newest"])


async def handle_message(ws: WebSocket, session: SakiSession, conn: dict, msg: dict,
                         local: bool = True):
    """
    Route one incoming JSON message by its "type".

    The receive loop awaits this function, so each connection handles one
    message at a time: a second message waits until SAKI has answered the first.
    """
    msg_type = msg.get("type")

    if msg_type == "ping":
        await send(ws, "pong")

    elif msg_type == "hello":
        # Which app this is; only used to pick who speaks a reminder out loud.
        if msg.get("client") in ("dashboard", "desktop"):
            conn["client"] = msg["client"]

    elif msg_type == "clear":
        conn["speaking_id"] = None
        conn["resumed_untouched"] = False
        session.clear()
        await asyncio.to_thread(remember_conversation, session)   # New chat: forget the saved one
        await send(ws, "cleared")

    elif msg_type == "set_voice":
        enabled = bool(msg.get("enabled"))
        if enabled and app.state.tts is None:
            await send(ws, "error", message="Voice output needs FISH_API_KEY in .env")
            enabled = False
        conn["voice"] = enabled
        if not enabled:
            conn["speaking_id"] = None
        await send(ws, "voice_state", enabled=enabled)

    elif msg_type == "stop_speech":
        conn["speaking_id"] = None

    # --- Error Logs / Environment panels ---------------------------------
    elif msg_type == "get_logs":
        await send(ws, "logs", items=list(EVENT_LOG))

    elif msg_type == "clear_logs":
        EVENT_LOG.clear()
        await send(ws, "logs", items=[])

    elif msg_type == "get_environment":
        await send(ws, "environment", **environment_info())

    # --- Memory panel ---------------------------------------------------
    elif msg_type == "get_memory_stats":
        await send_memory_stats(ws, session)

    elif msg_type == "list_memories":
        items = [
            {"id": m["id"], "content": m["content"], "category": m["category"],
             "created_at": m["created_at"]}
            for m in session.list_memories()
        ]
        items.sort(key=lambda m: m["created_at"], reverse=True)   # newest first
        await send(ws, "memories", items=items)

    elif msg_type == "delete_memory":
        memory_id = msg.get("id")
        if not isinstance(memory_id, str) or not memory_id:
            await send(ws, "error", message="'id' must be a memory id")
            return
        # Writes the memory file, so it waits for any running extraction.
        async with app.state.memory_lock:
            deleted = await asyncio.to_thread(session.delete_memory, memory_id)
        if deleted:
            await send(ws, "memory_deleted", id=memory_id)
            await send_memory_stats(ws, session)
        else:
            await send(ws, "error", message="That memory no longer exists")

    # --- Saved conversations ----------------------------------------------
    elif msg_type == "list_conversations":
        items = await asyncio.to_thread(session.list_conversations)
        await send(ws, "conversations", items=items)

    elif msg_type == "save_conversation":
        title = msg.get("title")
        if title is not None and (not isinstance(title, str) or len(title) > 80):
            await send(ws, "error", message="Title must be text, at most 80 characters")
            return
        filename = await asyncio.to_thread(session.save_conversation, (title or "").strip() or None)
        if filename is None:
            await send(ws, "error", message="Nothing to save yet - say something first")
        else:
            await send(ws, "conversation_saved", filename=filename)

    elif msg_type == "load_conversation":
        filename = msg.get("filename")
        try:
            # SakiSession rejects names like "..\\secret.json" (path traversal).
            await asyncio.to_thread(session.load_conversation, filename if isinstance(filename, str) else "")
        except (ValueError, OSError, KeyError) as e:
            log_event("warning", "conversations", f"Couldn't load conversation {filename!r}: {e}")
            await send(ws, "error", message="Couldn't load that conversation")
            return
        conn["speaking_id"] = None
        conn["resumed_untouched"] = False
        await asyncio.to_thread(remember_conversation, session)   # reconnecting continues this one
        messages = [{"role": m["role"], "content": m["content"]}
                    for m in session.history if m.get("role") in ("user", "assistant")]
        await send(ws, "conversation_loaded", filename=filename, messages=messages)

    # --- Devices (phone pairing): only from the PC itself ---------------
    elif msg_type in ("pair_start", "pair_cancel", "list_devices", "revoke_device"):
        if not local:
            await send(ws, "error", message="Devices can only be managed on the PC itself")
            return
        if msg_type == "pair_start":
            code = app.state.devices.start_pairing()
            log_event("info", "devices", "Pairing code created (valid 5 minutes)")
            await send(ws, "pairing_code", code=code["code"], expires_in=code["expires_in"],
                       url=remote_url())
        elif msg_type == "pair_cancel":
            app.state.devices.cancel_pairing()
            await send(ws, "pairing_code", code=None, expires_in=0, url=remote_url())
        else:   # list_devices / revoke_device -> the updated list
            if msg_type == "revoke_device":
                device_id = msg.get("id")
                if app.state.devices.revoke(device_id):
                    log_event("info", "devices", f"Removed device {device_id}")
                    # Disconnect it right now, not just next time.
                    for sock in list(app.state.remote_sockets.pop(device_id, set())):
                        try:
                            await sock.close(code=1008)
                        except Exception:
                            pass
            await send(ws, "devices", items=app.state.devices.list(), url=remote_url())

    elif msg_type == "confirm_action":
        await handle_confirm(ws, conn, msg.get("id"), msg.get("approved") is True)

    elif msg_type == "live_mode":
        enabled = bool(msg.get("enabled"))
        reason = None
        if enabled and app.state.vision is None:
            enabled, reason = False, "Vision is not available on the server"
        elif enabled and live_budget_low():
            enabled, reason = False, live_budget_message()
        conn["live"] = enabled
        if not enabled:
            conn["live_notes"] = None   # forget what live mode saw
        await send(ws, "live_state", enabled=enabled, **({"reason": reason} if reason else {}))

    elif msg_type == "live_frame":
        start_live_glance(ws, conn, msg.get("image"))

    elif msg_type == "camera_frame":
        # The frame for the voice recording that comes next (see handle_audio).
        image, mime = decode_image(msg.get("image"))
        conn["frame"] = (image, mime, bool(msg.get("look"))) if image else None

    elif msg_type == "window_comment":
        start_window_comment(ws, conn, msg.get("app"), msg.get("title"))

    elif msg_type == "user_message":
        text = msg.get("text")
        if not isinstance(text, str) or not text.strip():
            await send(ws, "error", message="'text' must be a non-empty string")
            return
        if len(text) > MAX_MESSAGE_CHARS:
            await send(ws, "error", message=f"Message too long (max {MAX_MESSAGE_CHARS} characters)")
            return
        frame = None
        if msg.get("image") is not None:
            image, mime = decode_image(msg.get("image"))
            if image is None:
                await send(ws, "error", message="That camera image couldn't be read (JPEG/PNG/WebP, max 3 MB)")
                return
            frame = (image, mime, bool(msg.get("look")))
        await run_chat_turn(ws, session, conn, text, frame)

    else:
        await send(ws, "error", message=f"Unknown message type: {msg_type!r}")


async def handle_audio(ws: WebSocket, session: SakiSession, conn: dict, audio: bytes):
    """A voice recording arrived: transcribe it, show it, then answer it like typed text."""
    # The camera frame sent just before this recording belongs to it only;
    # take it now so a stale frame can never be used for a later message.
    frame, conn["frame"] = conn["frame"], None
    if app.state.stt is None:
        await send(ws, "error", message="Voice input is not available on the server")
        return
    if len(audio) > MAX_AUDIO_BYTES:
        await send(ws, "error", message="Recording too large")
        return
    extension = SpeechToText.guess_extension(audio)
    if extension is None:
        await send(ws, "error", message="Unsupported audio format")
        return

    conn["speaking_id"] = None  # the user is talking: SAKI stops talking
    await send(ws, "status", state="transcribing")
    try:
        transcript = await asyncio.to_thread(app.state.stt.transcribe, audio, extension)
    except Exception as e:
        log_event("error", "voice input", f"Transcription failed: {e}")
        transcript = None
        error = "Rate limit reached, try again shortly" if "429" in str(e) else "Couldn't transcribe that"
    else:
        error = "Didn't catch that, please try again"

    if not transcript:
        await send(ws, "error", message=error)
        await send(ws, "status", state="idle")
        return

    await send(ws, "transcript", text=transcript)
    await run_chat_turn(ws, session, conn, transcript[:MAX_MESSAGE_CHARS], frame)


async def look_if_wanted(ws: WebSocket, text: str, frame) -> str | None:
    """
    Decide whether SAKI uses the camera frame for this message, and if so let
    the vision model look at it. Returns the notes, or None if she didn't look.
    A failed look is reported but doesn't stop the reply.
    """
    if frame is None or app.state.vision is None:
        return None
    image, mime, forced = frame
    if not (forced or wants_to_look(text)):
        return None      # ordinary chat: the frame is simply dropped

    await send(ws, "status", state="looking")
    try:
        notes = await asyncio.to_thread(app.state.vision.look, image, mime, text)
    except Exception as e:
        log_event("error", "vision", f"Looking at the camera failed: {e}")
        message = ("Vision rate limit reached, answering without looking" if "429" in str(e)
                   else "SAKI couldn't look this time, answering without the camera")
        await send(ws, "error", message=message)
        return None
    if notes:
        await send(ws, "looked")
    return notes


def remember_conversation(session: SakiSession) -> None:
    """Auto-save this conversation, so a reconnect picks it up (empty = forget it)."""
    if not Config.RESUME_CONVERSATION:
        return
    try:
        app.state.last_convo.save(session.history)
    except OSError as e:
        log_event("warning", "conversations", f"Couldn't auto-save the conversation: {e}")


async def resume_conversation(ws: WebSocket, session: SakiSession, conn: dict) -> None:
    """New connection: continue the last conversation (if recent), and show it."""
    if not Config.RESUME_CONVERSATION or session.history:
        return
    history, saved_at = await asyncio.to_thread(app.state.last_convo.load)
    if not history:
        return
    session.history = history
    conn["resumed_untouched"] = True
    await send(ws, "conversation_resumed", messages=history,
               saved_at=saved_at.isoformat(timespec="seconds"), ago=resumed_ago(saved_at))


async def run_chat_turn(ws: WebSocket, session: SakiSession, conn: dict, text: str, frame=None):
    """
    One chat turn: (look through the camera if wanted), ask SAKI, send the
    reply, then extract memories / speak in the background.
    frame = (image bytes, mime type, look pressed) or None.
    """
    conn["speaking_id"] = None  # a new question interrupts the previous spoken reply
    conn["busy"] = True
    app.state.last_activity = time.monotonic()
    try:
        await asyncio.to_thread(app.state.checkins.note_user_activity)
        notes = await look_if_wanted(ws, text, frame)
        camera_on = frame is not None and app.state.vision is not None
        del frame  # the image isn't needed any more: don't keep it in memory
        live_notes = conn["live_notes"] if conn["live"] else None
        actions: list = []     # what SAKI did / wants to do on the PC this turn
        # Tools only when the message sounds like a PC / reminder request, or
        # right after an action / reminder ("and louder", "snooze it"): the
        # tool lists cost tokens against Groq's per-minute limit.
        tools = []
        if app.state.pc_tools and (pc_control.wants_pc_action(text) or conn["acted_last_turn"]):
            tools += app.state.pc_tools
        if reminders.wants_reminder(text) or conn["reminder_followup"]:
            tools += app.state.reminder_tools
        if app.state.lookup_tools and (web_lookup.wants_lookup(text) or conn["lookup_followup"]):
            tools += app.state.lookup_tools
        if (app.state.google_tools and google_services.connected()
                and (google_services.wants_google(text) or conn["google_followup"])):
            tools += app.state.google_tools
        if app.state.briefing_tools and briefing.wants_briefing(text):
            tools += app.state.briefing_tools
        conn["reminder_followup"] = False
        conn["lookup_followup"] = False
        conn["google_followup"] = False
        tools = tools or None
        run_tool = make_tool_runner(conn, actions) if tools else None
        await send(ws, "status", state="thinking")
        # session.chat is ordinary (blocking) code that waits on Groq
        # for seconds. to_thread runs it on a helper thread so the
        # server stays responsive to other connections meanwhile.
        # extract=False: memories are extracted in the background below.
        result = await asyncio.to_thread(session.chat, text, False, notes,
                                         camera_on or conn["live"], live_notes,
                                         tools, run_tool)
        conn["acted_last_turn"] = any(not e.get("reminder") and not e.get("untrusted") for e in actions)
        conn["reminder_followup"] = any(e.get("reminder") for e in actions)
        conn["lookup_followup"] = any(e.get("lookup") for e in actions)
        conn["google_followup"] = any(e.get("google") for e in actions)
        # Show what she did (and Yes/No cards) before her reply.
        for entry in actions:
            if entry["kind"] == "confirm":
                await send(ws, "action_confirm", id=entry["id"], summary=entry["summary"])
            else:
                await send(ws, "action", text=entry["text"], ok=entry["ok"],
                           **({"sources": entry["sources"]} if entry.get("sources") else {}))
    except Exception as e:
        log_event("error", "chat", f"Chat turn failed: {e}")
        await send(ws, "error", message="Something went wrong on SAKI's side.")
    else:
        if result.ok:
            conn["reply_id"] += 1
            reply_id = conn["reply_id"]
            await send(
                ws, "assistant_message",
                reply_id=reply_id,
                text=result.reply,
                memories_used=len(result.memories_used),
                mood=result.mood,
            )
            conn["resumed_untouched"] = False
            await asyncio.to_thread(remember_conversation, session)
            if conn["voice"] and app.state.tts is not None:
                start_speech(ws, conn, reply_id, result.reply)
            # Decided now (not when the job runs): after a camera turn, her
            # reply describes the image and must not become a memory.
            # Same after reading the calendar / mail / briefing: what's in there
            # isn't the user telling SAKI about themselves.
            for_memory = (PRIVATE_REPLY_PLACEHOLDER if any(e.get("private") for e in actions)
                          else session.reply_for_memory(result.reply))
            start_background_extraction(ws, session, conn, text, for_memory)
        else:
            log_event("warning", "chat", f"No reply from the AI: {result.error}")
            await send(ws, "error", message=result.error)
    finally:
        conn["busy"] = False
        app.state.last_activity = time.monotonic()
        await send(ws, "status", state="idle")


# ---------------------------------------------------------------------- #
# Background jobs
# ---------------------------------------------------------------------- #

def start_background_extraction(ws: WebSocket, session: SakiSession, conn: dict,
                                user_text: str, reply: str):
    """
    Extract memories from one exchange WITHOUT making the user wait.

    Before Phase 3 the order was: AI reply -> extraction (a 2nd LLM call,
    1-2 s) -> send reply. Now the reply is sent first and this job runs
    afterwards.
    """
    async def run():
        try:
            async with app.state.memory_lock:
                stored = await asyncio.to_thread(session.extract_memories, user_text, reply)
        except Exception as e:
            log_event("error", "memory", f"Background memory extraction failed: {e}")
            return
        if stored:
            await safe_send(ws, conn, "memory_update", stored=stored)

    run_in_background(run())


# ---------------------------------------------------------------------- #
# PC control (see pc_control.py)
# ---------------------------------------------------------------------- #

MAX_PENDING_ACTIONS = 5


# Stands in for her reply in memory extraction after she read the calendar,
# mail or briefing (that's not the user telling her about themselves).
PRIVATE_REPLY_PLACEHOLDER = "(SAKI answered from the user's calendar, email or briefing; her reply is not used for memories.)"


def make_tool_runner(conn: dict, actions: list):
    """
    The function the chat model's tool calls go through, for ONE chat turn.
    Runs on the chat's helper thread. Safe actions run now; risky ones are
    only written down, and the user gets a Yes/No card (handle_confirm).
    Every action is recorded in `actions` (shown in the chat) and in the logs.
    """
    def run_tool(name: str, args) -> str:
        if name == web_lookup.TOOL_NAME:
            try:
                found = web_lookup.look_up(app.state.parts["ai_handler"].client, args)
            except WebLookupError as e:
                log_event("warning", "web lookup", str(e))
                actions.append({"kind": "done", "text": f"🔎 {e}", "ok": False, "lookup": True, "untrusted": True})
                return f"Lookup failed: {e}"
            log_event("info", "web lookup", f"Looked up: {found.question}")
            actions.append({"kind": "done", "text": f"🔎 Looked up: {found.question}", "ok": True,
                            "lookup": True, "untrusted": True, "sources": found.sources})
            return web_lookup.result_for_model(found)
        if name in google_services.WRITE_TOOL_NAMES:
            # Add / delete a calendar event: done right away (deleted events stay
            # in Google Calendar's Bin for 30 days). Only after email or web text
            # came into this turn does it wait for the user's Yes: an email or a
            # web page must never be able to change the calendar. Reading the
            # calendar itself ("am I free at 6?") doesn't count.
            try:
                prepared = google_services.prepare(name, args)
                if any(e.get("untrusted") and not e.get("calendar_read") for e in actions):
                    summary = prepared["summary"]
                    pending = conn["pending_actions"]
                    while len(pending) >= MAX_PENDING_ACTIONS:
                        pending.pop(next(iter(pending)))
                    action_id = uuid.uuid4().hex[:8]
                    pending[action_id] = (name, prepared, summary, time.monotonic())
                    actions.append({"kind": "confirm", "id": action_id, "summary": summary,
                                    "google": True, "private": True})
                    return (f"Not done yet: a Yes/No card now asks the user \"{summary}\". "
                            "Tell them to tap Yes if they want it. Don't say it's done.")
                result = google_services.run_write(name, prepared)
            except GoogleError as e:
                log_event("warning", "google", f"{name}: {e}")
                actions.append({"kind": "done", "text": f"📅 {e}", "ok": False, "google": True, "private": True})
                return f"Couldn't do it: {e}"
            log_event("info", "google", result)
            actions.append({"kind": "done", "text": result, "ok": True, "google": True, "private": True})
            return result
        if name in google_services.TOOL_NAMES:
            try:
                result, card = google_services.run(name, args)
            except GoogleError as e:
                log_event("warning", "google", f"{name}: {e}")
                actions.append({"kind": "done", "text": f"📅 {e}", "ok": False,
                                "google": True, "untrusted": True, "private": True})
                return f"Couldn't read it: {e}"
            log_event("info", "google", card)
            actions.append({"kind": "done", "text": card, "ok": True, "google": True, "untrusted": True,
                            "private": True, "calendar_read": name == "calendar_events"})
            return result
        if name == briefing.TOOL_NAME:
            data, sources = briefing.gather(app.state.parts["ai_handler"].client, app.state.reminders)
            log_event("info", "briefing", "Gathered the briefing")
            actions.append({"kind": "done", "text": "☀️ Gathered your briefing", "ok": True,
                            "untrusted": True, "private": True, "sources": sources})
            return briefing.result_for_model(data)
        if name not in reminders.TOOL_NAMES and any(e.get("untrusted") for e in actions):
            # Web / email text came into this turn: no PC actions now (a web page
            # or an email must never be able to make SAKI act on the PC).
            actions.append({"kind": "done", "text": "Didn't act on the PC right after reading the web or your mail; ask me again.",
                            "ok": False})
            return ("Not done: PC actions aren't allowed in the same message as reading the web, "
                    "calendar or email. Tell the user to ask for it again in a new message.")
        if name in reminders.TOOL_NAMES:
            try:
                result = reminders.run(app.state.reminders, name, args)
            except ReminderError as e:
                log_event("warning", "reminders", f"{name}: {e}")
                actions.append({"kind": "done", "text": str(e), "ok": False, "reminder": True})
                return f"Couldn't do it: {e}"
            log_event("info", "reminders", result)
            # The id is for the model (to cancel/snooze); the chat shows the rest.
            shown = re.sub(r"\s*\[(id )?[0-9a-f]{6}\]", "", result)
            actions.append({"kind": "done", "text": "⏰ " + shown, "ok": True, "reminder": True})
            return result
        try:
            if pc_control.is_risky(name):
                summary = pc_control.preview(name, args)
                pending = conn["pending_actions"]
                while len(pending) >= MAX_PENDING_ACTIONS:      # drop the oldest
                    pending.pop(next(iter(pending)))
                action_id = uuid.uuid4().hex[:8]
                pending[action_id] = (name, args, summary, time.monotonic())
                actions.append({"kind": "confirm", "id": action_id, "summary": summary})
                return (f"Not done yet: a Yes/No card now asks the user \"{summary}\". "
                        "Tell them to tap Yes if they want it. Don't say it's done.")
            result = pc_control.run(name, args)
            log_event("info", "pc control", result)
            actions.append({"kind": "done", "text": result, "ok": True})
            return result
        except ActionError as e:
            log_event("warning", "pc control", f"{name}: {e}")
            actions.append({"kind": "done", "text": str(e), "ok": False})
            return f"Couldn't do it: {e}"
    return run_tool


async def handle_confirm(ws: WebSocket, conn: dict, action_id, approved: bool):
    """The user tapped Yes or No on a risky action's card (PC action or calendar change)."""
    entry = conn["pending_actions"].pop(action_id, None) if isinstance(action_id, str) else None
    if entry is None:
        await send(ws, "action_result", id=action_id, ok=False, status="expired",
                   text="That request is no longer valid")
        return
    name, args, summary, asked_at = entry
    if time.monotonic() - asked_at > Config.ACTION_CONFIRM_SECONDS:
        await send(ws, "action_result", id=action_id, ok=False, status="expired",
                   text="That request expired. Ask SAKI again.")
        return
    area = "google" if name in google_services.WRITE_TOOL_NAMES else "pc control"
    if not approved:
        log_event("info", area, f"Declined: {summary}")
        await send(ws, "action_result", id=action_id, ok=False, status="declined", text="Okay, I won't.")
        return
    try:
        if name in google_services.WRITE_TOOL_NAMES:      # args = google_services.prepare(...)
            result = await asyncio.to_thread(google_services.run_write, name, args)
        else:
            result = await asyncio.to_thread(pc_control.run, name, args)
        ok = True
        log_event("info", area, f"{result} (confirmed by the user)")
    except (ActionError, GoogleError) as e:
        result, ok = str(e), False
        log_event("warning", area, f"{name}: {e}")
    await send(ws, "action_result", id=action_id, ok=ok, status="done", text=result)


def live_budget_low() -> bool:
    """True when today's vision requests are nearly used up (keep the rest for questions)."""
    remaining = app.state.vision.remaining_requests if app.state.vision else None
    return remaining is not None and remaining < Config.LIVE_RESERVE


def live_budget_message() -> str:
    reset = app.state.vision.reset_requests if app.state.vision else None
    return ("Live mode paused: today's vision limit is nearly used up "
            f"(the rest is kept for your questions){f'; it resets in {reset}' if reset else ''}.")


def start_live_glance(ws: WebSocket, conn: dict, image_data) -> None:
    """
    Live mode: the browser saw the picture change and sent a frame. Glance at
    it in the background so chat never waits for it. Frames that arrive too
    soon after the last glance, or while one is still running, are dropped:
    that is what keeps live mode inside Groq's rate limits.
    """
    if not conn["live"] or app.state.vision is None or conn["live_busy"]:
        return
    now = asyncio.get_running_loop().time()
    if now - conn["live_last"] < Config.LIVE_MIN_SECONDS:
        return
    image, mime = decode_image(image_data)
    if image is None:
        return
    conn["live_busy"], conn["live_last"] = True, now

    async def run():
        try:
            notes = await asyncio.to_thread(app.state.vision.glance, image, mime)
        except Exception as e:
            log_event("warning", "vision", f"Live glance failed: {e}")
            if "429" in str(e):   # rate limit: stop rather than keep failing
                conn["live"], conn["live_notes"] = False, None
                await safe_send(ws, conn, "live_state", enabled=False,
                                reason="Live mode paused: vision rate limit reached. Try again later.")
            return
        finally:
            conn["live_busy"] = False
        if not conn["live"]:
            return   # switched off while we were looking: throw the result away
        if notes:
            conn["live_notes"] = notes
        await safe_send(ws, conn, "live_seen", remaining=app.state.vision.remaining_requests)
        if live_budget_low():
            conn["live"], conn["live_notes"] = False, None
            await safe_send(ws, conn, "live_state", enabled=False, reason=live_budget_message())

    run_in_background(run())


COMMENT_PROMPT = (
    "(Not a message from the user. The desktop app noticed the user just switched to "
    "this window on their PC: app \"{app}\", window title \"{title}\". Say ONE short, "
    "casual line about it, like a friend glancing over: curious, playful or encouraging. "
    "At most 15 words. Don't ask for anything, don't quote the title word for word, "
    "and never mention apps or windows being detected. If there's nothing natural "
    "to say, reply with just: -)"
)


def start_window_comment(ws: WebSocket, conn: dict, app_name, title) -> None:
    """
    Desktop app: the user switched to another window (opt-in in SAKI's menu).
    She says one line about it, in the background. Only the app name and the
    window title arrive here; the line is not added to the conversation
    history or memory extraction, so window titles are never stored.
    """
    if not isinstance(app_name, str) or not isinstance(title, str):
        return
    app_name, title = app_name.strip()[:80], title.strip()[:200]
    if not title or conn["comment_busy"]:
        return
    now = asyncio.get_running_loop().time()
    if conn["comment_last"] and now - conn["comment_last"] < Config.COMMENT_MIN_SECONDS:
        return
    conn["comment_busy"], conn["comment_last"] = True, now
    prompt = COMMENT_PROMPT.format(app=app_name.replace('"', "'"), title=title.replace('"', "'"))

    async def run():
        try:
            reply = await asyncio.to_thread(app.state.parts["ai_handler"].get_response, prompt)
        except Exception as e:
            log_event("warning", "comment", f"Window comment failed: {e}")
            return
        finally:
            conn["comment_busy"] = False
        mood = getattr(reply, "mood", None)
        reply = (reply or "").strip()
        if not reply or reply.strip("-. ") == "" or conn["speaking_id"] is not None:
            return   # nothing to say, or she's already talking
        app.state.last_activity = time.monotonic()   # she just spoke: no check-in right after
        conn["reply_id"] += 1
        reply_id = conn["reply_id"]
        await safe_send(ws, conn, "assistant_message", reply_id=reply_id, text=reply, memories_used=0,
                        mood=mood)
        if conn["voice"] and app.state.tts is not None:
            start_speech(ws, conn, reply_id, reply)

    run_in_background(run())


# ---------------------------------------------------------------------- #
# Proactive SAKI: reminders and check-ins (reminders.py, proactive.py)
# ---------------------------------------------------------------------- #

# Who speaks a proactive line out loud, when several apps are open: only ONE
# of them (otherwise the desktop app and the dashboard talk over each other).
SPEAKER_ORDER = {"desktop": 0, "dashboard": 1}


def pick_speaker(clients: list) -> dict | None:
    """The connection that says it out loud: voice on, not talking already; desktop first, phones last."""
    if app.state.tts is None:
        return None
    able = [c for c in clients if c["conn"]["voice"] and c["conn"]["speaking_id"] is None]
    return min(able, key=lambda c: (c["remote"], SPEAKER_ORDER.get(c["conn"]["client"], 2)), default=None)


async def say_proactively(text: str, kind: str, **extra) -> bool:
    """
    SAKI says something on her own, to every open app (dashboard, desktop,
    phone): an assistant_message with "proactive": kind. One of them speaks it.
    The line is NOT added to the conversation history or memories; each
    session only keeps it as context for the next replies.
    """
    clients = list(app.state.clients.values())
    if not clients:
        return False
    speaker = pick_speaker(clients)
    delivered = 0
    for c in clients:
        ws, conn = c["ws"], c["conn"]
        conn["reply_id"] += 1
        reply_id = conn["reply_id"]
        if not await safe_send(ws, conn, "assistant_message", reply_id=reply_id, text=text,
                               memories_used=0, proactive=kind, spoken=c is speaker, **extra):
            continue
        delivered += 1
        c["session"].add_proactive_line(text)
        if kind == "reminder":
            conn["reminder_followup"] = True    # "snooze it" gets the reminder tools
        if c is speaker:
            start_speech(ws, conn, reply_id, text)
    if delivered:
        app.state.last_activity = time.monotonic()
    return delivered > 0


async def fire_due_reminders():
    """Say every reminder that is due. Only while an app is open: otherwise they wait."""
    if not app.state.clients:
        return
    due = await asyncio.to_thread(app.state.reminders.claim_due)
    for r in due:
        text = reminders.announcement(r)
        log_event("info", "reminders", f"Reminder said: {r['text']}")
        if not await say_proactively(text, "reminder", reminder_id=r["id"]):
            # Everyone left in the meantime: put it back for later.
            await asyncio.to_thread(app.state.reminders.snooze, r["id"], 0)


async def maybe_check_in():
    """A check-in, if proactive.py says it's time (rare: see its rules)."""
    clients = list(app.state.clients.values())
    if not clients or app.state.checkin_busy:
        return
    if any(c["conn"]["busy"] or c["conn"]["speaking_id"] is not None for c in clients):
        return   # mid-conversation: not now
    now = time.monotonic()
    kind = app.state.checkins.due(datetime.now(), now - app.state.last_activity,
                                  now - min(c["since"] for c in clients))
    if kind is None:
        return
    app.state.checkin_busy = True
    try:
        # What she knows about the user (newest first): lets her follow up on
        # an exam or event they mentioned. Read-only, so no memory_lock needed.
        memory = app.state.parts["memory_manager"]
        known = sorted(await asyncio.to_thread(memory.list_all_memories),
                       key=lambda m: m.get("created_at", ""), reverse=True)[:8]
        prompt = checkin_prompt(kind, app.state.checkins.said_today())
        # Morning: a short briefing of the day instead of a plain hello (briefing.py).
        briefed = kind == "morning" and Config.BRIEFING
        if briefed:
            facts, _ = await asyncio.to_thread(briefing.gather, app.state.parts["ai_handler"].client,
                                               app.state.reminders)
            prompt = briefing.checkin_prompt(facts)
        reply = await asyncio.to_thread(app.state.parts["ai_handler"].get_response, prompt,
                                        None, known)
        mood = getattr(reply, "mood", None)
        reply = (reply or "").strip()
        if not reply or reply.strip("-. ") == "":
            # Nothing to say: still counts, so she doesn't ask the model every minute.
            await asyncio.to_thread(app.state.checkins.record, kind, "(nothing)")
            return
        # The user may have started talking while the model was writing.
        if any(c["conn"]["busy"] for c in app.state.clients.values()):
            return
        if await say_proactively(reply, "briefing" if briefed else "checkin", mood=mood):
            await asyncio.to_thread(app.state.checkins.record, kind, reply)
            log_event("info", "check-in", f"SAKI checked in ({kind})")
    except Exception as e:
        log_event("warning", "check-in", f"Check-in failed: {e}")
    finally:
        app.state.checkin_busy = False


async def proactive_loop():
    """Runs for the server's whole life: reminders every few seconds, check-ins every minute."""
    last_checkin_look = 0.0
    while True:
        await asyncio.sleep(Config.REMINDER_CHECK_SECONDS)
        try:
            await fire_due_reminders()
            if time.monotonic() - last_checkin_look >= 60:
                last_checkin_look = time.monotonic()
                run_in_background(maybe_check_in())
        except Exception as e:
            log_event("error", "reminders", f"Reminder check failed: {e}")


def start_speech(ws: WebSocket, conn: dict, reply_id: int, text: str):
    """
    Turn a reply into audio, one short piece at a time, and stream it.

    The browser starts playing piece 1 while piece 2 is still being made,
    so SAKI starts talking after ~1 s instead of after the whole reply.
    Before each piece we check conn["speaking_id"]: if it changed (new
    message, stop button, voice turned off), this job quietly stops.
    """
    conn["speaking_id"] = reply_id

    def still_wanted() -> bool:
        return conn["open"] and conn["speaking_id"] == reply_id

    async def run():
        try:
            for index, piece in enumerate(prepare_speech(text)):
                if not still_wanted():
                    return
                audio = await asyncio.to_thread(app.state.tts.synthesize, piece)
                if not still_wanted():
                    return
                await safe_send(ws, conn, "audio_chunk", reply_id=reply_id, index=index,
                                mime="audio/mpeg",
                                data=base64.b64encode(audio).decode("ascii"))
        except Exception as e:
            log_event("error", "voice output", f"Text-to-speech failed: {e}")
            await safe_send(ws, conn, "error", message="Voice output failed for this reply")
        finally:
            # Tell the browser this reply's audio is complete (or cut short).
            await safe_send(ws, conn, "audio_end", reply_id=reply_id)
            if conn["speaking_id"] == reply_id:
                conn["speaking_id"] = None

    run_in_background(run())


def listening_socket(port: int) -> socket.socket:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind((HOST, port))
    return sock


if __name__ == "__main__":
    import uvicorn
    # One server, two doors: PORT for this PC's browser, REMOTE_PORT for
    # paired phones (via Tailscale). Both only on 127.0.0.1.
    server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=PORT))
    server.run(sockets=[listening_socket(PORT), listening_socket(REMOTE_PORT)])
