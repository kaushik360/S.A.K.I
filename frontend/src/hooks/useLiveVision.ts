import { useEffect, useRef } from 'react'
import type { Camera } from './useCamera'

// How often the browser checks the camera for changes (free: runs locally).
const CHECK_EVERY_MS = 1000
// Live frames are smaller than question frames: fewer tokens per glance.
const LIVE_FRAME_SIDE = 512
// The server allows one glance per Config.LIVE_MIN_SECONDS (10 s); no point sending sooner.
const MIN_SEND_GAP_MS = 10_000
// Average brightness change (0-255) between two thumbnails that counts as "something
// changed". Camera noise is ~2-4; moving, holding something up or leaving is 10+.
const CHANGE_THRESHOLD = 8

/** Average absolute difference between two thumbnails (0-255). */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

/**
 * Live mode: SAKI keeps watching while the camera is on.
 *
 * Every second the browser compares a tiny 32x24 copy of the camera picture
 * with the one SAKI last saw. Only when it has clearly changed (and at most
 * every 10 s) is a frame sent to the server for a glance. Sitting still costs
 * nothing. Paused while the tab is hidden.
 */
export function useLiveVision(
  camera: Camera,
  enabled: boolean,
  sendFrame: (image: string) => void,
) {
  const lastSeen = useRef<Uint8ClampedArray | null>(null)
  const lastSent = useRef(0)

  useEffect(() => {
    lastSeen.current = null          // first frame after switching on is always sent
    if (!enabled || camera.state !== 'on') return

    const tick = () => {
      if (document.hidden) return
      const now = Date.now()
      if (now - lastSent.current < MIN_SEND_GAP_MS) return
      const thumb = camera.sample()
      if (!thumb) return
      if (lastSeen.current && difference(thumb, lastSeen.current) < CHANGE_THRESHOLD) return
      const image = camera.capture(LIVE_FRAME_SIDE)
      if (!image) return
      sendFrame(image)
      lastSeen.current = thumb
      lastSent.current = now
    }
    tick()
    const id = window.setInterval(tick, CHECK_EVERY_MS)
    return () => window.clearInterval(id)
  }, [enabled, camera.state, camera.sample, camera.capture, sendFrame])
}
