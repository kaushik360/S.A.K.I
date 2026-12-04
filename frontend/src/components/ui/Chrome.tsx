import { useEffect, useState } from 'react'
import { AudioLines, Moon, Sparkle, Sun } from 'lucide-react'
import { useApp } from './appContext'

/**
 * The current local time, re-read every second. The state only changes when
 * the displayed text changes, so React re-renders once a minute.
 */
function useNow(format: (d: Date) => string): string {
  const [text, setText] = useState(() => format(new Date()))
  useEffect(() => {
    const id = window.setInterval(() => setText(format(new Date())), 1000)
    return () => window.clearInterval(id)
  }, [format])
  return text
}

const formatTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const formatDate = (d: Date) =>
  d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })

/** Clock (top-centre): "9:41 PM · Sat, 5 Dec". */
export function Clock() {
  const time = useNow(formatTime)
  const date = useNow(formatDate)
  return (
    <div className="clock card" role="timer" aria-label={`${time}, ${date}`}>
      <span className="clock-time">{time}</span>
      <span className="clock-date">{date}</span>
    </div>
  )
}

/** Small time for the status bar (shown on phones, where the top clock is hidden). */
function StatusClock() {
  return <span className="status-clock">{useNow(formatTime)}</span>
}

/** "✦ S A K I — YOUR AI COMPANION" (top-left). */
export function Brand() {
  return (
    <div className="brand" aria-hidden="true">
      <Sparkle className="brand-star" size={40} strokeWidth={1.5} fill="currentColor" />
      <div>
        <div className="brand-name">SAKI</div>
        <div className="brand-tag">YOUR AI COMPANION</div>
      </div>
    </div>
  )
}

/** Dark / light switch (top-right). */
export function ThemeSwitch() {
  const { theme, setTheme } = useApp()
  const dark = theme === 'dark'
  return (
    <button
      className="theme-switch card pressable"
      role="switch"
      aria-checked={dark}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <Moon size={16} /> : <Sun size={16} />}
      <span className="switch-label">Dark Mode</span>
      <span className="switch-track" data-on={dark}><span className="switch-thumb" /></span>
    </button>
  )
}

/** Bottom bar: what SAKI is doing right now. */
export function StatusBar() {
  const { saki, recorder } = useApp()
  const [text, tone] =
    saki.status === 'offline' ? ['Offline: start the backend with python src\\api_server.py', 'c-bad']
    : saki.status === 'connecting' ? ['Connecting…', 'c-warn']
    : recorder.recording ? ['Listening…', 'c-ok']
    : saki.sakiState === 'transcribing' ? ['Transcribing…', 'c-accent']
    : saki.sakiState === 'looking' ? ['Looking…', 'c-accent']
    : saki.sakiState === 'thinking' ? ['Thinking…', 'c-accent']
    : saki.speaking ? ['Speaking…', 'c-accent']
    : ['Ready', 'c-accent']

  return (
    <footer className="status-bar" role="status">
      <AudioLines size={18} />
      <span className={`dot ${tone}`} />
      <span>{text}</span>
      <span className="status-tag">SAKI · ALWAYS HERE FOR YOU</span>
      <StatusClock />
    </footer>
  )
}
