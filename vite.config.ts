import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // dev: te same ścieżki co na Vercelu (vercel.json rewrites)
    proxy: {
      '/api/epg': { target: 'https://epg.itvt.xyz', changeOrigin: true },
      '/api/channels': { target: 'https://api.itvt.xyz', changeOrigin: true },
      '/api/vod': { target: 'https://api.itvt.xyz', changeOrigin: true },
      '/api/thumb': { target: 'https://api.itvt.xyz', changeOrigin: true },
    },
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 600 },
  test: { environment: 'node' },
})
