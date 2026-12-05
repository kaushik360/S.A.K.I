// SAKI on the desktop (Phase 1 of docs/DESKTOP_MATE_PLAN.md).
//
// A small transparent, frameless, always-on-top window that shows only the
// avatar (the frontend's ?mode=desktop view). The window itself is SAKI's
// "body": dragging her moves the window. Clicks on the transparent parts
// pass through to the apps behind (the page reports when the mouse is over
// her pixels, see frontend/src/DesktopApp.tsx).
//
// Needs the backend (python src\api_server.py) and Vite
// (npm --prefix frontend run dev) running. Start: npm --prefix desktop start

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, screen, shell, session, globalShortcut } = require('electron')
const path = require('path')
const fs = require('fs')

// Other windows on the desktop (Phase 3: sitting on them). If the Windows API
// bridge fails to load, she still works, just without perching.
let windows = null
try { windows = require('./windows') } catch (e) { console.log('[saki] window tracking off:', e.message) }

const FRONTEND = 'http://localhost:5173'
const WIDTH = 320
const AVATAR_HEIGHT = 640
// Room above her head for the speech bubble and chat box (keep in sync with
// BUBBLE_SPACE in frontend/src/DesktopApp.tsx). Clicks pass through it.
const BUBBLE_SPACE = 170
const HEIGHT = AVATAR_HEIGHT + BUBBLE_SPACE
// Push-to-talk: press to start a voice message, press again to send it.
// (Electron's global shortcuts only see key presses, not releases, so no hold-to-talk.)
const TALK_KEY = process.env.SAKI_TALK_KEY || 'Control+Alt+Space'

let win = null
let tray = null
let dragTimer = null

if (!app.requestSingleInstanceLock()) app.quit()

/** Wait until Vite answers (it may still be starting). */
async function waitForFrontend(timeoutMs = 60000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      const res = await fetch(FRONTEND)
      if (res.ok) return true
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 1000))
  }
  return false
}

/** A 16x16 pink dot for the tray (no icon file needed). */
function trayIcon() {
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5)
      const a = d <= 6.5 ? 255 : d <= 7.5 ? Math.round(255 * (7.5 - d)) : 0
      const i = (y * size + x) * 4
      buf[i] = 0xb4; buf[i + 1] = 0x7a; buf[i + 2] = 0xf5; buf[i + 3] = a   // BGRA
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}

function startPosition() {
  const area = screen.getPrimaryDisplay().workArea
  // Bottom-right corner, feet on the taskbar.
  return { x: area.x + area.width - WIDTH - 40, y: area.y + area.height - HEIGHT }
}

function createWindow() {
  const { x, y } = startPosition()
  win = new BrowserWindow({
    x, y, width: WIDTH, height: HEIGHT,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,   // keep animating while other apps have focus
      autoplayPolicy: 'no-user-gesture-required',   // her voice plays without a click first
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  // Clicks pass through until the page says the mouse is over SAKI.
  // forward: true still sends mouse-move events, so the page can tell.
  win.setIgnoreMouseEvents(true, { forward: true })
  win.loadURL(`${FRONTEND}/?mode=desktop`)
  win.once('ready-to-show', () => {
    win.showInactive()
    console.log('[saki] window shown at', JSON.stringify(win.getBounds()))
  })
  // The page's warnings/errors show up in this terminal.
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 1) console.log(`[page] ${message}`)
  })
  win.webContents.on('render-process-gone', (_e, d) => console.log('[saki] page crashed:', d.reason))
  win.on('closed', () => { win = null })

  // Links in the page open in the normal browser, never in this window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
}

// ---- Settings (saved in Electron's userData folder, not in the repo).
let settings = { comments: false, walk: true }   // walk: idle strolls on her own
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) } } catch { /* first run */ }
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)) } catch (e) { console.log('[saki] settings not saved:', e.message) }
}

// ---- Comments on what you're doing (opt-in, Phase 5). When you stay on a
// new app window for a few seconds, its title and program name go to the
// page, which asks the backend for one short line (the backend allows at most
// one per Config.COMMENT_MIN_SECONDS). Nothing else about the window is read.
const FOCUS_SETTLE_MS = 6000
// Windows she never comments on (their titles can be private).
const PRIVATE = /incognito|inprivate|private brows|password|1password|bitwarden|keepass|lastpass|dashlane|\bbank|login|sign in|log in/i
// Apps she never comments on: herself, and the Claude app (its titles are conversation names).
const SKIP_APPS = /^(electron|claude)$/i
let focusSeen ={ key: '', since: 0, sent: true }

