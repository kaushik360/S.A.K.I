import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import AvatarScene from './components/AvatarScene'
import ModelDebugPanel from './components/ModelDebugPanel'
import ErrorBoundary from './components/ErrorBoundary'
import type { Insets } from './components/CameraLayout'
import { isGreeting } from './components/avatarPoses'
import { AppContext, type AppState, type Theme, type ViewId } from './components/ui/appContext'
import { Brand, Clock, StatusBar, ThemeSwitch } from './components/ui/Chrome'
import { Sidebar } from './components/ui/Sidebar'
import { SidePanel } from './components/ui/SidePanel'
import { RightColumn } from './components/ui/RightColumn'
import { InputBar } from './components/ui/InputBar'
import { PairingScreen } from './components/ui/PairingScreen'
import { useSakiSocket } from './hooks/useSakiSocket'
import { useVoiceRecorder } from './hooks/useVoiceRecorder'
import { BARGE_IN_KEY, readHandsFree, useHandsFree, writeHandsFree } from './hooks/useHandsFree'
import { useCamera } from './hooks/useCamera'
import { useLiveVision } from './hooks/useLiveVision'
import { useMediaQuery } from './hooks/useMediaQuery'
import { isTypingTarget } from './utils/keyboard'
import { CONFIG } from './config'
import './styles/app.css'

// Panel sizes; keep in sync with the CSS variables in styles/app.css
// (on screens up to 1180px the sidebar and panel are narrower).
const EDGE = 24, GAP = 16, RIGHT = 340, TOP = 104, BOTTOM = 130
const SIDEBAR = { wide: 280, compact: 240 }
const HANDS_FREE_KEY = 'saki-hands-free'
const PANEL = { wide: 360, compact: 320 }

/** Remember small per-browser preferences (theme, grid). Never required to work. */
function stored<T extends string>(key: string, fallback: T): T {
  try { return (localStorage.getItem(key) as T) || fallback } catch { return fallback }
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode etc. */ }
}

