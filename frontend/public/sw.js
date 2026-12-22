/* Network first for static resources. Keep account pages, match state,
 * API calls and partial audio responses out of the shared cache. */
const CACHE = 'quickcric-v2'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('quickcric-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Only cache same-origin static resources.
  if (url.origin !== self.location.origin) return
  if (!['/_next/static/', '/icons/', '/arena/', '/commentary/'].some(p => url.pathname.startsWith(p))) return
  if (request.headers.has('range')) return

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && (response.type === 'basic' || response.type === 'default')) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {})
        }
        return response
      })
      .catch(() => caches.match(request).then(hit => hit ?? Response.error()))
  )
})
