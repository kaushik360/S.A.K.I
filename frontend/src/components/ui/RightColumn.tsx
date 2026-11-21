import {
  Activity, AudioLines, Box, Brain, ChevronRight, Database, Download, RotateCcw,
  Server, Trash2, Volume2, Zap,
} from 'lucide-react'
import { useApp } from './appContext'
import { relativeTime } from '../../utils/format'
import { exportData } from '../../utils/exportData'

// The 7 categories the memory extractor uses (src/memory_extractor.py).
const CATEGORY_COUNT = 7

/** Right column on wide screens. */
export function RightColumn() {
  return (
    <div className="right-col">
      <MemoryOverview />
      <SystemStatus />
      <QuickActions />
    </div>
  )
}

/**
 * Memory Overview. The ring shows something real: how many of the 7 memory
 * categories (personal, preferences, goals, ...) SAKI knows something about.
 */
export function MemoryOverview() {
  const { saki, setActiveView } = useApp()
  const stats = saki.memoryStats
  const used = stats ? Object.values(stats.by_category).filter(n => n > 0).length : 0
  const r = 44
  const circumference = 2 * Math.PI * r
  const fraction = used / CATEGORY_COUNT

  return (
    <section className="card">
      <div className="card-head">
        <div className="card-title"><Brain size={22} strokeWidth={1.6} />Memory Overview</div>
        <button className="icon-btn pressable" aria-label="Open memories" onClick={() => setActiveView('memory')}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="overview">
        <div className="ring-wrap" title="Memory categories SAKI knows something about">
          <svg width="104" height="104" viewBox="0 0 104 104">
            <circle className="ring-track" cx="52" cy="52" r={r} fill="none" strokeWidth="7" />
            <circle
              className="ring-value" cx="52" cy="52" r={r} fill="none" strokeWidth="7" strokeLinecap="round"
              strokeDasharray={circumference} strokeDashoffset={circumference * (1 - fraction)}
            />
          </svg>
          <div className="ring-label">
            <span className="ring-big">{stats ? `${used}/${CATEGORY_COUNT}` : '—'}</span>
            <span className="ring-small">CATEGORIES</span>
          </div>
        </div>
        <div className="stats">
          <div className="stat"><span>Total memories</span><span>{stats ? stats.total : '—'}</span></div>
          <div className="stat"><span>Categories used</span><span>{stats ? used : '—'}</span></div>
          <div className="stat"><span>Last updated</span><span>{stats ? relativeTime(stats.newest) : '—'}</span></div>
        </div>
      </div>
    </section>
  )
}

/** System Status: every row reflects a real, live value. */
export function SystemStatus() {
  const { saki, recorder, modelLoaded } = useApp()
  const online = saki.status === 'online'
  type Row = { icon: typeof Server; label: string; value: string; tone: string }
  const rows: Row[] = [
    {
      icon: Server, label: 'Python Backend',
      value: online ? 'Running' : saki.status === 'connecting' ? 'Connecting' : 'Offline',
      tone: online ? 'c-ok' : saki.status === 'connecting' ? 'c-warn' : 'c-bad',
    },
    { icon: Box, label: '3D Environment', value: modelLoaded ? 'Active' : 'Loading', tone: modelLoaded ? 'c-ok' : 'c-warn' },
    {
      icon: Volume2, label: 'Voice Output',
      value: !online ? '—' : !saki.voiceAvailable ? 'Unavailable' : saki.voiceEnabled ? 'On' : 'Off',
      tone: !online ? 'c-dim' : !saki.voiceAvailable ? 'c-bad' : saki.voiceEnabled ? 'c-ok' : 'c-dim',
    },
    {
      icon: AudioLines, label: 'Voice Input',
      value: !online ? '—' : saki.sttAvailable && recorder.supported ? 'Ready' : 'Unavailable',
      tone: !online ? 'c-dim' : saki.sttAvailable && recorder.supported ? 'c-ok' : 'c-bad',
    },
    {
      icon: Database, label: 'Data Storage',
      value: online && saki.memoryStats ? 'Connected' : '—',
      tone: online && saki.memoryStats ? 'c-ok' : 'c-dim',
    },
  ]

  return (
    <section className="card">
      <div className="card-head">
        <div className="card-title"><Activity size={22} strokeWidth={1.6} />System Status</div>
        <span className={`${online ? 'c-ok' : 'c-bad'}`} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <span className="dot" />{online ? 'Online' : 'Offline'}
        </span>
      </div>
      <div className="status-list">
        {rows.map(r => (
          <div className="status-row" key={r.label}>
            <r.icon size={18} strokeWidth={1.6} />
            <span>{r.label}</span>
            <span className={`value ${r.tone}`}>{r.value}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Quick Actions: clear chat, fresh session, download your data. */
export function QuickActions() {
  const { saki } = useApp()
  const online = saki.status === 'online'
  const hasChat = saki.messages.some(m => m.role === 'user' || m.role === 'assistant')
  return (
    <section className="card">
      <div className="card-head">
        <div className="card-title"><Zap size={22} strokeWidth={1.6} />Quick Actions</div>
      </div>
      <div className="actions">
        <button className="action pressable" disabled={!hasChat} onClick={saki.clearChat}
          title="Start a fresh conversation (long-term memories are kept)">
          <Trash2 size={18} strokeWidth={1.6} />Clear Chat
        </button>
        <button className="action pressable" disabled={!online} onClick={saki.resetSession}
          title="Reconnect with a brand-new session (memories are kept)">
          <RotateCcw size={18} strokeWidth={1.6} />Reset Session
        </button>
        <button className="action pressable" onClick={() => exportData(saki.messages, saki.memories, saki.memoryStats)}
          title="Download this conversation and your memories as a JSON file">
          <Download size={18} strokeWidth={1.6} />Export Data
        </button>
      </div>
    </section>
  )
}
