<div align="center">

# ✦ S.A.K.I

### **S**uperior **A**utonomous **K**nitted **I**ntelligence

*A personal AI companion with long-term memory, a voice, and a living 3D anime avatar.*

![Python](https://img.shields.io/badge/Python-3.10-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-WebSocket-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D-000000?logo=threedotjs&logoColor=white)
![Groq](https://img.shields.io/badge/AI-Groq-F55036)
![Blender](https://img.shields.io/badge/Blender-5.2-F5792A?logo=blender&logoColor=white)

<img src="docs/images/dashboard.png" alt="SAKI dashboard: the 3D avatar standing on a glowing ring, surrounded by chat, memory and status panels" width="100%">

</div>

---

## What SAKI can do

| | |
|---|---|
| 🧠 **Remembers you** | Learns facts from your conversations (goals, preferences, projects) and uses them in later chats, across days. |
| 🗣️ **Talks and listens** | Hold the mic button and speak; SAKI answers out loud, streaming her voice so she starts talking within seconds. |
| 🧍 **Feels alive** | A rigged 3D avatar that breathes, looks around, leans in while you talk, tilts her head while thinking and nods as she speaks. |
| 👁️ **Can see you** | Turn on your camera and ask "what am I holding?" or press 👁 Look. Or switch on **Live mode** and she keeps watching: the browser spots changes itself and she glances only when something changes, within Groq's free limits. Pictures are never stored. |
| 🖱️ **Controls your PC** | "Spotify khol do", "close this tab", "volume 30", "next song", "battery kitna hai?": she opens and closes apps, browser tabs, searches, controls volume and music, and can lock, sleep, restart or shut down. Closing apps and power actions always ask you Yes/No first. |
| 📱 **On your phone too** | The full dashboard on your phone, at home or on mobile data, through your own private Tailscale network. A new phone pairs once with a 6-digit code from the PC; you can remove it any time. See [`docs/PHONE_ACCESS.md`](docs/PHONE_ACCESS.md). |
| 😊 **Real facial animation** | She blinks, and her mouth is real geometry with teeth and a tongue, opening with the loudness of her voice. |
| 🖥️ **A proper dashboard** | Chat with markdown, memory browser, saved conversations, live system status, settings and error logs, in dark or light mode, on desktop, tablet or phone. |
| 🔒 **Private by design** | Runs locally; memories stay on your computer; API keys never reach the browser. |

---

## How it works

```mermaid
flowchart LR
    U([You]) -->|type or speak| UI[React dashboard<br/>+ 3D avatar]
    UI <-->|WebSocket| API[FastAPI server]
    API --> CORE[SAKI core<br/>chat · memory · history]
    CORE --> LLM[Groq LLM]
    CORE <--> MEM[(Long-term memory<br/>JSON)]
    API --> TTS[Fish Audio<br/>text-to-speech]
    API --> STT[Groq Whisper<br/>speech-to-text]
```

1. You type or hold the mic; recordings are transcribed by **Whisper**.
2. SAKI pulls relevant **memories**, asks the **LLM**, and replies immediately.
3. In the background she **extracts new facts** to remember and **streams her voice**, while the avatar reacts to every state: listening, thinking, speaking.

The same Python core also powers a **terminal version** (`python src\main.py`).

---

## Quick start

**Requirements:** Windows, Python 3.10, Node.js 18+, a [Groq](https://console.groq.com) API key (and a [Fish Audio](https://fish.audio) key for her voice).

```powershell
pip install -r requirements.txt
cd frontend; npm install; cd ..
copy .env.example .env          # add your API keys to .env
```

Then **double-click `start_saki.bat`**. It checks your setup, starts the backend and the
dashboard in their own windows, waits until both are ready and opens SAKI in your browser.
Close the "SAKI Backend" and "SAKI Frontend" windows to stop her.

Or start them yourself, in two terminals:

```powershell
python src\api_server.py        # backend  → http://127.0.0.1:8000
npm --prefix frontend run dev   # frontend → open http://localhost:5173
```

Something not working? See [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md).

---

## Tech stack

| Layer | Technologies |
|---|---|
| **AI** | Groq `openai/gpt-oss-20b` (chat + memory extraction), Groq Whisper (speech-to-text), Groq `qwen/qwen3.8-27b` (vision) |
| **Voice** | Fish Audio text-to-speech, streamed as MP3 pieces; Web Audio loudness metering |
| **Backend** | Python 3.10, FastAPI, WebSockets, JSON storage with backups |
| **Frontend** | React 18, TypeScript, Vite, Three.js / React Three Fiber, react-markdown, lucide icons |
| **3D pipeline** | Headless Blender 5.2 scripts: rig + weights, mouth cut with teeth/tongue, face landmark scanning |

---

## Project structure

```
S.A.K.I/
├── src/                  Python backend (api_server, saki_core, memory, voice, terminal app)
├── frontend/             React dashboard + 3D avatar
│   └── public/models/    saki.glb (original) · saki_rigged.glb (rigged, with mouth)
├── tools/blender/        rig_saki.py · face_landmarks.py
└── docs/                 troubleshooting, integration report, learning notes
```

---

## Roadmap

- [x] Core AI chat (terminal)
- [x] Conversation persistence
- [x] Intelligent long-term memory
- [x] Browser bridge (FastAPI + WebSocket) and voice in/out
- [x] Dashboard UI
- [x] Living 3D avatar: rig, blinking, real mouth
- [x] Cleanup: pinned dependencies, settings and error-log panels
- [ ] Proactive features: reminders and check-ins
- [ ] Smarter memory search (meaning, not just keywords)
- [ ] Smart home integration

Details and design decisions: [`PROJECT_STATE.md`](PROJECT_STATE.md) · [`docs/INTEGRATION_FINAL_REPORT.md`](docs/INTEGRATION_FINAL_REPORT.md)

---

<div align="center">
<sub>✦ SAKI · always here for you ✦</sub>
</div>
