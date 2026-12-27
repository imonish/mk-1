import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The 3D scene and mermaid are loaded with dynamic import(), so Vite
// automatically splits them into separate files that load on demand.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Send /api/... to the FastAPI backend, so the site and the API share one
  // address and the login cookie just works (no CORS setup needed).
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },
});
