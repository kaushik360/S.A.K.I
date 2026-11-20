// Shapes of the data that travels between the browser and src/api_server.py.
// Keep these in sync with the "MESSAGE FORMAT" docstring in api_server.py.

/** Messages the server sends to the browser. */
export type ServerMessage =
  | { type: 'connected'; session_id: string }
  | { type: 'status'; state: SakiState }
  | { type: 'assistant_message'; text: string; memories_used: number }
  // Arrives a moment after the reply, only when new memories were saved
  | { type: 'memory_update'; stored: number }
  | { type: 'cleared' }
  | { type: 'pong' }
  | { type: 'error'; message: string }

/** Messages the browser sends to the server. */
export type ClientMessage =
  | { type: 'user_message'; text: string }
  | { type: 'clear' }
  | { type: 'ping' }

/** What SAKI is doing right now (the avatar will react to this later). */
export type SakiState = 'idle' | 'thinking'

/** Is the WebSocket connected? */
export type ConnectionStatus = 'connecting' | 'online' | 'offline'

/** One bubble in the chat panel. */
export interface ChatMessage {
  id: number
  // 'notice' = small neutral info line (memory saved, reconnected...)
  role: 'user' | 'assistant' | 'error' | 'notice'
  text: string
}
