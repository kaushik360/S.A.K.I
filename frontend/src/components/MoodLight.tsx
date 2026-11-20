import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, type PointLight } from 'three'
import { CONFIG } from '../config'
import type { AvatarSignals } from '../types/avatar'

// A soft coloured light near SAKI's face that hints at what she's doing.
// Kept subtle on purpose: it should tint, not recolour her clothes.
// Turn it off or change its strength in config.ts (CONFIG.AVATAR).
const MOODS = {
  idle:      { color: new Color('#ffffff'), intensity: 0 },
  listening: { color: new Color('#4fd1a5'), intensity: 0.9 },  // green: listening to you
  thinking:  { color: new Color('#6a8cff'), intensity: 1.0 },  // blue: thinking (pulses)
  speaking:  { color: new Color('#ffe6cc'), intensity: 0.15 }, // soft warm white: talking (+ voice level)
}

function MoodLight({ signals }: { signals: AvatarSignals }) {
  const light = useRef<PointLight>(null)
  const signalsRef = useRef(signals)
  signalsRef.current = signals

  useFrame((state, delta) => {
    const l = light.current
    if (!l) return
    const s = signalsRef.current
    const t = state.clock.elapsedTime
    const mood: keyof typeof MOODS =
      s.listening || s.sakiState === 'transcribing' ? 'listening'
      : s.speaking ? 'speaking'
      : s.sakiState === 'thinking' ? 'thinking'
      : 'idle'

    let target = MOODS[mood].intensity
    if (mood === 'thinking') target *= 0.75 + 0.25 * Math.sin(t * 3)
    if (mood === 'speaking') target += s.getSpeechLevel() * 0.5
    target *= CONFIG.AVATAR.MOOD_LIGHT_STRENGTH

    // Fade smoothly instead of switching instantly.
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 6)
    l.intensity += (target - l.intensity) * k
    l.color.lerp(MOODS[mood].color, k)
  })

  if (!CONFIG.AVATAR.MOOD_LIGHT) return null

  // Front-right of the head (the model's head is at ~0.85-1.0 m).
  return <pointLight ref={light} position={[0.45, 1.05, 0.55]} intensity={0} distance={2.5} decay={2} />
}

export default MoodLight
