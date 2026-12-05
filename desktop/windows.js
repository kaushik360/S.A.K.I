// Reads the other windows on the desktop (Windows only), so SAKI can sit on
// their top edges and notice fullscreen apps. Read-only: it never moves,
// focuses or changes any window.
const { screen } = require('electron')
const koffi = require('koffi')

const user32 = koffi.load('user32.dll')
const dwm = koffi.load('dwmapi.dll')
const kernel32 = koffi.load('kernel32.dll')

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })
const EnumProc = koffi.proto('bool __stdcall EnumProc(intptr hwnd, intptr lParam)')

const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumProc *cb, intptr lParam)')
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr hwnd)')
const IsIconic = user32.func('bool __stdcall IsIconic(intptr hwnd)')
const IsZoomed = user32.func('bool __stdcall IsZoomed(intptr hwnd)')
const GetWindowLongW = user32.func('int __stdcall GetWindowLongW(intptr hwnd, int index)')
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr hwnd, _Out_ RECT *rect)')
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr hwnd, void *buf, int max)')
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr hwnd, void *buf, int max)')
const GetForegroundWindow = user32.func('intptr __stdcall GetForegroundWindow()')
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr hwnd, _Out_ uint32 *pid)')
const OpenProcess = kernel32.func('intptr __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)')
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr h, uint32 flags, void *buf, _Inout_ uint32 *size)')
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr h)')
const DwmGetRect = dwm.func('long __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ RECT *value, uint32 size)')
const DwmGetInt = dwm.func('long __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ int *value, uint32 size)')

const GWL_EXSTYLE = -20
const WS_EX_TOOLWINDOW = 0x80
const WS_EX_APPWINDOW = 0x40000
const WS_EX_NOACTIVATE = 0x08000000
const DWMWA_EXTENDED_FRAME_BOUNDS = 9
const DWMWA_CLOAKED = 14

// Shell windows that are never perches.
const SKIP_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'NotifyIconOverflowWindow'])

function text(fn, hwnd) {
  const buf = Buffer.alloc(512)
  const n = fn(hwnd, buf, 256)
  return n > 0 ? buf.toString('utf16le', 0, n * 2) : ''
}

/** The visible frame of a window in Electron's (DIP) screen coordinates, or null. */
function frameOf(hwnd) {
  const r = {}
  // Without the invisible resize border Windows 10/11 add around windows.
  if (DwmGetRect(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16) !== 0) {
    if (!GetWindowRect(hwnd, r)) return null
  }
  const d = screen.screenToDipRect(null, { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top })
  return d.width > 0 && d.height > 0 ? d : null
}

function isCloaked(hwnd) {
  const v = [0]
  return DwmGetInt(hwnd, DWMWA_CLOAKED, v, 4) === 0 && v[0] !== 0
}

/** Is this a normal app window (not a tool window, tooltip, shell part...)? */
function isAppWindow(hwnd, ownHwnd) {
  if (hwnd === ownHwnd) return false
  if (!IsWindowVisible(hwnd) || IsIconic(hwnd) || isCloaked(hwnd)) return false
  const ex = GetWindowLongW(hwnd, GWL_EXSTYLE)
  if ((ex & WS_EX_TOOLWINDOW) && !(ex & WS_EX_APPWINDOW)) return false
  if (ex & WS_EX_NOACTIVATE) return false
  if (SKIP_CLASSES.has(text(GetClassNameW, hwnd))) return false
  return text(GetWindowTextW, hwnd).length > 0
}

/**
 * All app windows from the front to the back:
 * [{ hwnd, x, y, width, height, maximized }] (DIP coordinates).
 */
function listWindows(ownHwnd) {
  const out = []
  const cb = koffi.register((hwnd) => {
    try {
      if (isAppWindow(hwnd, ownHwnd)) {
        const f = frameOf(hwnd)
        if (f && f.width > 120 && f.height > 60) {
          out.push({ hwnd, x: f.x, y: f.y, width: f.width, height: f.height, maximized: !!IsZoomed(hwnd) })
        }
      }
    } catch { /* a window that vanished mid-enumeration */ }
    return true
  }, koffi.pointer(EnumProc))
  try { EnumWindows(cb, 0) } finally { koffi.unregister(cb) }
  return out
}

/** Current frame of one window, or null if it's gone, minimized or hidden. */
function rectOf(hwnd, ownHwnd) {
  try {
    if (!isAppWindow(hwnd, ownHwnd)) return null
    return frameOf(hwnd)
  } catch { return null }
}

/**
 * Is an app (video, game...) covering a whole display right now?
 * Only the window in front counts, and only if it covers the full display
 * (a maximized window leaves the taskbar visible, so it doesn't count).
 */
function fullscreenInFront(ownHwnd) {
  try {
    const hwnd = GetForegroundWindow()
    if (!hwnd || hwnd === ownHwnd || !IsWindowVisible(hwnd)) return false
    if (SKIP_CLASSES.has(text(GetClassNameW, hwnd))) return false
    const f = frameOf(hwnd)
    if (!f) return false
    const d = screen.getDisplayMatching(f).bounds
    return f.x <= d.x && f.y <= d.y && f.x + f.width >= d.x + d.width && f.y + f.height >= d.y + d.height
  } catch { return false }
}

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

/** The program file name of a window's process, without ".exe" (e.g. "Code"), or ''. */
function exeOf(hwnd) {
  const pid = [0]
  GetWindowThreadProcessId(hwnd, pid)
  if (!pid[0]) return ''
  const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0])
  if (!h) return ''
  try {
    const buf = Buffer.alloc(1040)
    const size = [520]
    if (!QueryFullProcessImageNameW(h, 0, buf, size)) return ''
    const full = buf.toString('utf16le', 0, size[0] * 2)
    return full.split('\\').pop().replace(/\.exe$/i, '')
  } finally { CloseHandle(h) }
}

/**
 * The app window in front (the one you're using): { hwnd, title, app } or null
 * (SAKI herself, the desktop, the taskbar, tool windows...).
 */
function foregroundWindow(ownHwnd) {
  try {
    const hwnd = GetForegroundWindow()
    if (!hwnd || !isAppWindow(hwnd, ownHwnd)) return null
    const title = text(GetWindowTextW, hwnd)
    let app = exeOf(hwnd)
    // Store apps (Calculator, Settings...) all run in ApplicationFrameHost: their title is the app name.
    if (/^ApplicationFrameHost$/i.test(app)) app = title
    return { hwnd, title, app }
  } catch { return null }
}

module.exports = { listWindows, rectOf, fullscreenInFront, foregroundWindow }
