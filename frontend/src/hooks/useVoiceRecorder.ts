import { useCallback, useEffect, useRef, useState } from 'react'

// Same rules as the terminal push-to-talk (voice_handler.py)
const MIN_SECONDS = 0.4
const MAX_SECONDS = 60
// Loudest 50 ms window must reach this level (0 = silence, 1 = maximum).
// Below it the recording is treated as "no speech" and not sent.
const SPEECH_LEVEL = 0.015

export type RecordingResult =
  | { ok: true; audio: Blob }
  | { ok: false; reason: string }

interface ActiveRecording {
  recorder: MediaRecorder
  stream: MediaStream
  chunks: Blob[]
  startedAt: number
  peak: number
  cleanup: () => void
}

/**
 * Push-to-talk microphone recording in the browser.
 *
 *   await start()   when the mic button is pressed
 *   await stop()    when it is released -> { ok: true, audio } or { ok: false, reason }
 *
 * Uses two browser features:
 *   - getUserMedia: asks permission and opens the microphone
 *   - MediaRecorder: compresses the sound into a small file (webm/ogg/mp4)
 * The microphone is closed after every recording, so the browser's
 * "recording" indicator only shows while you hold the button.
 */
export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false)
  const active = useRef<ActiveRecording | null>(null)
  const currentLevel = useRef(0)   // live mic loudness, for the avatar
  const starting = useRef<Promise<string | null> | null>(null)
  const autoStop = useRef<number | undefined>(undefined)

  const supported = typeof window !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia
    && typeof MediaRecorder !== 'undefined'

  /** Returns an error message, or null when recording started. */
  const start = useCallback((): Promise<string | null> => {
    if (!supported) return Promise.resolve('This browser cannot record audio')
    if (active.current || starting.current) return Promise.resolve(null)

    starting.current = (async () => {
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        })
      } catch (err) {
        const name = (err as DOMException)?.name
        if (name === 'NotAllowedError') return 'Microphone access is blocked. Allow it from the icon in the address bar.'
        if (name === 'NotFoundError') return 'No microphone found'
        return 'Could not open the microphone'
      }

      // Loudness meter: measures the volume every 50 ms and remembers the peak.
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      ctx.createMediaStreamSource(stream).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)

      const recorder = new MediaRecorder(stream)
      const rec: ActiveRecording = {
        recorder, stream, chunks: [], startedAt: performance.now(), peak: 0,
        cleanup: () => {
          window.clearInterval(meter)
          stream.getTracks().forEach(t => t.stop())   // turns the mic off
          ctx.close().catch(() => {})
        },
      }
      const meter = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (const s of samples) sum += s * s
        const rms = Math.sqrt(sum / samples.length)
        rec.peak = Math.max(rec.peak, rms)
        currentLevel.current = rms
      }, 50)

      recorder.ondataavailable = e => { if (e.data.size > 0) rec.chunks.push(e.data) }
      recorder.start()
      active.current = rec
      setRecording(true)
      return null
    })()

    return starting.current.finally(() => { starting.current = null })
  }, [supported])

  const stop = useCallback(async (): Promise<RecordingResult> => {
    // Released before the mic finished opening (e.g. during the permission prompt)
    if (starting.current) await starting.current
    window.clearTimeout(autoStop.current)

    const rec = active.current
    if (!rec) return { ok: false, reason: '' }
    active.current = null
    currentLevel.current = 0
    setRecording(false)

    // Wait for MediaRecorder to hand over the final piece of audio.
    await new Promise<void>(resolve => {
      rec.recorder.onstop = () => resolve()
      rec.recorder.stop()
    })
    rec.cleanup()

    const seconds = (performance.now() - rec.startedAt) / 1000
    if (seconds < MIN_SECONDS) return { ok: false, reason: 'Too short. Hold the mic button while you speak.' }
    if (rec.peak < SPEECH_LEVEL) return { ok: false, reason: 'No speech detected (too quiet)' }
    return { ok: true, audio: new Blob(rec.chunks, { type: rec.recorder.mimeType }) }
  }, [])

  // Safety limit: release automatically after MAX_SECONDS.
  const startWithLimit = useCallback(async (onAutoStop: () => void) => {
    const error = await start()
    if (!error) autoStop.current = window.setTimeout(onAutoStop, MAX_SECONDS * 1000)
    return error
  }, [start])

  // If the page/component goes away mid-recording, release the microphone.
  useEffect(() => () => {
    window.clearTimeout(autoStop.current)
    active.current?.cleanup()
  }, [])

  /** How loud you are speaking right now: 0..1 (0 when not recording). */
  const getLevel = useCallback(
    () => (active.current ? Math.min(1, currentLevel.current * 6) : 0), [])

  return { supported, recording, start: startWithLimit, stop, getLevel }
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>
