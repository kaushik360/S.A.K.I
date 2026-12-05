# Plan: SAKI as a desktop companion ("Desktop Mate" mode)

Goal: SAKI stands on the Windows desktop with no window around her, above other apps.
She can be dragged and dropped (she falls), sits on top edges of app windows and moves
with them, and talks in speech bubbles. The backend and the browser dashboard stay as they are.

## How it fits together

```
desktop/ (new, Electron)               frontend/ (existing Vite app)
 main.js  â”€â”€ transparent, frameless,    ?mode=desktop â†’ DesktopApp.tsx
          always-on-top window over      - transparent Canvas, avatar only
          the screen's work area         - reuses VrmModel, avatarPoses,
 windows.js â”€â”€ window rects via           useSakiSocket, audioPlayer
          user32 (koffi FFI)             - physics: hold / fall / stand / sit
 preload.js â”€â”€ IPC bridge  â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–º  - speech bubble, quick chat box
                                             â”‚
                                             â–¼ ws://127.0.0.1:8000/ws (unchanged)
                                         api_server.py
```

- **Why Electron:** Node is already installed, transparent click-through windows work
  well on Windows, and it can load the existing Vite dev server. (Tauri would need Rust.)
- Electron loads `http://localhost:5173/?mode=desktop`, so the WebSocket Origin is still
  `http://localhost:5173`. The backend allow-list needs no change.

## Phases

### Phase 1: transparent avatar on the desktop (done)
Built differently from the sketch below: the window is **small (320x640) and just
around SAKI**, and dragging moves the window itself, instead of one full-screen
window. Much lighter on the GPU; falling/sitting later also just move the window.
Click-through reads the alpha of the pixel under the mouse (`DesktopApp.tsx`).

- `desktop/` as its own npm project: `electron`, `koffi`. Start it with
  `npm --prefix desktop start` (waits for Vite on :5173).
- One `BrowserWindow`: `transparent`, `frame: false`, `alwaysOnTop: 'screen-saver'`,
  `skipTaskbar`, sized to the primary display's work area (above the taskbar).
- Click-through: `setIgnoreMouseEvents(true, { forward: true })`. The renderer tells the
  main process to catch the mouse only while the cursor is over SAKI (a hit box built
  from her projected head, hips and feet bones).
- `frontend/src/DesktopApp.tsx`: picked in `main.tsx` when `?mode=desktop`.
  - Canvas with `alpha: true`, no background, grid, ring or panels.
  - Orthographic camera with 1 world unit = a fixed number of screen pixels, so her size
    on screen is stable and physics can work in pixels.
  - Same `AvatarModel`, `useSakiSocket` and `audioPlayer` as the dashboard.
- Tray icon: Show/Hide, Open dashboard, Mute, Quit.
- Mic permission: allow `media` for localhost in `session.setPermissionRequestHandler`.

### Phase 2: drag, fall, land (done)
Physics lives in `desktop/main.js` (the window position is her position) and sends
the body state (`standing | held | falling | landing`) to the page over IPC
(`signals.body`); `avatarPoses.ts` poses arms, legs and hips for it, and she looks
surprised while held or falling. Move the window only with `moveTo()` (setBounds):
repeated `setPosition()` makes the window grow on scaled Windows displays.

- Avatar state machine in `desktopPhysics.ts`: `standing â†’ held â†’ falling â†’ landing â†’ standing`.
- Drag: mouse down on SAKI picks her up by the neck/shoulders with a dangling pose; legs
  and hair swing (the spring bones already do the hair).
- Release: gravity (~2500 px/sÂ²), slight horizontal momentum from the throw, landing on the
  floor (top of the taskbar) with a short squash/"oof" landing pose.
- New poses in `avatarPoses.ts`: `held`, `falling`, `landing`.

### Phase 3: sit on windows (done)
`desktop/windows.js` (koffi â†’ user32/dwmapi, read-only) lists app windows front to
back every 250 ms. While falling, her seat line (`SIT_FEET_BELOW` px above her window's
bottom) crossing a window's top edge = she sits (`body: 'sitting'`), and a 16 ms timer
follows that one window; minimized/closed/maximized/covered/shrunk under her = she
drops off. Fullscreen app in front = she hides until it's gone. The desktop view uses a
12Â° camera (`fov` prop on the avatar): with 50Â° her legs, pointing at you while sitting,
were drawn below the bottom of her window.

- `desktop/windows.js`: every ~250 ms, list visible top-level windows with `EnumWindows`,
  `GetWindowRect` / `DwmGetWindowAttribute(EXTENDED_FRAME_BOUNDS)`, skipping minimized,
  cloaked, tool and SAKI's own windows. Send the rects to the renderer over IPC.
- While falling, a window top edge under her feet counts as a floor.
- Dropped onto a window's top edge she **sits** on it (new `sitting` pose: hips at the
  edge, legs bent over the front). She keeps her offset when the window moves; when it
  closes, minimizes or goes behind another window she stands up and falls.
- Hide her while a fullscreen app (game, video) is in front.

### Phase 4: talking (done)
Her window is `BUBBLE_SPACE` (170 px) taller than the avatar; the bubble and chat box
live in that strip (`.dm-top`, reaching `HEAD_GAP` px down to just above her head).
The bubble shows the latest reply as plain text and hides a few seconds after it
arrives (never while she speaks; 3.5 s after speech ends); it also shows Listeningâ€¦,
"â€¦" while thinking, and a line when she's picked up. A click (press and release
within 5 px) opens the chat box: the window catches the mouse and takes focus
(`saki:interactive`) until Enter/Esc/blur. Push-to-talk is a **toggle**
(`SAKI_TALK_KEY`, default Ctrl+Alt+Space, or "Talk to SAKI" in her menu), because
Electron's `globalShortcut` only reports key presses, not releases. Idle life is
left for Phase 5.

