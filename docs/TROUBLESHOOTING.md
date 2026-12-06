# SAKI Troubleshooting

Quick status check (backend + frontend):

```powershell
powershell -ExecutionPolicy Bypass -File check_status.ps1
```

The dashboard's **Error Logs** panel lists recent server and browser problems, and the
**Environment** panel shows the backend's settings (API keys only as set / missing).

---

## The dashboard says "Offline" / can't reach the backend

1. Start the backend from the project root and leave the window open:
   ```powershell
   python src\api_server.py
   ```
   It should print `SAKI API Server Started on http://127.0.0.1:8000`.
2. Check it answers: open http://127.0.0.1:8000/health; you should see `{"status":"healthy",...}`.
3. The page reconnects by itself every few seconds; no reload needed.
4. Still offline? The page must be served from **http://localhost:5173** (or 127.0.0.1:5173):
   the backend only accepts connections from that address. Error Logs will show
   "Rejected a connection from another website" if this is the problem.

## `npm run dev` fails with "Port 5173 is already in use"

Vite is set to *strict port* on purpose (the backend only trusts 5173). Close the other
Vite window, or find the process using the port:

```powershell
Get-Process -Id (Get-NetTCPConnection -LocalPort 5173).OwningProcess
```

## The backend won't start

- Python 3.10+: `python --version`
- Dependencies: `pip install -r requirements.txt`
- `.env` must contain `GROQ_API_KEY` (the server stops with a clear message if it's missing).
- Port 8000 in use: stop the other server window, or find it with
  ```powershell
  Get-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess
  ```

## Voice

| Symptom | Fix |
|---|---|
| "Voice output unavailable" | Add `FISH_API_KEY` (and `FISH_VOICE_ID`) to `.env`, restart the backend |
| Voice on, but silent | Click anywhere on the page once (browsers block audio until you interact), then send again |
| SAKI talks for minutes | `VOICE_MAX_CHARS=0` means unlimited; set e.g. `VOICE_MAX_CHARS=600` in `.env` |
| Mic button does nothing / "Microphone access is blocked" | Allow the microphone from the icon in the address bar. The Claude desktop browser pane blocks microphones: use Chrome or Edge |
| "No speech detected (too quiet)" | Hold the button while speaking, closer to the mic |
| "Rate limit reached" / "Groq's free daily limit ... is used up" | Groq's free limits are per model. SAKI switches to `FALLBACK_MODELS` (default `openai/gpt-oss-120b`) by herself; this message means that one is out too. Wait the time it says (daily limits reset over 24 h) |

## The 3D model

| Symptom | Fix |
|---|---|
| Changes to `saki_rigged.glb` don't show | Do a full page reload. Changing only the `#...` part of the address does **not** reload the page |
| Want the original, unrigged model | In `frontend/src/config.ts` set `MODEL_PATH: '/models/saki.glb'` |
| Rebuild the rigged model (after changing `tools/blender/rig_saki.py`) | See the command at the top of that file (headless Blender 5.2) |
| Mood light or face animation unwanted | Environment panel → Display switches (remembered per browser) |
| Looks choppy in the Claude desktop browser pane | The pane throttles rendering; Chrome/Edge run at full speed |

## Frontend build errors

```powershell
cd frontend
npm install
npm run build        # runs tsc, then vite build; shows the exact error
```

## Complete reset

```powershell
# stop both servers (Ctrl+C in their windows), then:
python src\api_server.py                 # window 1
npm --prefix frontend run dev            # window 2
# open http://localhost:5173 and press Ctrl+Shift+R
```

The terminal app (`python src\main.py`) works independently of the dashboard and is a good
way to check that the Groq key and memory work.
