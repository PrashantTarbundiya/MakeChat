import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  // Production env files are ignored by Git, so clean deployments need a public default.
  const { VITE_API_URL } = loadEnv(mode, root, 'VITE_API_URL')
  const apiUrl = VITE_API_URL?.trim() || 'https://makechat-uf23.onrender.com'

  const local = /^http:\/\/(localhost|127\.0\.0\.1):8000\/?$/.test(apiUrl)
  const headers = {
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  }
  return {
    server: {
      port: 5173,
      strictPort: true,
      headers,
      // Only connector attempts have a dotted state. Ordinary sign-in stays on GoogleCallback.
      proxy: local ? {
        '^/auth/google/callback\\?(?:[^&]*&)*state=mcx\\.[A-Za-z0-9_-]{43}(?:&|$)': {
          target: apiUrl.replace(/\/$/, ''),
          changeOrigin: true,
          rewrite: path => path.replace(/^\/auth\/google\/callback\?/, '/api/extensions/oauth/callback?'),
        },
      } : undefined,
    },
    preview: { headers },
    plugins: [react(), {
      name: 'makechat-local-readiness',
      apply: 'serve',
      configureServer(server) {
        if (!local) return
        // Vite stays available while the dev API restarts. No credentials are forwarded.
        server.middlewares.use('/__makechat_ready', async (_req, res) => {
          let status = 'offline'
          try {
            const response = await fetch('http://127.0.0.1:8000/health', { signal: AbortSignal.timeout(2500) })
            if (response.ok) status = (await response.json()).dbConnected === true ? 'ok' : 'connecting'
          } catch { /* No listener yet. */ }
          res.writeHead(200, { 'Content-Type':'application/json', 'Cache-Control':'no-store' })
          res.end(JSON.stringify({ status, dbConnected:status === 'ok' }))
        })
      },
    }],
    define: mode === 'production' ? {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl.replace(/\/+$/, '')),
    } : {},
    build: {
      rollupOptions: {
        output: {
          // Isolate stable drawing engines without moving their importers into the startup bundle.
          onlyExplicitManualChunks: true,
          manualChunks(id) {
            if (id.includes('/node_modules/zrender/')) return 'zrender'
            if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          },
        },
      },
    },
    // Keep late chart and math imports on the same optimized React runtime as the shell.
    optimizeDeps: {
      include: [
        'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime',
        'echarts-for-react', 'echarts-for-react/esm/core', 'echarts', 'echarts/core',
        'echarts/charts', 'echarts/components', 'echarts/features', 'echarts/renderers', 'katex',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(root, 'src'),
      },
    },
  }
})
