/* vdm service worker: lets vdm open as an installed app, and open with no connection.
   It keeps the last copy of the vdm page that the server sent while signed in, and hands it back when the server cannot be reached or is
   slow to answer. It never touches /api/ (the app keeps its own copy of the notes) and never keeps the sign-in page. */
const CACHE = 'vdm-shell-v1';
const WAIT_MS = 3500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('vdm-shell-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/prefs.js') {                 // not used by vdm: never let it hold the page up
    e.respondWith(fetch(req).catch(() => new Response('window.__DMF_PREFS__=null;', { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } })));
    return;
  }
  if (req.mode !== 'navigate' || (url.pathname !== '/vdm' && url.pathname !== '/vdm/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = (async () => {
      const res = await fetch(req);
      if (res.ok && res.headers.get('X-DMF-App') === '1') await cache.put('/vdm', res.clone());
      return res;
    })();
    network.catch(() => {});
    const saved = await cache.match('/vdm');
    if (!saved) return network;
    return Promise.race([network, new Promise(done => setTimeout(() => done(saved), WAIT_MS))]).catch(() => saved);
  })());
});
