import { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Activity, AudioLines, Brain, History, Mic, MessageSquareText, RefreshCw, Settings, Smartphone, Square,
  Trash2, TriangleAlert, Volume2, X, type LucideIcon,
} from 'lucide-react'
import { useApp, type ViewId } from './appContext'
import { MemoryOverview, QuickActions, SystemStatus } from './RightColumn'
import { usePushToTalk } from '../../hooks/usePushToTalk'
import { conversationDate, relativeTime } from '../../utils/format'

const VIEWS: Record<ViewId, { title: string; icon: LucideIcon }> = {
  chat: { title: 'AI Chat', icon: MessageSquareText },
  voiceOut: { title: 'Voice Output', icon: Volume2 },
  voiceIn: { title: 'Voice Input', icon: AudioLines },
  memory: { title: 'Memory', icon: Brain },
  conversations: { title: 'Conversations', icon: History },
  overview: { title: 'Overview', icon: Activity },
  devices: { title: 'Devices', icon: Smartphone },
  environment: { title: 'Environment', icon: Settings },
  logs: { title: 'Error Logs', icon: TriangleAlert },
}

/** The panel that slides out next to the sidebar. */
export function SidePanel() {
  const { activeView, setActiveView } = useApp()
  if (!activeView) return null
  const { title, icon: Icon } = VIEWS[activeView]

  return (
    <section className="side-panel card" aria-label={title}>
      <header className="panel-head">
        <div className="card-title"><Icon size={20} strokeWidth={1.6} />{title}</div>
        <button className="icon-btn pressable" aria-label="Close panel" onClick={() => setActiveView(null)}>
          <X size={18} />
        </button>
      </header>
      {activeView === 'chat' && <ChatView />}
      {activeView === 'voiceOut' && <VoiceOutputView />}
      {activeView === 'voiceIn' && <VoiceInputView />}
      {activeView === 'memory' && <MemoryView />}
      {activeView === 'conversations' && <ConversationsView />}
      {activeView === 'devices' && <DevicesView />}
      {activeView === 'environment' && <EnvironmentView />}
      {activeView === 'logs' && <LogsView />}
      {activeView === 'overview' && (
        <div className="panel-body"><MemoryOverview /><SystemStatus /><QuickActions /></div>
      )}
    </section>
  )
}

