import { useEffect, useRef, Suspense } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { CONFIG } from '../config'
import { AvatarMotion, findRig } from './avatarMotion'
import { FaceAnimator } from './faceOverlay'
import type { AvatarSignals } from '../types/avatar'

interface SakiModelProps {
  signals: AvatarSignals
  onLoaded?: () => void          // tells the dashboard "3D Environment: Active"
  faceAnimation?: boolean        // blinking + talking mouth (Environment → Display)
}

function ModelContent({ signals, onLoaded, faceAnimation = true }: SakiModelProps) {
  const { camera } = useThree()
  const modelRef = useRef<THREE.Group>(null)
  const motionRef = useRef<AvatarMotion | null>(null)
  const faceRef = useRef<FaceAnimator | null>(null)

  // useFrame runs ~60 times a second; reading signals through a ref means
  // it always sees the latest values without re-creating anything.
  const signalsRef = useRef(signals)
  signalsRef.current = signals
  const faceOnRef = useRef(faceAnimation)
  faceOnRef.current = faceAnimation

  // Load the GLB model - useGLTF suspends until loaded
  const gltf = useGLTF(CONFIG.MODEL_PATH, true)

  useEffect(() => {
    if (!gltf || !modelRef.current) return

    const model = modelRef.current

    // Step 1: Center model at origin first
    const tempBox = new THREE.Box3().setFromObject(model)
    const tempCenter = tempBox.getCenter(new THREE.Vector3())
    model.position.set(-tempCenter.x, -tempCenter.y, -tempCenter.z)
    
    // Step 2: Update world matrix and recalculate bounding box
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    
    // Step 3: Move model up so feet (box.min.y) are at Y=0
    const minY = box.min.y
    model.position.y = model.position.y - minY
    
    // Step 4: Verify final position
    model.updateMatrixWorld(true)
    const finalBox = new THREE.Box3().setFromObject(model)
    
    console.log('Model positioning (FINAL):', {
      minY: finalBox.min.y,
      maxY: finalBox.max.y,
      modelPositionY: model.position.y,
      feetWorldY: finalBox.min.y,
      shouldBeZero: finalBox.min.y < 0.01
    })

    // Calculate what portion to show based on BOTTOM_CROP
    const cropHeight = size.y * CONFIG.FRAMING.BOTTOM_CROP
    const visibleHeight = size.y - cropHeight
    // Middle of the VISIBLE part (from the crop line up to the top of the head).
    // Was (size.y - cropHeight) / 2, which aimed at the hips and cut off the head.
    const visibleCenterY = cropHeight + visibleHeight / 2

    // Calculate camera distance to frame the visible portion
    const maxDim = Math.max(size.x, visibleHeight)
    const fov = CONFIG.CAMERA.FOV * (Math.PI / 180)
    const cameraDistance = (maxDim / 2 / Math.tan(fov / 2)) * CONFIG.FRAMING.PADDING

    camera.position.set(0, visibleCenterY, cameraDistance)
    camera.lookAt(0, visibleCenterY, 0)
    camera.updateProjectionMatrix()

    // Fix materials and textures
    model.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh
        
        // Check for missing textures
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          materials.forEach((mat) => {
            if ((mat as THREE.MeshStandardMaterial).map) {
              const map = (mat as THREE.MeshStandardMaterial).map
              if (map && map.image === undefined) {
                console.warn(`Mesh "${mesh.name}" has material with missing texture`)
              }
              // Ensure correct color space for textures
              if (map) {
                map.colorSpace = THREE.SRGBColorSpace
              }
            }
            
            // Enable double-sided rendering for hair/clothes if needed
            if (mesh.name.toLowerCase().includes('hair') || 
                mesh.name.toLowerCase().includes('cloth')) {
              mat.side = THREE.DoubleSide
            }
            
            // Check for transparent/black materials
            if ((mat as THREE.MeshStandardMaterial).opacity === 0) {
              console.warn(`Mesh "${mesh.name}" has fully transparent material`)
            }
          })
        }
      }
    })

    // Step 5: Find the skeleton (only in the rigged model) and start animating.
    const rig = findRig(model)
    if (rig) {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      motionRef.current = new AvatarMotion(rig, reduceMotion ? 0.35 : 1)
    } else {
      motionRef.current = null
      console.warn('Model has no rig (head/neck/chest/spine bones): avatar will stay still')
    }

    // Step 6: blinking eyes + talking mouth (see faceOverlay.ts).
    faceRef.current = new FaceAnimator(model)
    onLoaded?.()
  }, [gltf, camera])  // eslint-disable-line react-hooks/exhaustive-deps

  // Every frame: compute the next pose. dt is capped so a background tab
  // coming back doesn't cause a jump.
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    motionRef.current?.update(state.clock.elapsedTime, dt, signalsRef.current)
    if (faceOnRef.current) faceRef.current?.update(state.clock.elapsedTime, dt, signalsRef.current)
    else faceRef.current?.rest()
  })

  return <primitive ref={modelRef} object={gltf.scene} />
}

function SakiModel({ signals, onLoaded, faceAnimation }: SakiModelProps) {
  return (
    <Suspense fallback={null}>
      <ModelContent signals={signals} onLoaded={onLoaded} faceAnimation={faceAnimation} />
    </Suspense>
  )
}

// Preload the model
useGLTF.preload(CONFIG.MODEL_PATH)

export default SakiModel
