# Integration Report: Python backend ↔ React dashboard

How SAKI's browser dashboard talks to the Python modules (Stage 4 onwards).

## Shape

```
React dashboard (frontend/, Vite on :5173)
        │  one WebSocket per tab: ws://127.0.0.1:8000/ws
        │  JSON text frames (chat, settings, data) + binary frames (microphone audio)
        ▼
src/api_server.py (FastAPI + uvicorn on 127.0.0.1:8000)
        ├── SakiSession (src/saki_core.py)  ── per tab: conversation history
        │      └── shared: AIHandler, MemoryManager, ConversationManager
        └── voice_service.py ── Fish Audio TTS (MP3 pieces back to the tab), Groq Whisper STT
```

The complete message list is in the docstring at the top of `src/api_server.py`; the matching
TypeScript types are in `frontend/src/types/chat.ts`.

## One chat turn

1. Browser sends `{"type": "user_message", "text": ...}` (or a binary recording: the server
   answers `status: transcribing`, then `transcript`).
2. Server: `status: thinking` → `SakiSession.chat()` on a helper thread → `assistant_message`
   → `status: idle`.
3. In the background: memory extraction (`memory_update` if something was saved) and, with
   voice on, `audio_chunk` pieces followed by `audio_end`.

## Decisions and why

| Decision | Reason |
|---|---|
| WebSocket instead of HTTP calls | The server pushes several things per message (status, reply, audio pieces, memory notices) |
| `saki_core.SakiSession` | `main.py` mixed logic with `input()`/`print()`; the server needed the logic alone |
| One shared `MemoryManager` | One memory file; separate copies would overwrite each other |
| Reply first, extract memories after | Extraction is a second LLM call (1-2 s); users shouldn't wait for it |
| Audio as base64 MP3 pieces with a `reply_id` | Playback starts before the whole reply is converted; stale audio from interrupted replies is dropped |
| 127.0.0.1 + Origin allow-list | Other devices and other websites can't talk to SAKI or read memories |
| API keys reported only as set/missing | Secrets never reach the browser |

## Testing

Offline tests (fake AI/voice, temporary memory store) were run for every message type, including
size limits, unsafe filenames, rejected origins, background-job shutdown and secret redaction;
live tests covered real Groq chat, Fish TTS → Whisper round trips and the dashboard in the browser.
