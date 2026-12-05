// Configuration for the 3D avatar scene
export const CONFIG = {
  // Model path (relative to public directory)
  // saki_rigged.glb = saki.glb + a 5-bone skeleton (made by tools/blender/rig_saki.py).
  // Switch back to '/models/saki.glb' for the original, unanimated model.
  MODEL_PATH: '/models/saki_rigged.glb',
  
  // Camera settings
  CAMERA: {
    FOV: 50,
    NEAR: 0.1,
    FAR: 1000,
    // Position is computed dynamically based on model bounds
  },
  
  // Lighting
  LIGHTING: {
    AMBIENT_INTENSITY: 0.4,
    KEY_LIGHT_INTENSITY: 1.2,
    FILL_LIGHT_INTENSITY: 0.6,
    RIM_LIGHT_INTENSITY: 0.8,
  },
  
  // Model framing
  FRAMING: {
    // What portion of the model to show (0 = feet, 0.5 = waist, 1 = head only)
    BOTTOM_CROP: 0, // Full body, standing on the glowing floor ring (was 0.3: from the upper legs up)
    // Padding factor (1.2 = 20% padding around model)
    PADDING: 1.2,
  },
  
  // Controls
  CONTROLS: {
    ORBIT_ENABLED_DEFAULT: false, // OrbitControls off by default
  },

  // Avatar behaviour
  AVATAR: {
    // SAKI as a VRM avatar (made in VRoid Studio), see components/VrmModel.tsx.
    // false, or a missing/broken file, = the old rigged GLB (MODEL_PATH).
    USE_VRM: true,
    VRM_PATH: '/models/saki.vrm',
    // Soft coloured light on SAKI's face: green = listening to you,
    // blue = thinking, warm = speaking. Default for the dashboard switch
    // (Environment → Display), which remembers your choice per browser.
    MOOD_LIGHT: true,
    // 1 = default subtle glow; 0.5 = fainter; 2 = stronger.
    MOOD_LIGHT_STRENGTH: 1,
    // Blinking eyes (shader) + mouth that opens while she speaks (a real
    // mouth in saki_rigged.glb; see components/faceOverlay.ts). Default for
    // the dashboard switch (Environment → Display).
    FACE_ANIMATION: true,
  },

  // Python backend (src/api_server.py)
  BACKEND: {
    // On this PC: straight to the backend. On a phone (via Tailscale, https):
    // the same address the page came from, path /ws, which Tailscale forwards
    // to the backend's "phone door" (paired devices only).
    // (http pages, e.g. http://100.x.y.z:8080 via Tailscale, use ws://; https use wss://)
    WS_URL: ['localhost', '127.0.0.1'].includes(window.location.hostname)
      ? 'ws://127.0.0.1:8000/ws'
      : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`,
    // Reconnect delays after the connection drops: 1s, 2s, 4s ... capped at 10s
    RECONNECT_BASE_MS: 1000,
    RECONNECT_MAX_MS: 10000,
  },
} as const;
