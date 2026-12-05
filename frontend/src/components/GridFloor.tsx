import { useMemo } from 'react'
import * as THREE from 'three'

interface GridFloorProps {
  isDark: boolean
}

/** Blender-style floor grid at Y=0, tinted to match the dashboard theme. */
function GridFloor({ isDark }: GridFloorProps) {
  const gridHelper = useMemo(() => {
    const size = 20
    const divisions = 40

    // Dark: subtle blue lines with a brighter centre cross (sci-fi look).
    // Light: soft grey-blue lines.
    const centerLineColor = isDark ? '#3d86b8' : '#6f8aa6'
    const gridLineColor = isDark ? '#274762' : '#b9c7d6'

    const grid = new THREE.GridHelper(size, divisions, centerLineColor, gridLineColor)
    grid.position.set(0, 0, 0)
    const material = grid.material as THREE.Material
    material.transparent = true
    material.opacity = 0.85
    return grid
  }, [isDark])

  return <primitive object={gridHelper} />
}

export default GridFloor
