# SAKI - Project State & Handover

**Project**: SAKI - personal AI companion (learning project + portfolio piece)
**Updated**: November 21, 2026
**Status**: Stages 1-6 complete (chat, persistence, memory, browser bridge + voice, 3D avatar)
and the Stage 7 cleanup. Next: proactive features, then smart home.

The previous, very detailed Stage 1-3 version of this document is in git history
(`git show 2465e47:PROJECT_STATE.md`).

---

## 1. What SAKI is today

SAKI runs two ways, sharing the same Python "brain":

| Mode | Start | What you get |
|---|---|---|
| **Browser dashboard** (main) | `python src\api_server.py` + `npm --prefix frontend run dev`, open http://localhost:5173 | 3D avatar, chat panel, voice in/out, memory and conversation panels, live status |
| **Terminal** | `python src\main.py` | Text chat with memory; voice with `voice on` / hold `V` |

### Features (all working)

- **Chat** with Groq `openai/gpt-oss-20b` (a reasoning model, so token budgets are large on purpose).
- **Long-term memory**: facts are extracted from conversations by an LLM call, stored in
  `data/memory/memories.json` (+ backup), retrieved by keyword and injected into the prompt.
  In the browser, extraction runs in the background after the reply.
- **Saved conversations** in `data/conversations/` (save / list / load / delete).
- **Voice output**: Fish Audio TTS, streamed to the browser in short MP3 pieces (first audio ~2-3 s).
- **Voice input**: hold-to-talk in the browser (or `V` in the terminal), transcribed by Groq Whisper.
- **3D avatar** (`frontend/public/models/saki_rigged.glb`):
  - 5-bone rig (hips, spine, chest, neck, head): breathing, sway, idle look-around,
    leaning in while you talk, thinking tilt, nodding with her voice.
  - Blinking (shader over the painted eyes).
  - A real mouth: the mesh is cut along the painted smile, with teeth, a fang, a tongue and a
    `mouthOpen` shape key driven by voice loudness.
  - Mood light (green listening / blue thinking / warm speaking) and a glowing floor ring.
- **Dashboard UI** (dark/light): AI Chat (markdown replies), Voice Output, Voice Input, Memory
  (search, filter, delete), Conversations (save/load), Environment (real settings, keys shown
  only as set/missing, display switches), Error Logs (server + browser problems), Memory
  Overview, System Status, Quick Actions (clear chat, reset session, export JSON).
  Responsive: desktop, tablet (cards fold into an Overview panel) and phone layouts.

---

## 2. Architecture

```
Browser (React + Three.js, frontend/)
   │  WebSocket ws://127.0.0.1:8000/ws  (JSON text frames + binary audio frames)
   ▼
src/api_server.py (FastAPI) ── one SakiSession per browser tab
   ├── src/saki_core.py         chat turn, history, memory + conversation operations (no I/O)
   │     ├── ai_handler.py       Groq chat call (system prompt + memories + history)
   │     ├── memory_manager.py   extraction throttling, retrieval, meta-queries
   │     │     ├── memory_extractor.py   LLM-based fact extraction (+ sensitive-data filter)
   │     │     └── memory_store.py       JSON persistence, backup, fuzzy de-duplication
   │     └── conversation_manager.py     saved chats as JSON
   └── src/voice_service.py     TTS (Fish Audio -> MP3 bytes) + STT (Groq Whisper)
         └── voice_text.py       text cleaning/chunking shared with the terminal voice

src/main.py (terminal REPL) uses the same modules directly; voice via voice_handler.py.
```

Key design points:
- **saki_core.SakiSession** holds the logic without `print`/`input`, so both front ends can use it.
- **One MemoryManager** is shared by all browser tabs (one memory file); each tab has its own history.
- **Locks / background jobs** (api_server): memory writes are serialised; extraction, final
  extraction on disconnect and speech run as tracked background jobs, and shutdown waits for them.
- **Security**: server listens on 127.0.0.1 only; WebSocket Origin allow-list (Vite on :5173);
  message/recording size limits; conversation filenames checked against path traversal;
  API keys never leave the server (Environment panel only shows "set"/"missing");
  replies are rendered with react-markdown (no raw HTML).
