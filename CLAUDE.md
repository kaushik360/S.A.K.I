# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

SAKI is a personal AI companion: a Python backend with persistent long-term memory and voice I/O, used either from a terminal app or from a React/Three.js browser dashboard with a 3D avatar. The handover notes are in `PROJECT_STATE.md`; `docs/TROUBLESHOOTING.md` and `IMPORTANT_USAGE_NOTES.md` cover known gotchas.

## Commands

Windows / PowerShell project, run from the repo root.

```powershell
pip install -r requirements.txt     # pinned versions (Python 3.10)
python src\api_server.py            # backend for the dashboard (http://127.0.0.1:8000)
npm --prefix frontend run dev       # dashboard (http://localhost:5173, strict port)
python src\main.py                  # terminal app (works without the dashboard)
npm --prefix desktop start          # SAKI on the Windows desktop (Electron; needs the two above running)
wscript desktop\launch.vbs          # same, no terminal: starts backend + Vite hidden if needed (logs in data\logs), stops them on Quit; the "SAKI" desktop shortcut runs this
python verify_fixes.py              # checks that config/token-budget fixes are in place
python test_meta_query.py           # meta-query detection script
python test_memory_integration.py   # memory integration script
```

- There is no pytest suite, linter, or build step for Python. The `test_*.py` files and `verify_fixes.py` are standalone scripts. Several of them insert `src/` into `sys.path`, so run them from the repo root. Manual scenarios are in `TESTING.md`.
- Frontend (`frontend/`, separate npm project): `npm run dev`, `npm run build` (runs `tsc` then `vite build`), `npm run inspect-model`.
- Blender tooling (headless Blender 5.2): `tools/blender/rig_saki.py` rebuilds `frontend/public/models/saki_rigged.glb` from `saki.glb` (rig, real mouth with teeth/tongue, `mouthOpen` shape key; `--preview DIR` renders test poses); `tools/blender/face_landmarks.py` measures the painted eyes/mouth. Commands are in each file's docstring.

Required `.env` (see `.env.example`): `GROQ_API_KEY`, `FISH_API_KEY`, `FISH_VOICE_ID`. Optional: `VOICE_MAX_CHARS` (0 means unlimited), `STT_LANGUAGE`, `SAKI_LANGUAGE` (`en` default, or `hinglish`: replies in Roman-letter Hindi+English, STT auto-detects and gets a Roman-script prompt; see `config.py`), `SAKI_REPLY_LANGUAGE` (her replies only, defaults to `SAKI_LANGUAGE`; `en` with `SAKI_LANGUAGE=hinglish` = Hinglish speech input, English replies), `VOICE_DEBUG`, `FISH_TTS_MODEL`, `VISION_MODEL` (Groq image model, default `qwen/qwen3.8-27b`; empty = vision off), `PC_CONTROL` (`on` default / `off`), `MEMORY_SEARCH` (`semantic` default / `keyword`), `MEMORY_EMBED_MODEL`, `MEMORY_MIN_GAP`.

## Architecture

All Python lives flat in `src/`, and modules import each other by bare name (`from memory_store import ...`). Run scripts directly rather than as a package.

