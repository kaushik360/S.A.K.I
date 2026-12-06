import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Camera as CameraIcon, CameraOff, Ear, Eye, Mic, Radio, SendHorizontal, Sparkle } from 'lucide-react'
import { useApp } from './appContext'
import { usePushToTalk } from '../../hooks/usePushToTalk'
import type { CameraFrame } from '../../hooks/useSakiSocket'

// Same limit as MAX_MESSAGE_CHARS in src/api_server.py
const MAX_CHARS = 4000

// Sent when you press Look without typing anything.
const DEFAULT_LOOK_TEXT = 'Take a look!'

/** Small live, mirrored preview of the webcam, so you always know it's on. */
function CameraPreview({ stream, live }: { stream: MediaStream; live: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return (
    <div className="cam-preview" data-live={live}
         title={live ? 'Live: SAKI is watching (she glances when the picture changes).'
                     : 'Camera is on. SAKI only looks when you press 👁 or ask about something she can see.'}>
      <video ref={ref} autoPlay muted playsInline />
      {live ? <span className="cam-live">LIVE</span> : <span className="cam-dot" aria-hidden="true" />}
    </div>
  )
}

/** Bottom-centre message bar: type, hold 🎤 to talk, turn on the camera, look, or send. */
export function InputBar() {
  const { saki, recorder, camera, handsFree, setActiveView, activeView } = useApp()
  const [draft, setDraft] = useState('')
  const online = saki.status === 'online'
  const busy = saki.sakiState !== 'idle'
  const canSend = online && !busy && draft.trim().length > 0
  const voiceIn = saki.sttAvailable && recorder.supported
  const visionIn = saki.visionAvailable && camera.supported
  const cameraOn = camera.state === 'on'

  // Whatever panel is open, show the conversation when you send something,
  // so you see SAKI's reply arrive.
  const showChat = () => { if (activeView !== 'chat') setActiveView('chat') }

  // With the camera on, every message carries the current frame; the server
  // only uses it when you press Look or ask about something visual.
  const frame = (look: boolean): CameraFrame | undefined => {
    if (!cameraOn || !visionIn) return undefined
    const image = camera.capture()
    return image ? { image, look } : undefined
  }

  const ptt = usePushToTalk({
    recorder,
    canTalk: online && !busy && voiceIn,
    speaking: saki.speaking,
    onStopSpeaking: saki.stopSpeaking,
    onSendAudio: (audio) => {
      const sent = saki.sendAudio(audio, frame(false))
      if (sent) showChat()
      return sent
    },
  })

  const submit = () => {
    if (!canSend) return
    if (saki.sendMessage(draft, frame(false))) {
      setDraft('')
      showChat()
    }
  }

  /** Look button: send what you typed (or "Take a look!") and make SAKI look. */
  const look = () => {
    if (!online || busy || !cameraOn) return
    const f = frame(true)
    if (!f) return
    if (saki.sendMessage(draft.trim() || DEFAULT_LOOK_TEXT, f)) {
      setDraft('')
      showChat()
    }
  }

  const toggleCamera = () => { if (cameraOn) camera.stop(); else void camera.start() }
  const handsFreeHint = !handsFree.enabled ? null
    : handsFree.state === 'error' ? handsFree.error
    : handsFree.state === 'hearing' ? '● Hearing you… pause to send'
    : handsFree.state === 'listening' ? 'Hands-free: just talk'
    : null
  const hint = ptt.recording ? '● Recording… release to send'
    : ptt.hint || handsFreeHint || (camera.state === 'error' ? camera.error : null)

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter makes a new line; not while composing (IME).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="input-bar">
      {hint && (
        <div className="input-hint" data-rec={ptt.recording} role="status">{hint}</div>
      )}
      <div className="input-inner card">
        {cameraOn && camera.stream
          ? <CameraPreview stream={camera.stream} live={saki.liveEnabled} />
          : <Sparkle size={22} strokeWidth={1.5} fill="currentColor" />}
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
        {visionIn && (
          <button className="round-btn pressable" data-on={cameraOn} onClick={toggleCamera}
                  disabled={camera.state === 'starting'}
                  aria-pressed={cameraOn}
                  aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                  title={cameraOn ? 'Turn camera off' : 'Turn camera on (SAKI can see you)'}>
            {cameraOn ? <CameraIcon size={19} /> : <CameraOff size={19} />}
          </button>
        )}
        {visionIn && cameraOn && (
          <button className="round-btn pressable" data-on={saki.liveEnabled}
                  onClick={() => saki.setLive(!saki.liveEnabled)} disabled={!online}
                  aria-pressed={saki.liveEnabled}
                  aria-label={saki.liveEnabled ? 'Turn live mode off' : 'Turn live mode on'}
                  title={saki.liveEnabled
                    ? `Live mode on: ${saki.liveGlances} glance${saki.liveGlances === 1 ? '' : 's'} so far`
                      + (saki.liveRemaining != null ? `, ${saki.liveRemaining} vision requests left today` : '')
                    : 'Live mode: SAKI keeps watching while the camera is on'}>
            <Radio size={19} />
          </button>
        )}
        {visionIn && cameraOn && (
          <button className="round-btn look-btn pressable" onClick={look} disabled={!online || busy}
                  aria-label="Look: send with the camera picture" title="Look: SAKI looks at you (sends what you typed)">
            <Eye size={19} />
          </button>
        )}
        {voiceIn && (
          <button className="round-btn pressable" data-on={handsFree.enabled}
                  data-rec={handsFree.state === 'hearing'}
                  onClick={() => handsFree.setEnabled(!handsFree.enabled)}
                  aria-pressed={handsFree.enabled}
                  aria-label={handsFree.enabled ? 'Turn hands-free off' : 'Turn hands-free on'}
                  title={handsFree.enabled
                    ? 'Hands-free on: the mic stays open, SAKI answers when you pause. Click to turn off.'
                    : 'Hands-free: just talk, no button to hold (the mic stays open)'}>
            <Ear size={19} />
          </button>
        )}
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