- The WebSocket message format is documented at the top of `src/api_server.py`.

### Frontend layout (`frontend/src/`)

| Path | Purpose |
|---|---|
| `App.tsx` | UI state (theme, grid, orbit, panels, display switches), layout insets, keyboard shortcuts |
| `components/ui/` | Dashboard: Sidebar, SidePanel (all panel views), RightColumn, InputBar, Chrome (brand, theme switch, status bar), `appContext.ts` |
| `hooks/useSakiSocket.ts` | WebSocket connection, reconnects, all server data and actions |
| `hooks/useVoiceRecorder.ts`, `usePushToTalk.ts` | Microphone recording and hold-to-talk |
| `services/audioPlayer.ts` | Plays streamed speech; measures loudness for the avatar |
| `components/AvatarScene.tsx` | Three.js scene (lights, grid, floor ring, mood light, camera layout) |
| `components/SakiModel.tsx`, `avatarMotion.ts`, `faceOverlay.ts` | Model loading, body motion, blink + mouth |
| `config.ts` | Model path, framing, defaults, backend URL |

### Tools (`tools/blender/`, run with headless Blender 5.2)

- `rig_saki.py` builds `saki_rigged.glb` from `saki.glb`: mouth geometry + shape key, rig and
  weights; `--preview DIR` renders test poses. The original `saki.glb` is never modified.
- `face_landmarks.py` measures where the painted eyes and mouth are (used by the blink shader
  and the mouth builder).

---

## 3. Running it

```powershell
pip install -r requirements.txt          # pinned versions (Python 3.10)
cd frontend; npm install; cd ..
python src\api_server.py                  # terminal 1 - backend on http://127.0.0.1:8000
npm --prefix frontend run dev             # terminal 2 - open http://localhost:5173
```

`.env` (see `.env.example`): `GROQ_API_KEY` (required), `FISH_API_KEY` + `FISH_VOICE_ID` (voice
output), optional `VOICE_MAX_CHARS` (0 = unlimited), `STT_LANGUAGE`, `SAKI_LANGUAGE` (`en` or `hinglish`), `VOICE_DEBUG`, `FISH_TTS_MODEL`, `VISION_MODEL` (camera vision; empty = off), `PC_CONTROL` (`on`/`off`).

Quick check: `powershell -ExecutionPolicy Bypass -File check_status.ps1`.
Problems: `docs/TROUBLESHOOTING.md`.

---

## 4. Stage history

| Stage | Result |
|---|---|
| 1 Core AI | Terminal chat with Groq, history, error handling |
| 2 Persistence | Save / load conversations |
| 3 Memory | LLM extraction, JSON store with backup, retrieval, memory commands |
| 4 Bridge + voice | `saki_core`, FastAPI/WebSocket server, React chat, background extraction, browser TTS/STT |
| 5 Dashboard | Dashboard UI with real-data panels |
| 6 Avatar life | Rig + procedural motion, listening reactions, blinking, real mouth with teeth/tongue |
| 7 Cleanup | Pinned dependencies, markdown replies, Environment + Error Logs panels, docs refresh |

---

## 5. Known limitations

- Memory retrieval is keyword-based (no embeddings yet); "exam" won't find "test".
- The memory-extraction throttle is shared by all browser tabs.
- A backend restart starts a fresh conversation in open tabs (long-term memories are kept).
- Server-side error logs live in memory only (reset on restart).
- The avatar's arms/legs are not rigged (fused AI-generated mesh); only spine/neck/head move.
- Voice input in the Claude desktop browser pane is blocked; use Chrome or Edge.
- `data/memory/*.json` is tracked in git even though `data/` is gitignored: don't commit it casually.

## 6. Next steps (ideas)

- **Proactive features**: reminders, check-ins with permission, quiet hours.
- **Smart home**: Home Assistant integration with confirmations.
- Semantic memory search (embeddings), memory editing in the Memory panel.
- Optional: untrack `data/memory/*.json` from git (`git rm --cached`), after deciding what to keep.