/* ---------------- AI Chat: the transcript ---------------- */
function ChatView() {
  const { saki } = useApp()
  const listRef = useRef<HTMLDivElement>(null)
  const busy = saki.sakiState !== 'idle'

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [saki.messages, busy])

  return (
    <div className="panel-body" ref={listRef} aria-live="polite">
      {saki.messages.length === 0 && (
        <div className="empty">
          {saki.status === 'online'
            ? <>Say hi to SAKI 👋<br />Type below, or hold 🎤 to talk</>
            : <>Can't reach SAKI's backend.<br />Start it with <code>python src\api_server.py</code></>}
        </div>
      )}
      <div className="chat-list">
        {/* SAKI's replies are markdown (**bold**, lists, code). react-markdown
            never renders raw HTML from the text and drops javascript: links,
            so a reply can't inject anything into the page. */}
        {saki.messages.map(m => m.role === 'assistant'
          ? (
            <div key={m.id} className="bubble bubble-assistant md" data-proactive={m.proactive}>
              {/* She said this on her own: a due reminder or a check-in */}
              {m.proactive && (
                <div className="proactive-tag">{m.proactive === 'reminder' ? '⏰ Reminder'
                  : m.proactive === 'briefing' ? '☀️ Morning briefing' : '💬 SAKI started a chat'}</div>
              )}
              <Markdown remarkPlugins={[remarkGfm]} components={{
                a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
              }}>{m.text}</Markdown>
            </div>
          )
          : m.role === 'action' ? (
            /* Something SAKI did on the PC, a reminder, or a web lookup (with its sources) */
            <div key={m.id} className="bubble bubble-action" data-ok={m.ok}>
              {m.ok ? (/^[⏰🔎☀📅✉]/u.test(m.text) ? '' : '⚙️') : '⚠️'} {m.text}
              {m.sources && (
                <ul className="action-sources">
                  {m.sources.filter(s => /^https?:\/\//.test(s.url)).map(s => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>{s.title}</a>
                      <span className="action-site"> · {s.site}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
          : m.role === 'confirm' ? (
            /* A risky PC action waiting for your Yes/No (only your tap runs it) */
            <div key={m.id} className="bubble bubble-confirm" data-status={m.status}>
              <div className="confirm-text">🛡️ {m.text}</div>
              {m.status === 'pending' || m.status === 'sending' ? (
                <div className="confirm-buttons">
                  <button className="btn" disabled={m.status === 'sending'}
                          onClick={() => m.actionId && saki.confirmAction(m.actionId, false)}>No</button>
                  <button className="btn btn-primary" disabled={m.status === 'sending'}
                          onClick={() => m.actionId && saki.confirmAction(m.actionId, true)}>Yes</button>
                </div>
              ) : (
                <div className="confirm-result" data-ok={m.ok}>{m.ok ? '✅' : m.status === 'declined' ? '✋' : '⚠️'} {m.result}</div>
              )}
            </div>
          )
          : (
            <div key={m.id} className={`bubble bubble-${m.role}`}>
              {/* The camera frame SAKI looked at (browser memory only, never saved). */}
              {m.image && <img className="bubble-image" src={m.image} alt="What SAKI saw through your camera" />}
              {m.text}
            </div>
          ))}
        {busy && (
          <div className="bubble bubble-assistant typing"
               aria-label={saki.sakiState === 'transcribing' ? 'Transcribing your voice'
                 : saki.sakiState === 'looking' ? 'SAKI is looking' : 'SAKI is thinking'}>
            {saki.sakiState === 'transcribing' && <em>Transcribing</em>}
            {saki.sakiState === 'looking' && <em>👁 Looking</em>}
            <span /><span /><span />
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------- Voice Output ---------------- */
function VoiceOutputView() {
  const { saki } = useApp()
  const online = saki.status === 'online'
  return (
    <div className="panel-body">
      {!saki.voiceAvailable && online && (
        <p className="muted">Voice output is unavailable: add <b>FISH_API_KEY</b> to <b>.env</b> and restart the backend.</p>
      )}
      <div className="row big-toggle">
        <div className="row-main">
          <div className="row-title">Spoken replies</div>
          <div className="row-meta">SAKI reads her answers aloud (Fish Audio)</div>
        </div>
        <button
          className="theme-switch pressable" style={{ position: 'static', padding: 0, background: 'none', border: 'none' }}
          role="switch" aria-checked={saki.voiceEnabled} aria-label="Spoken replies"
          disabled={!online || !saki.voiceAvailable}
          onClick={() => saki.setVoice(!saki.voiceEnabled)}
        >
          <span className="switch-track" data-on={saki.voiceEnabled}><span className="switch-thumb" /></span>
        </button>
      </div>
      <button className="btn pressable" disabled={!saki.speaking} onClick={saki.stopSpeaking}>
        <Square size={14} /> Stop speaking
      </button>
      <p className="muted">
        Tip: long replies are spoken in full when <b>VOICE_MAX_CHARS=0</b> in <b>.env</b>.
        Set it to e.g. 600 to keep spoken answers short (the full text stays in the chat).
      </p>
    </div>
  )
}

/* ---------------- Voice Input ---------------- */
const GOOGLE_STATUS: Record<string, string> = {
  connected: 'Connected',
  not_connected: 'Not connected: run python src\\google_services.py connect',
  no_client: 'Not set up: see docs/GOOGLE_SETUP.md',
  off: 'Off',
}

const HANDS_FREE_STATUS: Record<string, string> = {
  starting: 'Opening the microphone…',
  listening: 'Listening: just talk',
  hearing: '● Hearing you… pause to send',
  paused: 'Paused while SAKI thinks or talks (talk over her to interrupt)',
  error: "Couldn't open the microphone",
}

function VoiceInputView() {
  const { saki, recorder, handsFree } = useApp()
  const available = saki.sttAvailable && recorder.supported
  const ptt = usePushToTalk({
    recorder,
    canTalk: saki.status === 'online' && saki.sakiState === 'idle' && available,
    speaking: saki.speaking,
    onStopSpeaking: saki.stopSpeaking,
    onSendAudio: saki.sendAudio,
  })
  return (
    <div className="panel-body">
      <button className="talk-button pressable" data-rec={ptt.recording} aria-label="Hold to talk" {...ptt.buttonProps}>
        <Mic size={44} strokeWidth={1.5} />
      </button>
      <p className="muted" style={{ textAlign: 'center' }}>
        {ptt.recording ? '● Recording… release to send'
          : ptt.hint || (available ? 'Hold the button (or Space) while you speak, release to send.'
          : 'Voice input is unavailable in this browser or on the server.')}
      </p>
      {available && (
        <ToggleRow title="Hands-free" on={handsFree.enabled}
                   meta={handsFree.enabled
                     ? HANDS_FREE_STATUS[handsFree.state] ?? ''
                     : 'Just talk: SAKI hears when you start and answers when you pause'}
                   onToggle={() => handsFree.setEnabled(!handsFree.enabled)} />
      )}
      {available && handsFree.enabled && (
        <ToggleRow title="Interrupt by talking" on={handsFree.bargeIn}
                   meta={handsFree.bargeIn ? 'Talk over SAKI and she stops to listen'
                     : 'Off: she finishes speaking first'}
                   onToggle={() => handsFree.setBargeIn(!handsFree.bargeIn)} />
      )}
      {handsFree.enabled && handsFree.error && <p className="muted" style={{ color: 'var(--bad)' }}>{handsFree.error}</p>}
      <p className="muted">
        Your recording is transcribed by Groq Whisper and then answered like a typed message.
        The 🎤 in the message bar works the same way; 👂 there switches hands-free on and off.
      </p>
      <p className="muted">
        Hands-free keeps the microphone open (the browser shows it's in use) and pauses while
        SAKI thinks. While she speaks, talking over her clearly interrupts her; her own voice
        from the speakers is filtered out, but headphones work best (if she keeps stopping
        herself, switch off "Interrupt by talking"). Turn hands-free on in one app only
        (dashboard <i>or</i> desktop), or both will answer.
      </p>
    </div>
  )
}

/* ---------------- Memory ---------------- */
function MemoryView() {
  const { saki } = useApp()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  // Fresh data every time the panel opens.
  useEffect(() => { saki.refreshMemories() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const categories = useMemo(
    () => Object.entries(saki.memoryStats?.by_category ?? {}).filter(([, n]) => n > 0).map(([c]) => c),
    [saki.memoryStats])
  const shown = saki.memories.filter(m =>
    (!category || m.category === category) &&
    (!query.trim() || m.content.toLowerCase().includes(query.trim().toLowerCase())))

  return (
    <div className="panel-body">
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" placeholder="Search memories…" value={query} onChange={e => setQuery(e.target.value)} />
        <button className="icon-btn pressable" aria-label="Refresh" onClick={saki.refreshMemories}><RefreshCw size={16} /></button>
      </div>
      {categories.length > 0 && (
        <div className="chips">
          <button className="chip pressable" aria-pressed={category === null} onClick={() => setCategory(null)}>All</button>
          {categories.map(c => (
            <button key={c} className="chip pressable" aria-pressed={category === c} onClick={() => setCategory(c === category ? null : c)}>
              {c} · {saki.memoryStats?.by_category[c]}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && (
        <div className="empty">{saki.memories.length === 0 ? 'No memories yet. Tell SAKI about yourself!' : 'Nothing matches.'}</div>
      )}
      {shown.map(m => (
        <div className="row" key={m.id}>
          <div className="row-main">
            <div className="row-title">{m.content}</div>
            <div className="row-meta">{m.category} · {relativeTime(m.created_at)}</div>
            {confirmId === m.id && (
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn btn-danger pressable" onClick={() => { saki.deleteMemory(m.id); setConfirmId(null) }}>
                  Delete forever
                </button>
                <button className="btn btn-ghost pressable" onClick={() => setConfirmId(null)}>Cancel</button>
              </div>
            )}
          </div>
          {confirmId !== m.id && (
            <button className="icon-btn pressable" aria-label="Delete memory" title="Delete" onClick={() => setConfirmId(m.id)}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------------- Conversations (save / load) ---------------- */
function ConversationsView() {
  const { saki, setActiveView } = useApp()
  const [title, setTitle] = useState('')
  const online = saki.status === 'online'
  const hasChat = saki.messages.some(m => m.role === 'user' || m.role === 'assistant')

  useEffect(() => { saki.refreshConversations() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="panel-body">
      <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <div className="row-title">Save this conversation</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="input" placeholder="Title (optional)" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} />
          <button className="btn btn-primary pressable" disabled={!online || !hasChat}
                  onClick={() => { saki.saveConversation(title); setTitle('') }}>Save</button>
        </div>
      </div>
      <div className="muted">Saved conversations</div>
      {saki.conversations.length === 0 && <div className="empty">Nothing saved yet.</div>}
      {saki.conversations.map(c => (
        <div className="row" key={c.filename}>
          <div className="row-main">
            <div className="row-title">{c.title === 'auto' ? 'Untitled' : c.title}</div>
            <div className="row-meta">{relativeTime(conversationDate(c.timestamp))} · {c.message_count} messages</div>
          </div>
          <button className="btn pressable" disabled={!online}
                  onClick={() => { saki.loadConversation(c.filename); setActiveView('chat') }}>Load</button>
        </div>
      ))}
    </div>
  )
}

/* ---------------- Environment: real settings (no secrets) ---------------- */
/* ---------------- Devices: use SAKI on your phone ---------------- */
function DevicesView() {
  const { saki } = useApp()
  const [now, setNow] = useState(Date.now())

  // Tick once a second while a code is showing, for the countdown.
  useEffect(() => {
    if (!saki.pairing) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [saki.pairing])
  useEffect(() => { if (saki.isLocal) saki.refreshDevices() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  if (!saki.isLocal) {
    return (
      <div className="panel-body">
        <p className="muted">This device is paired with SAKI. You can use everything here: chat, voice,
          camera and PC control (closing apps and power actions still ask Yes/No).</p>
        <p className="muted">To remove this device, open SAKI on your PC → Devices.</p>
      </div>
    )
  }

  const secondsLeft = saki.pairing ? Math.max(0, Math.round((saki.pairing.expiresAt - now) / 1000)) : 0
  const online = saki.status === 'online'

  return (
    <div className="panel-body">
      <div className="muted">Phone address</div>
      {saki.remoteUrl ? (
        <div className="info-box">
          <div className="device-url">{saki.remoteUrl}</div>
          <div className="muted">Open this on your phone (Tailscale must be on there too).</div>
        </div>
      ) : (
        <div className="info-box">
          <div>Tailscale isn't set up on this PC yet.</div>
          <div className="muted">Follow docs/PHONE_ACCESS.md: install Tailscale on the PC and phone, sign in
            to the same account, then start SAKI again.</div>
        </div>
      )}

      <div className="muted">Pair a new device</div>
      {saki.pairing && secondsLeft > 0 ? (
        <div className="info-box pairing-show">
          <div className="pairing-big" aria-live="polite">{saki.pairing.code}</div>
          <div className="muted">Type this code on your phone. It works once, for {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')} more.</div>
          <button className="btn" onClick={saki.cancelPairing}>Cancel</button>
        </div>
      ) : (
        <button className="btn btn-primary" disabled={!online} onClick={saki.startPairing}>Pair a phone</button>
      )}

      <div className="muted">Paired devices</div>
      {saki.devices.length === 0 ? (
        <div className="empty-small muted">None yet.</div>
      ) : saki.devices.map(d => (
        <div key={d.id} className="info-box device-row">
          <div>
            <div>{d.name}</div>
            <div className="muted">Paired {relativeTime(d.paired_at)} · last used {relativeTime(d.last_seen)}</div>
          </div>
          <button className="btn btn-ghost" title="Remove: it can't connect any more"
                  onClick={() => { if (window.confirm(`Remove "${d.name}"? It will be disconnected and must pair again.`)) saki.revokeDevice(d.id) }}>
            <Trash2 size={16} /> Remove
          </button>
        </div>
      ))}
    </div>
  )
}

function EnvironmentView() {
  const { saki, moodLight, setMoodLight, faceAnimation, setFaceAnimation } = useApp()
  const env = saki.environment

  useEffect(() => { saki.refreshEnvironment() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="panel-body">
      <div className="muted">Display (this browser)</div>
      <ToggleRow title="Mood light" meta="Green listening, blue thinking, warm speaking"
                 on={moodLight} onToggle={() => setMoodLight(!moodLight)} />
      <ToggleRow title="Face animation" meta="Blinking and the talking mouth"
                 on={faceAnimation} onToggle={() => setFaceAnimation(!faceAnimation)} />

      {!env ? (
        <div className="empty">{saki.status === 'online' ? 'Loading…' : 'Connect to the backend to see its settings.'}</div>
      ) : (
        <>
          <div className="muted">AI (src/config.py)</div>
          <InfoBox items={[
            ['Model', env.ai_model],
            ['Reply token budget', env.chat_max_tokens],
            ['Memory extraction budget', env.extraction_max_tokens],
            ['Messages kept in context', env.max_history],
            ['Memory search', env.memory_search ?? '—',
              env.memory_search?.startsWith('by meaning') ? 'c-ok' : undefined],
          ]} />
          <div className="muted">Voice</div>
          <InfoBox items={[
            ['Voice output', env.voice_output ? 'Available' : 'Unavailable', env.voice_output ? 'c-ok' : 'c-bad'],
            ['Text-to-speech model', env.tts_model],
            ['Custom voice', env.voice_id_set ? 'Set' : 'Default'],
            ['Spoken length limit', env.voice_max_chars > 0 ? `${env.voice_max_chars} chars` : 'Unlimited'],
            ['Voice input', env.voice_input ? 'Available' : 'Unavailable', env.voice_input ? 'c-ok' : 'c-bad'],
            ['Speech-to-text model', env.stt_model],
            ['Language', env.stt_language],
          ]} />
          <div className="muted">Vision (camera)</div>
          <InfoBox items={[
            ['Vision', env.vision ? 'Available' : 'Unavailable', env.vision ? 'c-ok' : 'c-bad'],
            ['Vision model', env.vision_model],
          ]} />
          <div className="muted">PC control</div>
          <InfoBox items={[
            ['PC control', env.pc_control ? 'On (apps, tabs, volume, power)' : 'Off', env.pc_control ? 'c-ok' : 'c-bad'],
            ['Asks first for', 'Closing apps, sleep, restart, shut down'],
          ]} />
          {env.google && (<>
            <div className="muted">Google &amp; morning briefing</div>
            <InfoBox items={[
              ['Calendar + Gmail', GOOGLE_STATUS[env.google] ?? env.google, env.google === 'connected' ? 'c-ok' : undefined],
              ['Morning briefing', env.briefing ?? 'off'],
            ]} />
          </>)}
          <div className="muted">API keys (.env): values are never shown</div>
          <InfoBox items={Object.entries(env.keys).map(([name, set]) =>
            [name, set ? 'Set' : 'Missing', set ? 'c-ok' : 'c-bad'] as InfoItem)} />
          <div className="muted">Server</div>
          <InfoBox items={[
            ['Address', env.server],
            ['Allowed pages', env.allowed_origins.length],
            ['Open connections', env.connections],
            ['Python', env.python],
          ]} />
          <p className="muted">To change these, edit <b>src/config.py</b> or <b>.env</b> and restart the backend.</p>
        </>
      )}
    </div>
  )
}

type InfoItem = [label: string, value: string | number, tone?: string]

function InfoBox({ items }: { items: InfoItem[] }) {
  return (
    <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      {items.map(([label, value, tone]) => (
        <div className="stat" key={label}><span>{label}</span><span className={tone}>{value}</span></div>
      ))}
    </div>
  )
}

function ToggleRow({ title, meta, on, onToggle }: { title: string; meta: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="row big-toggle">
      <div className="row-main"><div className="row-title">{title}</div><div className="row-meta">{meta}</div></div>
      <button className="theme-switch pressable" style={{ position: 'static', padding: 0, background: 'none', border: 'none' }}
              role="switch" aria-checked={on} aria-label={title} onClick={onToggle}>
        <span className="switch-track" data-on={on}><span className="switch-thumb" /></span>
      </button>
    </div>
  )
}

/* ---------------- Error Logs: server + browser problems ---------------- */
function LogsView() {
  const { saki } = useApp()
  const [onlyErrors, setOnlyErrors] = useState(false)

  useEffect(() => { saki.refreshLogs() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const errors = saki.logs.filter(l => l.level === 'error').length
  const shown = [...saki.logs].reverse().filter(l => !onlyErrors || l.level === 'error')   // newest first
  const tone = { error: 'c-bad', warning: 'c-warn', info: 'c-accent' } as const

  return (
    <div className="panel-body">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div className="chips">
          <button className="chip pressable" aria-pressed={!onlyErrors} onClick={() => setOnlyErrors(false)}>All · {saki.logs.length}</button>
          <button className="chip pressable" aria-pressed={onlyErrors} onClick={() => setOnlyErrors(true)}>Errors · {errors}</button>
        </div>
        <button className="icon-btn pressable" style={{ marginLeft: 'auto' }} aria-label="Refresh" onClick={saki.refreshLogs}>
          <RefreshCw size={16} />
        </button>
        <button className="btn btn-ghost pressable" disabled={saki.logs.length === 0} onClick={saki.clearLogs}>Clear</button>
      </div>
      {shown.length === 0 && <div className="empty">No problems logged. 🎉</div>}
      {shown.map((l, i) => (
        <div className="row" key={`${l.time}-${i}`}>
          <span className={`dot ${tone[l.level]}`} style={{ marginTop: 5 }} />
          <div className="row-main">
            <div className="row-title">{l.message}</div>
            <div className="row-meta">{l.source} · {l.origin === 'browser' ? 'browser' : 'server'} · {relativeTime(l.time)}</div>
          </div>
        </div>
      ))}
      <p className="muted">Server entries live in memory and reset when the backend restarts.</p>
    </div>
  )
}
