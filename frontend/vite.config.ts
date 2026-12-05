import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Listen on IPv4 localhost explicitly. Plain "localhost" can mean only
    // IPv6 (::1) on Windows, and Tailscale forwards to 127.0.0.1 (IPv4).
    host: '127.0.0.1',
    // Fail loudly instead of silently moving to 5174: the Python backend
    // only accepts WebSocket connections from port 5173 (ALLOWED_ORIGINS).
    strictPort: true,
    // Phone access: Tailscale serves this dashboard at https://<pc>.<tailnet>.ts.net.
    // Vite refuses unknown host names, so allow Tailscale's (it still only
    // listens on this PC; only Tailscale on this PC can forward to it).
    allowedHosts: ['.ts.net'],
    // Phone by IP (http://100.x.y.z:8080, Tailscale TCP forwarding, no DNS needed):
    // pass /ws on to the backend's phone door, which accepts paired devices only.
    // (This PC's own browser connects to ws://127.0.0.1:8000 directly, not via here.)
    proxy: {
      '/ws': { target: 'http://127.0.0.1:8100', ws: true },
    },
  },
  build: {
    outDir: 'dist'
  }
})
