import { createContext, useContext } from 'react'
import type { useSakiSocket } from '../../hooks/useSakiSocket'
import type { VoiceRecorder } from '../../hooks/useVoiceRecorder'
import type { Camera } from '../../hooks/useCamera'
import type { HandsFreeState } from '../../hooks/useHandsFree'

/** The panels a sidebar item can open. */
export type ViewId =
  | 'chat' | 'voiceOut' | 'voiceIn' | 'memory' | 'conversations' | 'overview' | 'devices' | 'environment' | 'logs'

export type Theme = 'dark' | 'light'

/**
 * Everything the dashboard panels need, shared through React "context" so
 * App.tsx doesn't have to pass dozens of props down through every component.
 */
/** Hands-free talking (useHandsFree): the mic stays open, SAKI hears when you speak. */
export interface HandsFree {
  enabled: boolean
  setEnabled: (on: boolean) => void
  state: HandsFreeState
  error: string | null
  available: boolean             // voice input works on the server and in this browser
  bargeIn: boolean               // talking over SAKI interrupts her
  setBargeIn: (on: boolean) => void
}

export interface AppState {
  saki: ReturnType<typeof useSakiSocket>
  recorder: VoiceRecorder
  handsFree: HandsFree
  camera: Camera
  modelLoaded: boolean
  theme: Theme
  setTheme: (t: Theme) => void
  showGrid: boolean
  setShowGrid: (v: boolean) => void
  orbit: boolean
  setOrbit: (v: boolean) => void
  showDebug: boolean
  moodLight: boolean
  setMoodLight: (v: boolean) => void
  faceAnimation: boolean
  setFaceAnimation: (v: boolean) => void
  setShowDebug: (v: boolean) => void
  activeView: ViewId | null
  setActiveView: (v: ViewId | null) => void
  compact: boolean               // right column hidden (narrower screens)
}

export const AppContext = createContext<AppState | null>(null)

export function useApp(): AppState {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppContext.Provider>')
  return ctx
}
