// Shapes of the data that travels between the browser and src/api_server.py.
// Keep these in sync with the "MESSAGE FORMAT" docstring in api_server.py.

/** Messages the server sends to the browser (JSON text frames). */
export type ServerMessage =
  | { type: 'connected'; session_id: string; voice_available: boolean; stt_available: boolean }
  | { type: 'status'; state: SakiState }
  | { type: 'transcript'; text: string }
  | { type: 'assistant_message'; reply_id: number; text: string; memories_used: number }
  | { type: 'audio_chunk'; reply_id: number; index: number; mime: string; data: string }
  | { type: 'audio_end'; reply_id: number }
  | { type: 'voice_state'; enabled: boolean }
  // Arrives a moment after the reply, only when new memories were saved
  | { type: 'memory_update'; stored: number }
  | { type: 'cleared' }
  | { type: 'pong' }
  | { type: 'error'; message: string }

/**
 * Messages the browser sends to the server (JSON text frames).
 * Voice recordings are sent separately, as binary frames.
 */
export type ClientMessage =
  | { type: 'user_message'; text: string }
  | { type: 'set_voice'; enabled: boolean }
  | { type: 'stop_speech' }
  | { type: 'clear' }
  | { type: 'ping' }

/** What the server is doing right now (the avatar will react to this later). */
export type SakiState = 'idle' | 'transcribing' | 'thinking'

/** Is the WebSocket connected? */
export type ConnectionStatus = 'connecting' | 'online' | 'offline'

/** One bubble in the chat panel. */
export interface ChatMessage {
  id: number
  // 'notice' = small neutral info line (memory saved, reconnected...)
  role: 'user' | 'assistant' | 'error' | 'notice'
  text: string
}
