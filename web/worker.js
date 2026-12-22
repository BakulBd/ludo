const lite = new URL(self.location.href).searchParams.get('lite') === '1'
const cacheKey = version + (lite ? '-lite' : '')
const offline = lite ? shell.filter((path) => !/^\/assets\/(studio|scene|dice)-/.test(path)) : shell
// Only the public game shell belongs in Cache Storage. Never cache seats, invites, API or admin responses.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheKey).then((cache) => cache.addAll(offline)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('orbit-shell-') && key !== cacheKey) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || !offline.includes(url.pathname)) return
  const entry = url.pathname === '/'
  if (entry && req.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheKey)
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
// "It's your turn" brings the open match back to the front.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((tabs) => (tabs[0] ? tabs[0].focus() : self.clients.openWindow('/'))),
  )
})
