import { Object3D, Quaternion, Vector3 } from 'three'
import type { AvatarSignals } from '../types/avatar'

/**
 * Procedural animation for SAKI's rigged model (frontend/public/models/saki_rigged.glb,
 * made by tools/blender/rig_saki.py). Nothing is pre-recorded: every frame we compute
 * a pose from the time and from what SAKI is doing.
 *
 * The rig has 5 bones: hips -> spine -> chest -> neck -> head.
 * Angles are kept within the "realistic_max" pose checked in Blender
 * (head: yaw 8°, pitch 5°, roll 4°); bigger motions would stretch the mesh.
 */

const DEG = Math.PI / 180
const LIMIT = { yaw: 8, pitch: 5, roll: 4 }   // degrees, whole head+neck

// Direction names, in the scene's world space (the model faces +Z, toward the camera).
const WORLD_UP = new Vector3(0, 1, 0)        // yaw:   turn left/right
const WORLD_RIGHT = new Vector3(1, 0, 0)     // pitch: + nods forward/down, - looks up
const WORLD_FORWARD = new Vector3(0, 0, 1)   // roll:  tilt the head sideways

interface RigBone {
  bone: Object3D
  restRotation: Quaternion
  restPosition: Vector3
  // The world directions above, converted into this bone's parent space,
  // so "turn left" means the same thing for every bone.
  yaw: Vector3
  pitch: Vector3
  roll: Vector3
}

export interface AvatarRig {
  spine: RigBone
  chest: RigBone
  neck: RigBone
  head: RigBone
}

/** Find the bones in a loaded model. Returns null for a model without the rig. */
export function findRig(root: Object3D): AvatarRig | null {
  root.updateWorldMatrix(true, true)
  return rigFromBones({
    spine: root.getObjectByName('spine') ?? null,
    chest: root.getObjectByName('chest') ?? null,
    neck: root.getObjectByName('neck') ?? null,
    head: root.getObjectByName('head') ?? null,
  })
}

/**
 * Build the rig from bones you already have (e.g. a VRM's humanoid bones,
 * see VrmModel.tsx). World matrices must be up to date. Null if any is missing.
 */
export function rigFromBones(bones: Record<'spine' | 'chest' | 'neck' | 'head', Object3D | null>): AvatarRig | null {
  const prepare = (bone: Object3D | null): RigBone | null => {
    if (!bone || !bone.parent) return null
    const toParent = bone.parent.getWorldQuaternion(new Quaternion()).invert()
    return {
      bone,
      restRotation: bone.quaternion.clone(),
      restPosition: bone.position.clone(),
      yaw: WORLD_UP.clone().applyQuaternion(toParent),
      pitch: WORLD_RIGHT.clone().applyQuaternion(toParent),
      roll: WORLD_FORWARD.clone().applyQuaternion(toParent),
    }
  }

  const spine = prepare(bones.spine), chest = prepare(bones.chest)
  const neck = prepare(bones.neck), head = prepare(bones.head)
  return spine && chest && neck && head ? { spine, chest, neck, head } : null
}

const tmp = new Quaternion()

/** Rest pose, then rotate by yaw/pitch/roll (degrees) around the world-based axes. */
function pose(b: RigBone, yaw: number, pitch: number, roll: number) {
  b.bone.quaternion.copy(b.restRotation)
    .premultiply(tmp.setFromAxisAngle(b.roll, roll * DEG))
    .premultiply(tmp.setFromAxisAngle(b.pitch, pitch * DEG))
    .premultiply(tmp.setFromAxisAngle(b.yaw, yaw * DEG))
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v))

/** Smooth pseudo-random wobble in -1..1 (sum of unrelated sine waves). */
const wander = (t: number, seed: number) =>
  0.5 * Math.sin(t * 0.31 + seed) + 0.3 * Math.sin(t * 0.17 + seed * 2.1) + 0.2 * Math.sin(t * 0.53 + seed * 0.7)

export class AvatarMotion {
  private level = 0                                 // smoothed loudness of SAKI's voice
  private userLevel = 0                             // smoothed loudness of YOUR voice
  private attention = 0                             // 0 = idle wandering, 1 = focused on you
  private mood = { yaw: 0, pitch: 0, roll: 0, lean: 0 }  // smoothed state pose

