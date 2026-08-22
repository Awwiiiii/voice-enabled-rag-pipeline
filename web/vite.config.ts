import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/ui/', // matches app.py's app.mount("/ui", StaticFiles(directory="frontend"))
  build: {
    outDir: '../frontend', // npm run build writes straight into the folder app.py serves
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/query': 'http://localhost:8000',
      '/transcribe': 'http://localhost:8000',
      '/voice-query': 'http://localhost:8000',
      '/health': 'http://localhost:8000',
    },
  },
})
