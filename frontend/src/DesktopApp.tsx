import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import type { PerspectiveCamera, WebGLRenderer } from 'three'
import type { BodyState, Gesture, GestureName } from './types/avatar'
import AvatarModel from './components/VrmModel'
import ErrorBoundary from './components/ErrorBoundary'
import { isGreeting } from './components/avatarPoses'
import { useSakiSocket } from './hooks/useSakiSocket'
import { useVoiceRecorder } from './hooks/useVoiceRecorder'
import { BARGE_IN_KEY, readHandsFree, useHandsFree } from './hooks/useHandsFree'
import { VoiceLines, type LineName } from './services/voiceLines'

/**
 * SAKI on the Windows desktop (?mode=desktop), shown by the Electron app in
 * desktop/. Only the avatar, on a transparent background, plus a speech
 * bubble and a small chat box above her head. See docs/DESKTOP_MATE_PLAN.md.
 *
 * The Electron window lets clicks through to the apps behind it. This page
 * checks the pixel under the mouse: over SAKI (not transparent) it asks the
 * window to catch the mouse. Then: drag = pick her up, click = chat box,
 * right-click = menu. The push-to-talk hotkey (desktop/main.js) starts and
 * stops a voice message.
 */

interface SakiDesktopBridge {
  setHit: (hit: boolean) => void
  dragStart: () => void
  dragEnd: () => void
  openMenu: () => void
  onBody: (cb: (state: BodyState) => void) => () => void
  onFocus?: (cb: (info: { app: string; title: string }) => void) => () => void
  setInteractive: (on: boolean) => void
  onTalk: (cb: () => void) => () => void
  talkKey: () => Promise<string>
  onGesture?: (cb: (name: GestureName) => void) => () => void
  onCursor?: (cb: (p: { x: number; y: number }) => void) => () => void
  setAsleep?: (on: boolean) => void
  // Hands-free talking on/off (her menu); onHandsFree fires when it changes.
  handsFree?: () => Promise<boolean>
  onHandsFree?: (cb: (on: boolean) => void) => () => void
}
declare global {
  interface Window { sakiDesktop?: SakiDesktopBridge }
}

// Room above her head for the speech bubble / chat box (keep in sync with
// BUBBLE_SPACE in desktop/main.js). The avatar canvas is the part below it.
const BUBBLE_SPACE = 170
// The camera framing leaves empty space above her head inside the canvas:
// the bubble area reaches this far down into it, so the bubble sits on her head.
// (At 100% size; it scales with her, see useAvatarScale.)
const HEAD_GAP = 90
// Avatar canvas height at 100% size (BASE_AVATAR_HEIGHT in desktop/main.js).
const BASE_AVATAR_HEIGHT = 640

