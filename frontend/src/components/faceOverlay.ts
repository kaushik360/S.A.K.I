import { Color, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector2, Vector3 } from 'three'
import { FACE } from './faceLandmarks'
import type { AvatarSignals } from '../types/avatar'

/**
 * Face animation: blinking eyes + a talking mouth.
 *
 * EYES - the eyes are only painted on the texture, so blinking is drawn by a
 * few lines added to the model's shader (the small program the graphics card
 * runs for every pixel): a skin-coloured eyelid slides down over each eye,
 * with a dark lash line at its edge.
 *
 * MOUTH - a REAL mouth in the 3D model (made by tools/blender/rig_saki.py):
 * the surface is cut along the painted smile, a dark mouth interior with a
 * tongue sits behind the cut, and a shape key ("morph target") called
 * "mouthOpen" moves the lower lip and chin down. Here we only set how far
 * it's open (0..1) from the loudness of her voice.
 *
 * (Earlier versions painted a mouth over the face with the shader; however
 * it was drawn, it looked like a picture stuck on top of the painted smile.)
 */

// Eyes: a little bigger than the measured outlines so the painted iris and
// lashes are fully covered when the eye closes.
const EYE_COVER = 1.15

// Mouth: voice loudness -> how far the shape key opens (normal speech ~0.5-0.8).
const MOUTH_VOICE_GAIN = 1.5
const MOUTH_MORPH = 'mouthOpen'

// Bump when the shader or its uniforms change (Vite hot-reload keeps the cached model).
const OVERLAY_VERSION = 'saki-blink-v1'

const VERTEX_DECLARATIONS = /* glsl */ `
varying vec3 vRestPos;
`

// "position" is the vertex in the model's rest pose (before bones move it),
// so the eyelids stay glued to the face when the head turns.
const VERTEX_BODY = /* glsl */ `
#include <begin_vertex>
vRestPos = position;
`

const FRAGMENT_DECLARATIONS = /* glsl */ `
varying vec3 vRestPos;
uniform float uBlink;          // 0 open .. 1 closed
uniform vec3 uEyeCenter[2];
uniform vec2 uEyeRadius[2];
uniform vec3 uSkin;
uniform vec3 uLash;

// Soft edge: 1 inside (d < 0), 0 outside, blended over ~1 screen pixel (no jaggies).
float inside(float d) {
  float w = fwidth(d) * 0.75;
  return 1.0 - smoothstep(-w, w, d);
}

vec3 eyelid(vec3 col, vec3 p, vec3 c, vec2 r) {
  if (uBlink <= 0.001 || abs(p.z - c.z) > 0.012) return col;   // not this eye (e.g. hair in front)
  vec2 q = (p.xy - c.xy) / r;                                     // ellipse space: |q| < 1 inside
  // Soft rim: the eyelid fades into the surrounding skin over the outer 20%,
  // so no hard oval outline is visible.
  float shape = 1.0 - smoothstep(0.8, 1.0, length(q));
  // Lid edge moves from the top (open) down to a gentle U-curve (closed).
  float edge = 1.0 - uBlink * (1.6 + 0.3 * (1.0 - q.x * q.x));
  float lid = inside(edge - q.y) * shape;                         // above the edge = eyelid skin
  float line = inside(abs(q.y - edge) - 0.11) * inside(length(q * vec2(0.95, 1.0)) - 1.0);
  col = mix(col, uSkin, lid);
  return mix(col, uLash, line * smoothstep(0.05, 0.25, uBlink));
}
`

const FRAGMENT_BODY = /* glsl */ `
#include <map_fragment>
diffuseColor.rgb = eyelid(diffuseColor.rgb, vRestPos, uEyeCenter[0], uEyeRadius[0]);
diffuseColor.rgb = eyelid(diffuseColor.rgb, vRestPos, uEyeCenter[1], uEyeRadius[1]);
`

/** Colour in shader (linear) units from sRGB 0..1 values. */
const srgb = (c: readonly number[]) => new Color().setRGB(c[0], c[1], c[2], SRGBColorSpace)