function checkFocus() {
  if (!win || !windows || !settings.comments || !win.isVisible()) return
  const f = windows.foregroundWindow(ownHwnd())
  const key = f ? `${f.app}|${f.title}` : ''
  if (key !== focusSeen.key) { focusSeen = { key, since: Date.now(), sent: !f }; return }
  if (focusSeen.sent || Date.now() - focusSeen.since < FOCUS_SETTLE_MS) return
  focusSeen.sent = true
  if (PRIVATE.test(f.title) || PRIVATE.test(f.app) || SKIP_APPS.test(f.app)) return
  win.webContents.send('saki:focus', { app: f.app, title: f.title })
}

function buildMenu() {
  return Menu.buildFromTemplate([
    { label: 'Show / hide SAKI', click: toggleVisible },
    { label: 'Back to the corner', click: () => {
      if (!win) return
      stopWalk(); stopDrag(); stopFall(); stopSit()
      sitOn = null
      moveTo(startPosition().x, startPosition().y)
      setBody('standing')
    } },
    { label: 'Take a walk', click: startWalk },
    { label: 'Walk around on her own', type: 'checkbox', checked: settings.walk,
      click: (item) => {
        settings.walk = item.checked
        if (!settings.walk) stopWalk()
        saveSettings()
        tray?.setContextMenu(buildMenu())
      } },
    { label: `Talk to SAKI (${TALK_KEY})`, click: () => win?.webContents.send('saki:talk') },
    { label: 'Open dashboard', click: () => shell.openExternal(FRONTEND) },
    { label: "Comment on what I'm doing (sends window titles to the AI)", type: 'checkbox', checked: settings.comments,
      click: (item) => {
        settings.comments = item.checked
        saveSettings()
        tray?.setContextMenu(buildMenu())
      } },
    { type: 'separator' },
    { label: 'Reload', click: () => win?.webContents.reload() },
    { label: 'Quit', click: () => app.quit() },
  ])
}

// ---- Body physics: picked up -> thrown/dropped -> falls -> lands on the
// taskbar (Phase 2), or sits on the top edge of an app window and rides
// along with it (Phase 3). The window position IS her position; everything
// here is in screen pixels (DIP).
const GRAVITY = 2600          // px/s^2
const MAX_THROW = 2800        // px/s, so a flick can't fling her off into space
const AIR_DRAG = 0.6          // share of horizontal speed lost per second in the air
const WALL_BOUNCE = 0.35      // speed kept when she hits a screen edge
const HARD_LANDING = 700      // px/s: faster than this = a visible "oof" landing
// Her body is narrower than the window: let the empty sides go past the screen edge.
const SIDE_MARGIN = Math.round(WIDTH * 0.3)

let fallTimer = null
let bodyState = 'standing'
let dragSamples = []          // recent cursor positions while held: {t, x, y}
let landingTimer = null

// Sitting on windows (Phase 3).
// How far below the edge she sits on her feet hang (= hips-to-feet height in the
// sitting pose, minus a little because she sits on her bottom, not her hip joint).
const SIT_FEET_BELOW = 160   // tuned by eye: the edge just under her seat
const PERCH_MARGIN = 30       // px: her middle must be this far inside the window's sides
const PERCH_MIN_Y = 340       // px below the top of the screen: higher edges would cut her head off
                              // (sitting, her head is ~330 px above the edge)
const CATCH_BELOW = 30        // px: let go just below an edge and she still sits on it

let perches = []              // app windows, front to back (refreshed every 250 ms)
let sitTimer = null
let sitOn = null              // { hwnd, dx } while sitting: which window, her x offset on it
let autoHidden = false        // hidden because a fullscreen app is in front
let userHidden = false        // hidden from the tray menu

/** This window's handle as a number (to leave her own window out of the perches). */
function ownHwnd() {
  if (!win) return 0
  const buf = win.getNativeWindowHandle()
  return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0)
}

