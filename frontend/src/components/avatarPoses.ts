import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import type { AvatarSignals } from '../types/avatar'
import { GestureClock } from './avatarGestures'

/**
 * Poses and gestures for SAKI's VRM body (arms, hands, fingers).
 * Nothing is pre-recorded: every frame we blend a few hand-made poses by
 * weights that depend on what SAKI is doing, so she never snaps between them.
 *
 *   relaxed  - arms at her sides (the base everything else is added to)
 *   clasp    - hands together in front, attentive (listening, and idle variety)
 *   chin     - right hand at her chin (thinking)
 *   wave     - right hand waving (greeting)
 *   speak    - small hand gestures that follow her voice
 *
 * The VRM's "normalized" bones start in a T-pose with no rotation, so every
 * number below is a rotation (radians, x/y/z) away from the T-pose. For the
 * LEFT arm: z negative = arm down, x negative = arm forward, the elbow
 * (lowerArm) bends forward with y negative. The RIGHT arm is the mirror
 * image: (x, -y, -z).
 */

type V3 = [number, number, number]
interface ArmPose { upper: V3; lower: V3; hand: V3; curl: number }   // curl: 0 open hand .. 1 fist
interface Pose { left: ArmPose; right: ArmPose }

const mirror = (a: ArmPose): ArmPose => ({
  upper: [a.upper[0], -a.upper[1], -a.upper[2]],
  lower: [a.lower[0], -a.lower[1], -a.lower[2]],
  hand: [a.hand[0], -a.hand[1], -a.hand[2]],
  curl: a.curl,
})
const symmetric = (left: ArmPose): Pose => ({ left, right: mirror(left) })

type PoseName = 'relaxed' | 'clasp' | 'chin' | 'wave' | 'held' | 'falling' | 'landing' | 'sitting' | 'walking'
  | 'mouth' | 'cheer' | 'cheeks' | 'reach'

export const POSES: Record<PoseName, Pose> = {
  // Gestures (avatarGestures.ts). Laughing / yawning: right hand over her mouth.
  mouth: {
    left: { upper: [-0.04, 0, -1.25], lower: [0, -0.2, 0], hand: [0, 0, 0.04], curl: 0.35 },
    right: { upper: [-0.85, 0.85, 1.2], lower: [0, 2.15, 0], hand: [0, 0, -0.15], curl: 0.55 },
  },
  // Happy: little fists in front of her chest.
  cheer: symmetric({
    upper: [-0.5, -0.35, -1.15], lower: [0, -1.85, 0], hand: [0, 0, 0.1], curl: 1.0,
  }),
  // Sitting, idle: both hands at her cheeks.
  cheeks: {
    left: { upper: [-0.7, -0.8, -1.25], lower: [0, -2.0, 0], hand: [0, 0, 0.2], curl: 0.4 },
    right: { upper: [-0.7, 0.8, 1.25], lower: [0, 2.0, 0], hand: [0, 0, -0.2], curl: 0.4 },
  },
  // Tripping: both arms thrown forward to catch herself.
  reach: symmetric({
    upper: [-1.05, 0, -0.95], lower: [0, -0.25, 0], hand: [0, 0, 0.1], curl: 0.05,
  }),
  // Walking (Phase 5): arms a little away from the body; they swing in update().
  walking: symmetric({
    upper: [-0.04, 0, -1.2], lower: [0, -0.3, 0], hand: [0, 0, 0.04], curl: 0.3,
  }),
  // Sitting on a window's top edge (Phase 3): hands resting on the edge beside her.
  sitting: symmetric({
    upper: [-0.3, 0.1, -1.15], lower: [0, -0.35, 0], hand: [0, 0, 0.25], curl: 0.4,
  }),
  // Desktop app (Phase 2). Picked up: arms out to the sides, a little startled.
  held: symmetric({
    upper: [-0.4, 0, -0.9], lower: [0, -0.75, 0], hand: [0, 0, 0.15], curl: 0.15,
  }),
  // Falling: arms up.
  falling: symmetric({
    upper: [-0.15, 0, 0.5], lower: [0, -0.35, 0], hand: [0, 0, 0], curl: 0.1,
  }),
  // Just landed: arms out a bit for balance while she crouches.
  landing: symmetric({
    upper: [-0.35, 0, -0.85], lower: [0, -0.45, 0], hand: [0, 0, 0.1], curl: 0.3,
  }),
  relaxed: symmetric({
    upper: [-0.04, 0, -1.25], lower: [0, -0.2, 0], hand: [0, 0, 0.04], curl: 0.35,
  }),
  // Hands together at waist height.
  // (Values tuned by looking at each pose in the browser: the upper-arm "y" is a
  // twist that swings the forearm inward/outward, negative = inward on the left arm.)
  clasp: symmetric({
    upper: [-0.2, -0.75, -1.32], lower: [0, -1.05, 0.1], hand: [0, 0, 0], curl: 0.5,
  }),
  // Right hand resting at her cheek / jaw.
  chin: {
    left: { upper: [-0.04, 0, -1.25], lower: [0, -0.2, 0], hand: [0, 0, 0.04], curl: 0.35 },
    right: { upper: [-0.7, 0.8, 1.25], lower: [0, 2.0, 0], hand: [0, 0, -0.2], curl: 0.4 },
  },
  // Elbow close to her body, forearm upright, open hand; the forearm swings (see update()).
  wave: {
    left: { upper: [-0.04, 0, -1.25], lower: [0, -0.2, 0], hand: [0, 0, 0.04], curl: 0.35 },
    right: { upper: [-0.35, 0.3, 0.7], lower: [0, 0, -2.0], hand: [0, 0, 0], curl: 0.05 },
  },
}

