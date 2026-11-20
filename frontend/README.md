# SAKI 3D Avatar Frontend

Full-screen 3D avatar visualization for SAKI using React, Three.js, and React Three Fiber.

## Features

- **Full-screen 3D rendering** (100vw × 100vh canvas)
- **Auto-framing** with configurable bottom crop for optimal character presentation
- **OrbitControls** with toggle support (press 'O' to enable/disable)
- **Debug panel** (press 'D' to show/hide) displaying:
  - Model statistics (vertices, materials, textures)
  - Skeleton/bone hierarchy
  - Animation clips
  - Morph targets (blendshapes)
- **Professional lighting** setup (ambient + hemisphere + 3-point directional)
- **ACESFilmic tone mapping** for cinematic rendering
- **sRGB color space** for accurate color reproduction

## Tech Stack

- **React** 18.3.1
- **TypeScript** 5.7.3
- **Vite** 6.0.5
- **Three.js** 0.170.0
- **@react-three/fiber** 8.17.10
- **@react-three/drei** 9.117.3
- **@gltf-transform/core** 4.0.8 (for model inspection)

## Installation

```bash
# Install dependencies
npm install
```

## Usage

### Development Server

```bash
# Start development server with hot reload
npm run dev
```

The app will be available at `http://localhost:5173`

### Build for Production

```bash
# Create optimized production build
npm run build

# Preview production build locally
npm run preview
```

### Model Inspection

```bash
# Generate detailed model capabilities report
npm run inspect-model
```

This creates `model-report.json` with:
- Scene/mesh/material/texture counts
- Skeleton and bone hierarchy
- Animation clips with durations and channels
- Morph targets (blendshapes) for facial expressions/lip sync
- Capability flags (animations, skeleton, morph targets, lip sync support)

## Controls

- **Mouse drag**: Rotate camera (when OrbitControls enabled)
- **Mouse wheel**: Zoom in/out (when OrbitControls enabled)
- **Right-click drag**: Pan camera (when OrbitControls enabled)
- **O key**: Toggle OrbitControls on/off
- **D key**: Toggle debug panel on/off

## Configuration

Edit `src/config.ts` to customize:

```typescript
export const MODEL_CONFIG = {
  path: '/models/saki.glb',        // Path to GLB model
  scale: 1.0,                       // Model scale multiplier
  position: [0, 0, 0],              // Model position [x, y, z]
  rotation: [0, 0, 0],              // Model rotation [x, y, z]
};

export const CAMERA_CONFIG = {
  fov: 50,                          // Field of view (degrees)
  near: 0.1,                        // Near clipping plane
  far: 1000,                        // Far clipping plane
  initialPosition: [0, 1.5, 3],    // Initial camera position
};

export const FRAMING_CONFIG = {
  PADDING_FACTOR: 1.2,              // Extra space around model (1.0 = tight fit)
  BOTTOM_CROP: 0.3,                 // Crop bottom (0.3 = show from upper legs up)
  MIN_DISTANCE: 1.5,                // Minimum camera distance
  MAX_DISTANCE: 10,                 // Maximum camera distance
};
```

## Project Structure

```
frontend/
├── public/
│   └── models/
│       └── saki.glb              # SAKI 3D model
├── scripts/
│   └── inspect-glb.mjs           # Model inspection script
├── src/
│   ├── components/
│   │   ├── AvatarScene.tsx       # Main 3D scene component
│   │   ├── ErrorBoundary.tsx     # Error handling wrapper
│   │   ├── ModelDebugPanel.tsx   # Debug overlay panel
│   │   └── SakiModel.tsx         # SAKI model loader with auto-framing
│   ├── App.tsx                   # Root component
│   ├── config.ts                 # Configuration constants
│   ├── index.css                 # Global styles
│   ├── main.tsx                  # Entry point
│   └── vite-env.d.ts             # TypeScript declarations
├── index.html                    # HTML template
├── package.json                  # Dependencies and scripts
├── tsconfig.json                 # TypeScript config
├── tsconfig.node.json            # TypeScript config for Node
└── vite.config.ts                # Vite config
```

## Troubleshooting

### Model not loading

1. Check that `public/models/saki.glb` exists
2. Verify model path in `src/config.ts` matches actual file location
3. Open browser console (F12) for error messages
4. Run `npm run inspect-model` to verify model is valid

### Performance issues

1. Check model vertex count with `npm run inspect-model`
2. Reduce `CAMERA_CONFIG.fov` in `src/config.ts` for better performance
3. Disable shadows if present (not implemented in current version)
4. Consider model optimization if vertex count > 100k

### Camera issues

1. Press 'O' to ensure OrbitControls are enabled
2. Adjust `FRAMING_CONFIG` values in `src/config.ts`
3. Try resetting camera by reloading the page
4. Check that model has valid bounding box (run `npm run inspect-model`)

## Integration with Python Backend

This frontend is currently standalone. Future integration points:

- **WebSocket connection** for real-time communication
- **Animation triggers** based on conversation state
- **Lip sync** using morph targets (if available in model)
- **Emotion system** using facial expression blendshapes

## License

Part of the SAKI project.
