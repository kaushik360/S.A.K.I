# SAKI Frontend - Dashboard & 3D Avatar

The browser side of SAKI: a dashboard (chat, voice, memory, conversations, settings, logs)
around a living 3D avatar, built with React, TypeScript, Vite and React Three Fiber.
It talks to the Python backend (`src/api_server.py`) over a WebSocket.

## Run

```powershell
npm install
npm run dev          # http://localhost:5173 (strict port: the backend only accepts this origin)
```

Start the backend too, from the project root: `python src\api_server.py`.
Without it the dashboard shows "Offline" and reconnects automatically once it's up.

Other scripts: `npm run build` (type-check + production build), `npm run preview`,
`npm run inspect-model` (writes `model-report.json` about the GLB).

## Using the dashboard

| Area | What it does |
|---|---|
| Left sidebar | AI Chat, Voice Output, Voice Input, Memory, Conversations, Environment, Error Logs (each opens a panel) |
| Frontend Controls | 3D (orbit camera), Theme, Grid, Inspect (model info) |
| Right column | Memory Overview, System Status, Quick Actions (on tablets: the "Overview" panel) |
| Message bar | Type and press Enter (Shift+Enter = new line), or hold 🎤 to talk |
| Top right | Dark / light mode |

Keyboard: **D** = model info, **O** = orbit camera (ignored while typing).
When orbiting: drag to rotate, wheel to zoom, right-drag to pan.

## The avatar

`public/models/saki_rigged.glb` is generated from `saki.glb` by `tools/blender/rig_saki.py`
(5-bone rig, real mouth with teeth and tongue, `mouthOpen` shape key). In the browser:

- `components/avatarMotion.ts` - breathing, sway, look-around, listening lean, thinking tilt, nodding
- `components/faceOverlay.ts` - blink shader + driving `mouthOpen` from voice loudness
- `components/MoodLight.tsx`, `FloorRing.tsx` - state-coloured light and the glowing floor ring
- `components/CameraLayout.tsx` - keeps SAKI centred in the space between the panels

Mood light and face animation can be switched off in Environment → Display.

## Configuration (`src/config.ts`)

- `MODEL_PATH` - `'/models/saki_rigged.glb'` (or `'/models/saki.glb'` for the original, unanimated model)
- `FRAMING` - `BOTTOM_CROP` (0 = full body) and `PADDING`
- `AVATAR` - defaults for mood light (and its strength) and face animation
- `BACKEND.WS_URL` - backend address and reconnect timing

## Project structure

```
src/
├── App.tsx                 UI state, layout insets, keyboard shortcuts
├── config.ts
├── components/
│   ├── ui/                 dashboard: Sidebar, SidePanel (panel views), RightColumn, InputBar, Chrome, appContext
│   ├── AvatarScene.tsx     3D scene: lights, grid, floor ring, mood light, camera layout
│   ├── SakiModel.tsx       model loading, framing, per-frame animation
│   ├── avatarMotion.ts, faceOverlay.ts, faceLandmarks.ts, MoodLight.tsx, FloorRing.tsx, CameraLayout.tsx, GridFloor.tsx
│   └── ModelDebugPanel.tsx, ErrorBoundary.tsx
├── hooks/                  useSakiSocket (WebSocket + data), useVoiceRecorder, usePushToTalk, useMediaQuery
├── services/audioPlayer.ts streamed speech playback + loudness meter
├── styles/app.css          design tokens (dark/light), layout, components
├── types/                  message types (chat.ts) and avatar signals
└── utils/                  keyboard, formatting, data export
```

Problems? See `../docs/TROUBLESHOOTING.md`.
