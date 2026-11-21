/**
 * Where SAKI's painted eyes are, in the model's own coordinates
 * (metres; Y up, face toward +Z; same for saki.glb and saki_rigged.glb).
 * Used by the blink shader in faceOverlay.ts.
 *
 * Measured by tools/blender/face_landmarks.py (it prints a LANDMARKS line).
 * Re-run that script and update these numbers if the model ever changes.
 * (The mouth's measurements live in tools/blender/rig_saki.py, which builds
 * the real mouth into the model.)
 *
 * "left"/"right" are as seen by the viewer.
 */
export const FACE = {
  eyes: [
    { center: [-0.044, 0.371, 0.069], radius: [0.0165, 0.012] },   // left
    { center: [0.0308, 0.371, 0.0688], radius: [0.0168, 0.012] },  // right
  ],
  // Skin between the eyes (sRGB 0..1), used to paint the closed eyelid.
  skin: [0.992, 0.941, 0.824],
} as const
