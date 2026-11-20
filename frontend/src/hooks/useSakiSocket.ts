import { useCallback, useEffect, useRef, useState } from 'react'
import { CONFIG } from '../config'
import type {
  ChatMessage,
  ClientMessage,
  ConnectionStatus,
  SakiState,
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
 *  - connects on page load
 *  - reconnects automatically if the backend stops/restarts (1s, 2s, 4s ... max 10s)
 *  - keeps the list of chat bubbles
 *  - tracks whether SAKI is "thinking" (the avatar will use this later)
 */
export function useSakiSocket() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [sakiState, setSakiState] = useState<SakiState>('idle')

  // useRef = a box that keeps a value between renders WITHOUT causing a
  // re-render when it changes. Perfect for the socket object and an ID counter.
  const wsRef = useRef<WebSocket | null>(null)
  const nextId = useRef(1)

  const addMessage = useCallback((role: ChatMessage['role'], text: string) => {
    setMessages(prev => [...prev, { id: nextId.current++, role, text }])
  }, [])

  useEffect(() => {
    // These variables belong to THIS run of the effect. In development React
    // runs effects twice on purpose (StrictMode) to catch missing cleanup,
    // so the cleanup function below must fully shut this run down.
    let disposed = false
    let attempt = 0
    let reconnectTimer: number | undefined
    let hadSession = false

    const connect = () => {
      if (disposed) return
      setStatus('connecting')

      const ws = new WebSocket(CONFIG.BACKEND.WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        attempt = 0
        setStatus('online')
      }

      ws.onmessage = (event) => {
        if (disposed) return
        let msg: ServerMessage
        try {
          msg = JSON.parse(event.data)
        } catch {
          return // ignore anything that isn't JSON
        }

        switch (msg.type) {
          case 'connected':
            // A reconnect creates a NEW session on the server, so its
            // short-term history is empty. Long-term memories are kept.
            if (hadSession) {
              addMessage('notice', 'Reconnected. SAKI started a fresh conversation (long-term memories are kept).')
            }
            hadSession = true
            break
          case 'status':
            setSakiState(msg.state)
            break
          case 'assistant_message':
            addMessage('assistant', msg.text)
            break
          case 'memory_update':
            addMessage('notice', `💾 SAKI saved ${msg.stored} new ${msg.stored === 1 ? 'memory' : 'memories'}`)
            break
          case 'error':
            addMessage('error', msg.message)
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
        if (disposed) return

        setStatus('offline')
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
    }
  }, [addMessage])

  const send = (msg: ClientMessage): boolean => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(msg))
    return true
  }

  /** Send a chat message. Returns false if it couldn't be sent (offline / empty). */
  const sendMessage = (text: string): boolean => {
    const trimmed = text.trim()
    if (!trimmed) return false
    if (!send({ type: 'user_message', text: trimmed })) return false
    addMessage('user', trimmed)
    return true
  }

  /** Ask the server to forget this conversation (memories are kept). */
  const clearChat = () => {
    if (!send({ type: 'clear' })) setMessages([])
  }

  return { messages, status, sakiState, sendMessage, clearChat }
}
