import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import type { PerspectiveCamera } from 'three'

/** Screen space (px) covered by the dashboard on each side. */
export interface Insets {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * Keeps SAKI centred in the part of the screen NOT covered by the dashboard
 * panels (sidebar, slide-out panel, status cards, message bar).
 *
 * Instead of moving the model or the camera (which SakiModel frames
 * carefully), we shift the rendered picture with camera.setViewOffset():
 * "render the view as if the window started N pixels further left/up",
 * and zoom out a little when the free area is small.
 *
 * Re-runs when the window is resized or a panel opens/closes.
 */
function CameraLayout({ insets }: { insets: Insets }) {
  const camera = useThree(state => state.camera) as PerspectiveCamera
  const size = useThree(state => state.size)

  useEffect(() => {
    const { width, height } = size
    const freeW = Math.max(1, width - insets.left - insets.right)
    const freeH = Math.max(1, height - insets.top - insets.bottom)

    // Negative x offset = picture moves right; positive y offset = picture moves up.
    const shiftX = (insets.left - insets.right) / 2
    const shiftY = (insets.bottom - insets.top) / 2
    camera.setViewOffset(width, height, -shiftX, shiftY, width, height)

    // Fit her into the free area: limited by height, or by width on narrow layouts.
    // (Floor 0.25: on phones with the panel open only ~20% of the height is free.)
    camera.zoom = Math.min(1, Math.max(0.25, Math.min(freeH / height + 0.12, (freeW / width) * 2.2)))
    camera.updateProjectionMatrix()
  }, [camera, size, insets.left, insets.right, insets.top, insets.bottom])

  return null
}

export default CameraLayout
