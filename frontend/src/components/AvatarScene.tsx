import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useState, useEffect } from 'react'
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three'
import SakiModel from './SakiModel'
import { CONFIG } from '../config'
import GridFloor from './GridFloor'
import ThemeToggle from './ThemeToggle'
import { isTypingTarget } from '../utils/keyboard'
import MoodLight from './MoodLight'
import CameraLayout from './CameraLayout'
import type { AvatarSignals } from '../types/avatar'

function AvatarScene({ signals }: { signals: AvatarSignals }) {
  const [orbitEnabled, setOrbitEnabled] = useState<boolean>(CONFIG.CONTROLS.ORBIT_ENABLED_DEFAULT)
  const [isDarkMode, setIsDarkMode] = useState(false)

  // Toggle orbit controls with 'O' key
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return  // typing in the chat, not a shortcut
      if (e.key === 'o' || e.key === 'O') {
        setOrbitEnabled(prev => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [])

  return (
    <>
      <ThemeToggle onThemeChange={setIsDarkMode} />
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
          width: '100%', 
          height: '100%', 
          background: isDarkMode ? '#000000' : '#ffffff'
        }}
      >
        {/* Blender-style grid floor at ground level (Y=0) */}
        <GridFloor isDark={isDarkMode} />

        {/* Lighting setup - Enhanced for face illumination */}
        <ambientLight intensity={0.6} />
        <hemisphereLight 
          intensity={0.5}
          color="#ffffff"
          groundColor="#e0e0e0"
        />
        
        {/* Key light (main light source - brighter) */}
        <directionalLight
          position={[5, 8, 5]}
          intensity={1.2}
          castShadow
        />
        
        {/* Fill light (softer, from the side - brighter) */}
        <directionalLight
          position={[-4, 5, 3]}
          intensity={0.8}
        />
        
        {/* Front face light - illuminates face directly */}
        <directionalLight
          position={[0, 3, 5]}
          intensity={0.9}
        />
        
        {/* Rim/back light (separation from background) */}
        <directionalLight
          position={[0, 4, -5]}
          intensity={0.4}
        />

        {/* Centre SAKI in the space next to (or above) the chat panel */}
        <CameraLayout />

        {/* Soft coloured light that reflects SAKI's state */}
        <MoodLight signals={signals} />

        {/* The SAKI 3D model (animated: breathing, head motion, nodding while speaking) */}
        <SakiModel signals={signals} />

        {/* Debug orbit controls */}
        {orbitEnabled && (
          <OrbitControls
            enableDamping
            dampingFactor={0.05}
            minDistance={1}
            maxDistance={10}
          />
        )}
      </Canvas>
    </>
  )
}

export default AvatarScene
