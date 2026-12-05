import {
  Activity, AudioLines, Box, Brain, ChevronRight, Grid2x2, History, Info,
  MessageSquareText, Moon, Settings, Smartphone, Sun, TriangleAlert, Volume2, type LucideIcon,
} from 'lucide-react'
import { useApp, type ViewId } from './appContext'

interface NavEntry {
  id: ViewId | 'environment' | 'logs'
  icon: LucideIcon
  label: string
  sub: string
  soon?: boolean            // no backend support yet: shown, but disabled
  compactOnly?: boolean     // only when the right column is hidden
}

/** Left navigation + "Frontend Controls" card. */
export function Sidebar() {
  const app = useApp()
  const { saki, activeView, setActiveView } = app
  const errorCount = saki.logs.filter(l => l.level === 'error').length

  const entries: NavEntry[] = [
    { id: 'chat', icon: MessageSquareText, label: 'AI Chat', sub: 'Talk with SAKI' },
    { id: 'voiceOut', icon: Volume2, label: 'Voice Output', sub: saki.voiceEnabled ? 'Spoken replies on' : 'Spoken replies off' },
    { id: 'voiceIn', icon: AudioLines, label: 'Voice Input', sub: 'Hold to talk' },
    { id: 'memory', icon: Brain, label: 'Memory', sub: saki.memoryStats ? `${saki.memoryStats.total} memories` : 'Long-term memory' },
    { id: 'conversations', icon: History, label: 'Conversations', sub: 'Save / load chats' },
    { id: 'overview', icon: Activity, label: 'Overview', sub: 'Memory, status, actions', compactOnly: true },
    { id: 'devices', icon: Smartphone, label: 'Devices',
      sub: !saki.isLocal ? 'This device is paired'
        : saki.devices.length ? `${saki.devices.length} paired` : 'Use SAKI on your phone' },
    { id: 'environment', icon: Settings, label: 'Environment', sub: 'Settings & config' },
    { id: 'logs', icon: TriangleAlert, label: 'Error Logs',
      sub: errorCount ? `${errorCount} error${errorCount === 1 ? '' : 's'}` : 'No problems' },
  ]

  return (
    <aside className="sidebar">
      <nav className="nav card" aria-label="SAKI panels">
        {entries.filter(e => !e.compactOnly || app.compact).map(e => {
          const active = activeView === e.id
          const Icon = e.icon
          return (
            <button
              key={e.id}
              className="nav-item pressable"
              aria-current={active}
              disabled={e.soon}
              title={e.soon ? `${e.label}: coming soon` : e.label}
              // Clicking the open panel's item again closes it.
              onClick={() => !e.soon && setActiveView(active ? null : (e.id as ViewId))}
            >
              <Icon size={22} strokeWidth={1.6} />
              <span className="nav-text">
                <div className="nav-label">{e.label}</div>
                <div className="nav-sub">{e.sub}</div>
              </span>
              {e.soon ? <span className="nav-badge">Soon</span>
                : active ? <span className="nav-active-dot dot" />
                : <ChevronRight className="nav-active-dot" size={16} />}
            </button>
          )
        })}
      </nav>
      <FrontendControls />
    </aside>
  )
}

function FrontendControls() {
  const { orbit, setOrbit, theme, setTheme, showGrid, setShowGrid, showDebug, setShowDebug } = useApp()
  const controls = [
    { label: '3D', icon: Box, on: orbit, toggle: () => setOrbit(!orbit), title: 'Orbit camera (O): drag to look around' },
    { label: 'Theme', icon: theme === 'dark' ? Moon : Sun, on: false, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark'), title: 'Dark / light' },
    { label: 'Grid', icon: Grid2x2, on: showGrid, toggle: () => setShowGrid(!showGrid), title: 'Show the floor grid' },
    { label: 'Inspect', icon: Info, on: showDebug, toggle: () => setShowDebug(!showDebug), title: 'Model info (D)' },
  ]
  return (
    <div className="controls card">
      <div className="controls-title">Frontend Controls</div>
      <div className="controls-row">
        {controls.map(c => (
          <button key={c.label} className="control-btn pressable" aria-pressed={c.on} title={c.title} onClick={c.toggle}>
            <c.icon size={20} strokeWidth={1.6} />
            {c.label}
          </button>
        ))}
      </div>
    </div>
  )
}
