import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import type { PerspectiveCamera } from 'three'
import { CONFIG } from '../config'

/**
 * Keeps SAKI centred in the part of the screen NOT covered by the chat panel.
 *
 * Instead of moving the model or the camera (which SakiModel frames
 * carefully), we shift the rendered picture with camera.setViewOffset():
 * "render the view as if the window started N pixels further left/up".
 *
 *   wide screens:   panel on the left  -> picture shifted right by half the panel
 *   narrow screens: panel at the bottom -> picture shifted up, and zoomed out
 *                   so she fits in the space above the panel
 *
 * Re-runs automatically when the window is resized (size changes).
 */
function CameraLayout() {
  const camera = useThree(state => state.camera) as PerspectiveCamera
  const size = useThree(state => state.size)

  useEffect(() => {
    const { width, height } = size
    const L = CONFIG.LAYOUT

    if (width > L.NARROW_BREAKPOINT_PX) {
      // Negative x offset = content moves right.
      camera.setViewOffset(width, height, -L.PANEL_SPACE_PX / 2, 0, width, height)
      camera.zoom = 1
    } else {
      const freeHeight = height * (1 - L.NARROW_PANEL_HEIGHT) - 12
      // Positive y offset = content moves up, to the middle of the free area.
      camera.setViewOffset(width, height, 0, (height - freeHeight) / 2, width, height)
      camera.zoom = Math.max(0.5, freeHeight / height)
    }
    camera.updateProjectionMatrix()
  }, [camera, size])

  return null
}

export default CameraLayout
