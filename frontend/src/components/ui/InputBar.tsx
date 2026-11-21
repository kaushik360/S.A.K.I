import { useState, type KeyboardEvent } from 'react'
import { Mic, SendHorizontal, Sparkle } from 'lucide-react'
import { useApp } from './appContext'
import { usePushToTalk } from '../../hooks/usePushToTalk'

// Same limit as MAX_MESSAGE_CHARS in src/api_server.py
const MAX_CHARS = 4000

/** Bottom-centre message bar: type, hold 🎤 to talk, or send. */
export function InputBar() {
  const { saki, recorder, setActiveView, activeView } = useApp()
  const [draft, setDraft] = useState('')
  const online = saki.status === 'online'
  const busy = saki.sakiState !== 'idle'
  const canSend = online && !busy && draft.trim().length > 0
  const voiceIn = saki.sttAvailable && recorder.supported

  // Whatever panel is open, show the conversation when you send something,
  // so you see SAKI's reply arrive.
  const showChat = () => { if (activeView !== 'chat') setActiveView('chat') }

  const ptt = usePushToTalk({
    recorder,
    canTalk: online && !busy && voiceIn,
    speaking: saki.speaking,
    onStopSpeaking: saki.stopSpeaking,
    onSendAudio: (audio) => {
      const sent = saki.sendAudio(audio)
      if (sent) showChat()
      return sent
    },
  })

  const submit = () => {
    if (!canSend) return
    if (saki.sendMessage(draft)) {
      setDraft('')
      showChat()
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter makes a new line; not while composing (IME).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="input-bar">
      {(ptt.recording || ptt.hint) && (
        <div className="input-hint" data-rec={ptt.recording} role="status">
          {ptt.recording ? '● Recording… release to send' : ptt.hint}
        </div>
      )}
      <div className="input-inner card">
        <Sparkle size={22} strokeWidth={1.5} fill="currentColor" />
        <textarea
          rows={1}
          value={draft}
          maxLength={MAX_CHARS}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={online ? 'Type a message to SAKI…' : 'Waiting for the backend…'}
          disabled={!online}
          aria-label="Message SAKI"
        />
        {voiceIn && (
          <button className="round-btn pressable" data-rec={ptt.recording} aria-label="Hold to talk" title="Hold to talk"
                  {...ptt.buttonProps}>
            <Mic size={19} />
          </button>
        )}
        <button className="round-btn send pressable" aria-label="Send" disabled={!canSend} onClick={submit}>
          <SendHorizontal size={19} />
        </button>
      </div>
    </div>
  )
}
