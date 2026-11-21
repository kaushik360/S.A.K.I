# SAKI - Personal AI Companion

**S**mart **A**I **K**ompanion **I**nterface

## About
SAKI is my personal AI companion project - a portfolio piece and practical tool that combines:
- ChatGPT-like intelligence
- Voice interaction (speak to her, hear her answer)
- Persistent long-term memory
- A 3D anime avatar that breathes, listens, blinks and talks
- Smart home integration (future)

## Current Status

| Stage | Status |
|---|---|
| 1 - Core AI (Groq chat, terminal) | ✅ |
| 2 - Conversation persistence | ✅ |
| 3 - Intelligent long-term memory | ✅ |
| 4 - Browser bridge (FastAPI + WebSocket) and voice | ✅ |
| 5 - Dashboard UI | ✅ |
| 6 - Living 3D avatar (rig, blinking, real mouth) | ✅ |
| 7 - Cleanup (pinned deps, logs, settings, docs) | ✅ |
| Next - proactive features, smart home | ⏳ |

Full details: [`PROJECT_STATE.md`](PROJECT_STATE.md).

## Quick start

```powershell
pip install -r requirements.txt
cd frontend; npm install; cd ..
copy .env.example .env        # then add your API keys
python src\api_server.py      # window 1: backend
npm --prefix frontend run dev # window 2: open http://localhost:5173
```

Prefer the terminal? `python src\main.py` still works on its own.

## Tech Stack
- **Backend**: Python 3.10, FastAPI + WebSocket, JSON storage
- **AI**: Groq (`openai/gpt-oss-20b` chat, Whisper speech-to-text)
- **Voice output**: Fish Audio
- **Frontend**: React 18, TypeScript, Vite, Three.js / React Three Fiber
- **3D tooling**: Blender 5.2 scripts in `tools/blender/` (rig, mouth, face landmarks)

## Documentation
- [`PROJECT_STATE.md`](PROJECT_STATE.md) - architecture, features, how it fits together
- [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) - when something doesn't work
- [`IMPORTANT_USAGE_NOTES.md`](IMPORTANT_USAGE_NOTES.md) - terminal app memory tips
- `docs/` - learning notes and stage summaries
