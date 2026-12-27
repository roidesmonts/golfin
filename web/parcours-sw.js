const cacheName = 'golfin-parcours-v2'
const files = ['/parcours','/static/style.css?v=7','/static/course.svg',
  '/static/ploermel.js','/static/parcours.js','/static/parcours.css','/static/leaflet/leaflet.js','/static/leaflet/leaflet.css']
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(path =>
    new Request(path,{cache:'reload'})))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for (const key of await caches.keys()) {
      if (key.startsWith('golfin-parcours-') && key!==cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (url.origin!==self.location.origin || !files.includes(url.pathname+url.search)) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(event.request)) || fetch(event.request)))
})
