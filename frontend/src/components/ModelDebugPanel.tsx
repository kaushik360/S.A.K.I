import { useEffect, useState } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { CONFIG } from '../config'

interface ModelInfo {
  meshes: Array<{
    name: string
    morphTargets: string[]
  }>
  animations: Array<{
    name: string
    duration: number
  }>
  bones: string[]
  skeleton: {
    hasSkeleton: boolean
    jointCount: number
  }
}

function ModelDebugPanel() {
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [copied, setCopied] = useState(false)

  const gltf = useGLTF(CONFIG.MODEL_PATH, true)

  useEffect(() => {
    if (!gltf) return

    const meshes: ModelInfo['meshes'] = []
    const bones: Set<string> = new Set()
    let jointCount = 0
    let hasSkeleton = false

    gltf.scene.traverse((node) => {
      if ((node as THREE.SkinnedMesh).isSkinnedMesh) {
        const skinnedMesh = node as THREE.SkinnedMesh
        hasSkeleton = true
        
        if (skinnedMesh.skeleton) {
          skinnedMesh.skeleton.bones.forEach((bone) => {
            bones.add(bone.name)
          })
          jointCount = Math.max(jointCount, skinnedMesh.skeleton.bones.length)
        }
      }

      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh
        const morphTargets: string[] = []

        if (mesh.morphTargetDictionary) {
          morphTargets.push(...Object.keys(mesh.morphTargetDictionary))
        }

        if (morphTargets.length > 0 || mesh.name) {
          meshes.push({
            name: mesh.name || 'Unnamed',
            morphTargets
          })
        }
      }
    })

    const animations = gltf.animations.map(clip => ({
      name: clip.name,
      duration: clip.duration
    }))

    setInfo({
      meshes,
      animations,
      bones: Array.from(bones),
      skeleton: {
        hasSkeleton,
        jointCount
      }
    })
  }, [gltf])

  const copyToClipboard = () => {
    if (!info) return

    const report = `SAKI 3D Model Debug Report
========================================

SKELETON:
- Has skeleton: ${info.skeleton.hasSkeleton ? 'Yes' : 'No'}
- Joint count: ${info.skeleton.jointCount}

BONES (${info.bones.length}):
${info.bones.map(b => `  - ${b}`).join('\n') || '  None'}

ANIMATIONS (${info.animations.length}):
${info.animations.map(a => `  - "${a.name}" (${a.duration.toFixed(2)}s)`).join('\n') || '  None'}

MESHES & MORPH TARGETS:
${info.meshes.map(m => `
  Mesh: ${m.name}
  Morph Targets (${m.morphTargets.length}):
${m.morphTargets.map(mt => `    - ${mt}`).join('\n') || '    None'}
`).join('\n')}
`

    navigator.clipboard.writeText(report).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  if (!info) {
    return (
      <div style={{
        position: 'absolute',
        top: '84px',   // below the theme toggle; the left side is the chat panel
        right: '20px',
        background: 'rgba(0,0,0,0.8)',
        color: 'white',
        padding: '15px',
        borderRadius: '8px',
        fontFamily: 'monospace',
        fontSize: '12px'
      }}>
        Loading model info...
      </div>
    )
  }

  return (
    <div style={{
      position: 'absolute',
      top: '84px',   // below the theme toggle; the left side is the chat panel
      right: '20px',
      background: 'rgba(0,0,0,0.85)',
      color: 'white',
      padding: '15px',
      borderRadius: '8px',
      fontFamily: 'monospace',
      fontSize: '12px',
      maxWidth: '400px',
      maxHeight: '80vh',
      overflow: 'auto',
      backdropFilter: 'blur(10px)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 'bold' }}>🔍 Model Debug</h3>
        <button
          onClick={() => setCollapsed(!collapsed)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'white',
            cursor: 'pointer',
            fontSize: '16px'
          }}
        >
          {collapsed ? '▼' : '▲'}
        </button>
      </div>

      {!collapsed && (
        <>
          <div style={{ marginBottom: '15px' }}>
            <div style={{ color: '#888', marginBottom: '5px' }}>SKELETON</div>
            <div>Has skeleton: {info.skeleton.hasSkeleton ? '✓ Yes' : '✗ No'}</div>
            <div>Joints: {info.skeleton.jointCount}</div>
          </div>

          {info.bones.length > 0 && (
            <div style={{ marginBottom: '15px' }}>
              <div style={{ color: '#888', marginBottom: '5px' }}>BONES ({info.bones.length})</div>
              <div style={{ maxHeight: '150px', overflow: 'auto', fontSize: '11px' }}>
                {info.bones.map(bone => (
                  <div key={bone} style={{ 
                    padding: '2px 0',
                    color: /head|neck|eye|jaw|spine|shoulder|arm/i.test(bone) ? '#4af' : 'white'
                  }}>
                    • {bone}
                  </div>
                ))}
              </div>
            </div>
          )}

          {info.animations.length > 0 && (
            <div style={{ marginBottom: '15px' }}>
              <div style={{ color: '#888', marginBottom: '5px' }}>ANIMATIONS ({info.animations.length})</div>
              {info.animations.map(anim => (
                <div key={anim.name} style={{ fontSize: '11px' }}>
                  • {anim.name} ({anim.duration.toFixed(2)}s)
                </div>
              ))}
            </div>
          )}

          <div style={{ marginBottom: '15px' }}>
            <div style={{ color: '#888', marginBottom: '5px' }}>MORPH TARGETS</div>
            {info.meshes.filter(m => m.morphTargets.length > 0).map(mesh => (
              <div key={mesh.name} style={{ marginBottom: '10px' }}>
                <div style={{ color: '#4af', fontSize: '11px', marginBottom: '3px' }}>{mesh.name}</div>
                <div style={{ maxHeight: '100px', overflow: 'auto', fontSize: '10px', paddingLeft: '10px' }}>
                  {mesh.morphTargets.map(mt => (
                    <div key={mt} style={{
                      color: /mouth|jaw|viseme|aa|ee|ih|oh|ou/i.test(mt) ? '#f4a' : 
                             /blink|eye/i.test(mt) ? '#af4' :
                             /smile|happy|sad|angry|surprise|brow/i.test(mt) ? '#fa4' : 'white'
                    }}>
                      • {mt}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {info.meshes.filter(m => m.morphTargets.length > 0).length === 0 && (
              <div style={{ color: '#888', fontSize: '11px' }}>No morph targets found</div>
            )}
          </div>

          <button
            onClick={copyToClipboard}
            style={{
              width: '100%',
              padding: '8px',
              background: copied ? '#4a4' : 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '4px',
              color: 'white',
              cursor: 'pointer',
              fontSize: '12px',
              transition: 'all 0.2s'
            }}
          >
            {copied ? '✓ Copied!' : '📋 Copy Report'}
          </button>
        </>
      )}
    </div>
  )
}

export default ModelDebugPanel