// "Speaking" is a delta added on top of the base pose (elbow lifts, forearm opens).
const SPEAK_DELTA: ArmPose = { upper: [-0.3, -0.35, 0.18], lower: [0, -1.05, 0], hand: [0, 0, 0.15], curl: -0.2 }

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const
// How much of the curl each finger joint gets (the base joint bends least).
const JOINT_CURL = { Proximal: 0.9, Intermediate: 1.1, Distal: 0.7 } as const

const ease = (rate: number, dt: number) => 1 - Math.exp(-dt * rate)
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * ease(rate, dt)

// A greeting (hi / hello / namaste ...) at the start of what you said.
const GREETING = /^\W*(?:🎤\s*)?(hi+|hello+|hey+|hii+|hola|yo|namaste|namaskar|good\s*(morning|afternoon|evening|night)|sup|wassup)\b/i
export const isGreeting = (text: string) => text.length <= 40 && GREETING.test(text)

type Side = 'left' | 'right'

export class VrmPoser {
  // Smoothed blend weights, one per pose.
  private w = {
    clasp: 0, chin: 0, wave: 0, speak: { left: 0, right: 0 }, held: 0, falling: 0, landing: 0, sitting: 0, walking: 0,
    mouth: 0, cheer: 0, cheeks: 0, reach: 0, dizzy: 0, dance: 0, bounce: 0, trip: 0, idle: 0,
  }
  private g = new GestureClock()
  private gestureId = -1
  private walkPhase = 0
  private walkYaw = 0                        // body turn while walking (+ = toward her left)
  // Legs (desktop app only): thigh/shin lengths and where the hips start, measured once.
  private legs: { thigh: number; shin: number; hipsX: number; hipsY: number } | null = null
  private idleClasp = 0                      // idle variety: sometimes hands together
  private nextIdleChange = 6
  private waveStart = -10
  private lastGreetings = -1
  private speakArm: Side | 'both' = 'right'
  private nextSpeakArm = 0
  private level = 0
  /** Dev tools: force one pose ('relaxed' | 'clasp' | 'chin' | 'wave' | 'speak') or null for automatic. */
  forced: string | null = null

  constructor(private vrm: VRM) {}

  private bone(name: string) {
    return this.vrm.humanoid?.getNormalizedBoneNode(name as VRMHumanBoneName) ?? null
  }

  /** Start a wave right now. */
  wave(t: number) { this.waveStart = t }

