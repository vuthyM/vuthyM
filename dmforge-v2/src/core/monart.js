/* Pictures for monsters. You attach your own picture to any monster in the library; a creature with no picture of its own shows a
   drawn silhouette for its type (see silhouettes.js). Nothing here is shipped with the app: the pictures live on your own server
   (its "monster-art" folder) when you are signed in to one, otherwise in this browser. They never go in the code repository.

   A picture is named after the monster's key ("srd:goblin" -> "srd-goblin.webp"), one per monster, and is shrunk to 640 px on its
   long side before it is stored, so a whole bestiary stays small. */

export const MAX_SIDE = 640;
export const MAX_IN = 30 * 1024 * 1024;

/* the file name for a monster: short, lower case, letters, digits and dashes only */
export function picKey(monsterKey) {
  const s = String(monsterKey || '').toLowerCase().replace(/^note:/, 'note-').replace(/\.md$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!s) return '';
  if (s.length <= 72) return s;
  let h = 5381;                                            // a long path keeps its start, and a short fingerprint of the whole
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return s.slice(0, 64) + '-' + h.toString(36).slice(0, 7);
}

/* a picked file as a small WebP (or JPEG where the browser cannot make WebP) */
export async function shrink(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('That is not a picture.');
  if (file.size > MAX_IN) throw new Error('That picture is too big (30 MB at most).');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('Could not read that picture. Try a JPEG, PNG or WebP.'); }
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise(r => cv.toBlob(r, 'image/webp', 0.86));
  if (blob && blob.type === 'image/webp') return blob;
  const jpg = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
  if (!jpg) throw new Error('Could not shrink that picture.');
  return jpg;
}
const extOf = blob => (blob.type === 'image/jpeg' ? '.jpg' : blob.type === 'image/png' ? '.png' : '.webp');

/* ---------- where they are kept ---------- */
/* your server, when there is one (the same shelf idea as vdm's backgrounds) */
function serverStore(vault) {
  return {
    async list() { return (await (await vault._call('mon-list', '')).json()).map(x => x.name); },
    async get(file) { return (await vault._call('mon-get', file)).blob(); },
    async put(file, blob) { await vault._call('mon-put', file, { method: 'POST', body: blob }); },
    async del(file) { await vault._call('mon-delete', file, { method: 'POST' }); },
  };
}
/* otherwise this browser */
const DB = 'dmforge-monart';
const idb = () => new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pics');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => { const db = await idb(); return new Promise((ok, no) => { const t = db.transaction('pics', mode); const rq = fn(t.objectStore('pics')); t.oncomplete = () => { db.close(); ok(rq && rq.result); }; t.onerror = () => { db.close(); no(t.error); }; }); };
const localStore = {
  list: () => tx('readonly', s => s.getAllKeys()),
  get: file => tx('readonly', s => s.get(file)).then(b => { if (!b) throw new Error('missing'); return b; }),
  put: (file, blob) => tx('readwrite', s => s.put(blob, file)),
  del: file => tx('readwrite', s => s.delete(file)),
};

/* ---------- the shelf as the app sees it ---------- */
const state = { vault: undefined, files: null, urls: new Map(), loading: null, subs: new Set() };
const store = vault => (vault && vault.hosted && typeof vault._call === 'function' ? serverStore(vault) : localStore);
const tell = () => state.subs.forEach(f => { try { f(); } catch (e) { /* a listener must not break the shelf */ } });
export const onPics = f => { state.subs.add(f); return () => state.subs.delete(f); };
export const where = vault => (vault && vault.hosted ? 'your server' : 'this browser');

/* which pictures exist: a map of pic key -> file name. Read once per vault, then kept up to date by put/remove */
export function load(vault) {
  if (state.vault !== vault) { state.vault = vault; state.files = null; state.loading = null; state.urls.forEach(u => URL.revokeObjectURL(u)); state.urls.clear(); }
  if (state.files) return Promise.resolve(state.files);
  if (!state.loading) {
    state.loading = store(vault).list().then(names => {
      state.files = new Map((names || []).map(n => [String(n).replace(/\.(webp|jpg|png)$/, ''), String(n)]));
      tell(); return state.files;
    }).catch(() => { state.files = new Map(); state.loading = null; return state.files; });
  }
  return state.loading;
}
export const peek = monsterKey => (state.files ? state.files.get(picKey(monsterKey)) || null : null);

/* the picture's address (an object URL kept until the vault changes), or '' when the monster has none */
export async function urlFor(vault, monsterKey) {
  const files = await load(vault);
  const file = files.get(picKey(monsterKey));
  if (!file) return '';
  if (state.urls.has(file)) return state.urls.get(file);
  try {
    const u = URL.createObjectURL(await store(vault).get(file));
    state.urls.set(file, u); return u;
  } catch (e) { return ''; }
}

export async function put(vault, monsterKey, source) {
  const k = picKey(monsterKey);
  if (!k) throw new Error('This monster cannot have a picture.');
  const blob = await shrink(source);
  await load(vault);
  const file = k + extOf(blob);
  const old = state.files.get(k);
  await store(vault).put(file, blob);
  if (old && old !== file) { try { await store(vault).del(old); } catch (e) { /* the new one is saved */ } }
  if (old && state.urls.has(old)) { URL.revokeObjectURL(state.urls.get(old)); state.urls.delete(old); }
  state.files.set(k, file);
  tell();
  return file;
}

export async function remove(vault, monsterKey) {
  const k = picKey(monsterKey);
  await load(vault);
  const file = state.files.get(k);
  if (!file) return;
  await store(vault).del(file);
  if (state.urls.has(file)) { URL.revokeObjectURL(state.urls.get(file)); state.urls.delete(file); }
  state.files.delete(k);
  tell();
}

/* for tests: forget everything remembered */
export function reset() { state.vault = undefined; state.files = null; state.loading = null; state.urls.forEach(u => URL.revokeObjectURL(u)); state.urls.clear(); }
