import { Component, Suspense, lazy, useEffect, useRef, type ReactNode } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm'
import { CONFIG } from '../config'
import { AvatarMotion, rigFromBones } from './avatarMotion'
import { VrmPoser } from './avatarPoses'
import { GestureClock } from './avatarGestures'
import type { AvatarSignals } from '../types/avatar'
import type { Mood } from '../types/chat'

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
  // Tells the scene the VRM is showing, so it can use VRM-friendly lighting.
  onVrmShown?: (shown: boolean) => void
  // Camera field of view in degrees (default CONFIG.CAMERA.FOV). The desktop app
  // uses a narrow one (a long lens, far away): nearly flat, so legs pointing at
  // you while she sits don't stretch down past the bottom of her window.
  fov?: number
}

type MouthShape = 'aa' | 'ih' | 'ou' | 'ee' | 'oh'
const MOUTH_SHAPES: MouthShape[] = ['aa', 'ih', 'ou', 'ee', 'oh']
// How often each shape is picked while talking (open "aa"/"oh" most of the time).
const MOUTH_WEIGHTS: Record<MouthShape, number> = { aa: 0.42, oh: 0.2, ee: 0.16, ih: 0.14, ou: 0.08 }

// Faces she picks herself for a reply (src/expressions.py): how strong each
// one is (full VRoid presets are too much; "happy" at 1 shuts her eyes).
const MOOD_STRENGTH: Record<Mood, number> = {
  happy: 0.6, sad: 0.6, angry: 0.5, surprised: 0.45, relaxed: 0.55, neutral: 0,
}
const MOOD_NAMES = ['happy', 'sad', 'angry', 'surprised', 'relaxed'] as const
const MOOD_HOLD_S = 6            // shown this long after the reply arrives...
const MOOD_AFTER_SPEECH_S = 2.5  // ...or until this long after she stops talking

/** Blinking, lip-sync and where her eyes look. */
class VrmFace {
  private nextBlink = 1.5
  private blinkStart = -1
  private mouthOpen = 0
  private mouth: Record<MouthShape, number> = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }
  private mouthTarget: MouthShape = 'aa'
  private nextShape = 0
  private lastState: AvatarSignals['sakiState'] = 'idle'
  private gestures = new GestureClock()
  private mood = { happy: 0, relaxed: 0, surprised: 0, oh: 0 }
  // The face she picked for her latest reply, and how far it's faded in (0..1).
  private picked: { name: Mood; id: number; until: number } | null = null
  private pickedWeight: Record<(typeof MOOD_NAMES)[number], number> = { happy: 0, sad: 0, angry: 0, surprised: 0, relaxed: 0 }
  private sleep = 0

  constructor(private vrm: VRM) {}

  /** Set an expression only if the model has it. */
  private set(name: string, value: number) {
    const em = this.vrm.expressionManager
    if (em?.getExpression(name)) em.setValue(name, value)
  }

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
    // Dozing: eyes close (slowly); yawning: eyes squeeze shut halfway through.
    this.sleep += ((s.sleep ?? 0) - this.sleep) * ease(s.sleep ? 0.8 : 6)
    const g = this.gestures
    g.update(t, s.gesture)
    const yawn = g.weight(t, 'yawn', 0.6, 0.8)
    const laugh = g.weight(t, 'laugh', 0.15, 0.4)
    em.setValue('blink', Math.max(blink, this.sleep * 0.95, yawn * 0.7, laugh * 0.5))

    // --- Lip-sync: how open from the loudness, which shape changes every ~0.1 s.
    const level = s.speaking && this.sleep < 0.5 ? s.getSpeechLevel() : 0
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
    // Gesture mouths: wide open for a yawn, "o" when dizzy.
    const dizzy = g.weight(t, 'dizzy', 0.15, 0.8)
    this.mood.oh += (Math.max(yawn, dizzy * 0.35) - this.mood.oh) * ease(8)
    for (const shape of MOUTH_SHAPES) {
      const target = shape === this.mouthTarget ? this.mouthOpen : 0
      this.mouth[shape] += (target - this.mouth[shape]) * ease(18)
      const extra = shape === 'oh' ? this.mood.oh : shape === 'aa' ? laugh * 0.35 * (0.6 + 0.4 * Math.sin(t * 17)) : 0
      em.setValue(shape, Math.min(1, this.mouth[shape] + extra))
    }

    // Desktop app: surprised while picked up or falling, tripping or woken up;
    // happy while laughing, bouncing, dancing or waving goodbye; relaxed while dozing.
    const startled = Math.max(s.body === 'held' || s.body === 'falling' ? 0.85 : 0,
      g.weight(t, 'trip', 0.05, 0.4) * 0.9, g.weight(t, 'wake', 0.05, 0.5) * 0.7)
    this.mood.surprised += (startled - this.mood.surprised) * ease(startled ? 10 : 4)
    const happy = Math.max(laugh, g.weight(t, 'bounce'), g.weight(t, 'dance', 0.4, 0.6) * 0.8, g.weight(t, 'goodbye') * 0.7)
    this.mood.happy += (happy * (1 - this.mood.surprised) - this.mood.happy) * ease(8)
    this.mood.relaxed += (this.sleep * 0.6 - this.mood.relaxed) * ease(3)

    // The face she picked herself for her reply: fades in when the reply
    // arrives, stays while she says it, fades out a moment after. Toned down
    // while her mouth is open, so lip-sync still reads.
    if (s.mood && s.mood.id !== this.picked?.id) {
      this.picked = { name: s.mood.name, id: s.mood.id, until: t + MOOD_HOLD_S }
    }
    if (this.picked && s.speaking) this.picked.until = Math.max(this.picked.until, t + MOOD_AFTER_SPEECH_S)
    const talking = 1 - 0.3 * this.mouthOpen
    for (const name of MOOD_NAMES) {
      const on = this.picked?.name === name && t < this.picked.until && this.sleep < 0.5
      const target = on ? MOOD_STRENGTH[name] * talking : 0
      this.pickedWeight[name] += (target - this.pickedWeight[name]) * ease(on ? 5 : 1.5)
    }
    const picked = this.pickedWeight
    this.set('surprised', Math.max(this.mood.surprised, picked.surprised))
    this.set('happy', Math.max(this.mood.happy, picked.happy))
    this.set('relaxed', Math.max(this.mood.relaxed, picked.relaxed))
    this.set('sad', picked.sad * (1 - this.mood.surprised))
    this.set('angry', picked.angry * (1 - this.mood.surprised))
  }

  /** Face animation switched off: neutral face. */
  rest() {
    const em = this.vrm.expressionManager
    if (!em) return
    em.setValue('blink', 0)
    for (const shape of MOUTH_SHAPES) em.setValue(shape, 0)
    for (const name of MOOD_NAMES) this.set(name, 0)
  }
}

