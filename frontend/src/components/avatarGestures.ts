import type { Gesture, GestureName } from '../types/avatar'

/**
 * One-off moves for SAKI's VRM (desktop app): a head tilt when you click her,
 * a nod when you send a message, laughing, a happy bounce, dizziness after
 * being shaken, a goodbye wave, yawning, a little dance, tripping, waking up.
 *
 * Every part of her plays its own share of a gesture: the head and spine in
 * avatarMotion.ts, arms and legs in avatarPoses.ts, the face in VrmModel.tsx.
 * Each of them keeps a GestureClock and asks it how far the gesture is.
 */

/** How long each gesture lasts (seconds). */
export const GESTURE_SECONDS: Record<GestureName, number> = {
  tilt: 1.3, nod: 1.0, laugh: 2.0, bounce: 1.5, dizzy: 3.0, goodbye: 1.8,
  yawn: 2.8, dance: 6.5, trip: 1.3, wake: 0.9,
}

export class GestureClock {
  private id = -1
  private start = -100
  name: GestureName | null = null

  /** Call every frame with the current signal: a new id starts that gesture now. */
  update(t: number, g: Gesture | undefined) {
    if (g && g.id !== this.id) {
      this.id = g.id
      this.name = g.name
      this.start = t
    }
  }

  /** Seconds since the gesture started, or -1 if `name` isn't playing now. */
  age(t: number, name: GestureName): number {
    if (this.name !== name) return -1
    const a = t - this.start
    return a >= 0 && a < GESTURE_SECONDS[name] ? a : -1
  }

  /** 0..1 strength of `name` right now: eases in over `fadeIn` s and out over `fadeOut` s. */
  weight(t: number, name: GestureName, fadeIn = 0.2, fadeOut = 0.3): number {
    const a = this.age(t, name)
    if (a < 0) return 0
    const left = GESTURE_SECONDS[name] - a
    return smooth(Math.min(1, a / fadeIn, left / fadeOut))
  }
}

/** Smoothstep 0..1. */
export const smooth = (x: number) => {
  const c = Math.max(0, Math.min(1, x))
  return c * c * (3 - 2 * c)
}