function App() {
  // Connection to the Python backend (chat, voice, memory, conversations).
  const saki = useSakiSocket()
  // Microphone recorder: used by the 🎤 buttons, and watched by the avatar
  // so she reacts while you talk.
  const recorder = useVoiceRecorder()
  // Webcam: SAKI's eyes. Off until you switch it on in the message bar.
  const camera = useCamera()

  // Hands-free talking: the mic stays open and SAKI hears when you start and
  // stop speaking. Paused while she thinks or talks (so she doesn't hear
  // herself) and while a 🎤 button is held.
  const [handsFreeOn, setHandsFreeOn] = useState(() => readHandsFree(HANDS_FREE_KEY))
  const [bargeIn, setBargeInState] = useState(() => readHandsFree(BARGE_IN_KEY, true))
  const handsFreeAvailable = saki.sttAvailable && recorder.supported
  const handsFree = useHandsFree({
    enabled: handsFreeOn && handsFreeAvailable,
    canListen: saki.status === 'online' && saki.sakiState === 'idle' && !saki.speaking && !recorder.recording,
    // Talk over her while she speaks: she stops and listens.
    interruptible: bargeIn && saki.speaking && !recorder.recording,
    onInterrupt: saki.stopSpeaking,
    onUtterance: (audio) => {
      // Same as a 🎤 recording: with the camera on, the current frame goes along.
      const image = camera.state === 'on' && saki.visionAvailable ? camera.capture() : null
      saki.sendAudio(audio, image ? { image, look: false } : undefined)
    },
  })
  const setHandsFree = (on: boolean) => { setHandsFreeOn(on); writeHandsFree(HANDS_FREE_KEY, on) }
  const setBargeIn = (on: boolean) => { setBargeInState(on); writeHandsFree(BARGE_IN_KEY, on) }

  // Live mode: while on, SAKI keeps watching (frames sent only when the picture changes).
  useLiveVision(camera, saki.liveEnabled, saki.sendLiveFrame)
  // Camera switched off (or lost): live mode goes off too.
  const { liveEnabled, setLive } = saki
  useEffect(() => {
    if (camera.state !== 'on' && liveEnabled) setLive(false)
  }, [camera.state, liveEnabled, setLive])

  const [theme, setThemeState] = useState<Theme>(() => stored<Theme>('saki-theme', 'dark'))
  const [showGrid, setShowGridState] = useState(() => stored('saki-grid', 'on') === 'on')
  const [orbit, setOrbit] = useState<boolean>(CONFIG.CONTROLS.ORBIT_ENABLED_DEFAULT)
  const [showDebug, setShowDebug] = useState(false)
  const [moodLight, setMoodLightState] = useState(() => stored('saki-mood-light', CONFIG.AVATAR.MOOD_LIGHT ? 'on' : 'off') === 'on')
  const [faceAnimation, setFaceAnimationState] = useState(() => stored('saki-face', CONFIG.AVATAR.FACE_ANIMATION ? 'on' : 'off') === 'on')
  const [activeView, setActiveView] = useState<ViewId | null>('chat')
  const [modelLoaded, setModelLoaded] = useState(false)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })

  const compact = useMediaQuery('(max-width: 1180px)')   // right column hidden
  const phone = useMediaQuery('(max-width: 760px)')

  const setTheme = (t: Theme) => { setThemeState(t); store('saki-theme', t) }
  const setShowGrid = (v: boolean) => { setShowGridState(v); store('saki-grid', v ? 'on' : 'off') }
  const setMoodLight = (v: boolean) => { setMoodLightState(v); store('saki-mood-light', v ? 'on' : 'off') }
  const setFaceAnimation = (v: boolean) => { setFaceAnimationState(v); store('saki-face', v ? 'on' : 'off') }

  // The CSS colours follow <html data-theme="dark|light">.
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // The "Overview" panel only exists when the right column is hidden.
  useEffect(() => { if (!compact && activeView === 'overview') setActiveView(null) }, [compact, activeView])

  // Keyboard shortcuts (ignored while typing): D = model info, O = orbit camera.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'd' || e.key === 'D') setShowDebug(v => !v)
      if (e.key === 'o' || e.key === 'O') setOrbit(v => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // How much of the screen the dashboard covers on each side, so the 3D
  // scene can centre SAKI in the free space (CameraLayout), and the message
  // bar can sit in the middle of it.
  const insets: Insets = useMemo(() => {
    if (phone) {
      return { left: 0, right: 0, top: 70, bottom: activeView ? size.h * 0.46 + 190 : 190 }
    }
    const layout = compact ? 'compact' : 'wide'
    const left = EDGE + SIDEBAR[layout] + (activeView ? GAP + PANEL[layout] : 0) + GAP
    const right = compact ? EDGE : EDGE + RIGHT + GAP
    return { left, right, top: TOP, bottom: BOTTOM }
  }, [phone, compact, activeView, size.h])

  const freeCenter = insets.left + (size.w - insets.left - insets.right) / 2
  const inputStyle = phone ? undefined : ({
    '--input-left': `${freeCenter}px`,
    '--input-max': `${Math.max(320, size.w - insets.left - insets.right - 32)}px`,
  } as React.CSSProperties)

  const onModelLoaded = useCallback(() => setModelLoaded(true), [])

  // Each time you greet her (hi / hello / namaste...), this goes up and she waves.
  const greetings = useMemo(
    () => saki.messages.filter(m => m.role === 'user' && !m.resumed && isGreeting(m.text)).length,
    [saki.messages])

  const appState: AppState = {
    saki, recorder, camera, modelLoaded,
    handsFree: {
      enabled: handsFreeOn, setEnabled: setHandsFree, available: handsFreeAvailable,
      state: handsFree.state, error: handsFree.error, bargeIn, setBargeIn,
    },
    theme, setTheme, showGrid, setShowGrid, orbit, setOrbit, showDebug, setShowDebug,
    moodLight, setMoodLight, faceAnimation, setFaceAnimation,
    activeView, setActiveView, compact,
  }

  return (
    <AppContext.Provider value={appState}>
      <ErrorBoundary>
        <Suspense fallback={<div className="empty" style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center' }}>Loading SAKI…</div>}>
          <AvatarScene
            signals={{
              sakiState: saki.sakiState,
              speaking: saki.speaking,
              getSpeechLevel: saki.getSpeechLevel,
              listening: recorder.recording || handsFree.hearing,
              getListenLevel: recorder.recording ? recorder.getLevel : handsFree.getLevel,
              greetings,
              mood: saki.mood,
            }}
            isDark={theme === 'dark'}
            showGrid={showGrid}
            orbit={orbit}
            moodLight={moodLight}
            faceAnimation={faceAnimation}
            insets={insets}
            onModelLoaded={onModelLoaded}
          />
        </Suspense>
      </ErrorBoundary>

      <Brand />
      <Clock />
      <ThemeSwitch />
      <Sidebar />
      <SidePanel />
      {!compact && <RightColumn />}
      <div style={inputStyle}><InputBar /></div>
      <StatusBar />

      {showDebug && <ModelDebugPanel />}
      {/* A phone that isn't paired yet must pair first (see src/devices.py). */}
      {saki.authState === 'needs_pairing' && <PairingScreen />}
    </AppContext.Provider>
  )
}

export default App