/** Her size (menu "Size" in desktop/main.js resizes the window): canvas height / 100% height. */
function useAvatarScale() {
  const read = () => Math.max(0.1, (window.innerHeight - BUBBLE_SPACE) / BASE_AVATAR_HEIGHT)
  const [scale, setScale] = useState(read)
  useEffect(() => {
    const onResize = () => setScale(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}
// Share of the canvas height to shift her down, so her feet touch the
// bottom edge (the framing in VrmModel leaves ~10% padding below the feet).
const FEET_SHIFT = 0.075
// Mouse must move this far (px) with the button down before it's a drag, not a click.
const DRAG_THRESHOLD = 5

/** Moves the rendered picture down so her feet sit on the window's bottom edge. */
function FeetOnEdge() {
  const camera = useThree(s => s.camera) as PerspectiveCamera
  const size = useThree(s => s.size)
  useEffect(() => {
    camera.setViewOffset(size.width, size.height, 0, -size.height * FEET_SHIFT, size.width, size.height)
    camera.updateProjectionMatrix()
  }, [camera, size])
  return null
}

/**
 * Mouse over SAKI or over transparent pixels? Press and move = drag her,
 * press and release in place = onClick, right-click = menu.
 */
function useDesktopMouse(glRef: React.MutableRefObject<WebGLRenderer | null>, onClick: () => void) {
  const clickRef = useRef(onClick)
  clickRef.current = onClick
  useEffect(() => {
    const bridge = window.sakiDesktop
    if (!bridge) return
    let hit = false
    let pressed: { x: number; y: number } | null = null   // left button down on her
    let dragging = false
    let pending: { x: number; y: number } | null = null
    let raf = 0
    const pixel = new Uint8Array(4)

    const check = () => {
      raf = 0
      const gl = glRef.current
      if (!pending || !gl) return
      const canvas = gl.domElement
      const rect = canvas.getBoundingClientRect()
      const lx = pending.x - rect.left, ly = pending.y - rect.top
      let alpha = 0
      if (lx >= 0 && ly >= 0 && lx < rect.width && ly < rect.height) {
        const px = Math.floor(lx * canvas.width / rect.width)
        const py = Math.floor(canvas.height - ly * canvas.height / rect.height - 1)   // WebGL rows start at the bottom
        const ctx = gl.getContext()
        ctx.readPixels(px, py, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel)
        alpha = pixel[3]
      }
      // Buttons in the speech bubble (the Yes/No card) catch the mouse too.
      const onButton = !!document.elementFromPoint(pending.x, pending.y)?.closest('.dm-clickable')
      const now = alpha > 24 || onButton
      if (now !== hit) {
        hit = now
        bridge.setHit(hit)
      }
      document.body.style.cursor = onButton ? '' : hit ? 'grab' : ''
    }

    const onMove = (e: MouseEvent) => {
      if (dragging) return
      if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) >= DRAG_THRESHOLD) {
        dragging = true
        document.body.style.cursor = 'grabbing'
        bridge.dragStart()
        return
      }
      if (pressed) return
      pending = { x: e.clientX, y: e.clientY }
      if (!raf) raf = requestAnimationFrame(check)
    }
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0 || !hit) return
      if ((e.target as Element | null)?.closest?.('.dm-clickable')) return   // a button, not her
      pressed = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: MouseEvent) => {
      if (e.button !== 0) return
      const wasClick = pressed && !dragging
      pressed = null
      if (dragging) {
        dragging = false
        document.body.style.cursor = hit ? 'grab' : ''
        bridge.dragEnd()
      } else if (wasClick) {
        clickRef.current()
      }
    }
    const onBlur = () => {
      pressed = null
      if (!dragging) return
      dragging = false
      bridge.dragEnd()
    }
    const onLeave = () => {
      if (dragging || pressed) return
      if (hit) { hit = false; bridge.setHit(false); document.body.style.cursor = '' }
    }
    const onContext = (e: MouseEvent) => {
      e.preventDefault()
      if (hit) bridge.openMenu()
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onBlur)
    document.addEventListener('mouseleave', onLeave)
    window.addEventListener('contextmenu', onContext)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('contextmenu', onContext)
    }
  }, [glRef])
}

/** Markdown symbols look odd in a bubble: keep only the words. */
const plain = (text: string) =>
  text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()

// What she says when you pick her up (text + recorded voice line, services/voiceLines.ts).
const HELD_LINES: { text: string; sound: LineName }[] = [
  { text: 'Whoa!', sound: 'held-whoa' },
  { text: 'Hey, put me down!', sound: 'held-hey-put-me-down' },
  { text: 'Put me down!', sound: 'held-put-me-down' },
  { text: 'Eek!', sound: 'held-eek' },
  { text: 'Where are we going?', sound: 'held-where-are-we-going' },
  { text: 'Careful!', sound: 'held-careful' },
]
// Lines that go with some gestures.
const GESTURE_LINES: Partial<Record<GestureName, string>> = {
  dizzy: '@_@ everything’s spinning…', goodbye: 'Bye bye! 👋', trip: 'Oops!', wake: 'Hm? Oh, hi!', dance: '♪ ♫',
}
// Their recorded voice lines (yawning/dozing has none yet).
const GESTURE_SOUNDS: Partial<Record<GestureName, LineName>> = {
  dizzy: 'dizzy', goodbye: 'goodbye', trip: 'trip', wake: 'wake', dance: 'dance',
}
const ALL_LINES: LineName[] = [...HELD_LINES.map(l => l.sound), 'dizzy', 'goodbye', 'trip', 'wake', 'dance', 'error-backend', 'error-short']
// Her reply laughs / cheers = she laughs / bounces. You ask for a dance = she dances.
const LAUGH = /\b(haha+|hehe+|lol|lmao)\b|😂|🤣|😆|😄/i
const CHEER = /\b(yay+|woo+hoo+|awesome|amazing|yess+|congrat\w*)\b|🎉|🥳/i
const DANCE = /\b(dance|dancing|nacho|naacho|naach\w*)\b/i
// Dozing off: nobody near and nothing happening for this long.
const DOZE_MS = 3 * 60 * 1000
// The mouse this close (px) to her wakes her up.
const WAKE_RANGE = 350
// Her eyes follow the mouse while it moved in the last FOLLOW_MS and is within FOLLOW_RANGE px.
const FOLLOW_MS = 6000
const FOLLOW_RANGE = 900
// Where her gaze rests when not following (canvas -1..1 coordinates: in front of her face).
const GAZE_REST = { x: 0, y: 0.6 }

