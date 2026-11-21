import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, NormalBlending, type Mesh, type MeshBasicMaterial } from 'three'
import type { AvatarSignals } from '../types/avatar'

interface FloorRingProps {
  signals: AvatarSignals
  isDark: boolean
}

/**
 * The glowing ring on the floor around SAKI's feet. It breathes slowly when
 * idle, brightens while she listens to you, and pulses with her voice.
 */
function FloorRing({ signals, isDark }: FloorRingProps) {
  const core = useRef<Mesh>(null)
  const halo = useRef<Mesh>(null)
  const level = useRef(0)
  const signalsRef = useRef(signals)
  signalsRef.current = signals

  const color = isDark ? '#4cc3ff' : '#0a84d6'
  const blending = isDark ? AdditiveBlending : NormalBlending

  useFrame((state, delta) => {
    const s = signalsRef.current
    const t = state.clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    const raw = s.speaking ? s.getSpeechLevel() : s.listening ? 0.5 + 0.5 * s.getListenLevel() : 0
    level.current += (raw - level.current) * (1 - Math.exp(-dt * 10))

    const breathe = 0.5 + 0.5 * Math.sin(t * 1.4)
    const glow = 0.55 + 0.15 * breathe + 0.3 * level.current
    if (core.current) (core.current.material as MeshBasicMaterial).opacity = Math.min(1, glow + 0.2)
    if (halo.current) {
      ;(halo.current.material as MeshBasicMaterial).opacity = 0.12 + 0.18 * level.current + 0.05 * breathe
      halo.current.scale.setScalar(1 + 0.04 * level.current)
    }
  })

  return (
    // Lying flat, a hair above the grid so they don't flicker into each other.
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
      <mesh ref={core}>
        <ringGeometry args={[0.36, 0.372, 96]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} blending={blending} toneMapped={false} />
      </mesh>
      <mesh ref={halo}>
        <ringGeometry args={[0.33, 0.42, 96]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} blending={blending} toneMapped={false} />
      </mesh>
    </group>
  )
}

export default FloorRing
