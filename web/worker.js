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
  if (url.pathname === '/' && req.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      return (await cache.match(url.pathname)) || fetch(req)
    })(),
  )
})
