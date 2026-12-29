/* DM Forge service worker: lets DM Forge's page (/dmforge) open with no connection. The plain address (/) goes to vdm, which has a worker of its own.
   It keeps the last copy of the app page that the server sent while signed in, and hands it back when the server cannot
   be reached or is too slow (a few seconds). It never touches /api/ (notes are kept by the app itself) and never keeps the sign-in page. */
const CACHE = 'dmforge-shell-v1', PAGE = '/dmforge';
const WAIT_MS = 3500;
let lastStall = 0;     // when the server last failed to answer in time: for the next few seconds the other things the page needs do not wait their full turn

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), old = await cache.match('/');      // the page used to live at the plain address
  if (old) { if (!(await cache.match(PAGE))) await cache.put(PAGE, old); await cache.delete('/'); }
  await self.clients.claim();
})()));

/* The saved preferences run before the page draws. Online they come from the server; with no connection (or a very slow one) the last copy is used,
   and with none at all an empty script, so the page still opens. */
async function prefsScript(req) {
  const cache = await caches.open(CACHE);
  const network = (async () => {
    const res = await fetch(req);
    if (res.ok) await cache.put('/prefs.js', res.clone());
    return res;
  })();
  network.catch(() => {});
  const saved = await cache.match('/prefs.js');
  const empty = new Response('window.__DMF_PREFS__=null;', { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
  const wait = Date.now() - lastStall < 30000 ? 400 : 2500;
  return Promise.race([network, new Promise(done => setTimeout(() => { lastStall = Date.now(); done(saved || empty); }, wait))]).catch(() => { lastStall = Date.now(); return saved || empty; });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/prefs.js') { e.respondWith(prefsScript(req)); return; }
  if (req.mode !== 'navigate') return;
  if (url.pathname === '/') {      // no connection, or a slow one: on to vdm, which opens from its own saved copy
    const vdm = () => Response.redirect(new URL('/vdm' + url.search, self.location.origin), 302);
    e.respondWith(Promise.race([fetch(req), new Promise(done => setTimeout(() => done(vdm()), WAIT_MS))]).catch(vdm));
    return;
  }
  if (url.pathname !== PAGE && url.pathname !== PAGE + '/') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = (async () => {
      const res = await fetch(req);
      if (res.ok && res.headers.get('X-DMF-App') === '1') await cache.put(PAGE, res.clone());
      return res;
    })();
    network.catch(() => {});                       // the race below may already be over; do not report a late failure twice
    // A server that answers slowly (poor wifi, a relayed connection, a restart in progress) must not leave a blank page:
    // after a few seconds the saved copy is used, and the fresh one is still kept for next time.
    const saved = await cache.match(PAGE);
    if (!saved) return network;
    return Promise.race([network, new Promise(done => setTimeout(() => { lastStall = Date.now(); done(saved); }, WAIT_MS))]).catch(() => { lastStall = Date.now(); return saved; });
  })());
});