  update(t: number, dt: number, s: AvatarSignals, greetings: number) {
    // A new greeting from you (or the first frame after loading) = a wave.
    if (this.lastGreetings < 0) this.waveStart = t + 0.8          // say hi when she appears
    else if (greetings > this.lastGreetings) this.waveStart = t
    this.lastGreetings = greetings

    // One-off gestures (desktop app). The goodbye gesture is the greeting wave.
    if (s.gesture && s.gesture.id !== this.gestureId) {
      this.gestureId = s.gesture.id
      if (s.gesture.name === 'goodbye') this.waveStart = t
    }
    this.g.update(t, s.gesture)
    const g = this.g

    const listening = s.listening || s.sakiState === 'transcribing'
    const thinking = s.sakiState === 'thinking'
    const looking = s.sakiState === 'looking'
    const speaking = s.speaking

    // Idle variety: now and then she folds her hands for a few seconds.
    if (t >= this.nextIdleChange) {
      this.idleClasp = this.idleClasp ? 0 : 1
      this.nextIdleChange = t + (this.idleClasp ? 5 + Math.random() * 4 : 9 + Math.random() * 14)
    }

    const waveAge = t - this.waveStart
    const waving = waveAge >= 0 && waveAge < 2.6

    // Target weights for this moment (only one "main" pose at a time).
    let tClasp = (listening || looking) ? 1 : this.idleClasp
    let tChin = thinking ? 1 : 0
    let tWave = waving ? 1 : 0
    if (speaking) tClasp = 0
    if (waving) { tClasp = 0; tChin = 0 }
    if (thinking) tClasp = 0

    // Desktop app: picked up / falling / landing replace everything else.
    const body = s.body ?? 'standing'
    const airborne = body === 'held' || body === 'falling'
    if (airborne || body === 'landing') { tClasp = 0; tChin = 0; tWave = 0 }
    if (body === 'sitting') tClasp = 0      // hands rest on the edge instead
    const walking = body === 'walkLeft' || body === 'walkRight'
    if (walking) { tClasp = 0; tChin = 0 }
    const asleep = (s.sleep ?? 0) > 0.3
    if (asleep && !airborne) { tClasp = 1; tChin = 0 }   // dozing: hands folded
    // Sitting and idle: sometimes chin in her hands.
    const tCheeks = body === 'sitting' && this.idleClasp && !speaking && !thinking && !asleep ? 1 : 0

    // Gestures take over the arms while they play.
    const tMouth = Math.max(g.weight(t, 'laugh', 0.25, 0.4), g.weight(t, 'yawn', 0.5, 0.6))
    const tCheer = g.weight(t, 'bounce', 0.15, 0.35)
    const tReach = g.weight(t, 'trip', 0.06, 0.45)
    const tDizzy = g.weight(t, 'dizzy', 0.15, 0.8)
    const tDance = g.weight(t, 'dance', 0.4, 0.6)
    const gestureArms = Math.max(tMouth, tCheer, tReach, tDizzy, tDance)
    if (gestureArms > 0) { tClasp *= 1 - gestureArms; tChin *= 1 - gestureArms }

    const f = this.forced
    if (f) { tClasp = +(f === 'clasp'); tChin = +(f === 'chin'); tWave = +(f === 'wave') }

    this.w.clasp = approach(this.w.clasp, tClasp, 3.2, dt)
    this.w.chin = approach(this.w.chin, tChin, 3.5, dt)
    this.w.wave = approach(this.w.wave, tWave, 6, dt)
    this.w.held = approach(this.w.held, +(body === 'held'), 9, dt)
    this.w.falling = approach(this.w.falling, +(body === 'falling'), 9, dt)
    this.w.landing = approach(this.w.landing, +(body === 'landing'), body === 'landing' ? 18 : 5, dt)
    // Sitting down happens at once (the window jumps to the edge in the same frame).
    this.w.sitting = approach(this.w.sitting, +(body === 'sitting'), 30, dt)
    this.w.walking = approach(this.w.walking, +walking, 6, dt)
    this.w.cheeks = approach(this.w.cheeks, tCheeks, 2.5, dt)
    // (Gesture weights are already smooth.)
    this.w.mouth = tMouth; this.w.cheer = tCheer; this.w.reach = tReach; this.w.dizzy = tDizzy
    this.w.dance = tDance; this.w.bounce = tCheer; this.w.trip = tReach
    // Idle weight shift: only while she just stands there.
    const standingStill = body === 'standing' && !speaking && !asleep && gestureArms === 0
    this.w.idle = approach(this.w.idle, +standingStill, 1.5, dt)
    if (walking) this.walkPhase += dt * 5   // cadence; stride x cadence must match WALK_SPEED in desktop/main.js
    this.walkYaw = approach(this.walkYaw, walking ? (body === 'walkLeft' ? -1.25 : 1.25) : 0, 5, dt)

    // Speaking gestures: they follow her loudness; the active arm changes every few seconds.
    const raw = (speaking || f === 'speak') ? (f === 'speak' ? 0.7 : s.getSpeechLevel()) : 0
    this.level = approach(this.level, raw, raw > this.level ? 12 : 4, dt)
    if (t >= this.nextSpeakArm) {
      const r = Math.random()
      this.speakArm = r < 0.4 ? 'right' : r < 0.8 ? 'left' : 'both'
      this.nextSpeakArm = t + 2.5 + Math.random() * 3
    }
    const gesture = Math.min(1, this.level * 1.6) * (waving || thinking || airborne ? 0 : 1) * (1 - gestureArms)
    for (const side of ['left', 'right'] as const) {
      const active = this.speakArm === 'both' || this.speakArm === side
      this.w.speak[side] = approach(this.w.speak[side], active ? gesture : gesture * 0.25, 5, dt)
    }

    // Blend the poses for each arm.
    for (const side of ['left', 'right'] as const) {
      const base = POSES.relaxed[side]
      const out = { upper: [...base.upper] as V3, lower: [...base.lower] as V3, hand: [...base.hand] as V3, curl: base.curl }
      const add = (pose: ArmPose, weight: number) => {
        if (weight < 0.001) return
        for (let i = 0; i < 3; i++) {
          out.upper[i] += (pose.upper[i] - base.upper[i]) * weight
          out.lower[i] += (pose.lower[i] - base.lower[i]) * weight
          out.hand[i] += (pose.hand[i] - base.hand[i]) * weight
        }
        out.curl += (pose.curl - base.curl) * weight
      }
      add(POSES.clasp[side], this.w.clasp)
      add(POSES.chin[side], this.w.chin)
      add(POSES.wave[side], this.w.wave)
      add(POSES.held[side], this.w.held)
      add(POSES.falling[side], this.w.falling)
      add(POSES.landing[side], this.w.landing)
      add(POSES.sitting[side], this.w.sitting)
      add(POSES.walking[side], this.w.walking)
      add(POSES.cheeks[side], this.w.cheeks)
      add(POSES.mouth[side], this.w.mouth)
      add(POSES.cheer[side], this.w.cheer)
      add(POSES.reach[side], this.w.reach)
      add(POSES.held[side], this.w.dizzy * 0.8)        // dizzy: arms out for balance
      const out_ = side === 'left' ? 1 : -1
      // Happy: the fists shake a little.
      if (this.w.cheer > 0.01) out.lower[1] += out_ * -0.2 * this.w.cheer * Math.sin(t * 18)
      // Dizzy: arms wobble, out of step.
      if (this.w.dizzy > 0.01) out.upper[2] += out_ * 0.25 * this.w.dizzy * Math.sin(t * 4 + (side === 'left' ? 0 : 1.6))
      // Dancing: arms swing side to side with the beat, elbows bent.
      if (this.w.dance > 0.01) {
        const beat = Math.sin(t * Math.PI * 2 * 1.1)
        out.upper[2] += this.w.dance * (out_ * -0.25 + 0.35 * beat)
        out.upper[0] += this.w.dance * -0.35
        out.lower[1] += out_ * -1.2 * this.w.dance
        out.curl += 0.4 * this.w.dance
      }
      // Walking: arms swing opposite to the legs.
      if (this.w.walking > 0.01) {
        const s = Math.sin(this.walkPhase + (side === 'left' ? Math.PI : 0)) * 0.22 * this.w.walking
        out.upper[0] += s
      }
      // Picked up: arms flail a little.
      if (this.w.held > 0.01) {
        const flail = Math.sin(t * 7 + (side === 'left' ? 0 : 2.1)) * 0.18 * this.w.held
        out.upper[2] += side === 'left' ? flail : -flail
      }

      // Speaking: a delta, with a gentle beat so it isn't static.
      const sw = this.w.speak[side]
      if (sw > 0.001) {
        const beat = 0.5 + 0.5 * Math.sin(t * 5.1 + (side === 'left' ? 1.7 : 0))
        const d = side === 'left' ? SPEAK_DELTA : mirror(SPEAK_DELTA)
        const k = sw * (0.7 + 0.3 * beat)
        for (let i = 0; i < 3; i++) {
          out.upper[i] += d.upper[i] * k
          out.lower[i] += d.lower[i] * k
          out.hand[i] += d.hand[i] * k
        }
        out.curl += d.curl * sw
      }

      // Waving: the forearm swings side to side (right arm only).
      if (side === 'right' && this.w.wave > 0.01) {
        const envelope = Math.min(1, waveAge / 0.35) * Math.min(1, (2.6 - waveAge) / 0.4)
        out.lower[2] += this.w.wave * 0.38 * Math.sin(waveAge * 11) * Math.max(0, envelope)
      }

      // Tiny breathing sway so the arms never look frozen.
      const sway = Math.sin((t * 2 * Math.PI) / 4.2 + (side === 'left' ? 0 : 0.6)) * 0.012
      this.apply(side, out.upper, out.lower, out.hand, out.curl, sway)
    }

    if (s.body !== undefined) this.updateLegs(t)
  }

