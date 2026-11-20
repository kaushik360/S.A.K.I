import type { SakiState } from './chat'

/**
 * What the avatar needs to know to look alive.
 * Comes from hooks/useSakiSocket.ts via App.tsx.
 */
export interface AvatarSignals {
  sakiState: SakiState           // idle / transcribing / thinking (from the server)
  speaking: boolean              // audio is playing right now
  getSpeechLevel: () => number   // loudness of the voice right now, 0..1
}