type Bubble = { text: string; kind: 'reply' | 'status' | 'error' } | null

export default function DesktopApp() {
  const saki = useSakiSocket('desktop')
  const recorder = useVoiceRecorder()
  const glRef = useRef<WebGLRenderer | null>(null)

  // ---- Recorded voice lines (no TTS). While one plays she "speaks" (lip-sync).
  const lines = useMemo(() => new VoiceLines(), [])
  const [linePlaying, setLinePlaying] = useState(false)
  useEffect(() => {
    lines.onPlaying = setLinePlaying
    lines.preload(ALL_LINES)
    return () => lines.stop()
  }, [lines])
  const speakingRef = useRef(false)
  speakingRef.current = saki.speaking
  /** Play a line unless she's speaking a reply right now. */
  const playLine = useCallback((name: LineName) => {
    if (!speakingRef.current) void lines.play(name)
  }, [lines])
  const getSpeechLevel = useCallback(
    () => Math.max(saki.getSpeechLevel(), lines.getLevel()), [saki.getSpeechLevel, lines])

  // Spoken replies: the server starts every connection with voice off, so turn it on
  // as soon as it says voice is available (also after a reconnect).
  useEffect(() => {
    if (saki.voiceAvailable && !saki.voiceEnabled) saki.setVoice(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saki.voiceAvailable, saki.voiceEnabled])

  // ---- Chat box (click on her).
  const [chatOpen, setChatOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  // ---- One-off gestures (avatarGestures.ts). A new id = play it once.
  const [gesture, setGesture] = useState<Gesture | undefined>(undefined)
  const gestureId = useRef(0)
  const sayRef = useRef<(text: string, ms: number, sound?: LineName) => void>(() => {})
  const play = useCallback((name: GestureName) => {
    setGesture({ name, id: ++gestureId.current })
    const line = GESTURE_LINES[name]
    if (line) sayRef.current(line, name === 'dance' ? 6000 : 2200, GESTURE_SOUNDS[name])
  }, [])
  useEffect(() => window.sakiDesktop?.onGesture?.(play), [play])

  const openChat = useCallback(() => {
    play('tilt')
    setChatOpen(true)
    window.sakiDesktop?.setInteractive(true)   // catch the mouse + keyboard focus
  }, [play])
  const closeChat = useCallback(() => {
    setChatOpen(false)
    setDraft('')
    window.sakiDesktop?.setInteractive(false)
  }, [])
  useEffect(() => { if (chatOpen) inputRef.current?.focus() }, [chatOpen])
  useDesktopMouse(glRef, () => (chatOpen ? closeChat() : openChat()))

  const submit = () => {
    const text = draft.trim()
    if (!text) return closeChat()
    if (saki.sendMessage(text)) { closeChat(); play('nod') }
    else { setBubble({ text: "I can't reach my brain right now (is the backend running?)", kind: 'error' }); playLine('error-backend') }
  }

  // ---- Comments on the window you switched to (opt-in in her menu; main.js only
  // sends these when it's on). Skipped while she's busy or you're typing to her.
  const busyRef = useRef(false)
  busyRef.current = chatOpen || recorder.recording || saki.speaking || saki.sakiState !== 'idle'
  useEffect(() => window.sakiDesktop?.onFocus?.(({ app, title }) => {
    if (!busyRef.current && !asleepRef.current) saki.commentOnWindow(app, title)   // not while she dozes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])

  // ---- Dozing off: after DOZE_MS with nothing going on she yawns and nods off;
  // the mouse coming near (or anything happening) wakes her up.
  const [asleep, setAsleep] = useState(false)
  const asleepRef = useRef(false)          // true from the yawn on
  const lastActive = useRef(Date.now())
  const poke = useCallback(() => {
    lastActive.current = Date.now()
    if (!asleepRef.current) return
    asleepRef.current = false
    setAsleep(false)
    window.sakiDesktop?.setAsleep?.(false)
    play('wake')
  }, [play])

  // ---- Your mouse (from desktop/main.js, px relative to her window).
  const cursorRef = useRef<{ x: number; y: number; t: number } | null>(null)
  useEffect(() => window.sakiDesktop?.onCursor?.((p) => {
    cursorRef.current = { ...p, t: Date.now() }
    const h = window.innerHeight - BUBBLE_SPACE
    if (Math.hypot(p.x - window.innerWidth / 2, p.y - (BUBBLE_SPACE + h * 0.5)) < WAKE_RANGE) poke()
  }), [poke])
  // Smoothed point her eyes and head follow (canvas -1..1 coordinates), or null = look at you.
  const gaze = useRef({ ...GAZE_REST, t: 0 })
  const getCursor = useCallback(() => {
    const g = gaze.current
    const now = performance.now()
    const dt = Math.min(0.1, (now - g.t) / 1000)
    g.t = now
    const c = cursorRef.current
    const w = window.innerWidth, h = window.innerHeight - BUBBLE_SPACE
    let target = GAZE_REST, active = false
    if (c && Date.now() - c.t < FOLLOW_MS && Math.hypot(c.x - w / 2, c.y - (BUBBLE_SPACE + h * 0.2)) < FOLLOW_RANGE) {
      target = { x: (c.x / w) * 2 - 1, y: 1 - ((c.y - BUBBLE_SPACE) / h) * 2 }
      active = true
    }
    const k = 1 - Math.exp(-dt * 10)
    g.x += (target.x - g.x) * k
    g.y += (target.y - g.y) * k
    if (!active && Math.hypot(g.x - GAZE_REST.x, g.y - GAZE_REST.y) < 0.03) return null
    return { x: g.x, y: g.y }
  }, [])

  // ---- Body state (physics in desktop/main.js).
  const [body, setBody] = useState<BodyState>('standing')
  useEffect(() => window.sakiDesktop?.onBody(setBody), [])

  // Anything happening keeps her awake (or wakes her).
  useEffect(() => { poke() }, [saki.messages.length, chatOpen, saki.speaking, recorder.recording, saki.sakiState, body, poke])

  // ---- Hands-free talking (her menu: "Hands-free"): the mic stays open and she
  // hears when you speak. Paused while she thinks, talks or plays a voice line
  // (so she doesn't hear herself), while you type to her, and during push-to-talk.
  const [handsFreeOn, setHandsFreeOn] = useState(false)
  // Talking over her while she speaks interrupts her (on by default; Electron keeps its own storage).
  const [bargeIn] = useState(() => readHandsFree(BARGE_IN_KEY, true))
  useEffect(() => {
    window.sakiDesktop?.handsFree?.().then(setHandsFreeOn).catch(() => {})
    return window.sakiDesktop?.onHandsFree?.(setHandsFreeOn)
  }, [])
  const handsFree = useHandsFree({
    enabled: handsFreeOn && saki.sttAvailable && recorder.supported,
    canListen: saki.status === 'online' && saki.sakiState === 'idle' && !saki.speaking
      && !linePlaying && !recorder.recording && !chatOpen,
    // Talk over her while she speaks a reply: she stops and listens.
    interruptible: bargeIn && saki.speaking && !linePlaying && !recorder.recording && !chatOpen,
    onInterrupt: saki.stopSpeaking,
    onSpeechStart: poke,
    onUtterance: (audio) => {
      if (saki.sendAudio(audio)) play('nod')
      else { setBubble({ text: "I can't reach my brain right now.", kind: 'error' }); playLine('error-short') }
    },
  })
  useEffect(() => {
    if (handsFree.error) { setBubble({ text: handsFree.error, kind: 'error' }); hideIn(5000) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handsFree.error])
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (asleepRef.current || busyRef.current || Date.now() - lastActive.current < DOZE_MS) return
      if (body !== 'standing' && body !== 'sitting') return
      asleepRef.current = true
      play('yawn')
      window.setTimeout(() => {
        if (!asleepRef.current) return       // woken during the yawn
        setAsleep(true)
        window.sakiDesktop?.setAsleep?.(true)
      }, 2600)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [body, play])

  // ---- Speech bubble.
  const [bubble, setBubble] = useState<Bubble>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const hideIn = useCallback((ms: number) => {
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setBubble(null), ms)
  }, [])
  // A short line from her (gestures); never cuts off a reply she's still showing.
  sayRef.current = (text, ms, sound) => {
    if (bubble?.kind === 'reply' && (saki.speaking || Date.now() - replyShownAt.current < 6000)) return
    setBubble({ text, kind: 'status' })
    hideIn(ms)
    if (sound) playLine(sound)
  }

  // A new reply (or error) from the server.
  const lastSeen = useRef(-1)
  const replyShownAt = useRef(0)
  useEffect(() => {
    const msgs = saki.messages
    if (lastSeen.current < 0) { lastSeen.current = msgs.length; return }   // skip history on connect
    if (msgs.length <= lastSeen.current) { lastSeen.current = msgs.length; return }
    // Resumed messages (last time's chat, on connect) are old: no bubble for them.
    const fresh = msgs.slice(lastSeen.current).filter(m => !m.resumed)
    lastSeen.current = msgs.length
    const reply = [...fresh].reverse().find(m => m.role === 'assistant' || m.role === 'error')
    const askedDance = fresh.some(m => m.role === 'user' && DANCE.test(m.text))
    if (!reply) { if (askedDance) play('dance'); return }
    const text = plain(reply.text)
    setBubble({ text, kind: reply.role === 'error' ? 'error' : 'reply' })
    replyShownAt.current = Date.now()
    if (reply.role === 'assistant') {
      if (askedDance) play('dance')
      else if (reply.proactive) play('bounce')     // a reminder / check-in: get your attention
      else if (LAUGH.test(reply.text)) play('laugh')
      else if (CHEER.test(reply.text)) play('bounce')
    }
    // If she speaks, the bubble stays until she's done (see below); with voice
    // off it stays long enough to read (a reminder longer: you may be looking away).
    hideIn(Math.max(reply.proactive === 'reminder' || reply.proactive === 'briefing' ? 15000 : 5000, text.length * 70))
  }, [saki.messages, hideIn, play])

  // You answered a Yes/No card: show how it went ("Deleted ...", "Okay, I won't.").
  const answered = useRef(new Set<number>())
  useEffect(() => {
    for (const m of saki.messages) {
      if (m.role !== 'confirm' || m.resumed || answered.current.has(m.id)) continue
      if (m.status !== 'done' && m.status !== 'declined' && m.status !== 'expired') continue
      answered.current.add(m.id)
      if (m.result) {
        setBubble({ text: m.result, kind: m.ok === false && m.status === 'done' ? 'error' : 'reply' })
        hideIn(4000)
      }
    }
  }, [saki.messages, hideIn])

  // While she speaks the reply, keep it; hide a few seconds after she stops.
  const wasSpeaking = useRef(false)
  useEffect(() => {
    if (saki.speaking) {
      window.clearTimeout(hideTimer.current)
    } else if (wasSpeaking.current) {
      hideIn(3500)
    }
    wasSpeaking.current = saki.speaking
  }, [saki.speaking, hideIn])

  // Status lines: listening / thinking (only when no reply is showing).
  const status = recorder.recording || handsFree.hearing ? 'Listening…'
    : asleep ? 'Zzz…'
    : saki.sakiState === 'transcribing' ? '…'
    : saki.sakiState === 'thinking' ? '…'
    : saki.sakiState === 'looking' ? '👀'
    : null

  // Picked up: a startled line.
  useEffect(() => {
    if (body !== 'held') return
    if (bubble?.kind === 'reply' && Date.now() - replyShownAt.current < 8000) return   // don't cut her off
    const line = HELD_LINES[Math.floor(Math.random() * HELD_LINES.length)]
    setBubble({ text: line.text, kind: 'status' })
    hideIn(2200)
    playLine(line.sound)
  }, [body])  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Push-to-talk (global hotkey from desktop/main.js): press = start, press again = send.
  const [talkKey, setTalkKey] = useState('')
  useEffect(() => { window.sakiDesktop?.talkKey().then(setTalkKey).catch(() => {}) }, [])
  const toggleTalk = useRef<() => void>(() => {})
  toggleTalk.current = async () => {
    if (recorder.recording) {
      const result = await recorder.stop()
      if (result.ok) {
        if (!saki.sendAudio(result.audio)) { setBubble({ text: "I can't reach my brain right now.", kind: 'error' }); playLine('error-short') }
        else play('nod')
      } else if (result.reason) {
        setBubble({ text: result.reason, kind: 'error' }); hideIn(3500)
      }
      return
    }
    const error = await recorder.start(() => toggleTalk.current())   // auto-stop after 60 s
    if (error) { setBubble({ text: error, kind: 'error' }); hideIn(4000) }
  }
  useEffect(() => window.sakiDesktop?.onTalk(() => toggleTalk.current()), [])

  // The page behind the Canvas must be see-through too (index.css paints a gradient).
  useEffect(() => {
    for (const el of [document.documentElement, document.body]) el.style.background = 'transparent'
    document.body.style.userSelect = 'none'
  }, [])

  const greetings = useMemo(
    () => saki.messages.filter(m => m.role === 'user' && !m.resumed && isGreeting(m.text)).length,
    [saki.messages])

  const avatarScale = useAvatarScale()
  const shown: Bubble = chatOpen ? null : (bubble ?? (status ? { text: status, kind: 'status' } : null))
  // A Yes/No card from the server (risky PC action, or a calendar change after
  // reading mail/web): shown instead of the bubble until you answer.
  const confirm = [...saki.messages].reverse()
    .find(m => m.role === 'confirm' && !m.resumed && (m.status === 'pending' || m.status === 'sending'))

  // Same lighting as the dashboard with the VRM (60%: MToon washes out at full strength).
  const light = 0.6
  return (
    <ErrorBoundary>
      <style>{DESKTOP_CSS}</style>

      <div className="dm-top" style={{ height: BUBBLE_SPACE + Math.round(HEAD_GAP * avatarScale) }}>
        {confirm && !chatOpen ? (
          <div className="dm-bubble dm-confirm dm-clickable" key={confirm.id}>
            <div className="dm-text">{confirm.text}</div>
            <div className="dm-buttons">
              <button disabled={confirm.status === 'sending'}
                      onClick={() => confirm.actionId && saki.confirmAction(confirm.actionId, false)}>No</button>
              <button className="dm-yes" disabled={confirm.status === 'sending'}
                      onClick={() => confirm.actionId && saki.confirmAction(confirm.actionId, true)}>Yes</button>
            </div>
          </div>
        ) : shown && (
          <div className={`dm-bubble dm-${shown.kind}`} key={shown.text}>
            <div className="dm-text">{shown.text}</div>
          </div>
        )}
        {chatOpen && (
          <form className="dm-chat" onSubmit={(e) => { e.preventDefault(); submit() }}>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') closeChat() }}
              onBlur={() => { if (!draft.trim()) closeChat() }}
              placeholder="Say something to SAKI…"
              maxLength={2000}
            />
            <div className="dm-hint">Enter to send · Esc to close{talkKey ? ` · ${talkKey} to talk` : ''}</div>
          </form>
        )}
      </div>

      <Canvas
        camera={{ fov: 12, near: 0.5, far: 100, position: [0, 0, 9] }}
        gl={{ antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true }}
        onCreated={({ gl }) => { glRef.current = gl; gl.setClearColor(0x000000, 0) }}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, top: BUBBLE_SPACE, width: '100%',
                 height: `calc(100% - ${BUBBLE_SPACE}px)`, background: 'transparent' }}
      >
        <ambientLight intensity={0.6 * light} />
        <hemisphereLight intensity={0.5 * light} color="#ffffff" groundColor="#e0e0e0" />
        <directionalLight position={[5, 8, 5]} intensity={1.2 * light} />
        <directionalLight position={[-4, 5, 3]} intensity={0.8 * light} />
        <directionalLight position={[0, 3, 5]} intensity={0.9 * light} />
        <directionalLight position={[0, 4, -5]} intensity={0.4 * light} />
        <FeetOnEdge />
        <AvatarModel
          signals={{
            sakiState: saki.sakiState,
            speaking: saki.speaking || linePlaying,
            getSpeechLevel,
            listening: recorder.recording || handsFree.hearing,
            getListenLevel: recorder.recording ? recorder.getLevel : handsFree.getLevel,
            greetings,
            mood: saki.mood,
            body,
            gesture,
            sleep: asleep ? 1 : 0,
            getCursor,
          }}
          fov={12}
        />
      </Canvas>
    </ErrorBoundary>
  )
}

const DESKTOP_CSS = `
.dm-top {
  position: fixed; left: 0; right: 0; top: 0;
  display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
  padding: 0 8px 6px; pointer-events: none; z-index: 1;
  font-family: 'Segoe UI', system-ui, sans-serif;
}
.dm-bubble {
  position: relative; max-width: 100%;
  background: rgba(255, 255, 255, 0.96); color: #1d1d22;
  border-radius: 14px; padding: 8px 12px;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.25);
  font-size: 13px; line-height: 1.35;
  animation: dm-pop 0.18s ease-out;
}
.dm-bubble::after {          /* the little tail pointing at her head */
  content: ''; position: absolute; left: 50%; bottom: -7px; margin-left: -7px;
  border: 7px solid transparent; border-bottom: 0; border-top-color: rgba(255, 255, 255, 0.96);
}
.dm-text {
  max-height: 140px; overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 7; -webkit-box-orient: vertical;
  white-space: pre-wrap; word-break: break-word;
}
.dm-status .dm-text { font-size: 15px; letter-spacing: 1px; text-align: center; }
.dm-error { background: rgba(255, 236, 236, 0.97); color: #8a1c1c; }
.dm-error::after { border-top-color: rgba(255, 236, 236, 0.97); }
.dm-clickable { pointer-events: auto; }
.dm-buttons { display: flex; gap: 8px; justify-content: flex-end; margin-top: 8px; }
.dm-buttons button {
  border: 1px solid #c9c9d2; background: #fff; color: #1d1d22; border-radius: 9px;
  padding: 4px 16px; font: inherit; font-weight: 600; cursor: pointer;
}
.dm-buttons button:disabled { opacity: 0.5; cursor: default; }
.dm-buttons .dm-yes { background: #b47af5; border-color: #b47af5; color: #fff; }
.dm-chat { width: 100%; pointer-events: auto; animation: dm-pop 0.15s ease-out; }
.dm-chat input {
  width: 100%; border: 1px solid rgba(0, 0, 0, 0.15); outline: none;
  border-radius: 12px; padding: 8px 12px; font-size: 13px;
  background: rgba(255, 255, 255, 0.98); color: #1d1d22;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.25);
}
.dm-chat input:focus { border-color: #b47af5; }
.dm-hint {
  margin-top: 4px; text-align: center; font-size: 10.5px; color: #fff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}
@keyframes dm-pop { from { transform: translateY(6px) scale(0.96); opacity: 0 } to { transform: none; opacity: 1 } }
`
