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
  | ({ type: 'memory_stats' } & MemoryStats)
  | { type: 'memories'; items: MemoryItem[] }
  | { type: 'memory_deleted'; id: string }
  | { type: 'conversations'; items: SavedConversation[] }
  | { type: 'conversation_saved'; filename: string }
  | { type: 'conversation_loaded'; filename: string; messages: { role: 'user' | 'assistant'; content: string }[] }

/** Long-term memory numbers (Memory Overview card). */
export interface MemoryStats {
  total: number
  by_category: Record<string, number>
  newest: string | null       // ISO date of the newest memory
}

/** One long-term memory (Memory panel). */
export interface MemoryItem {
  id: string
  content: string
  category: string
  created_at: string
}

/** One saved conversation file (Conversations panel). */
export interface SavedConversation {
  filename: string
  title: string
  timestamp: string           // "YYYYMMDD_HHMMSS"
  message_count: number
}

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
  | { type: 'get_memory_stats' }
  | { type: 'list_memories' }
  | { type: 'delete_memory'; id: string }
  | { type: 'list_conversations' }
  | { type: 'save_conversation'; title?: string }
  | { type: 'load_conversation'; filename: string }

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
