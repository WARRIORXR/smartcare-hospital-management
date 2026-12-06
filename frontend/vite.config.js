import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Standalone Vite server (from frontend/): proxies the API to the local
// Cloudflare dev server started with `npm run dev` at the repo root.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8788',
        changeOrigin: true,
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Pages load on demand (see App.jsx). The small modules several pages
        // share would otherwise each become a file of their own.
        codeSplitting: {
          groups: [
            {
              name: 'icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              minShareCount: 2,
            },
            {
              name: 'shared',
              test: /src[\\/](components|hooks|utils|services)[\\/]/,
              minShareCount: 2,
            },
          ],
        },
      },
    },
  },
})
