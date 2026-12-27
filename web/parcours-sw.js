// Retirer l’ancien cache public, y compris chez les utilisateurs déconnectés.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for (const key of await caches.keys()) {
      if (key.startsWith('golfin-parcours-')) await caches.delete(key)
    }
    await self.clients.claim()
    await self.registration.unregister()
  })())
})
