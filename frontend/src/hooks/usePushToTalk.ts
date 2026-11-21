import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { VoiceRecorder } from './useVoiceRecorder'

interface Options {
  recorder: VoiceRecorder
  canTalk: boolean                       // online, not busy, voice input available
  speaking: boolean                      // SAKI is talking right now
  onStopSpeaking: () => void
  onSendAudio: (audio: Blob) => boolean
}

/**
 * Hold-to-talk for any button (mouse, touch, or Space/Enter when focused).
 * Shared by the 🎤 in the input bar and the big button in the Voice Input panel.
 *
 * Returns props to spread on the button, plus a short hint message
 * ("Too short", "No speech detected"...) that disappears after 4 s.
 */
export function usePushToTalk({ recorder, canTalk, speaking, onStopSpeaking, onSendAudio }: Options) {
  const [hint, setHint] = useState('')
  const holding = useRef(false)

  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(''), 4000)
    return () => window.clearTimeout(t)
  }, [hint])

  const begin = async () => {
    if (!canTalk || holding.current) return
    holding.current = true
    setHint('')
    if (speaking) onStopSpeaking()          // talking over SAKI interrupts her
    const error = await recorder.start(end)
    if (error) {
      holding.current = false
      setHint(error)
    }
  }

  async function end() {
    if (!holding.current) return
    holding.current = false
    const result = await recorder.stop()
    if (result.ok) {
      if (!onSendAudio(result.audio)) setHint('Not connected, recording not sent')
    } else if (result.reason) {
      setHint(result.reason)
    }
  }

  const buttonProps = {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      // "Capture" keeps the release event coming to this button even if the
      // finger/mouse slides off it while talking.
      e.currentTarget.setPointerCapture(e.pointerId)
      begin()
    },
    onPointerUp: () => { end() },
    onPointerCancel: () => { end() },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault()
        begin()
      }
    },
    onKeyUp: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        end()
      }
    },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),  // no long-press menu on phones
    disabled: !canTalk && !recorder.recording,
  }

  return { buttonProps, hint, recording: recorder.recording }
}