/** Add the blink shader to the skin material. Safe to call twice (React StrictMode). */
function installBlink(mesh: Mesh): { uBlink: { value: number } } {
  const material = mesh.material as MeshStandardMaterial
  if (material.userData[OVERLAY_VERSION]) return material.userData[OVERLAY_VERSION]

  const uniforms = {
    uBlink: { value: 0 },
    uEyeCenter: { value: FACE.eyes.map(e => new Vector3(...e.center)) },
    uEyeRadius: { value: FACE.eyes.map(e => new Vector2(e.radius[0] * EYE_COVER, e.radius[1] * EYE_COVER)) },
    uSkin: { value: srgb(FACE.skin) },
    uLash: { value: srgb([0.18, 0.1, 0.1]) },
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = VERTEX_DECLARATIONS + shader.vertexShader
      .replace('#include <begin_vertex>', VERTEX_BODY)
    shader.fragmentShader = FRAGMENT_DECLARATIONS + shader.fragmentShader
      .replace('#include <map_fragment>', FRAGMENT_BODY)
  }
  material.customProgramCacheKey = () => OVERLAY_VERSION
  material.needsUpdate = true
  material.userData[OVERLAY_VERSION] = uniforms
  return uniforms
}

/** A mesh's shape-key slot for "mouthOpen", if it has one. */
interface MouthTarget { mesh: Mesh; index: number }

/** Drives blinking and the mouth every frame. */
export class FaceAnimator {
  private blinkUniforms: { uBlink: { value: number } } | null = null
  private mouthTargets: MouthTarget[] = []
  private nextBlink = 2
  private blinkStart = -1
  private doubleBlink = false
  private mouth = 0
  private lastState: AvatarSignals['sakiState'] = 'idle'

  constructor(root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      // The skin is the part with the texture; the mouth interior has none.
      if (!this.blinkUniforms && (mesh.material as MeshStandardMaterial)?.map) {
        this.blinkUniforms = installBlink(mesh)
      }
      // The model is split into one mesh per material (skin, mouth inside,
      // tongue); every part carries the same "mouthOpen" shape key.
      const index = mesh.morphTargetDictionary?.[MOUTH_MORPH]
      if (index !== undefined) this.mouthTargets.push({ mesh, index })
    })
    if (this.mouthTargets.length === 0) {
      console.warn(`Model has no "${MOUTH_MORPH}" shape key: the mouth won't move`)
    }
  }

  /** Face animation switched off: eyes open, mouth closed. */
  rest() {
    if (this.blinkUniforms) this.blinkUniforms.uBlink.value = 0
    this.mouth = 0
    for (const { mesh, index } of this.mouthTargets) {
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = 0
    }
  }

  update(t: number, dt: number, s: AvatarSignals) {
    const ease = (rate: number) => 1 - Math.exp(-dt * rate)

    // --- Blinking: every 2.5-6 s, sometimes twice; also when she starts thinking.
    if (s.sakiState === 'thinking' && this.lastState !== 'thinking') this.nextBlink = t
    this.lastState = s.sakiState

    if (this.blinkStart < 0 && t >= this.nextBlink) {
      this.blinkStart = t
      this.doubleBlink = Math.random() < 0.2
    }
    let blink = 0
    if (this.blinkStart >= 0) {
      const e = t - this.blinkStart
      // close fast (70 ms), open a bit slower (110 ms)
      blink = e < 0.07 ? e / 0.07 : Math.max(0, 1 - (e - 0.07) / 0.11)
      if (e >= 0.18) {
        this.blinkStart = -1
        this.nextBlink = this.doubleBlink ? t + 0.12 : t + 2.5 + Math.random() * 3.5
        this.doubleBlink = false
      }
    }
    if (this.blinkUniforms) this.blinkUniforms.uBlink.value = blink

    // --- Mouth: follows the loudness of her voice (opens fast, closes a bit slower).
    const raw = s.speaking ? Math.min(1, s.getSpeechLevel() * MOUTH_VOICE_GAIN) : 0
    this.mouth += (raw - this.mouth) * ease(raw > this.mouth ? 30 : 14)
    const open = this.mouth < 0.02 ? 0 : this.mouth
    for (const { mesh, index } of this.mouthTargets) {
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = open
    }
  }
}
