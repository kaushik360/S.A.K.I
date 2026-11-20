import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Fail loudly instead of silently moving to 5174: the Python backend
    // only accepts WebSocket connections from port 5173 (ALLOWED_ORIGINS).
    strictPort: true
  },
  build: {
    outDir: 'dist'
  }
})
