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

<img src="docs/images/dashboard.png" alt="SAKI dashboard: the 3D VRoid avatar standing on a glowing ring over a grid floor, surrounded by chat, memory and status panels" width="100%">

</div>

---

## What SAKI can do

| | |
|---|---|
| 🧠 **Remembers you** | Learns facts from your conversations (goals, preferences, projects) and uses them in later chats, across days. Close the tab or restart and she **picks up where you left off**: the chat is auto-saved after every reply and comes back when you reconnect (Clear Chat starts fresh). |
| 🗣️ **Talks and listens** | Hold the mic button and speak, or switch on **hands-free** (👂 in the message bar, or her desktop menu) and just talk: she hears when you start and answers when you pause, and you can interrupt her by talking over her. She answers out loud, streaming her voice so she starts talking within seconds. |
| 🧍 **Feels alive** | A rigged 3D avatar that breathes, looks around, leans in while you talk, tilts her head while thinking and nods as she speaks. She picks her own face for every reply (happy, sad, surprised, calm, a playful pout) and shows it while she says it. |
| 👁️ **Can see you** | Turn on your camera and ask "what am I holding?" or press 👁 Look. Or switch on **Live mode** and she keeps watching: the browser spots changes itself and she glances only when something changes, within Groq's free limits. Pictures are never stored. |
| 🖱️ **Controls your PC** | "Spotify khol do", "close this tab", "volume 30", "next song", "battery kitna hai?": she opens and closes apps, browser tabs, searches, controls volume and music, and can lock, sleep, restart or shut down. Closing apps and power actions always ask you Yes/No first. |
| 🔎 **Looks things up** | "Who won the match yesterday?", "bitcoin price?", "aaj ka mausam?": when she needs current facts she searches the web herself (Groq's built-in browser search, no extra key) and answers in her own words, with the sources linked in the chat. |
| 📅 **Knows your day** | Connect Google once and ask "what do I have today?" or "any new emails?": she reads your calendar and unread mail (never stored), and "put gym at 6 tomorrow on my calendar" or "remove the dentist on Friday" adds or deletes events. Each morning she greets you with a short spoken briefing: weather, headlines, today's events, reminders and who's emailed you. See [`docs/GOOGLE_SETUP.md`](docs/GOOGLE_SETUP.md). |
| ⏰ **Reminds you, checks in** | "Remind me to drink water in 20 minutes", "remind me at 6pm to call mom", "snooze it": when it's time she says it on her own, in the dashboard, on the desktop and out loud. Now and then she starts a short chat herself (a good-morning hello, or asking how the exam you mentioned went), rarely and never at night. See [`docs/REMINDERS_AND_CHECKINS.md`](docs/REMINDERS_AND_CHECKINS.md). |
| 🪟 **Lives on your desktop** | A small SAKI stands on your taskbar, above all your apps. Pick her up and throw her, and she sits on your windows and rides along when you move them. She follows your mouse, walks around, dances, laughs, gets dizzy when shaken, peeks from the screen edge and dozes off when you're away. She says her lines out loud and answers in speech bubbles. |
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

## SAKI on your desktop

<img src="docs/images/desktop.png" alt="SAKI on a Windows desktop: waving on the taskbar, sitting on top of an app window, held up by the mouse cursor, and dancing" width="100%">

A transparent, always-on-top Electron window that is her body. Clicks go through to your
apps everywhere except on her. **Click** her to chat, **drag** her to pick her up, **right-click**
for her menu (size, walking on her own, dance, comments on what you're doing, quit), and
press **Ctrl+Alt+Space** (or `SAKI_TALK_KEY`) to talk. Details in
[`docs/DESKTOP_MATE_PLAN.md`](docs/DESKTOP_MATE_PLAN.md).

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

**SAKI on your desktop:** double-click a shortcut to `desktop\launch.vbs` (target
`wscript.exe "<repo>\desktop\launch.vbs"`, icon `desktop\saki.ico`). It starts everything
hidden, puts her on your desktop, and stops everything again when you choose **Quit** in her
menu. Run `npm --prefix desktop install` once first.

Something not working? See [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md).

---

## Tech stack

| Layer | Technologies |
|---|---|
| **AI** | Groq `openai/gpt-oss-20b` (chat + memory extraction), Groq Whisper (speech-to-text), Groq `qwen/qwen3.8-27b` (vision) |
| **Voice** | Fish Audio text-to-speech, streamed as MP3 pieces; Web Audio loudness metering |
| **Backend** | Python 3.10, FastAPI, WebSockets, JSON storage with backups |
| **Frontend** | React 18, TypeScript, Vite, Three.js / React Three Fiber, `@pixiv/three-vrm` (VRoid avatar), react-markdown, lucide icons |
| **Desktop** | Electron (transparent always-on-top window, physics), koffi → user32 for window edges |
| **3D pipeline** | Headless Blender 5.2 scripts: rig + weights, mouth cut with teeth/tongue, face landmark scanning |

---

## Project structure

```
S.A.K.I/
├── src/                  Python backend (api_server, saki_core, memory, voice, terminal app)
├── frontend/             React dashboard + 3D avatar (also the desktop page, ?mode=desktop)
│   ├── public/models/    saki.vrm (VRoid avatar) · saki_rigged.glb (older fallback)
│   └── public/sounds/    recorded voice lines for the desktop app
├── desktop/              Electron app: SAKI on the Windows desktop + no-terminal launcher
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
- [x] VRoid avatar with poses, gestures and expressions
- [x] SAKI on the desktop: physics, sitting on windows, walking, animations, voice lines
- [x] Proactive features: reminders and check-ins
- [x] Smarter memory search (meaning, not just keywords)
- [ ] Smart home integration

Details and design decisions: [`PROJECT_STATE.md`](PROJECT_STATE.md) · [`docs/INTEGRATION_FINAL_REPORT.md`](docs/INTEGRATION_FINAL_REPORT.md)

---

<div align="center">
<sub>✦ SAKI · always here for you ✦</sub>
</div>
