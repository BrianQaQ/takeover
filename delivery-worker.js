/* Clear legacy Flash-shell Service Worker caches so modern builds always load fresh. */
'use strict';
const VERSION='2b1897cd733875a9';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    await caches.delete(name);
  }
  await self.clients.claim();
  try { await self.registration.unregister(); } catch {}
})()));
self.addEventListener('fetch', () => {});