  /** amount: 1 = normal, smaller = calmer (used for "reduce motion"). */
  constructor(private rig: AvatarRig, private amount = 1) {}

  update(t: number, dt: number, s: AvatarSignals) {
    // "Exponential smoothing": move a fraction of the way to the target each
    // frame. Same result at 30 or 144 fps because it depends on dt.
    const ease = (rate: number) => 1 - Math.exp(-dt * rate)

    // Voice loudness: react fast when it gets louder, relax slower.
    const raw = s.speaking ? s.getSpeechLevel() : 0
    this.level += (raw - this.level) * ease(raw > this.level ? 18 : 6)

    // "Listening" = you are holding 🎤, or the server is transcribing what you said.
    const listening = s.listening || s.sakiState === 'transcribing'

    // Your voice: react a bit slower than to her own (calm "mm-hm" nods, not twitching).
    const userRaw = s.listening ? s.getListenLevel() : 0
    this.userLevel += (userRaw - this.userLevel) * ease(userRaw > this.userLevel ? 6 : 2)

    // "Looking" = she is looking at you through the camera.
    const looking = s.sakiState === 'looking'

    // While listening or looking she stops glancing around and looks at you.
    this.attention += ((listening || looking ? 1 : 0) - this.attention) * ease(3)

    // Body language per state (degrees). Changes blend in over ~0.5 s.
    const target =
      listening                    ? { yaw: 0, pitch: 2, roll: -4, lean: 2 }     // lean in, head tilted
      : looking                    ? { yaw: 0, pitch: 4, roll: 2, lean: 3.5 }    // lean closer, peer at you
      : s.sakiState === 'thinking' ? { yaw: 5, pitch: -3, roll: 3.5, lean: 0 }   // glance up/aside, tilt
      : { yaw: 0, pitch: 0, roll: 0, lean: 0 }
    const k = ease(4)
    this.mood.yaw += (target.yaw - this.mood.yaw) * k
    this.mood.pitch += (target.pitch - this.mood.pitch) * k
    this.mood.roll += (target.roll - this.mood.roll) * k
    this.mood.lean += (target.lean - this.mood.lean) * k

    const a = this.amount
    // Normal speech measures ~0.3-0.6; stretch it so ordinary talking gives a visible nod.
    const talk = Math.min(1, this.level * 1.7)

    // Slow, gentle nods while you're talking (active listening).
    const nodAlong = 2.2 * Math.min(1, this.userLevel * 1.5) * (0.5 + 0.5 * Math.sin(t * 2.4))
    const roam = 1 - 0.75 * this.attention   // less looking around while focused on you

    // Head + neck: idle look-around + state pose + nodding with her / your voice.
    const yaw = clamp(a * (3 * roam * wander(t, 1) + this.mood.yaw + 2 * talk * Math.sin(t * 1.7)), LIMIT.yaw)
    const pitch = clamp(a * (1.5 * roam * wander(t, 4) + this.mood.pitch + 4 * talk + nodAlong), LIMIT.pitch)
    const roll = clamp(a * (1.2 * roam * wander(t, 7) + this.mood.roll), LIMIT.roll)
    // The neck takes about a third of the motion so the bend is spread out.
    pose(this.rig.neck, yaw * 0.35, pitch * 0.35, roll * 0.35)
    pose(this.rig.head, yaw * 0.65, pitch * 0.65, roll * 0.65)

    // Breathing: shoulders rise and fall every ~4.2 s (chest moves up, carrying neck + head).
    const breath = (Math.sin((t * 2 * Math.PI) / 4.2) + 1) / 2
    const chest = this.rig.chest
    chest.bone.position.copy(chest.restPosition).addScaledVector(chest.yaw, 0.0025 * breath * a)
    pose(chest, 0, -0.6 * breath * a + this.mood.lean * 0.4 * a, 0)

    // Gentle weight shift of the whole upper body.
    pose(this.rig.spine,
      0.6 * a * Math.sin((t * 2 * Math.PI) / 9),
      this.mood.lean * 0.6 * a,
      0.8 * a * Math.sin((t * 2 * Math.PI) / 7))
  }
}
