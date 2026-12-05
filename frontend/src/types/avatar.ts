import type { SakiState } from './chat'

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
  body?: BodyState               // desktop app only: picked up / falling / just landed
}

/**
 * What her whole body is doing in the desktop app (desktop/main.js runs the
 * physics). The browser dashboard never sets it, so she just stands.
 */
export type BodyState = 'standing' | 'held' | 'falling' | 'landing' | 'sitting' | 'walkLeft' | 'walkRight'
