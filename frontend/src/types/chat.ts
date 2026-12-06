// Shapes of the data that travels between the browser and src/api_server.py.
// Keep these in sync with the "MESSAGE FORMAT" docstring in api_server.py.

/** Messages the server sends to the browser (JSON text frames). */
export type ServerMessage =
  // local: this browser is on the PC itself (false = a paired phone via Tailscale)
  | { type: 'connected'; session_id: string; local: boolean; voice_available: boolean; stt_available: boolean; vision_available: boolean }
  // Phone door: pair or show your key first
  | { type: 'auth_required' }
  | { type: 'authed'; device_id: string; name: string }
  | { type: 'auth_failed'; message: string; forget_token?: boolean }
  | { type: 'paired'; token: string; device_id: string }
  // PC only: pairing code (code null = cancelled) and paired devices
  | { type: 'pairing_code'; code: string | null; expires_in: number; url: string | null }
  | { type: 'devices'; items: PairedDevice[]; url: string | null }
  | { type: 'status'; state: SakiState }
  // SAKI used the camera frame for the latest message
  | { type: 'looked' }
  // Live mode confirmed or switched off (reason says why, if you didn't ask)
  | { type: 'live_state'; enabled: boolean; reason?: string }
  // A live glance finished (vision requests left today, if known)
  | { type: 'live_seen'; remaining: number | null }
  // PC control: something SAKI did, a risky action waiting for Yes/No, and its outcome
  // sources: pages a web lookup used (src/web_lookup.py)
  | { type: 'action'; text: string; ok: boolean; sources?: WebSource[] }
  | { type: 'action_confirm'; id: string; summary: string }
  | { type: 'action_result'; id: string; text: string; ok: boolean; status: 'done' | 'declined' | 'expired' }
  | { type: 'transcript'; text: string }
  // proactive: SAKI said it on her own (a due reminder / a check-in), pushed to every
  // open app; spoken: this app gets the audio for it (only one app speaks it)
  | { type: 'assistant_message'; reply_id: number; text: string; memories_used: number
      proactive?: Proactive; spoken?: boolean; reminder_id?: string
      // The face she picked for this reply (src/expressions.py); null = none
      mood?: Mood | null }
  | { type: 'audio_chunk'; reply_id: number; index: number; mime: string; data: string }
  | { type: 'audio_end'; reply_id: number }
  | { type: 'voice_state'; enabled: boolean }
  // Arrives a moment after the reply, only when new memories were saved
  | { type: 'memory_update'; stored: number }
  | { type: 'cleared' }
  // Right after connecting: the last conversation continues (src/last_conversation.py)
  | { type: 'conversation_resumed'; messages: { role: 'user' | 'assistant'; content: string }[]; saved_at: string; ago: string }
  | { type: 'pong' }
  | { type: 'error'; message: string }
  | ({ type: 'memory_stats' } & MemoryStats)
  | { type: 'memories'; items: MemoryItem[] }
  | { type: 'memory_deleted'; id: string }
  | { type: 'conversations'; items: SavedConversation[] }
  | { type: 'conversation_saved'; filename: string }
  | { type: 'conversation_loaded'; filename: string; messages: { role: 'user' | 'assistant'; content: string }[] }
  | { type: 'logs'; items: LogEntry[] }
  | ({ type: 'environment' } & EnvironmentInfo)

/** A phone (or other device) paired with SAKI (Devices panel). */
export interface PairedDevice {
  id: string
  name: string
  paired_at: string     // ISO time
  last_seen: string     // ISO time
}

/** One entry in the Error Logs panel. */
export interface LogEntry {
  time: string                 // ISO time
  level: 'error' | 'warning' | 'info'
  source: string               // "chat", "voice output", "connection"...
  message: string
  origin?: 'server' | 'browser'
}