/** Is the point covered by a window in front of perches[index]? */
function covered(index, px, py) {
  for (let j = 0; j < index; j++) {
    const w = perches[j]
    if (px >= w.x && px <= w.x + w.width && py >= w.y && py <= w.y + w.height) return true
  }
  return false
}

/**
 * A window top edge she can sit on at her middle (cx), crossed by her seat line
 * between prevSeat and seat this frame; or null.
 */
function perchCrossed(cx, prevSeat, seat, ignoreHwnd) {
  for (let i = 0; i < perches.length; i++) {
    const w = perches[i]
    if (w.hwnd === ignoreHwnd || w.maximized) continue
    const top = w.y
    if (!(prevSeat <= top && seat >= top)) continue
    if (cx < w.x + PERCH_MARGIN || cx > w.x + w.width - PERCH_MARGIN) continue
    if (top < areaFor(cx - WIDTH / 2, top).y + PERCH_MIN_Y) continue
    if (covered(i, cx, top + 3)) continue
    return w
  }
  return null
}

/** Sit on a window's top edge, and follow it while it moves. */
function sitOnWindow(w, x) {
  stopFall()
  stopSit()
  sitOn = { hwnd: w.hwnd, dx: x - w.x }
  moveTo(x, w.y + SIT_FEET_BELOW - HEIGHT)
  setBody('sitting')
  let last = { x: w.x, y: w.y }
  sitTimer = setInterval(() => {
    if (!win || !sitOn) return stopSit()
    const r = windows ? windows.rectOf(sitOn.hwnd, ownHwnd()) : null
    const cx = (r ? r.x : 0) + sitOn.dx + WIDTH / 2
    const index = perches.findIndex(p => p.hwnd === sitOn.hwnd)
    const gone = !r
      || (index >= 0 && perches[index].maximized)                     // maximized: no edge left
      || cx < r.x + PERCH_MARGIN / 2 || cx > r.x + r.width - PERCH_MARGIN / 2   // shrunk under her
      || (index >= 0 && covered(index, cx, r.y + 3))                  // another window over her spot
    if (gone) return standUp()
    if (r.x !== last.x || r.y !== last.y) {
      last = { x: r.x, y: r.y }
      moveTo(r.x + sitOn.dx, r.y + SIT_FEET_BELOW - HEIGHT)
    }
  }, 16)
}

function stopSit() {
  if (sitTimer) clearInterval(sitTimer)
  sitTimer = null
}

/** Her window went away (closed, minimized, covered...): she drops off. */
function standUp() {
  const left = sitOn?.hwnd
  stopSit()
  sitOn = null
  startFall(0, 0, left)
}

/** Every 250 ms: the windows she can sit on, and fullscreen apps. */
function refreshWindows() {
  if (!win || !windows) return
  try {
    const own = ownHwnd()
    perches = windows.listWindows(own)
    const fullscreen = windows.fullscreenInFront(own)
    if (fullscreen && !autoHidden && win.isVisible()) {
      autoHidden = true
      win.hide()
    } else if (!fullscreen && autoHidden) {
      autoHidden = false
      if (!userHidden) win.showInactive()
    }
  } catch (e) {
    console.log('[saki] window list failed:', e.message)
  }
}

function toggleVisible() {
  if (!win) return
  userHidden = win.isVisible()
  if (userHidden) win.hide()
  else { autoHidden = false; win.showInactive() }
}

/**
 * Move her window. Always sets the full bounds: on Windows with display
 * scaling, repeated setPosition() calls make a frameless window grow a few
 * pixels at a time (an Electron rounding bug), and she'd get bigger and bigger.
 */
function moveTo(x, y) {
  win?.setBounds({ x: Math.round(x), y: Math.round(y), width: WIDTH, height: HEIGHT })
}

function setBody(state) {
  if (state === bodyState) return
  bodyState = state
  win?.webContents.send('saki:body', state)
}

/** Screen area she lives in: the display she is on, without the taskbar. */
function areaFor(x, y) {
  return screen.getDisplayNearestPoint({ x: Math.round(x + WIDTH / 2), y: Math.round(y + HEIGHT / 2) }).workArea
}
const floorOf = (area) => area.y + area.height - HEIGHT