  /**
   * Legs, only in the desktop app (the dashboard never touches them).
   * Normalized leg bones: x negative = thigh swings forward, lowerLeg x
   * positive = knee bends (shin goes back). When she crouches on landing,
   * the hips go down by exactly what the bent legs lose in height, so her
   * feet stay on the floor.
   */
  private updateLegs(t: number) {
    const hips = this.bone('hips')
    if (!hips) return
    if (!this.legs) {
      const thigh = this.bone('leftUpperLeg'), knee = this.bone('leftLowerLeg'), foot = this.bone('leftFoot')
      if (!thigh || !knee || !foot) return
      // Bone positions are relative to the parent: their lengths are the segment lengths.
      this.legs = { thigh: knee.position.length(), shin: foot.position.length(), hipsX: hips.position.x, hipsY: hips.position.y }
    }
    const { held, falling, landing, sitting, dizzy, dance, bounce, trip, idle } = this.w
    const walking = this.w.walking * (1 - trip)          // a trip interrupts the steps
    const beat = t * Math.PI * 2 * 1.1                   // dance tempo (~66 bpm sways, bounce on each)
    // Idle weight shift: every ~12 s she leans her weight onto the other leg.
    const shift = Math.sin((t * 2 * Math.PI) / 12) * idle
    // Walking turns her body a little toward the way she goes.
    hips.rotation.y = this.walkYaw + dance * 0.25 * Math.sin(beat / 2)
    hips.rotation.z = -shift * 0.04 + dance * 0.06 * Math.sin(beat) + dizzy * 0.05 * Math.sin(t * 2.5)
    hips.position.x = this.legs.hipsX + shift * 0.012 + dance * 0.025 * Math.sin(beat)
    let drop = Infinity
    for (const side of ['left', 'right'] as const) {
      const phase = side === 'left' ? 0 : Math.PI
      // Dangling while held: legs swing a little, out of step.
      const swing = Math.sin(t * 3.2 + phase)
      // Sitting on an edge: thighs forward over it, shins hanging, feet kicking slowly.
      // While she talks the feet swing faster and higher.
      const lively = this.level
      const kick = Math.sin(t * (1.7 + 2.3 * lively) + phase * 0.8) * (0.22 + 0.25 * lively)
      const step = Math.sin(this.walkPhase + phase)
      let thigh = held * (-0.1 + swing * 0.2) + falling * (side === 'left' ? -0.5 : -0.2) + landing * -0.55
        + sitting * -1.45 + walking * (-0.03 - step * 0.18)
      let knee = held * (0.3 + Math.max(0, -swing) * 0.3) + falling * (side === 'left' ? 0.8 : 0.4) + landing * 1.1
        + sitting * (1.3 + kick) + walking * (0.1 + Math.max(0, Math.cos(this.walkPhase + phase)) * 0.35)
      // Weight shift: the unloaded leg relaxes its knee. Dizzy: wobbly knees.
      // Dancing: knees bend on the beat. Tripping: a stumble forward.
      const unloaded = side === 'left' ? Math.max(0, shift) : Math.max(0, -shift)
      knee += 0.14 * unloaded + dizzy * 0.18 * (1 + Math.sin(t * 3.3 + phase)) + dance * 0.22 * (1 + Math.sin(beat * 2 + phase * 0.5))
      thigh += dance * -0.06 * (1 + Math.sin(beat * 2 + phase * 0.5)) + trip * (side === 'left' ? -0.55 : 0.05)
      knee += trip * (side === 'left' ? 0.75 : 0.35)
      thigh = Math.min(0.2, thigh)
      knee = Math.max(0, knee)
      this.bone(`${side}UpperLeg`)?.rotation.set(thigh, 0, 0)
      this.bone(`${side}LowerLeg`)?.rotation.set(knee, 0, 0)
      // Soles flat on the floor while crouching. (While sitting they stay flat too:
      // pointed toes would hang below the bottom of her window and get cut off.)
      this.bone(`${side}Foot`)?.rotation.set(-(thigh + knee) * Math.min(1, landing + walking + dance + trip), 0, 0)
      // Height lost by this leg (thigh forward by -thigh, shin angled back by knee + thigh).
      // The hips drop by the SMALLER loss: the lower foot rests on the floor and
      // the other one is lifted, never pushed through it.
      const { thigh: l1, shin: l2 } = this.legs
      drop = Math.min(drop, l1 + l2 - (l1 * Math.cos(thigh) + l2 * Math.cos(knee + thigh)))
    }
    // Hips go down by what the bent legs lose, so her feet stay at the bottom
    // (crouching on the floor, or hanging over a window edge when sitting).
    // Happy bounce: little hops (the feet leave the floor on purpose).
    const hop = bounce * Math.abs(Math.sin(t * 9)) * 0.035
    hips.position.y = this.legs.hipsY - drop * Math.min(1, landing + sitting + walking + dizzy + dance + trip + idle) + hop
  }