/** The backend's settings (Environment panel). API keys only as set / not set. */
export interface EnvironmentInfo {
  ai_model: string
  chat_max_tokens: number
  extraction_max_tokens: number
  max_history: number
  stt_model: string
  stt_language: string
  tts_model: string
  vision_model: string
  vision: boolean
  pc_control: boolean
  proactive?: boolean             // check-ins on (PROACTIVE in .env)
  checkin_quiet_hours?: string    // e.g. "23-8"
  checkin_max_per_day?: number
  google?: 'off' | 'no_client' | 'not_connected' | 'connected'   // Calendar + Gmail (google_services.py)
  briefing?: string
  memory_search?: string     // how memories are found: by meaning / keywords (and why)
  voice_id_set: boolean
  voice_max_chars: number
  keys: Record<string, boolean>
  voice_output: boolean
  voice_input: boolean
  server: string
  allowed_origins: string[]
  python: string
  connections: number
}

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
  // image: base64 JPEG camera frame; look: the Look button was pressed
  | { type: 'user_message'; text: string; image?: string; look?: boolean }
  // the camera frame for the voice recording sent right after it
  | { type: 'camera_frame'; image: string; look: boolean }
  // live mode: watch continuously (the browser sends a frame when the picture changes)
  | { type: 'live_mode'; enabled: boolean }
  // your Yes/No on a risky PC action
  | { type: 'confirm_action'; id: string; approved: boolean }
  // phone: show the device key / pair with the code from the PC
  | { type: 'auth'; token: string }
  | { type: 'pair'; code: string; name: string }
  // PC only: manage paired devices
  | { type: 'pair_start' }
  | { type: 'pair_cancel' }
  | { type: 'list_devices' }
  | { type: 'revoke_device'; id: string }
  | { type: 'live_frame'; image: string }
  | { type: 'set_voice'; enabled: boolean }
  // which app this is (decides who speaks a reminder out loud)
  | { type: 'hello'; client: 'dashboard' | 'desktop' }
  // desktop app: you switched to this window; SAKI may say one line about it
  | { type: 'window_comment'; app: string; title: string }
  | { type: 'stop_speech' }
  | { type: 'clear' }
  | { type: 'ping' }
  | { type: 'get_memory_stats' }
  | { type: 'list_memories' }
  | { type: 'delete_memory'; id: string }
  | { type: 'list_conversations' }
  | { type: 'save_conversation'; title?: string }
  | { type: 'load_conversation'; filename: string }
  | { type: 'get_logs' }
  | { type: 'clear_logs' }
  | { type: 'get_environment' }

/** Why SAKI spoke without being asked. */
export type Proactive = 'reminder' | 'checkin' | 'briefing'

/** A page SAKI's web lookup used. */
export interface WebSource { title: string; url: string; site: string }

/** Faces she picks herself for a reply (the VRM preset expressions). */
export type Mood = 'happy' | 'sad' | 'angry' | 'surprised' | 'relaxed' | 'neutral'
/** The latest mood; a new id = a new reply (so the same mood twice still restarts). */
export interface MoodSignal { name: Mood; id: number }

/** What the server is doing right now (the avatar will react to this later). */
export type SakiState = 'idle' | 'transcribing' | 'looking' | 'thinking'

/** Is the WebSocket connected? */
export type ConnectionStatus = 'connecting' | 'online' | 'offline'

/** One bubble in the chat panel. */
export interface ChatMessage {
  id: number
  // 'notice' = small neutral info line (memory saved, reconnected...)
  // 'action' = something SAKI did on the PC; 'confirm' = a Yes/No card
  role: 'user' | 'assistant' | 'error' | 'notice' | 'action' | 'confirm'
  text: string
  ok?: boolean                    // action: did it work?
  sources?: WebSource[]           // action: web lookup sources
  resumed?: boolean               // picked up from last time (not new: no bubble, no wave)
  actionId?: string               // confirm: which action
  status?: 'pending' | 'sending' | 'done' | 'declined' | 'expired'   // confirm
  result?: string                 // confirm: what happened after Yes/No
  proactive?: Proactive           // assistant: she said it on her own (reminder / check-in)
  // The camera frame SAKI looked at for this message (a data: URL).
  // Kept in the browser's memory only, never saved.
  image?: string
}
