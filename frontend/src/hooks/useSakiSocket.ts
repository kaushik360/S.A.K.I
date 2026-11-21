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
  SakiState,
  SavedConversation,
  ServerMessage,
} from '../types/chat'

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
export function useSakiSocket() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [sakiState, setSakiState] = useState<SakiState>('idle')
  const [speaking, setSpeaking] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState(false)
  const [sttAvailable, setSttAvailable] = useState(false)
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
          case 'connected':
            setVoiceAvailable(msg.voice_available)
            setSttAvailable(msg.stt_available)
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
          case 'assistant_message':
            player.begin(msg.reply_id)
            addMessage('assistant', msg.text)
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
  }, [addMessage, logBrowser, player])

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

  /** Send a chat message. Returns false if it couldn't be sent (offline / empty). */
  const sendMessage = (text: string): boolean => {
    const trimmed = text.trim()
    if (!trimmed) return false
    if (!send({ type: 'user_message', text: trimmed })) return false
    player.stop()                  // a new question interrupts SAKI's speech
    player.unlock()                // we're inside a user gesture: start the audio meter
    addMessage('user', trimmed)
    return true
  }

  /** Send a microphone recording (as a binary WebSocket frame). */
  const sendAudio = (audio: Blob): boolean => {
    const ws = openSocket()
    if (!ws) return false
    player.stop()
    player.unlock()
    ws.send(audio)
    return true
  }

  /** Turn spoken replies on or off. The server confirms with voice_state. */
  const setVoice = (enabled: boolean) => {
    if (enabled) player.unlock()
    else player.stop()
    send({ type: 'set_voice', enabled })
  }

  /** Stop the current spoken reply (here and on the server). */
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
    messages, status, sakiState, speaking,
    voiceEnabled, voiceAvailable, sttAvailable,
    memoryStats, memories, conversations, logs, environment,
    sendMessage, sendAudio, setVoice, stopSpeaking, clearChat,
    refreshMemories, deleteMemory, refreshConversations, saveConversation, loadConversation,
    resetSession, refreshLogs, clearLogs, refreshEnvironment, getSpeechLevel,
  }
}
