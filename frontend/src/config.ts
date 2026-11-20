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
    BOTTOM_CROP: 0.3, // Show from upper legs up
    // Padding factor (1.2 = 20% padding around model)
    PADDING: 1.2,
  },
  
  // Controls
  CONTROLS: {
    ORBIT_ENABLED_DEFAULT: false, // OrbitControls off by default
  },

  // Screen space taken by the chat panel, so the avatar can be centred in
  // the free area. Keep in sync with .chat-panel in src/styles/chat.css.
  LAYOUT: {
    PANEL_SPACE_PX: 380,        // wide screens: panel width 360 + 20 margin, on the left
    NARROW_BREAKPOINT_PX: 700,  // at or below this width the panel docks at the bottom
    NARROW_PANEL_HEIGHT: 0.45,  // ...and takes 45% of the height (plus a 12px margin)
  },

  // Avatar behaviour
  AVATAR: {
    // Soft coloured light on SAKI's face: green = listening to you,
    // blue = thinking, warm = speaking. Set to false to turn it off.
    MOOD_LIGHT: true,
    // 1 = default subtle glow; 0.5 = fainter; 2 = stronger.
    MOOD_LIGHT_STRENGTH: 1,
  },

  // Python backend (src/api_server.py)
  BACKEND: {
    WS_URL: 'ws://127.0.0.1:8000/ws',
    // Reconnect delays after the connection drops: 1s, 2s, 4s ... capped at 10s
    RECONNECT_BASE_MS: 1000,
    RECONNECT_MAX_MS: 10000,
  },
} as const;
