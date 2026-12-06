import { useCallback, useEffect, useRef, useState } from 'react'

/*
 * Hands-free talking: the microphone stays open and SAKI notices by herself
 * when you start and stop speaking (no button to hold).
 *
 * HOW IT WORKS (all in the browser, nothing extra to install)
 *  - Every 30 ms we measure how loud the microphone is.
 *  - While nobody talks we learn how loud the room is (the "noise floor").
 *    Clearly louder than that for a moment = you started talking.
 *  - Quiet again for SILENCE_MS = you finished: the recording is sent,
 *    exactly like a push-to-talk recording.
 *  - The recorder listens through a short delay (PRE_ROLL_S), so the start of
 *    your first word isn't cut off by the time it takes to notice you.
 *  - While SAKI is thinking or speaking, listening pauses, so she doesn't
 *    hear her own voice from the speakers and answer herself.
 */

const TICK_MS = 30
const PRE_ROLL_S = 0.3            // audio kept from just before you started talking
const START_MS = 120              // this long above the threshold = speech started
const SILENCE_MS = 900            // this long below it = you finished
const MIN_SPEECH_MS = 350         // shorter bursts (a cough, a click) are dropped
const MAX_SECONDS = 30            // one utterance is sent after this long anyway
const RESUME_AFTER_MS = 700       // after SAKI stops talking, wait before listening again
const START_LEVEL_MIN = 0.02      // never trigger below this, however quiet the room
const START_FACTOR = 3            // speech = this many times louder than the room
const END_LEVEL_MIN = 0.012

export type HandsFreeState = 'off' | 'starting' | 'listening' | 'hearing' | 'paused' | 'error'

interface Options {
  enabled: boolean
  /** false = don't listen now (SAKI thinking/speaking, offline, push-to-talk in use). */
  canListen: boolean
  /** You finished a sentence: send this recording. */
  onUtterance: (audio: Blob) => void
  /** You started talking (e.g. wake the desktop avatar). */
  onSpeechStart?: () => void
}

interface Mic {
  stream: MediaStream
  ctx: AudioContext
  timer: number
}

export function useHandsFree({ enabled, canListen, onUtterance, onSpeechStart }: Options) {
  const [state, setState] = useState<HandsFreeState>('off')
  const [error, setError] = useState<string | null>(null)
  const mic = useRef<Mic | null>(null)
  const level = useRef(0)

  // Values the 30 ms loop reads (refs, so the loop never restarts on re-render).
  const canListenRef = useRef(canListen)
  const onUtteranceRef = useRef(onUtterance)
  const onSpeechStartRef = useRef(onSpeechStart)
  canListenRef.current = canListen
  onUtteranceRef.current = onUtterance
  onSpeechStartRef.current = onSpeechStart

  // Open the microphone while hands-free is on; close it when it's switched off.
  useEffect(() => {
    if (!enabled) { setState('off'); setError(null); return }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState('error'); setError('This browser cannot record audio'); return
    }
    let cancelled = false
    setState('starting')

    // Detector state for this session.
    let floor = 0.01                 // the room's loudness, learned while quiet
    let loudFor = 0, quietFor = 0, speechMs = 0, pausedUntil = 0
    let recorder: (MediaRecorder & { parts: Blob[] }) | null = null
    let recStarted = 0

    const finish = (send: boolean) => {
      const rec = recorder
      recorder = null
      if (!rec) return
      // Each recording collects its own pieces (the last one arrives only when it stops).
      const parts = rec.parts
      const voiced = speechMs
      rec.onstop = () => {
        if (send && voiced >= MIN_SPEECH_MS && parts.length) {
          onUtteranceRef.current(new Blob(parts, { type: rec.mimeType }))
        }
      }
      // The recorder hears everything PRE_ROLL_S late: stop it that much later
      // so the end of your last word is in the recording too.
      window.setTimeout(() => { if (rec.state !== 'inactive') rec.stop() }, send ? PRE_ROLL_S * 1000 : 0)
    }

    ;(async () => {
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        })
      } catch (err) {
        if (cancelled) return
        const name = (err as DOMException)?.name
        setState('error')
        setError(name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it from the icon in the address bar.'
          : name === 'NotFoundError' ? 'No microphone found' : 'Could not open the microphone')
        return
      }
      if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }

      const ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      source.connect(analyser)
      // The delayed copy the recorder listens to (the "pre-roll").
      const delay = ctx.createDelay(1)
      delay.delayTime.value = PRE_ROLL_S
      const out = ctx.createMediaStreamDestination()
      source.connect(delay).connect(out)
      const samples = new Float32Array(analyser.fftSize)

      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (const s of samples) sum += s * s
        const rms = Math.sqrt(sum / samples.length)
        level.current = rms
        const now = performance.now()

        // SAKI is busy/talking (or push-to-talk is in use): don't listen.
        if (!canListenRef.current) {
          if (recorder) finish(false)
          loudFor = quietFor = speechMs = 0
          pausedUntil = now + RESUME_AFTER_MS
          setState('paused')
          return
        }
        if (now < pausedUntil) return

        const startLevel = Math.max(START_LEVEL_MIN, floor * START_FACTOR)
        const endLevel = Math.max(END_LEVEL_MIN, floor * 2)

        if (!recorder) {
          setState('listening')
          // Learn the room slowly while it's quiet (fast when it gets quieter).
          if (rms < startLevel) floor += (rms - floor) * (rms < floor ? 0.2 : 0.02)
          loudFor = rms >= startLevel ? loudFor + TICK_MS : 0
          if (loudFor >= START_MS) {
            // You started talking: record (the delayed copy still has the start).
            const parts: Blob[] = []
            recorder = Object.assign(new MediaRecorder(out.stream), { parts })
            recorder.ondataavailable = e => { if (e.data.size > 0) parts.push(e.data) }
            recorder.start()
            recStarted = now
            speechMs = loudFor
            quietFor = 0
            setState('hearing')
            onSpeechStartRef.current?.()
          }
          return
        }

        // Recording: wait for you to finish.
        if (rms >= endLevel) { speechMs += TICK_MS; quietFor = 0 } else quietFor += TICK_MS
        if (quietFor >= SILENCE_MS || now - recStarted >= MAX_SECONDS * 1000) {
          finish(true)
          loudFor = 0
          pausedUntil = now + 300
          setState('listening')
        }
      }, TICK_MS)

      mic.current = { stream, ctx, timer }
      setError(null)
      setState('listening')
    })()

    return () => {
      cancelled = true
      finish(false)
      const m = mic.current
      mic.current = null
      level.current = 0
      if (m) {
        window.clearInterval(m.timer)
        m.stream.getTracks().forEach(t => t.stop())     // turns the mic off
        m.ctx.close().catch(() => {})
      }
    }
  }, [enabled])

  /** How loud you are right now (0..1), for the avatar. */
  const getLevel = useCallback(() => (mic.current ? Math.min(1, level.current * 6) : 0), [])

  return { state, error, hearing: state === 'hearing', getLevel }
}

/** Remembered on/off choice (per app: dashboard and desktop each keep their own). */
export function readHandsFree(key: string): boolean {
  try { return localStorage.getItem(key) === 'on' } catch { return false }
}
export function writeHandsFree(key: string, on: boolean) {
  try { localStorage.setItem(key, on ? 'on' : 'off') } catch { /* private mode */ }
}
