import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  // Production env files are ignored by Git, so clean deployments need a public default.
  const { VITE_API_URL } = loadEnv(mode, root, 'VITE_API_URL')
  const apiUrl = VITE_API_URL?.trim() || 'https://makechat-uf23.onrender.com'

  return {
    plugins: [react()],
    define: mode === 'production' ? {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl.replace(/\/+$/, '')),
    } : {},
    resolve: {
      alias: {
        '@': path.resolve(root, 'src'),
      },
    },
  }
})
