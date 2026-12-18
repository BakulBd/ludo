// Only the public game shell belongs in Cache Storage. Never cache seats, invites, API or admin responses.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(shell)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('orbit-shell-') && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || !shell.includes(url.pathname)) return
  const entry = url.pathname === '/' || url.pathname === '/bn'
  if (entry && req.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      // Prefer the latest release on a fresh visit. Keep an in-progress match
      // running, and let offline players open the installed version immediately.
      const saved = await cache.match(url.pathname)
      if (entry && saved) {
        if (self.navigator.onLine === false) return saved
        try {
          const fresh = await Promise.race([
            fetch(req),
            new Promise((resolve) => setTimeout(() => resolve(saved), 2200)),
          ])
          return fresh.ok ? fresh : saved
        } catch {
          return saved
        }
      }
      return saved || fetch(req)
    })(),
  )
})