- Speech bubble (HTML over the Canvas) that follows her head bone: shows the streaming
  reply text, fades a few seconds after the speech ends.
- Click on SAKI: a small chat box next to her (Enter sends, Esc closes).
- Push-to-talk from anywhere: Electron `globalShortcut` (the window is never focused),
  reusing `useVoiceRecorder`.
- Idle life: occasional look-around, stretch or sitting leg swing; the existing greeting
  wave when you come back.

### Phase 5 (done)
- Walking: every 25-70 s while she just stands, she strolls 120-480 px along the floor
  (`startWalk` in `desktop/main.js`, body `walkLeft`/`walkRight`; "Take a walk" in her
  menu; "Walk around on her own" turns the idle walks off, saved in settings.json). (An idle stretch, arms overhead, was tried and removed: it looked odd.)
- Size (menu "Size": 50/75/100/125%, saved as `size` in settings.json): `applyScale` in
  `main.js` scales her window (the bubble space above her stays 170 px) and every body
  measurement with it (seat height, side margin, perch limit, walking speed); sizes too
  tall for the screen are greyed out. The page derives the scale from its own height
  (`useAvatarScale`) for the bubble-to-head gap.
- Multi-monitor: one window that moves across displays; side walls are the outer edges
  of all displays together and the floor follows the display she is on. Not tested on a
  second monitor (only one is attached here).
- Voice: `DesktopApp` turns voice on as soon as the server offers it.
- Comments on the window you're using (opt-in: "Comment on what I'm doing" in her menu,
  off by default, saved in `%APPDATA%\saki-desktop\settings.json`). `windows.foregroundWindow`
  reads the front window's title and program name (Store apps: the title) every 2 s; after
  6 s on a new window `main.js` sends it to the page (`saki:focus`), which sends
  `window_comment` unless she's busy. The backend (`start_window_comment`) asks the model
  for one short line, at most one per `Config.COMMENT_MIN_SECONDS` (180 s), and sends it
  as an `assistant_message` (spoken if voice is on). Titles never enter history, memory
  or saved chats. Skipped: private/incognito, password managers, banking and sign-in
  windows, SAKI herself and the Claude app.

### Starting without a terminal
The "SAKI" desktop shortcut (icon `desktop/saki.ico`) runs `wscript desktop\launch.vbs`,
which runs `desktop/launch.ps1` hidden: it starts the backend and the Vite dev server
(output in `data\logs\`) only if they aren't running yet, opens SAKI, waits until you Quit
her, then stops the two it started. Errors show in a message box. To recreate the shortcut:
target `wscript.exe "D:\SAKI\desktop\launch.vbs"`, start in `D:\SAKI`.

### Animations (done)
One-off gestures live in `frontend/src/components/avatarGestures.ts` (`GestureClock`,
durations); the page sends them as `signals.gesture` (new id = play once) and every part
plays its share: head/spine in `avatarMotion.ts` (`extras`), arms/legs/hips in
`avatarPoses.ts`, expressions in `VrmModel.tsx` (`VrmFace`).
- Follows your mouse with eyes and head: `main.js` sends the cursor (`saki:cursor`, window
  px, every 50 ms when it moves); `DesktopApp.getCursor` turns it into canvas -1..1
  coordinates, smoothed, only while the mouse moved in the last 6 s within 900 px.
- Click = head tilt (and the chat box); sending a message = a nod; a reply with
  haha/lol/😂 = laughing with a hand over her mouth; yay/awesome/🎉 = happy fists and little
  hops; asking her to dance (dance/nacho) or menu "Dance" = a 6 s dance.
- Idle weight shift while she just stands; sitting: feet swing faster while she talks,
  sometimes chin in her hands.
- Dozing: 3 min with nothing happening and the mouse away = yawn, then eyes close and head
  droops ("Zzz…"); the mouse within 350 px or any activity wakes her ("Hm? Oh, hi!").
  `saki:asleep` tells main.js: no idle walks while she sleeps; no window comments either.
- Shaken while held (4+ fast direction changes in 1.5 s) = dizzy after landing.
- Quit / hide = a goodbye wave first (1.7 s).
- Thrown against the outer screen edge = she lands half behind it and peeks; she hides when
  the mouse comes near, peeks out when it leaves, and walks out after 1-2 min (`startPeek`).
- Idle life (when "Walk around on her own" is on): 25% of the time she sits on the
  taskbar for 30-60 s instead of walking (`startFloorSit`); 12% of walks have a trip.

### Phase 5 (original notes)
- Walk along the floor or a window top on her own.
- Multi-monitor (one window per display).
- She comments on the focused window's title (opt-in; uses the vision/PC-control
  pieces that already exist).

## Risks and checks
- **Performance:** a transparent full-screen WebGL window. Render at 60 fps only while
  moving or talking, 30 fps otherwise; pause when hidden.
- **Click-through:** the hit box must be tight, or clicks on apps behind her get eaten.
- **Testing:** the Claude browser pane can't show this. Run the Electron app on the
  desktop and check with screenshots.
- Keep the dashboard working: everything new lives behind `?mode=desktop` and in `desktop/`.

## Done when
SAKI appears on the desktop with nothing around her, apps behind her stay clickable, you
can pick her up and drop her onto the taskbar or a window, she sits on a window and rides
along when it moves, and her replies show in a bubble while she speaks.
