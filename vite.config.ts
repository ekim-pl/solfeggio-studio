import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { getRequestListener } from '@hono/node-server'
import { app } from './api/app.js'

export default defineConfig({
  build: { outDir: 'dist/client', license: { fileName: 'third-party-licenses.md' } },
  plugins: [
    tailwindcss(),
    {
      name: 'hono-api',
      configureServer(server) {
        const handle = getRequestListener(app.fetch)
        server.middlewares.use((req, res, next) => {
          if (req.url === '/healthz' || req.url?.startsWith('/api/')) return handle(req, res)
          next()
        })
      },
    },
  ],
})
