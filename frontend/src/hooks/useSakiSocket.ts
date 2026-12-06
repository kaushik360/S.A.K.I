import { useCallback, useEffect, useRef, useState } from 'react'
import { CONFIG } from '../config'
import { AudioQueue } from '../services/audioPlayer'
import type {
  ChatMessage,
  ClientMessage,
  ConnectionStatus,
  EnvironmentInfo,
  LogEntry,
  MemoryItem,
  MemoryStats,
  MoodSignal,
  PairedDevice,
  SakiState,
  SavedConversation,
  ServerMessage,
} from '../types/chat'

// Where a paired phone keeps its secret device key (this browser only).
const TOKEN_KEY = 'saki-device-token'
function readToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
}
function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* private mode: the phone has to pair again next time */ }
}

/** A camera frame to send with a message: base64 JPEG + whether Look was pressed. */
export interface CameraFrame {
  image: string
  look: boolean
}

/**
 * Owns the WebSocket connection to the Python backend (src/api_server.py).
 *
 * A "hook" is a reusable piece of React logic. Components call it and get
 * back plain values (messages, status...) plus functions (sendMessage...).
 * They never touch the WebSocket directly, so the connection code lives in
 * exactly one place.
 *
 * Features:
 *  - connects on page load, reconnects automatically (1s, 2s, 4s ... max 10s)
 *  - keeps the list of chat bubbles
 *  - tracks what SAKI is doing: transcribing / thinking / speaking
 *    (the avatar will use these later)
 *  - voice: plays spoken replies, sends microphone recordings
 *  - long-term memory (stats, list, delete) and saved conversations
 */
