import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three'
import AvatarModel from './VrmModel'
import { CONFIG } from '../config'
import GridFloor from './GridFloor'
import FloorRing from './FloorRing'
import MoodLight from './MoodLight'
import CameraLayout, { type Insets } from './CameraLayout'
import type { AvatarSignals } from '../types/avatar'

interface AvatarSceneProps {
  signals: AvatarSignals
  isDark: boolean
  showGrid: boolean
  orbit: boolean
  moodLight: boolean
  faceAnimation: boolean
  insets: Insets
  onModelLoaded: () => void
}

/**
 * The 3D scene behind the dashboard. Theme, grid, orbit camera and layout
 * come from App.tsx (the dashboard's Frontend Controls).
 */
function AvatarScene({ signals, isDark, showGrid, orbit, moodLight, faceAnimation, insets, onModelLoaded }: AvatarSceneProps) {
  return (
    <Canvas
      camera={{
        fov: CONFIG.CAMERA.FOV,
        near: CONFIG.CAMERA.NEAR,
        far: CONFIG.CAMERA.FAR,
        position: [0, 0, 5]
      }}
      gl={{
        antialias: true,
        toneMapping: ACESFilmicToneMapping,
        toneMappingExposure: 1.0,
        outputColorSpace: SRGBColorSpace,
      }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        background: isDark ? '#04070b' : '#eef2f7'   // same as --bg in styles/app.css
      }}
    >
      {/* Blender-style grid floor at ground level (Y=0) */}
      {showGrid && <GridFloor isDark={isDark} />}

      {/* Glowing ring around her feet */}
      <FloorRing signals={signals} isDark={isDark} />

      {/* Lighting setup - Enhanced for face illumination */}
      <ambientLight intensity={0.6} />
      <hemisphereLight intensity={0.5} color="#ffffff" groundColor="#e0e0e0" />
      {/* Key light (main light source) */}
      <directionalLight position={[5, 8, 5]} intensity={1.2} castShadow />
      {/* Fill light (softer, from the side) */}
      <directionalLight position={[-4, 5, 3]} intensity={0.8} />
      {/* Front face light - illuminates face directly */}
      <directionalLight position={[0, 3, 5]} intensity={0.9} />
      {/* Rim/back light (separation from background) */}
      <directionalLight position={[0, 4, -5]} intensity={0.4} />

      {/* Centre SAKI in the space between the dashboard panels */}
      <CameraLayout insets={insets} />

      {/* Soft coloured light that reflects SAKI's state */}
      {moodLight && <MoodLight signals={signals} />}

      {/* SAKI: the VRM avatar (falls back to the old model), animated: breathing,
          head motion, blinking, eye contact, lip-sync, hair physics */}
      <AvatarModel signals={signals} faceAnimation={faceAnimation} onLoaded={onModelLoaded} />

      {/* Orbit camera: drag to look around (Frontend Controls → 3D, or the O key) */}
      {orbit && <OrbitControls enableDamping dampingFactor={0.05} minDistance={1} maxDistance={10} />}
    </Canvas>
  )
}

export default AvatarScene
