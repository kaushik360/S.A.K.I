import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { ChatMessage, ConnectionStatus, SakiState } from '../../types/chat'
import type { VoiceRecorder } from '../../hooks/useVoiceRecorder'
import '../../styles/chat.css'

// Same limit as MAX_MESSAGE_CHARS in src/api_server.py
const MAX_CHARS = 4000

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  online: 'Online',
  connecting: 'Connecting…',
  offline: 'Offline, retrying',
}

interface ChatPanelProps {
  messages: ChatMessage[]
  status: ConnectionStatus
  sakiState: SakiState
  speaking: boolean
  voiceEnabled: boolean
  voiceAvailable: boolean
  sttAvailable: boolean
  // The microphone recorder lives in App, so the avatar can also see when
  // you're talking (it leans in and nods along).
  recorder: VoiceRecorder
  onSend: (text: string) => boolean
  onSendAudio: (audio: Blob) => boolean
  onToggleVoice: (enabled: boolean) => void
  onStopSpeaking: () => void
  onClear: () => void
}

/**
 * The chat window that floats over the 3D scene.
 * It only DISPLAYS things and reports user actions (onSend, onClear...);
 * the connection logic lives in hooks/useSakiSocket.ts.
 */
function ChatPanel(props: ChatPanelProps) {
  const {
    messages, status, sakiState, speaking,
    voiceEnabled, voiceAvailable, sttAvailable, recorder,
    onSend, onSendAudio, onToggleVoice, onStopSpeaking, onClear,
  } = props

  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const holding = useRef(false)

  const online = status === 'online'
  const busy = sakiState !== 'idle'
  const canSend = online && !busy && draft.trim().length > 0
  const canTalk = online && !busy && sttAvailable && recorder.supported

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, busy])

  // Hints disappear after a few seconds.
  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(''), 4000)
    return () => window.clearTimeout(t)
  }, [hint])

  const submit = () => {
    if (!canSend) return
    if (onSend(draft)) setDraft('')
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter makes a new line.
    // isComposing: don't send while typing with an IME (e.g. Japanese input).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  // ---- push-to-talk: hold the mic button (mouse, touch, or Space/Enter) ----

  const beginTalking = async () => {
    if (!canTalk || holding.current) return
    holding.current = true
    setHint('')
    if (speaking) onStopSpeaking()          // talking over SAKI interrupts her
    const error = await recorder.start(endTalking)
    if (error) {
      holding.current = false
      setHint(error)
    }
  }

  async function endTalking() {
    if (!holding.current) return
    holding.current = false
    const result = await recorder.stop()
    if (result.ok) {
      if (!onSendAudio(result.audio)) setHint('Not connected, recording not sent')
    } else if (result.reason) {
      setHint(result.reason)
    }
  }

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    // "Capture" keeps the release event coming to this button even if the
    // finger/mouse slides off it while talking.
    e.currentTarget.setPointerCapture(e.pointerId)
    beginTalking()
  }

  const onMicKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault()
      beginTalking()
    }
  }

  const onMicKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      endTalking()
    }
  }

  return (
    <section className="chat-panel" aria-label="Chat with SAKI">
      <header className="chat-header">
        <div className="chat-title">SAKI</div>
        <div className={`chat-status chat-status--${status}`} role="status">
          <span className="chat-status-dot" />
          {STATUS_LABEL[status]}
        </div>

        <div className="chat-header-actions">
          {speaking && (
            <button className="chat-icon-btn" onClick={onStopSpeaking} title="Stop speaking">
              ⏹
            </button>
          )}
          {voiceAvailable && (
            <button
              className={`chat-icon-btn ${voiceEnabled ? 'chat-icon-btn--on' : ''}`}
              onClick={() => onToggleVoice(!voiceEnabled)}
              disabled={!online}
              aria-pressed={voiceEnabled}
              title={voiceEnabled ? 'Voice replies on (click to mute)' : 'Voice replies off (click to unmute)'}
            >
              {voiceEnabled ? '🔊' : '🔇'}
            </button>
          )}
          <button
            className="chat-clear"
            onClick={onClear}
            disabled={messages.length === 0 || busy}
            title="Start a fresh conversation (long-term memories are kept)"
          >
            Clear
          </button>
        </div>
      </header>

      <div className="chat-messages" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            {online
              ? <>Say hi to SAKI 👋{sttAvailable && recorder.supported && <><br />Type, or hold 🎤 to talk</>}</>
              : <>Can't reach SAKI's backend.<br />Start it with <code>python src\api_server.py</code></>}
          </div>
        )}

        {/* React escapes text automatically, so a reply can never inject HTML. */}
        {messages.map(m => (
          <div key={m.id} className={`chat-bubble chat-bubble--${m.role}`}>
            {m.text}
          </div>
        ))}

        {busy && (
          <div className="chat-bubble chat-bubble--assistant chat-typing"
               aria-label={sakiState === 'transcribing' ? 'Transcribing your voice' : 'SAKI is thinking'}>
            {sakiState === 'transcribing' && <em>Transcribing</em>}
            <span /><span /><span />
          </div>
        )}
      </div>

      {(hint || recorder.recording) && (
        <div className={`chat-hint ${recorder.recording ? 'chat-hint--rec' : ''}`} role="status">
          {recorder.recording ? '● Recording… release to send' : hint}
        </div>
      )}

      <div className="chat-input-row">
        <textarea
          className="chat-input"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={online ? 'Message SAKI…' : 'Waiting for backend…'}
          rows={2}
          maxLength={MAX_CHARS}
          disabled={!online}
        />
        {sttAvailable && recorder.supported && (
          <button
            className={`chat-mic ${recorder.recording ? 'chat-mic--rec' : ''}`}
            onPointerDown={onPointerDown}
            onPointerUp={endTalking}
            onPointerCancel={endTalking}
            onKeyDown={onMicKeyDown}
            onKeyUp={onMicKeyUp}
            onContextMenu={e => e.preventDefault()}  // no menu on long-press (phones)
            disabled={!canTalk && !recorder.recording}
            aria-label="Hold to talk"
            title="Hold to talk"
          >
            🎤
          </button>
        )}
        <button className="chat-send" onClick={submit} disabled={!canSend}>
          Send
        </button>
      </div>
    </section>
  )
}

export default ChatPanel
