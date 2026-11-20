"""
SAKI API Server - the bridge between the React frontend and SAKI's Python brain.

    React (browser)  <--WebSocket-->  this file (FastAPI)  -->  saki_core.SakiSession

Run from the project root:
    python src\\api_server.py

Then:
    http://127.0.0.1:8000/health   -> quick "is it alive?" check
    ws://127.0.0.1:8000/ws         -> chat connection

WHY A WEBSOCKET (and not plain HTTP)?
    HTTP is "ask once, get one answer". A WebSocket is a phone call that
    stays open: either side can talk at any time. SAKI needs that, because
    the server will push several things per message ("thinking...", the
    reply, later audio and avatar cues) without the browser asking for each.

MESSAGE FORMAT (JSON, every message has a "type")
    Browser -> server:
        {"type": "user_message", "text": "Hi SAKI"}
        {"type": "clear"}                       start a fresh conversation
        {"type": "ping"}                        connection check
    Server -> browser:
        {"type": "connected", "session_id": "ab12cd34"}
        {"type": "status", "state": "thinking" | "idle"}
        {"type": "assistant_message", "text": "...", "memories_used": 2}
        {"type": "memory_update", "stored": 1}  sent a bit AFTER the reply,
                                                only if new memories were saved
        {"type": "cleared"}
        {"type": "pong"}
        {"type": "error", "message": "..."}

Phase 2 is text only. Voice and avatar messages are added in later phases.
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
import json
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
from memory_manager import MemoryManager
from saki_core import SakiSession


# ---------------------------------------------------------------------- #
# Settings
# ---------------------------------------------------------------------- #

# 127.0.0.1 = only this computer can connect. (0.0.0.0 would expose SAKI,
# and your memories, to every device on your network.)
HOST = "127.0.0.1"
PORT = 8000

# Web pages allowed to talk to SAKI: the Vite dev server.
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

# Reject absurdly long messages (protects your Groq quota).
MAX_MESSAGE_CHARS = 4000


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


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs once when the server starts (before yield) and stops (after)."""
    app.state.parts = build_shared_parts()
    # Only one memory extraction at a time may write the memory file.
    # (Chat replies don't write memories, so they don't need this lock.)
    app.state.memory_lock = asyncio.Lock()
    # Background jobs still running (see run_in_background).
    app.state.bg_tasks = set()
    app.state.connections = 0
    print(f"\n🤖 SAKI API Server Started on http://{HOST}:{PORT}")
    print(f"   WebSocket: ws://{HOST}:{PORT}/ws\n")

    yield

    # On shutdown (Ctrl+C), let running extractions finish so no memory is lost.
    pending = list(app.state.bg_tasks)
    if pending:
        print(f"💭 Finishing {len(pending)} memory extraction(s) before exit...")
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
        "connections": app.state.connections,
    }


# ---------------------------------------------------------------------- #
# WebSocket endpoint
# ---------------------------------------------------------------------- #

async def send(ws: WebSocket, msg_type: str, **data):
    """Send one JSON message: {"type": msg_type, ...data}."""
    await ws.send_json({"type": msg_type, **data})


