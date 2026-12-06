import type { MoodSignal, SakiState } from './chat'

/**
 * What the avatar needs to know to look alive.
 * Comes from hooks/useSakiSocket.ts and hooks/useVoiceRecorder.ts via App.tsx.
 */
export interface AvatarSignals {
  sakiState: SakiState           // idle / transcribing / thinking (from the server)
  speaking: boolean              // SAKI's audio is playing right now
  getSpeechLevel: () => number   // loudness of SAKI's voice right now, 0..1
  listening: boolean             // YOU are holding 🎤 and talking
  getListenLevel: () => number   // loudness of YOUR voice right now, 0..1
  greetings: number              // how many times you've said hi so far (a new one = she waves)
  mood?: MoodSignal | null       // the face she picked for her latest reply (VrmModel shows it)
  body?: BodyState               // desktop app only: picked up / falling / just landed
  // Desktop app only (avatarGestures.ts):
  gesture?: Gesture              // a one-off move; a new id plays it once
  sleep?: number                 // 0 awake .. 1 dozing
  // Where your mouse is, in her canvas's -1..1 coordinates (beyond 1 = outside her
  // window), or null when she shouldn't follow it.
  getCursor?: () => { x: number; y: number } | null
}

/** One-off moves (durations in avatarGestures.ts). */
export type GestureName = 'tilt' | 'nod' | 'laugh' | 'bounce' | 'dizzy' | 'goodbye' | 'yawn' | 'dance' | 'trip' | 'wake'
export interface Gesture { name: GestureName; id: number }

/**
 * What her whole body is doing in the desktop app (desktop/main.js runs the
 * physics). The browser dashboard never sets it, so she just stands.
 */
export type BodyState = 'standing' | 'held' | 'falling' | 'landing' | 'sitting' | 'walkLeft' | 'walkRight'
  // Hiding half behind the left/right screen edge, peeking out
  | 'peekLeft' | 'peekRight'