// ---- Idle life (Phase 5): every so often she strolls a few steps along the
// floor (or the window she sits on stays put). Only while she's just standing.
const WALK_SPEED = 140         // px/s; matches her stride and cadence (avatarPoses.ts) so her feet don't slide
let walkTimer = null
let nextWalkAt = Date.now() + 20000 + Math.random() * 20000

/** Edges she may walk between: all displays side by side (the taskbar row of the one she is on). */
function walkLimits(x, y) {
  const area = areaFor(x, y)
  const all = screen.getAllDisplays().map(d => d.workArea)
  const left = Math.min(...all.map(a => a.x)) - SIDE_MARGIN
  const right = Math.max(...all.map(a => a.x + a.width)) - WIDTH + SIDE_MARGIN
  return { left, right, area }
}

function stopWalk() {
  if (walkTimer) clearInterval(walkTimer)
  walkTimer = null
  if (bodyState === 'walkLeft' || bodyState === 'walkRight') setBody('standing')
}

function startWalk() {
  if (!win || walkTimer || bodyState !== 'standing' || interactive || !win.isVisible()) return
  let [x, y] = win.getPosition()
  const { left, right } = walkLimits(x, y)
  const room = { left: x - left, right: right - x }
  // Prefer the direction with more room, with some randomness.
  const dir = Math.random() * (room.left + room.right) < room.left ? -1 : 1
  if (room[dir < 0 ? 'left' : 'right'] < 200) return
  const distance = Math.min(room[dir < 0 ? 'left' : 'right'], 200 + Math.random() * 400)
  const stopX = x + dir * distance
  setBody(dir < 0 ? 'walkLeft' : 'walkRight')
  let last = Date.now()
  walkTimer = setInterval(() => {
    if (!win || (bodyState !== 'walkLeft' && bodyState !== 'walkRight')) return stopWalk()
    const now = Date.now()
    x += dir * WALK_SPEED * Math.min(0.05, (now - last) / 1000)
    last = now
    const done = dir < 0 ? x <= stopX : x >= stopX
    const area = areaFor(x, y)
    y = floorOf(area)               // follows the taskbar line of the display she's on
    moveTo(x, y)
    if (done) stopWalk()
  }, 16)
}

setInterval(() => {
  if (Date.now() >= nextWalkAt) {
    nextWalkAt = Date.now() + 25000 + Math.random() * 45000
    if (settings.walk) startWalk()
  }
}, 1000)

function stopDrag() {
  if (dragTimer) clearInterval(dragTimer)
  dragTimer = null
}
function stopFall() {
  if (fallTimer) clearInterval(fallTimer)
  fallTimer = null
}

/**
 * Let go: fall from where she is with the throw's speed, until she lands on
 * the taskbar or sits on a window edge. ignoreHwnd: the window she just left.
 */
function startFall(vx, vy, ignoreHwnd = 0) {
  stopFall()
  stopSit()
  sitOn = null
  if (!win) return
  let [x, y] = win.getPosition()
  let last = Date.now()
  // Her "seat" line (where she'd sit) sits SIT_FEET_BELOW above the window bottom.
  // The first frame also catches an edge just below where you let go of her.
  let prevSeat = y + HEIGHT - SIT_FEET_BELOW - CATCH_BELOW
  setBody('falling')
  fallTimer = setInterval(() => {
    if (!win) return stopFall()
    const now = Date.now()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    vy += GRAVITY * dt
    vx *= Math.pow(1 - AIR_DRAG, dt)
    x += vx * dt
    y += vy * dt

    // Side walls = the outer edges of all displays together, so she can fall across monitors.
    const area = areaFor(x, y)
    const { left, right } = walkLimits(x, y)
    if (x < left) { x = left; vx = Math.abs(vx) * WALL_BOUNCE }
    if (x > right) { x = right; vx = -Math.abs(vx) * WALL_BOUNCE }
    const top = area.y - HEIGHT * 0.5          // thrown up: head may leave the screen a little
    if (y < top) { y = top; vy = 0 }

    // A window edge under her? Sit on it.
    const seat = y + HEIGHT - SIT_FEET_BELOW
    if (vy >= 0) {
      const perch = perchCrossed(x + WIDTH / 2, prevSeat, seat, ignoreHwnd)
      if (perch) return sitOnWindow(perch, x)
    }
    prevSeat = seat

    const floor = floorOf(area)
    if (y >= floor) {
      moveTo(x, floor)
      stopFall()
      if (vy > HARD_LANDING) {
        setBody('landing')
        clearTimeout(landingTimer)
        landingTimer = setTimeout(() => { if (bodyState === 'landing') setBody('standing') }, 650)
      } else {
        setBody('standing')
      }
      return
    }
    moveTo(x, y)
  }, 16)
}

