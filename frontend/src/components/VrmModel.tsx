import { Component, Suspense, lazy, useEffect, useRef, type ReactNode } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm'
import { CONFIG } from '../config'
import { AvatarMotion, rigFromBones } from './avatarMotion'
import type { AvatarSignals } from '../types/avatar'

/**
 * SAKI as a VRM avatar (frontend/public/models/saki.vrm, made in VRoid Studio).
 *
 * A VRM is a 3D model with everything an avatar needs built in: a humanoid
 * skeleton, face expressions (blink, mouth shapes "aa/ih/ou/ee/oh", happy...),
 * eyes that can look at something, and hair/clothes physics ("spring bones").
 * The official @pixiv/three-vrm library reads all of that; this file decides
 * what she does with it every frame:
 *   - body + head motion: the same AvatarMotion as the old model, on the VRM skeleton
 *   - arms relaxed at her sides instead of the T-pose
 *   - blinking, eye contact with you (and glancing away while thinking)
 *   - lip-sync: mouth shapes follow the loudness of her voice
 *
 * If the VRM can't load, the old model (SakiModel.tsx) is shown instead.
 */

// The old model is only downloaded if the VRM fails (it's 13 MB).
const SakiModel = lazy(() => import('./SakiModel'))

interface ModelProps {
  signals: AvatarSignals
  onLoaded?: () => void
  faceAnimation?: boolean
}

// Arm pose: rotate the upper arms down from the T-pose (radians, ~68°).
const ARM_DOWN = 1.18
// Slight bend at the elbows so the arms don't look stiff.
const ELBOW_BEND = 0.12

type MouthShape = 'aa' | 'ih' | 'ou' | 'ee' | 'oh'
const MOUTH_SHAPES: MouthShape[] = ['aa', 'ih', 'ou', 'ee', 'oh']
// How often each shape is picked while talking (open "aa"/"oh" most of the time).
const MOUTH_WEIGHTS: Record<MouthShape, number> = { aa: 0.42, oh: 0.2, ee: 0.16, ih: 0.14, ou: 0.08 }

/** Blinking, lip-sync and where her eyes look. */
class VrmFace {
  private nextBlink = 1.5
  private blinkStart = -1
  private mouthOpen = 0
  private mouth: Record<MouthShape, number> = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }
  private mouthTarget: MouthShape = 'aa'
  private nextShape = 0
  private lastState: AvatarSignals['sakiState'] = 'idle'

  constructor(private vrm: VRM) {}

  update(t: number, dt: number, s: AvatarSignals) {
    const em = this.vrm.expressionManager
    if (!em) return
    const ease = (rate: number) => 1 - Math.exp(-dt * rate)

    // --- Blinking: every 2-6 s, sometimes twice; once when she starts thinking.
    if (s.sakiState === 'thinking' && this.lastState !== 'thinking') this.nextBlink = t
    this.lastState = s.sakiState
    if (this.blinkStart < 0 && t >= this.nextBlink) {
      this.blinkStart = t
      const double = Math.random() < 0.2
      this.nextBlink = t + (double ? 0.35 : 2 + Math.random() * 4)
    }
    let blink = 0
    if (this.blinkStart >= 0) {
      const p = (t - this.blinkStart) / 0.16          // a blink takes ~0.16 s
      blink = p < 0.5 ? p * 2 : Math.max(0, 2 - p * 2)
      if (p >= 1) this.blinkStart = -1
    }
    em.setValue('blink', blink)

    // --- Lip-sync: how open from the loudness, which shape changes every ~0.1 s.
    const level = s.speaking ? s.getSpeechLevel() : 0
    const open = Math.min(1, level * 1.8)
    this.mouthOpen += (open - this.mouthOpen) * ease(open > this.mouthOpen ? 25 : 12)
    if (t >= this.nextShape) {
      let r = Math.random()
      for (const shape of MOUTH_SHAPES) {
        r -= MOUTH_WEIGHTS[shape]
        if (r <= 0) { this.mouthTarget = shape; break }
      }
      this.nextShape = t + 0.08 + Math.random() * 0.08
    }
    for (const shape of MOUTH_SHAPES) {
      const target = shape === this.mouthTarget ? this.mouthOpen : 0
      this.mouth[shape] += (target - this.mouth[shape]) * ease(18)
      em.setValue(shape, this.mouth[shape])
    }
  }

  /** Face animation switched off: neutral face. */
  rest() {
    const em = this.vrm.expressionManager
    if (!em) return
    em.setValue('blink', 0)
    for (const shape of MOUTH_SHAPES) em.setValue(shape, 0)
  }
}

