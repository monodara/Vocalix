import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// During development the API is proxied so the browser talks to one origin.
// Production: `npm run build` + serve the files next to the FastAPI app.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
