import { Suspense, useEffect, useState } from 'react'
import AvatarScene from './components/AvatarScene'
import ModelDebugPanel from './components/ModelDebugPanel'
import ErrorBoundary from './components/ErrorBoundary'
import ChatPanel from './components/Panels/ChatPanel'
import { useSakiSocket } from './hooks/useSakiSocket'
import { useVoiceRecorder } from './hooks/useVoiceRecorder'
import { isTypingTarget } from './utils/keyboard'

function App() {
  const [showDebug, setShowDebug] = useState(false)

  // Connection to the Python backend. It lives here in App (not inside
  // ChatPanel) so the avatar can also react to sakiState in a later phase.
  const saki = useSakiSocket()

  // Microphone recorder: used by the chat panel's 🎤 button, and watched by
  // the avatar so she reacts while you talk.
  const recorder = useVoiceRecorder()

  // Toggle debug panel with 'D' key.
  // useEffect (not useState) is the correct place for listeners: React
  // calls the returned function to remove the listener on unmount.
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return  // typing in the chat, not a shortcut
      if (e.key === 'd' || e.key === 'D') {
        setShowDebug(prev => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [])

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <ErrorBoundary>
        <Suspense fallback={
          <div style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            fontSize: '24px',
            background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)'
          }}>
            Loading SAKI...
          </div>
        }>
          <AvatarScene signals={{
            sakiState: saki.sakiState,
            speaking: saki.speaking,
            getSpeechLevel: saki.getSpeechLevel,
            listening: recorder.recording,
            getListenLevel: recorder.getLevel,
          }} />
        </Suspense>
      </ErrorBoundary>
      
      {showDebug && <ModelDebugPanel />}

      <ChatPanel
        messages={saki.messages}
        status={saki.status}
        sakiState={saki.sakiState}
        speaking={saki.speaking}
        voiceEnabled={saki.voiceEnabled}
        voiceAvailable={saki.voiceAvailable}
        sttAvailable={saki.sttAvailable}
        recorder={recorder}
        onSend={saki.sendMessage}
        onSendAudio={saki.sendAudio}
        onToggleVoice={saki.setVoice}
        onStopSpeaking={saki.stopSpeaking}
        onClear={saki.clearChat}
      />

      <div style={{
        position: 'absolute',
        bottom: '20px',
        right: '20px',
        color: 'rgba(255,255,255,0.5)',
        fontSize: '12px',
        fontFamily: 'monospace'
      }}>
        Press D for debug · Press O for orbit controls
      </div>
    </div>
  )
}

export default App