function VrmContent({ signals, onLoaded, faceAnimation = true, onVrmShown, fov: fovProp }: ModelProps) {
  const { camera } = useThree()
  const gltf = useLoader(GLTFLoader, CONFIG.AVATAR.VRM_PATH, (loader) => {
    loader.register((parser) => new VRMLoaderPlugin(parser))
  })
  const vrm = gltf.userData.vrm as VRM | undefined
  if (!vrm) throw new Error(`${CONFIG.AVATAR.VRM_PATH} is not a VRM file`)

  const motionRef = useRef<AvatarMotion | null>(null)
  const faceRef = useRef<VrmFace | null>(null)
  const poserRef = useRef<VrmPoser | null>(null)
  const lookTarget = useRef(new THREE.Object3D())
  const ray = useRef(new THREE.Raycaster())
  const signalsRef = useRef(signals)
  signalsRef.current = signals
  const faceOnRef = useRef(faceAnimation)
  faceOnRef.current = faceAnimation

  useEffect(() => {
    // Make the model lighter and face the camera (old VRM 0.x models face backwards).
    // The loaded model is cached, so after a remount (hot reload, React dev
    // double-run) it's the same object: these must only ever run once.
    if (!gltf.userData.sakiPrepared) {
      gltf.userData.sakiPrepared = true
      VRMUtils.removeUnnecessaryVertices(gltf.scene)
      VRMUtils.combineSkeletons(gltf.scene)
      VRMUtils.rotateVRM0(vrm)
    }
    // Skinned meshes move away from their original bounds; never hide them by mistake.
    // VRoid's toon (MToon) colors are painted for no tone mapping: the scene's
    // ACES filmic tone mapping turned her skin gray-white (measured 234,228,225
    // instead of a warm 228,209,198), so her materials skip it.
    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) {
        for (const mat of ([] as THREE.Material[]).concat(mesh.material)) {
          mat.toneMapped = false
          mat.needsUpdate = true
        }
      }
    })

    // Arms: VrmPoser (avatarPoses.ts) poses them every frame. Start relaxed,
    // not in the T-pose, so the first frame and the camera framing are right.
    const bone = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]) =>
      vrm.humanoid?.getNormalizedBoneNode(name) ?? null
    poserRef.current = new VrmPoser(vrm)
    poserRef.current.update(0, 0.016, signalsRef.current, signalsRef.current.greetings)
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
    const fovDeg = fovProp ?? CONFIG.CAMERA.FOV
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) (camera as THREE.PerspectiveCamera).fov = fovDeg
    const fov = fovDeg * (Math.PI / 180)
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
    // Development only (npm run dev): lets the browser console force a pose to check it.
    if (import.meta.env.DEV) Object.assign(window, { __saki: { vrm, poser: poserRef.current, camera, THREE } })
    onVrmShown?.(true)
    onLoaded?.()
    return () => onVrmShown?.(false)
  }, [gltf, vrm, camera])  // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = state.clock.elapsedTime
    const s = signalsRef.current
    motionRef.current?.update(t, dt, s)
    poserRef.current?.update(t, dt, s, s.greetings)

    // Eyes: look at you (the camera); while thinking, glance up and to the side.
    // Desktop app: they follow your mouse (a point on a plane between her and you).
    const target = lookTarget.current
    target.position.copy(state.camera.position)
    const cursor = s.sakiState === 'thinking' ? null : s.getCursor?.() ?? null
    if (s.sakiState === 'thinking') target.position.add(new THREE.Vector3(0.6, 0.45, 0))
    else if (cursor) {
      ray.current.setFromCamera(new THREE.Vector2(cursor.x, cursor.y), state.camera)
      const r = ray.current.ray
      const k = (state.camera.position.z * 0.5 - r.origin.z) / r.direction.z  // plane halfway to the camera
      if (k > 0) target.position.copy(r.origin).addScaledVector(r.direction, k)
    }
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