- `api_server.py` is the FastAPI bridge for the dashboard: `/health` and a `/ws` WebSocket (JSON text frames + binary audio frames; the message format is documented in its module docstring). One `SakiSession` per connection; one shared `MemoryManager`. Memory writes go through `memory_lock`; memory extraction, final extraction on disconnect and streamed speech run via `run_in_background` (tracked so shutdown waits). Listens on 127.0.0.1 with a WebSocket Origin allow-list (`ALLOWED_ORIGINS`, Vite on :5173). Problems go through `log_event` into `EVENT_LOG` (the dashboard's Error Logs panel); `environment_info()` never sends API key values.
- `saki_core.py` (`SakiSession`) is the chat/memory/conversation logic without `print`/`input`: `chat(text, extract=...)`, memory and conversation operations, filename checks against path traversal.
- `main.py` is the terminal REPL. `process_command()` handles the commands (exit, clear, save, list, memory commands, voice toggling) and returns `'exit'`, `'continue'`, or `None`. `None` means the input is chat and goes to `handle_user_message()`. Session state lives in a mutable `state` dict because the nested functions rebind it. A module-level `cleaned_up` flag and an exit handler (`cleanup_on_exit`) make sure memories are extracted even if the window is closed unexpectedly.
- `config.py` holds the `Config` class: model name, system prompt, token budgets, voice/STT settings, and `MAX_HISTORY`. The model is `openai/gpt-oss-20b` on Groq, which is a reasoning model. Reasoning tokens count against `max_tokens`, so `CHAT_MAX_TOKENS` and `EXTRACTION_MAX_TOKENS` are deliberately large. Keep them generous or responses and extractions come back empty or truncated.
- `ai_handler.py` wraps the Groq chat call. It builds the prompt from the system prompt, retrieved memories, and the trimmed conversation history.
- Memory is three layers:
  - `memory_manager.py` is the orchestrator. It handles extraction throttling (`message_count`; `force=True` bypasses it), retrieval, and meta-queries such as "what do you know about me".
  - `memory_extractor.py` uses an LLM call to pull facts out of each exchange. It includes a sensitive-pattern filter (narrowed to avoid false positives like "secret code").
  - `memory_store.py` is JSON persistence with a backup file and fuzzy duplicate detection. Its default folder is `<project root>/data/memory` regardless of the launch folder.
  - `memory_search.py` (`semantic_search`) finds memories by meaning: fastembed runs `paraphrase-multilingual-MiniLM-L12-v2` locally on the CPU (downloaded once into `data/models/`, loaded in a background thread at startup; vectors cached in `data/memory/embeddings.json`). A memory counts only if it beats the median score of fixed `ANCHORS` (ordinary made-up facts) by `MEMORY_MIN_GAP`; a fixed cutoff let "hi" through. `search()` returns None until the model is ready or if it can't load, and `get_relevant_memories` then uses the old keyword search. EmbeddingGemma was tried but needs `tokenizers` >= 0.20 (the global Python has 0.19.1, pinned by other packages).
- Vision: `vision.py` is SAKI's eyes. The browser attaches a camera frame to messages while the camera is on (`user_message.image`, or `camera_frame` before a voice recording). The server only looks when `look` is true (the 👁 button) or `wants_to_look(text)` matches; the vision model writes short, question-focused notes, which `ai_handler` adds to the system prompt (kept for 2 follow-up turns in `SakiSession.seen_notes`). Frames are never stored; notes never enter history, saved conversations, or memory extraction (`reply_for_memory`). Live mode (`live_mode` / `live_frame`): `frontend/src/hooks/useLiveVision.ts` compares a 32x24 thumbnail every second and sends a 512px frame only when the picture changed; `start_live_glance` glances in the background at most once per `Config.LIVE_MIN_SECONDS` and pauses live mode when Groq's remaining daily requests drop below `Config.LIVE_RESERVE`. The latest glance becomes `live` notes for chat turns that didn't look.
- PC control: `pc_control.py` is a fixed list of actions (`ACTIONS`: apps, browser tabs, web search, volume, media keys, folders, PC status, lock/sleep/restart/shutdown) with strict argument checks; no free-form commands. `ai_handler.get_response(tools=, run_tool=)` runs a tool loop (max `MAX_TOOL_ROUNDS`). `api_server.make_tool_runner` runs safe actions directly; risky ones (`Action.risky`) become a Yes/No card (`action_confirm`) that only the user's `confirm_action` runs (`handle_confirm`, expires after `Config.ACTION_CONFIRM_SECONDS`). Tools are only sent when `pc_control.wants_pc_action(text)` matches or the previous turn acted (the tool list is ~700 tokens; Groq's per-minute token limit). Protected from closing/keys: SAKI's own windows, terminals, Explorer, the Claude app. `PC_CONTROL=off` disables it.
- Desktop app (`desktop/`, Electron, `docs/DESKTOP_MATE_PLAN.md`): a small transparent always-on-top window that is SAKI's body; `main.js` moves it (drag/throw/fall physics, sitting on window edges via `windows.js` koffi→user32, idle walks) and sends `saki:body` states; the page is `frontend/src/DesktopApp.tsx` (`?mode=desktop`: bubble, chat box, push-to-talk toggle). Move the window only with `moveTo()` (setBounds). Gestures/idle life (cursor follow, tilt, nod, laugh, bounce, dizzy, goodbye, yawn/doze, dance, trip, edge peek, taskbar sit): `avatarGestures.ts` + the plan's "Animations" section. Opt-in window comments: `saki:focus` → `window_comment` → `api_server.start_window_comment` (one line, not stored, rate-limited by `Config.COMMENT_MIN_SECONDS`).
- Phone access (`docs/PHONE_ACCESS.md`): the backend listens on two 127.0.0.1 ports in one uvicorn server: `PORT` 8000 (this PC's browser, Origin allow-list, no auth) and `REMOTE_PORT` 8100 (the "phone door"; `is_remote` checks the arrival port from `ws.scope["server"]`). Tailscale Serve forwards `https://<pc>.ts.net/` → Vite :5173 and `/ws` → :8100 (`setup_phone_access.bat`). On the phone door every connection must `auth` with a device key or `pair` with the 6-digit code from the PC (`authenticate`, `devices.py`; keys stored only as SHA-256 hashes in `data/devices.json`). Device management (`pair_start`, `list_devices`, `revoke_device`) is PC-only; revoking closes that device's sockets. Frontend: `CONFIG.BACKEND.WS_URL` picks `wss://<host>/ws` when not on localhost; `PairingScreen.tsx` and the Devices panel. Vite `allowedHosts: ['.ts.net']`, `host: '127.0.0.1'` (Tailscale forwards to IPv4; plain "localhost" was IPv6-only). DNS-free fallback: `tailscale serve --tcp=8080` forwards `http://<tailscale-ip>:8080` to Vite, whose `server.proxy['/ws']` passes the socket to :8100 (http pages use `ws://`, so phone mic/camera need Chrome's insecure-origin flag).
- `conversation_manager.py` saves and loads whole chats as JSON in `data/conversations/`.
- Voice: `voice_service.py` (server: Fish Audio TTS to MP3 bytes, Groq Whisper STT with format sniffing) and `voice_handler.py` (terminal: pygame playback, `keyboard` push-to-talk). Both use `voice_text.py` for text cleaning/chunking.

Flow per chat turn: retrieve relevant memories, call the AI with history plus memories, reply, optionally speak it, then extract memories (in the browser: in the background after the reply). History is trimmed to `MAX_HISTORY` and must start with a `user` message.

Frontend (`frontend/src`): `App.tsx` holds UI state and layout insets; `components/ui/` is the dashboard (sidebar, panels, right column, input bar); `hooks/useSakiSocket.ts` owns the WebSocket and all server data; `services/audioPlayer.ts` plays streamed speech and measures loudness; `components/VrmModel.tsx` shows SAKI as a VRM (`public/models/saki.vrm`, made in VRoid Studio; `@pixiv/three-vrm` pinned 3.5.5): `AvatarMotion` on the VRM's normalized humanoid bones (`rigFromBones`), arm/hand/finger poses and gestures from `avatarPoses.ts` (`VrmPoser`: relaxed, clasp while listening/idle, chin while thinking, wave on greetings via `AvatarSignals.greetings`, speech-driven gestures; poses are rotation numbers tuned by eye, `forced` pose + `window.__saki` exist only in dev for checking them), VRM blink, lip-sync via the `aa/ih/ou/ee/oh` expressions, eyes on the camera (`vrm.lookAt`), spring-bone physics (`vrm.update`). If the VRM fails to load (or `CONFIG.AVATAR.USE_VRM` is false) it lazy-loads the old `components/SakiModel.tsx` + `avatarMotion.ts` + `faceOverlay.ts` (rigged GLB: bones, blink shader, `mouthOpen` morph target). Replies render through `react-markdown` (no raw HTML).

## Gotchas

- `data/` is gitignored, but `data/memory/*.json` is tracked in git and shows as modified. Don't commit personal memory contents casually.
- Python 3.10 and Windows-only assumptions (the `keyboard` and `sounddevice` libraries, PowerShell scripts).
- The backend only accepts browser connections from port 5173 on `PORT` 8000; Vite uses `strictPort`. Port 8100 is the phone door (paired devices only); don't expose either port beyond 127.0.0.1.
- After rebuilding `saki_rigged.glb`, do a full page reload (a `#hash`-only change does not reload).
- The Claude desktop browser pane blocks microphones and throttles rendering: test voice input and animation smoothness in Chrome/Edge.