function VrmContent({ signals, onLoaded, faceAnimation = true }: ModelProps) {
  const { camera } = useThree()
  const gltf = useLoader(GLTFLoader, CONFIG.AVATAR.VRM_PATH, (loader) => {
    loader.register((parser) => new VRMLoaderPlugin(parser))
  })
  const vrm = gltf.userData.vrm as VRM | undefined
  if (!vrm) throw new Error(`${CONFIG.AVATAR.VRM_PATH} is not a VRM file`)

  const motionRef = useRef<AvatarMotion | null>(null)
  const faceRef = useRef<VrmFace | null>(null)
  const lookTarget = useRef(new THREE.Object3D())
  const signalsRef = useRef(signals)
  signalsRef.current = signals
  const faceOnRef = useRef(faceAnimation)
  faceOnRef.current = faceAnimation

  useEffect(() => {
    // Make the model lighter and face the camera (old VRM 0.x models face backwards).
    VRMUtils.removeUnnecessaryVertices(gltf.scene)
    VRMUtils.combineSkeletons(gltf.scene)
    VRMUtils.rotateVRM0(vrm)
    // Skinned meshes move away from their original bounds; never hide them by mistake.
    vrm.scene.traverse((obj) => { obj.frustumCulled = false })

    // Relaxed arms instead of the T-pose (normalized bones: rest = T-pose, no rotation).
    const bone = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]) =>
      vrm.humanoid?.getNormalizedBoneNode(name) ?? null
    bone('leftUpperArm')?.rotation.set(0, 0, -ARM_DOWN)
    bone('rightUpperArm')?.rotation.set(0, 0, ARM_DOWN)
    bone('leftLowerArm')?.rotation.set(0, -ELBOW_BEND, 0)
    bone('rightLowerArm')?.rotation.set(0, ELBOW_BEND, 0)
    vrm.update(0)

    // Stand her on the floor (feet at Y=0) and frame the camera on her.
    const model = vrm.scene
    model.position.set(0, 0, 0)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const center = box.getCenter(new THREE.Vector3())
    model.position.set(-center.x, -box.min.y, -center.z)
    model.updateMatrixWorld(true)
    const height = box.max.y - box.min.y
    const cropHeight = height * CONFIG.FRAMING.BOTTOM_CROP
    const visibleHeight = height - cropHeight
    const visibleCenterY = cropHeight + visibleHeight / 2
    const fov = CONFIG.CAMERA.FOV * (Math.PI / 180)
    const distance = (visibleHeight / 2 / Math.tan(fov / 2)) * CONFIG.FRAMING.PADDING
    camera.position.set(0, visibleCenterY, distance)
    camera.lookAt(0, visibleCenterY, 0)
    camera.updateProjectionMatrix()

    // Body motion: the same procedural animation as before, on the VRM skeleton.
    model.updateMatrixWorld(true)
    const rig = rigFromBones({
      spine: bone('spine'),
      chest: bone('chest') ?? bone('upperChest'),
      neck: bone('neck'),
      head: bone('head'),
    })
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    motionRef.current = rig ? new AvatarMotion(rig, reduceMotion ? 0.35 : 1) : null

    faceRef.current = new VrmFace(vrm)
    if (vrm.lookAt) vrm.lookAt.target = lookTarget.current
    // Start the hair/clothes physics from this pose, not from the T-pose.
    vrm.springBoneManager?.reset()
    onLoaded?.()
  }, [gltf, vrm, camera])  // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = state.clock.elapsedTime
    const s = signalsRef.current
    motionRef.current?.update(t, dt, s)

    // Eyes: look at you (the camera); while thinking, glance up and to the side.
    const target = lookTarget.current
    target.position.copy(state.camera.position)
    if (s.sakiState === 'thinking') target.position.add(new THREE.Vector3(0.6, 0.45, 0))
    target.updateMatrixWorld()

    if (faceOnRef.current) faceRef.current?.update(t, dt, s)
    else faceRef.current?.rest()

    // Applies bones, expressions, eye direction and hair/clothes physics.
    vrm.update(dt)
  })

  return <primitive object={vrm.scene} />
}

/** If the VRM fails (missing file, bad export...), fall back to the old model. */
class VrmErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) {
    console.warn('VRM avatar failed to load, using the old model instead:', error.message)
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/** SAKI's avatar: the VRM when available, otherwise the old rigged GLB. */
export default function AvatarModel(props: ModelProps) {
  const fallback = <Suspense fallback={null}><SakiModel {...props} /></Suspense>
  if (!CONFIG.AVATAR.USE_VRM) return fallback
  return (
    <VrmErrorBoundary fallback={fallback}>
      <Suspense fallback={null}>
        <VrmContent {...props} />
      </Suspense>
    </VrmErrorBoundary>
  )
}