@app.websocket("/ws")
async def chat_socket(ws: WebSocket):
    # SECURITY: any website open in your browser could try to connect to
    # ws://127.0.0.1:8000 and chat with SAKI (and read your memories).
    # Browsers always send an "Origin" header saying which page is
    # connecting, so we only accept our own frontend. Non-browser tools
    # (like a Python test script) send no Origin and are allowed.
    origin = ws.headers.get("origin")
    if origin is not None and origin not in ALLOWED_ORIGINS:
        print(f"🚫 Rejected WebSocket from origin: {origin}")
        await ws.close(code=1008)  # 1008 = "policy violation"
        return

    await ws.accept()

    session = SakiSession(**app.state.parts)
    # Per-connection flags; background jobs check "open" before replying.
    conn = {"open": True}
    session_id = uuid.uuid4().hex[:8]
    app.state.connections += 1
    print(f"🔌 Client connected   [{session_id}] ({app.state.connections} open)")
    await send(ws, "connected", session_id=session_id)

    try:
        while True:
            try:
                raw = await ws.receive_text()
                msg = json.loads(raw)
                if not isinstance(msg, dict):
                    raise ValueError
            except (KeyError, ValueError):
                # KeyError: a binary frame was sent; ValueError: bad JSON.
                await send(ws, "error", message="Messages must be JSON objects")
                continue

            await handle_message(ws, session, conn, msg)

    except WebSocketDisconnect:
        pass
    finally:
        conn["open"] = False
        app.state.connections -= 1
        print(f"🔌 Client disconnected [{session_id}] ({app.state.connections} open)")
        # Same idea as main.py's exit handler: don't lose facts from the
        # last exchange when the tab is closed. Run as a tracked background
        # job so that server shutdown waits for it instead of cancelling it.
        if session.history:
            async def final_extraction():
                try:
                    async with app.state.memory_lock:
                        await asyncio.to_thread(session.extract_from_last_exchange)
                except Exception as e:
                    print(f"⚠️  Final extraction failed [{session_id}]: {e}")
            run_in_background(final_extraction())


def run_in_background(coro):
    """
    Start a job without waiting for it ("fire and forget"), but remember it
    so shutdown can wait for it. asyncio only keeps weak references to
    tasks, so without app.state.bg_tasks a task could vanish mid-run.
    """
    task = asyncio.create_task(coro)
    app.state.bg_tasks.add(task)
    task.add_done_callback(app.state.bg_tasks.discard)


def start_background_extraction(ws: WebSocket, session: SakiSession, conn: dict,
                                user_text: str, reply: str):
    """
    Extract memories from one exchange WITHOUT making the user wait.

    Before Phase 3 the order was: AI reply -> extraction (a 2nd LLM call,
    1-2 s) -> send reply. Now the reply is sent first and this job runs
    afterwards. asyncio.create_task means "start this, but don't wait for it".
    """
    async def run():
        try:
            async with app.state.memory_lock:
                stored = await asyncio.to_thread(session.extract_memories, user_text, reply)
        except Exception as e:
            print(f"⚠️  Background extraction failed: {e}")
            return
        if stored and conn["open"]:
            try:
                await send(ws, "memory_update", stored=stored)
            except Exception:
                pass  # the tab closed in the meantime; the memory is saved anyway

    run_in_background(run())


async def handle_message(ws: WebSocket, session: SakiSession, conn: dict, msg: dict):
    """
    Route one incoming message by its "type".

    The receive loop awaits this function, so each connection handles one
    message at a time: a second message waits until SAKI has answered the first.
    """
    msg_type = msg.get("type")

    if msg_type == "ping":
        await send(ws, "pong")

    elif msg_type == "clear":
        session.clear()
        await send(ws, "cleared")

    elif msg_type == "user_message":
        text = msg.get("text")
        if not isinstance(text, str) or not text.strip():
            await send(ws, "error", message="'text' must be a non-empty string")
            return
        if len(text) > MAX_MESSAGE_CHARS:
            await send(ws, "error", message=f"Message too long (max {MAX_MESSAGE_CHARS} characters)")
            return

        await send(ws, "status", state="thinking")
        try:
            # session.chat is ordinary (blocking) code that waits on Groq
            # for seconds. to_thread runs it on a helper thread so the
            # server stays responsive to other connections meanwhile.
            # extract=False: memories are extracted in the background below.
            result = await asyncio.to_thread(session.chat, text, False)
        except Exception as e:
            print(f"❌ Chat turn failed: {e}")
            await send(ws, "error", message="Something went wrong on SAKI's side.")
        else:
            if result.ok:
                await send(
                    ws, "assistant_message",
                    text=result.reply,
                    memories_used=len(result.memories_used),
                )
                start_background_extraction(ws, session, conn, text, result.reply)
            else:
                await send(ws, "error", message=result.error)
        finally:
            await send(ws, "status", state="idle")

    else:
        await send(ws, "error", message=f"Unknown message type: {msg_type!r}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=HOST, port=PORT)
