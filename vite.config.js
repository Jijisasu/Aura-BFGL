import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  build: { chunkSizeWarningLimit: 900 },
  server: {
    // usare insieme a `wrangler dev --port 8787` per testare backend + frontend
    proxy: { '/api': { target: 'http://localhost:8787', ws: true, changeOrigin: true } },
  },
})