/** Speed of the cursor over the last ~80 ms of the drag (the "throw"). */
function throwVelocity() {
  const now = Date.now()
  const recent = dragSamples.filter(s => now - s.t <= 100)
  if (recent.length < 2) return { vx: 0, vy: 0 }
  const a = recent[0], b = recent[recent.length - 1]
  const dt = Math.max(0.016, (b.t - a.t) / 1000)
  const clamp = (v) => Math.max(-MAX_THROW, Math.min(MAX_THROW, v))
  return { vx: clamp((b.x - a.x) / dt), vy: clamp((b.y - a.y) / dt) }
}

// The chat box is open: catch every click in the window and take keyboard focus.
let interactive = false

ipcMain.on('saki:hit', (_e, hit) => {
  if (!win || dragTimer || interactive) return   // while dragging/typing, keep catching the mouse
  win.setIgnoreMouseEvents(!hit, { forward: true })
})

ipcMain.on('saki:interactive', (_e, on) => {
  if (!win) return
  interactive = !!on
  if (interactive) stopWalk()
  if (interactive) {
    win.setIgnoreMouseEvents(false)
    win.focus()
  } else {
    win.setIgnoreMouseEvents(true, { forward: true })
    win.blur()
  }
})

ipcMain.handle('saki:talk-key', () => TALK_KEY)

ipcMain.on('saki:drag', (_e, start) => {
  if (!win) return
  if (!start) {
    if (!dragTimer) return
    stopDrag()
    const { vx, vy } = throwVelocity()
    dragSamples = []
    startFall(vx, vy)
    return
  }
  // Picked up (also catches her in mid-air, or lifts her off a window).
  stopWalk()
  stopDrag()
  stopFall()
  stopSit()
  sitOn = null
  clearTimeout(landingTimer)
  setBody('held')
  const cursor = screen.getCursorScreenPoint()
  const [wx, wy] = win.getPosition()
  const offset = { x: cursor.x - wx, y: cursor.y - wy }
  dragSamples = [{ t: Date.now(), x: cursor.x, y: cursor.y }]
  dragTimer = setInterval(() => {
    if (!win) return stopDrag()
    const p = screen.getCursorScreenPoint()
    const t = Date.now()
    dragSamples.push({ t, x: p.x, y: p.y })
    if (dragSamples.length > 30) dragSamples.shift()
    moveTo(p.x - offset.x, p.y - offset.y)
  }, 16)
})

ipcMain.on('saki:menu', () => {
  if (win) buildMenu().popup({ window: win })
})

app.on('second-instance', () => { if (win) win.showInactive() })

app.whenReady().then(async () => {
  // Microphone for push-to-talk later: only for our own frontend.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'media' && wc.getURL().startsWith(FRONTEND))
  })

  loadSettings()
  tray = new Tray(trayIcon())
  tray.setToolTip('SAKI')
  tray.setContextMenu(buildMenu())
  tray.on('click', toggleVisible)

  if (!(await waitForFrontend())) {
    const { dialog } = require('electron')
    dialog.showErrorBox('SAKI',
      `Couldn't reach the dashboard at ${FRONTEND}.\n\nStart it first:\n  npm --prefix frontend run dev`)
    app.quit()
    return
  }
  createWindow()
  if (windows) setInterval(refreshWindows, 250)
  if (windows) setInterval(checkFocus, 2000)

  if (!globalShortcut.register(TALK_KEY, () => win?.webContents.send('saki:talk'))) {
    console.log(`[saki] push-to-talk key ${TALK_KEY} is taken by another app; set SAKI_TALK_KEY to change it`)
  }
})

app.on('will-quit', () => globalShortcut.unregisterAll())

// Closing the window doesn't quit; the tray's Quit does.
app.on('window-all-closed', (e) => e.preventDefault())
