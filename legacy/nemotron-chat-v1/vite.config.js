import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The backend only allows requests from port 5173 (CORS). If 5173 is busy,
    // fail with a clear error instead of silently moving to another port.
    strictPort: true,
  },
  build: {
    // Mermaid is large but only loaded when a diagram appears, so its
    // size warning during `npm run build` is expected and can be ignored.
    chunkSizeWarningLimit: 2000,
  },
})