export function useSakiSocket(client: 'dashboard' | 'desktop' = 'dashboard') {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [sakiState, setSakiState] = useState<SakiState>('idle')
  const [speaking, setSpeaking] = useState(false)
  // The face she picked for her latest reply (shown by the avatar while she says it).
  const [mood, setMood] = useState<MoodSignal | null>(null)
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState(false)
  const [sttAvailable, setSttAvailable] = useState(false)
  const [visionAvailable, setVisionAvailable] = useState(false)
  // Live mode (camera watching continuously); liveGlances counts glances this session.
  const [liveEnabled, setLiveEnabled] = useState(false)
  const [liveGlances, setLiveGlances] = useState(0)
  const [liveRemaining, setLiveRemaining] = useState<number | null>(null)
  const liveEnabledRef = useRef(false)
  // Phone access. authState: 'ok' on this PC or once a phone is paired;
  // 'needs_pairing' shows the pairing screen. isLocal: this browser is the PC.
  const [authState, setAuthState] = useState<'checking' | 'ok' | 'needs_pairing'>('checking')
  const [authError, setAuthError] = useState<string | null>(null)
  const [isLocal, setIsLocal] = useState(true)
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null)
  const [devices, setDevices] = useState<PairedDevice[]>([])
  const [remoteUrl, setRemoteUrl] = useState<string | null>(null)
  const [memoryStats, setMemoryStats] = useState<MemoryStats | null>(null)
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [conversations, setConversations] = useState<SavedConversation[]>([])
  const [serverLogs, setServerLogs] = useState<LogEntry[]>([])
  const [browserLogs, setBrowserLogs] = useState<LogEntry[]>([])
  const [environment, setEnvironment] = useState<EnvironmentInfo | null>(null)

  // useRef = a box that keeps a value between renders WITHOUT causing a
  // re-render when it changes. Perfect for the socket, the audio player,
  // an ID counter, and values the socket callbacks need to read.
  const wsRef = useRef<WebSocket | null>(null)
  const nextId = useRef(1)
  const voiceEnabledRef = useRef(false)
  const playerRef = useRef<AudioQueue | null>(null)
  // The camera frame sent with the latest message (data: URL). It is shown
  // in that message's bubble only if the server says SAKI looked at it.
  const pendingImageRef = useRef<string | null>(null)

  const addMessage = useCallback((role: ChatMessage['role'], text: string) => {
    setMessages(prev => [...prev, { id: nextId.current++, role, text }])
  }, [])

  /** Problems noticed in the browser (lost connection, blocked audio...). */
  const logBrowser = useCallback((level: LogEntry['level'], source: string, message: string) => {
    setBrowserLogs(prev => [...prev.slice(-99),
      { time: new Date().toISOString(), level, source, message, origin: 'browser' as const }])
  }, [])

  // The audio player is created once and lives as long as the page.
  if (!playerRef.current) {
    playerRef.current = new AudioQueue(
      setSpeaking,
      () => {
        addMessage('notice', 'The browser blocked audio. Click anywhere on the page, then try again.')
        logBrowser('warning', 'voice output', 'The browser blocked audio playback (autoplay policy)')
      },
    )
  }
  const player = playerRef.current

  useEffect(() => {
    // These variables belong to THIS run of the effect. In development React
    // runs effects twice on purpose (StrictMode) to catch missing cleanup,
    // so the cleanup function below must fully shut this run down.
    let disposed = false
    let attempt = 0
    let reconnectTimer: number | undefined
    let hadSession = false
    let wasOnline = false

    const connect = () => {
      if (disposed) return
      setStatus('connecting')

      const ws = new WebSocket(CONFIG.BACKEND.WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        attempt = 0
        wasOnline = true
        setStatus('online')
      }

      ws.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return
        let msg: ServerMessage
        try {
          msg = JSON.parse(event.data)
        } catch {
          return // ignore anything that isn't JSON
        }

        switch (msg.type) {
          // --- phone door: show our key, or ask the user to pair ---
          case 'auth_required': {
            const token = readToken()
            if (token) {
              ws.send(JSON.stringify({ type: 'auth', token } satisfies ClientMessage))
            } else {
              setAuthState('needs_pairing')
            }
            break
          }
          case 'authed':
            setAuthError(null)
            setAuthState('ok')
            break
          case 'paired':
            writeToken(msg.token)
            setAuthError(null)
            setAuthState('ok')
            break
          case 'auth_failed':
            if (msg.forget_token) writeToken(null)
            setAuthError(msg.message)
            setAuthState('needs_pairing')
            break
          case 'pairing_code':
            setPairing(msg.code ? { code: msg.code, expiresAt: Date.now() + msg.expires_in * 1000 } : null)
            setRemoteUrl(msg.url)
            break
          case 'devices':
            setDevices(msg.items)
            setRemoteUrl(msg.url)
            break
          case 'connected':
            setAuthState('ok')
            setIsLocal(msg.local)
            if (msg.local) ws.send(JSON.stringify({ type: 'list_devices' } satisfies ClientMessage))
            setVoiceAvailable(msg.voice_available)
            setSttAvailable(msg.stt_available)
            setVisionAvailable(msg.vision_available)
            // Which app this is: decides who speaks a reminder when several are open.
            ws.send(JSON.stringify({ type: 'hello', client } satisfies ClientMessage))
            // A reconnect creates a NEW session on the server, so its
            // short-term history is empty. Long-term memories are kept.
            if (hadSession) {
              addMessage('notice', 'Reconnected. SAKI started a fresh conversation (long-term memories are kept).')
            }
            hadSession = true
            // Fill the Memory / Conversations panels with real data.
            for (const type of ['get_memory_stats', 'list_memories', 'list_conversations', 'get_logs', 'get_environment'] as const) {
              ws.send(JSON.stringify({ type } satisfies ClientMessage))
            }
            // The new server session starts with live mode off too: re-apply it.
            if (liveEnabledRef.current && msg.vision_available) {
              ws.send(JSON.stringify({ type: 'live_mode', enabled: true } satisfies ClientMessage))
            } else {
              liveEnabledRef.current = false
              setLiveEnabled(false)
            }
            // The new server session starts with voice off: re-apply the choice.
            if (voiceEnabledRef.current && msg.voice_available) {
              ws.send(JSON.stringify({ type: 'set_voice', enabled: true } satisfies ClientMessage))
            } else {
              voiceEnabledRef.current = false
              setVoiceEnabled(false)
            }
            break
          case 'status':
            setSakiState(msg.state)
            break
          case 'transcript':
            addMessage('user', `🎤 ${msg.text}`)
            break
          case 'action':
            setMessages(prev => [...prev, {
              id: nextId.current++, role: 'action', text: msg.text, ok: msg.ok,
              ...(msg.sources?.length ? { sources: msg.sources } : {}),
            }])
            break
          case 'action_confirm':
            setMessages(prev => [...prev, {
              id: nextId.current++, role: 'confirm', text: msg.summary, actionId: msg.id, status: 'pending',
            }])
            break
          case 'action_result':
            setMessages(prev => prev.map(m => m.role === 'confirm' && m.actionId === msg.id
              ? { ...m, status: msg.status, ok: msg.ok, result: msg.text } : m))
            break
          case 'live_state':
            liveEnabledRef.current = msg.enabled
            setLiveEnabled(msg.enabled)
            if (msg.reason) addMessage('notice', `👁 ${msg.reason}`)
            break
          case 'live_seen':
            setLiveGlances(n => n + 1)
            setLiveRemaining(msg.remaining)
            break
          case 'looked': {
            // Show the frame SAKI saw in the latest user bubble.
            const image = pendingImageRef.current
            pendingImageRef.current = null
            if (!image) break
            setMessages(prev => {
              for (let i = prev.length - 1; i >= 0; i--) {
                if (prev[i].role === 'user') {
                  const next = prev.slice()
                  next[i] = { ...prev[i], image }
                  return next
                }
              }
              return prev
            })
            break
          }
          case 'assistant_message':
            // A reminder / check-in that another app speaks must not cut off
            // audio playing here; only a spoken one takes over the player.
            if (!msg.proactive || msg.spoken) player.begin(msg.reply_id)
            if (msg.mood) {
              const name = msg.mood
              setMood(prev => ({ name, id: (prev?.id ?? 0) + 1 }))
            }
            setMessages(prev => [...prev, {
              id: nextId.current++, role: 'assistant', text: msg.text,
              ...(msg.proactive ? { proactive: msg.proactive } : {}),
            }])
            break
          case 'audio_chunk':
            player.push(msg.reply_id, msg.data, msg.mime)
            break
          case 'audio_end':
            player.end(msg.reply_id)
            break
          case 'voice_state':
            voiceEnabledRef.current = msg.enabled
            setVoiceEnabled(msg.enabled)
            break
          case 'memory_update':
            addMessage('notice', `💾 SAKI saved ${msg.stored} new ${msg.stored === 1 ? 'memory' : 'memories'}`)
            for (const type of ['get_memory_stats', 'list_memories'] as const) {
              ws.send(JSON.stringify({ type } satisfies ClientMessage))
            }
            break
          case 'memory_stats':
            setMemoryStats({ total: msg.total, by_category: msg.by_category, newest: msg.newest })
            break
          case 'memories':
            setMemories(msg.items)
            break
          case 'memory_deleted':
            setMemories(prev => prev.filter(m => m.id !== msg.id))
            break
          case 'conversations':
            setConversations(msg.items)
            break
          case 'conversation_saved':
            addMessage('notice', `💾 Conversation saved (${msg.filename})`)
            ws.send(JSON.stringify({ type: 'list_conversations' } satisfies ClientMessage))
            break
          case 'conversation_loaded':
            player.stop()
            setMessages([
              ...msg.messages.map(m => ({ id: nextId.current++, role: m.role, text: m.content })),
              { id: nextId.current++, role: 'notice' as const, text: `Loaded ${msg.filename}. SAKI remembers this conversation now.` },
            ])
            break
          case 'error':
            addMessage('error', msg.message)
            logBrowser('warning', 'server reply', msg.message)
            break
          case 'logs':
            setServerLogs(msg.items.map(l => ({ ...l, origin: 'server' as const })))
            break
          case 'environment': {
            const { type: _type, ...info } = msg
            setEnvironment(info)
            break
          }
          case 'conversation_resumed':
            // Pick up where you left off: the server continues the last chat.
            setMessages([
              ...msg.messages.map(m => ({ id: nextId.current++, role: m.role, text: m.content, resumed: true })),
              { id: nextId.current++, role: 'notice' as const, resumed: true,
                text: `↩️ Picked up where you left off (${msg.ago}). Clear Chat starts fresh.` },
            ])
            break
          case 'cleared':
            setMessages([])
            break
          case 'pong':
            break
        }
      }

      // The browser always fires onclose after onerror, so all
      // "connection lost" handling lives here.
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null
        setSakiState('idle')
        player.stop()
        if (disposed) return

        setStatus('offline')
        if (wasOnline) {
          logBrowser('error', 'connection', 'Lost the connection to the backend; reconnecting automatically')
          wasOnline = false
        }
        const delay = Math.min(
          CONFIG.BACKEND.RECONNECT_BASE_MS * 2 ** attempt,
          CONFIG.BACKEND.RECONNECT_MAX_MS,
        )
        attempt++
        reconnectTimer = window.setTimeout(connect, delay)
      }
    }

    connect()

    // Cleanup: runs when the component unmounts (or StrictMode re-runs it).
    return () => {
      disposed = true
      window.clearTimeout(reconnectTimer)
      wsRef.current?.close()
      wsRef.current = null
      player.stop()
    }
  }, [addMessage, logBrowser, player, client])

  const openSocket = (): WebSocket | null => {
    const ws = wsRef.current
    return ws && ws.readyState === WebSocket.OPEN ? ws : null
  }

  const send = (msg: ClientMessage): boolean => {
    const ws = openSocket()
    if (!ws) return false
    ws.send(JSON.stringify(msg))
    return true
  }

  /**
   * Send a chat message. Returns false if it couldn't be sent (offline / empty).
   * frame: the current camera frame (base64 JPEG) when the camera is on;
   * look: the Look button was pressed (otherwise the server decides).
   */
  const sendMessage = (text: string, frame?: CameraFrame): boolean => {
    const trimmed = text.trim()
    if (!trimmed) return false
    const msg: ClientMessage = frame
      ? { type: 'user_message', text: trimmed, image: frame.image, look: frame.look }
      : { type: 'user_message', text: trimmed }
    if (!send(msg)) return false
    pendingImageRef.current = frame ? `data:image/jpeg;base64,${frame.image}` : null
    player.stop()                  // a new question interrupts SAKI's speech
    player.unlock()                // we're inside a user gesture: start the audio meter
    addMessage('user', trimmed)
    return true
  }

  /** Send a microphone recording (as a binary WebSocket frame), with the camera frame if any. */
  const sendAudio = (audio: Blob, frame?: CameraFrame): boolean => {
    const ws = openSocket()
    if (!ws) return false
    player.stop()
    player.unlock()
    // The frame goes first; the server pairs it with the recording that follows.
    if (frame) ws.send(JSON.stringify({ type: 'camera_frame', ...frame } satisfies ClientMessage))
    pendingImageRef.current = frame ? `data:image/jpeg;base64,${frame.image}` : null
    ws.send(audio)
    return true
  }

  /** Phone: pair with the 6-digit code shown on the PC. */
  const pairWithCode = (code: string, name: string) => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    setAuthError(null)            // the answer to THIS try decides what's shown
    ws.send(JSON.stringify({ type: 'pair', code: code.trim(), name: name.trim() || 'Phone' } satisfies ClientMessage))
    return true
  }

  /** PC: make a pairing code / cancel it / remove a device. */
  const startPairing = () => send({ type: 'pair_start' })
  const cancelPairing = () => send({ type: 'pair_cancel' })
  const revokeDevice = (id: string) => send({ type: 'revoke_device', id })
  const refreshDevices = () => send({ type: 'list_devices' })

  /** Your Yes/No on a risky PC action's card. The server answers with action_result. */
  const confirmAction = (actionId: string, approved: boolean) => {
    if (!send({ type: 'confirm_action', id: actionId, approved })) return
    setMessages(prev => prev.map(m => m.role === 'confirm' && m.actionId === actionId
      ? { ...m, status: 'sending' } : m))
  }

  /** Live mode on/off. The server confirms with live_state. */
  const setLive = useCallback((enabled: boolean) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'live_mode', enabled } satisfies ClientMessage))
    } else if (!enabled) {
      liveEnabledRef.current = false
      setLiveEnabled(false)
    }
  }, [])

  /** Live mode: the picture changed, send it (the server may skip it to stay in rate limits). */
  const sendLiveFrame = useCallback((image: string) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN && liveEnabledRef.current) {
      ws.send(JSON.stringify({ type: 'live_frame', image } satisfies ClientMessage))
    }
  }, [])

  /** Turn spoken replies on or off. The server confirms with voice_state. */
  const setVoice = (enabled: boolean) => {
    if (enabled) player.unlock()
    else player.stop()
    send({ type: 'set_voice', enabled })
  }

  /** Stop the current spoken reply (here and on the server). */
  /** Desktop app: you switched to this window (opt-in); SAKI may comment on it. */
  const commentOnWindow = (app: string, title: string) => send({ type: 'window_comment', app, title })

  const stopSpeaking = () => {
    player.stop()
    send({ type: 'stop_speech' })
  }

  /** Ask the server to forget this conversation (memories are kept). */
  const clearChat = () => {
    player.stop()
    if (!send({ type: 'clear' })) setMessages([])
  }

  /** Re-read memory numbers + list from the server. */
  const refreshMemories = () => {
    send({ type: 'get_memory_stats' })
    send({ type: 'list_memories' })
  }

  /** Delete one long-term memory (the UI asks for confirmation first). */
  const deleteMemory = (id: string) => send({ type: 'delete_memory', id })

  const refreshConversations = () => send({ type: 'list_conversations' })

  /** Save the current conversation to data/conversations/ on the server. */
  const saveConversation = (title?: string) =>
    send({ type: 'save_conversation', ...(title?.trim() ? { title: title.trim() } : {}) })

  /** Replace the current conversation with a saved one. */
  const loadConversation = (filename: string) => send({ type: 'load_conversation', filename })

  /**
   * Start a brand-new session: close the connection; the hook reconnects
   * automatically and the server creates a fresh session (memories are kept).
   */
  const resetSession = () => {
    player.stop()
    setMessages([])
    wsRef.current?.close()
  }

  /** Error Logs panel: server + browser entries, oldest first. */
  const logs = [...serverLogs, ...browserLogs].sort((a, b) => a.time.localeCompare(b.time))
  const refreshLogs = () => send({ type: 'get_logs' })
  const clearLogs = () => {
    setBrowserLogs([])
    if (!send({ type: 'clear_logs' })) setServerLogs([])
  }
  const refreshEnvironment = () => send({ type: 'get_environment' })

  /** Loudness of SAKI's voice right now (0..1), for avatar animation. */
  const getSpeechLevel = useCallback(() => player.getLevel(), [player])

  return {
    messages, status, sakiState, speaking, mood,
    voiceEnabled, voiceAvailable, sttAvailable, visionAvailable,
    liveEnabled, liveGlances, liveRemaining, setLive, sendLiveFrame, confirmAction,
    authState, authError, isLocal, pairing, devices, remoteUrl,
    pairWithCode, startPairing, cancelPairing, revokeDevice, refreshDevices,
    memoryStats, memories, conversations, logs, environment,
    sendMessage, sendAudio, setVoice, stopSpeaking, clearChat, commentOnWindow,
    refreshMemories, deleteMemory, refreshConversations, saveConversation, loadConversation,
    resetSession, refreshLogs, clearLogs, refreshEnvironment, getSpeechLevel,
  }
}
