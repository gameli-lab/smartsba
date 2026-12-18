'use strict'

const CACHE_NAME = 'smartsba-pwa-v3'
const CACHE_PREFIX = 'smartsba-pwa-'
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_URL))
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting())
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      )
    ).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.mode !== 'navigate') return

  const requestUrl = new URL(request.url)
  if (requestUrl.origin !== self.location.origin) return

  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME)
      const offlinePage = await cache.match(OFFLINE_URL)
      if (offlinePage) {
        const route = `${requestUrl.pathname}${requestUrl.search}`
        const encodedRoute = encodeURIComponent(route)
        const html = (await offlinePage.text()).replace('__SMARTSBA_OFFLINE_ROUTE__', encodedRoute)
        return new Response(html, {
          status: 200,
          headers: offlinePage.headers,
        })
      }
      return new Response('SmartSBA is offline. Reconnect and try again.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    })
  )
})
