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
}
