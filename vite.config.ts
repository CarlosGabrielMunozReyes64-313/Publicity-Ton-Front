import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Backend Publicity-Ton-Back. Si VITE_API_URL está vacío, el frontend usa rutas relativas
  // (/api/...) y este proxy las reenvía al backend durante `npm run dev` y `npm run preview`.
  const target = (env.VITE_PROXY_TARGET || env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const proxy = {
    '/api': { target, changeOrigin: true },
    '/docs': { target, changeOrigin: true },
    '/openapi.json': { target, changeOrigin: true },
  }

  return {
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
  }
})
