// The Pages build prepends config with a version and the exact Vite asset list.
const base = self.registration.scope
const prefix = 'solfeggio-studio:' + base + ':'
const current = prefix + config.version
const encoder = prefix + 'encoder'
const url = (path) => new URL(path, base).href
const assets = new Set(config.shell.map(url))
const wasm = url(config.wasm)

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      await cache.addAll([...assets].map((src) => new Request(src, { cache: 'reload' })))
      // Keep MP3 available across encoder upgrades for users who already saved it.
      const mp3 = await caches.open(encoder)
      if ((await mp3.keys()).length && !(await mp3.match(wasm))) await mp3.add(wasm)
    })(),
  )
})

// Allow active sessions to finish on their original version before cleaning up.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current && key !== encoder) await caches.delete(key)
      }
      const mp3 = await caches.open(encoder)
      for (const request of await mp3.keys()) {
        if (request.url !== wasm) await mp3.delete(request)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const target = new URL(request.url)
  if (request.mode === 'navigate') target.search = ''
  const key = target.href === base ? url('index.html') : target.href
  if (assets.has(key)) {
    event.respondWith(caches.match(key, { cacheName: current }).then((hit) => hit || fetch(request)))
  } else if (key === wasm) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(encoder)
        const hit = await cache.match(wasm)
        if (hit) return hit
        const response = await fetch(request)
        if (response.ok) {
          try {
            await cache.put(wasm, response.clone())
            for (const client of await self.clients.matchAll()) client.postMessage('mp3-ready')
          } catch {
            // A full cache must not prevent online encoding.
          }
        }
        return response
      })(),
    )
  }
})

self.addEventListener('message', (event) => {
  if (!event.ports[0]) return
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(encoder)
        if (event.data === 'save-mp3' && !(await cache.match(wasm))) await cache.add(wasm)
        event.ports[0].postMessage((await cache.match(wasm)) ? 'full' : 'basic')
      } catch {
        event.ports[0].postMessage('error')
      }
    })(),
  )
})
