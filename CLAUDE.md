# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

SAKI is a personal AI companion: a terminal chat app (Python) with persistent long-term memory, optional voice I/O, and a separate 3D avatar frontend (React/Three.js). The roadmap and handover notes are in `PROJECT_STATE.md`; `docs/TROUBLESHOOTING.md` and `IMPORTANT_USAGE_NOTES.md` cover known gotchas.

## Commands

Windows / PowerShell project, run from the repo root.

```powershell
pip install -r requirements.txt     # no pinned versions
python src\main.py                  # run the terminal app
python verify_fixes.py              # checks that config/token-budget fixes are in place
python test_meta_query.py           # meta-query detection script
python test_memory_integration.py   # memory integration script
```

- There is no pytest suite, linter, or build step for Python. The `test_*.py` files and `verify_fixes.py` are standalone scripts. Several of them insert `src/` into `sys.path`, so run them from the repo root. Manual scenarios are in `TESTING.md`.
- Frontend (`frontend/`, separate npm project): `npm run dev`, `npm run build` (runs `tsc` then `vite build`), `npm run inspect-model` (inspects the GLB in `model/`). `frontend/README.md` has the keyboard shortcuts.

Required `.env` (see `.env.example`): `GROQ_API_KEY`, `FISH_API_KEY`, `FISH_VOICE_ID`. Optional: `VOICE_MAX_CHARS` (0 means unlimited), `STT_LANGUAGE`, `VOICE_DEBUG`, `FISH_TTS_MODEL`.

## Architecture

All Python lives flat in `src/`, and modules import each other by bare name (`from memory_store import ...`). Run `src/main.py` directly rather than as a package.

- `main.py` is the REPL. `process_command()` handles the commands (exit, clear, save, list, memory commands, voice toggling) and returns `'exit'`, `'continue'`, or `None`. `None` means the input is chat and goes to `handle_user_message()`. Session state lives in a mutable `state` dict because the nested functions rebind it. A module-level `cleaned_up` flag and an exit handler (`cleanup_on_exit`) make sure memories are extracted even if the window is closed unexpectedly.
- `config.py` holds the `Config` class: model name, system prompt, token budgets, voice/STT settings, and `MAX_HISTORY`. The model is `openai/gpt-oss-20b` on Groq, which is a reasoning model. Reasoning tokens count against `max_tokens`, so `CHAT_MAX_TOKENS` and `EXTRACTION_MAX_TOKENS` are deliberately large. Keep them generous or responses and extractions come back empty or truncated.
- `ai_handler.py` wraps the Groq chat call. It builds the prompt from the system prompt, retrieved memories, and the trimmed conversation history.
- Memory is three layers:
  - `memory_manager.py` is the orchestrator. It handles extraction throttling (`message_count`; `force=True` bypasses it), retrieval, and meta-queries such as "what do you know about me".
  - `memory_extractor.py` uses an LLM call to pull facts out of each exchange. It includes a sensitive-pattern filter, which was recently narrowed to avoid false positives like "secret code".
  - `memory_store.py` is JSON persistence with a backup file and fuzzy duplicate detection. It stores to `data/memory/memories.json` and `memories_backup.json`.
- `conversation_manager.py` saves and loads whole chats as JSON in `data/conversations/`.
- `voice_handler.py` covers TTS (Fish Audio, chunked and played from a background worker thread via pygame) and push-to-talk STT (`sounddevice` plus the `keyboard` hotkey, transcribed through Groq Whisper).

Flow per chat turn: retrieve relevant memories, call the AI with history plus memories, print the reply, optionally speak it, then `extract_and_store`. History is trimmed to `MAX_HISTORY` and must start with a `user` message.

The `frontend/` avatar is currently a standalone viewer. Nothing in `frontend/src` talks to the Python app yet.

## Gotchas

- `data/` is gitignored, but `data/memory/*.json` currently shows as tracked and modified in git status. Don't commit personal memory contents casually.
- Python 3.10 and Windows-only assumptions (the `keyboard` and `sounddevice` libraries, PowerShell scripts).
