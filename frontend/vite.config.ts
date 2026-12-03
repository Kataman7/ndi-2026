import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Build goes straight into the Go backend, which embeds it in the binary.
// In dev, API + MCP calls are proxied to the Go server on :8080.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../backend/web/dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
      '/mcp': 'http://localhost:8080',
    },
  },
})
