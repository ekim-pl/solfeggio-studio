import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { app } from './app.js'
app.use('*', serveStatic({ root: './dist/client' }))
serve({ fetch: app.fetch, hostname: '0.0.0.0', port: Number(process.env.PORT ?? 8080) }, (info) =>
  console.log('Solfeggio http://localhost:' + info.port),
)
