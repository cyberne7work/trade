import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'https://api.starknet.sepolia.extended.exchange',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '/api/v1') // Map /api -> /api/v1
      }
    }
  }
})
