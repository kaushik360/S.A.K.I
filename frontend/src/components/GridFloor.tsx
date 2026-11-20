import { useMemo } from 'react'
import * as THREE from 'three'

interface GridFloorProps {
  isDark: boolean
}

function GridFloor({ isDark }: GridFloorProps) {
  const gridHelper = useMemo(() => {
    // Create a larger grid at Y=0 (ground level)
    const size = 20
    const divisions = 40
    
    // Dark mode: white grid, Light mode: black grid
    const centerLineColor = isDark ? '#ffffff' : '#000000'
    const gridLineColor = isDark ? '#888888' : '#6B6B6B'
    
    const grid = new THREE.GridHelper(size, divisions, centerLineColor, gridLineColor)
    
    // Ensure grid is exactly at Y=0
    grid.position.set(0, 0, 0)
    
    return grid
  }, [isDark])

  return <primitive object={gridHelper} />
}

export default GridFloor
