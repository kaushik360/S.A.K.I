import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ChatMessage, ConnectionStatus, SakiState } from '../../types/chat'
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
  onSend: (text: string) => boolean
  onClear: () => void
}

/**
 * The chat window that floats over the 3D scene.
 * It only DISPLAYS things and reports user actions (onSend, onClear);
 * the actual connection logic lives in hooks/useSakiSocket.ts.
 */
function ChatPanel({ messages, status, sakiState, onSend, onClear }: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  const thinking = sakiState === 'thinking'
  const canSend = status === 'online' && !thinking && draft.trim().length > 0

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, thinking])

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

  return (
    <section className="chat-panel" aria-label="Chat with SAKI">
      <header className="chat-header">
        <div className="chat-title">SAKI</div>
        <div className={`chat-status chat-status--${status}`} role="status">
          <span className="chat-status-dot" />
          {STATUS_LABEL[status]}
        </div>
        <button
          className="chat-clear"
          onClick={onClear}
          disabled={messages.length === 0 || thinking}
          title="Start a fresh conversation (long-term memories are kept)"
        >
          Clear
        </button>
      </header>

      <div className="chat-messages" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            {status === 'online'
              ? 'Say hi to SAKI 👋'
              : <>Can't reach SAKI's backend.<br />Start it with <code>python src\api_server.py</code></>}
          </div>
        )}

        {/* React escapes text automatically, so a reply can never inject HTML. */}
        {messages.map(m => (
          <div key={m.id} className={`chat-bubble chat-bubble--${m.role}`}>
            {m.text}
          </div>
        ))}

        {thinking && (
          <div className="chat-bubble chat-bubble--assistant chat-typing" aria-label="SAKI is thinking">
            <span /><span /><span />
          </div>
        )}
      </div>

      <div className="chat-input-row">
        <textarea
          className="chat-input"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={status === 'online' ? 'Message SAKI…' : 'Waiting for backend…'}
          rows={2}
          maxLength={MAX_CHARS}
          disabled={status !== 'online'}
        />
        <button className="chat-send" onClick={submit} disabled={!canSend}>
          Send
        </button>
      </div>
    </section>
  )
}

export default ChatPanel