  private apply(side: Side, upper: V3, lower: V3, hand: V3, curl: number, sway: number) {
    const set = (name: string, v: V3) => this.bone(name)?.rotation.set(v[0], v[1], v[2])
    set(`${side}UpperArm`, [upper[0], upper[1], upper[2] + (side === 'left' ? -sway : sway)])
    set(`${side}LowerArm`, lower)
    set(`${side}Hand`, hand)

    // Fingers curl toward the palm: z negative on the left hand, positive on the right.
    const dir = side === 'left' ? -1 : 1
    const c = Math.max(0, Math.min(1.6, curl))
    for (const finger of FINGERS) {
      const spread = finger === 'Index' ? 0.85 : finger === 'Middle' ? 1 : finger === 'Ring' ? 1.05 : 1.1
      for (const [joint, amount] of Object.entries(JOINT_CURL)) {
        this.bone(`${side}${finger}${joint}`)?.rotation.set(0, 0, dir * c * amount * spread)
      }
    }
    // Thumb: a light curl in, so the hand doesn't look like a flat board.
    this.bone(`${side}ThumbMetacarpal`)?.rotation.set(0, dir * 0.15 * (1 + c), dir * 0.1 * c)
    this.bone(`${side}ThumbProximal`)?.rotation.set(0, 0, dir * 0.25 * c)
    this.bone(`${side}ThumbDistal`)?.rotation.set(0, 0, dir * 0.2 * c)
  }
}
