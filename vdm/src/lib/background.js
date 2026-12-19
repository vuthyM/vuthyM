/* A picture behind the dots. You choose it; it is kept in this browser (never in your notes, never in the app's code). On your own server you can also
   put a picture on the shared shelf: it lives in the server's data folder (not in the app, not in the code repository) and shows up on every device that signs in.
   The blur is made once, when the picture is added, and the page just paints the finished image: a live blur over a big layer is what makes scrolling stutter. */
const DB = 'vdm-background', STORE = 'pics';
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };

let mem = [];                                         // used when this browser will not keep files (a private window)
const idb = () => new Promise((res, rej) => {
  if (typeof indexedDB === 'undefined') return rej(new Error('no storage'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => { d.close(); res(out && out.result !== undefined ? out.result : undefined); }; t.onerror = () => { d.close(); rej(t.error); }; }); };

export const list = async () => { try { return (await tx('readonly', s => s.getAll())) || []; } catch (e) { return mem; } };
const put = async rec => { try { await tx('readwrite', s => s.put(rec)); } catch (e) { mem = [...mem.filter(x => x.id !== rec.id), rec]; } };
export const remove = async id => { try { await tx('readwrite', s => s.delete(id)); } catch (e) { mem = mem.filter(x => x.id !== id); } if (lsGet('vdm:bg', '') === id) lsSet('vdm:bg', ''); };

/* a picture, softened and made smaller: about 1400 px wide, blurred, saved as a small file */
export async function bake(file, { width = 1400, blur = 16 } = {}) {
  const bmp = await createImageBitmap(file);
  const w = Math.min(width, bmp.width), h = Math.max(1, Math.round(bmp.height * w / bmp.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  if ('filter' in g) { g.filter = 'blur(' + Math.round(blur * w / 1400) + 'px)'; g.drawImage(bmp, -blur, -blur, w + 2 * blur, h + 2 * blur); }
  else {                                              // a browser with no canvas blur: shrink hard, then stretch back, which softens the same way
    const s = document.createElement('canvas'); s.width = Math.max(8, Math.round(w / 18)); s.height = Math.max(8, Math.round(h / 18));
    const sg = s.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(bmp, 0, 0, s.width, s.height); g.drawImage(s, 0, 0, w, h);
  }
  if (bmp.close) bmp.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', .82)) || await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
  if (!blob) throw new Error('This browser could not make the picture.');
  return blob;
}

let url = '';
const paint = async () => {
  const id = lsGet('vdm:bg', '');
  const root = document.documentElement;
  root.style.setProperty('--bg-dim', String(Math.min(.85, Math.max(0, +lsGet('vdm:bgdim', '.4')))));
  if (url) { URL.revokeObjectURL(url); url = ''; }
  const rec = id ? (await list()).find(x => x.id === id) : null;
  if (!rec) { root.classList.remove('bg-on'); root.style.removeProperty('--bg-img'); return false; }
  url = URL.createObjectURL(rec.blob);
  root.style.setProperty('--bg-img', 'url("' + url + '")'); root.classList.add('bg-on');
  return true;
};
export const apply = paint;
export const current = () => lsGet('vdm:bg', '');
export const choose = async id => { lsSet('vdm:bg', id || ''); await paint(); };
export const dim = () => +lsGet('vdm:bgdim', '.4');
export const setDim = v => { lsSet('vdm:bgdim', String(v)); document.documentElement.style.setProperty('--bg-dim', String(v)); };
export async function add(file) {
  if (!/^image\//.test(file.type)) throw new Error('That is not a picture.');
  if (file.size > 40 * 1024 * 1024) throw new Error('That picture is too big (40 MB at most).');
  const blob = await bake(file);
  const rec = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: String(file.name || 'Picture').replace(/\.[^.]+$/, '').slice(0, 60), blob, at: Date.now() };
  await put(rec); await choose(rec.id); return rec;
}


/* ---- the shared shelf on your own server (only when vdm is opened from it) ---- */
const srv = () => { const i = typeof window !== 'undefined' && window.__DMF_SERVER__; return i && i.hosted ? i : null; };            // the sign-in cookie does the asking
const call = (op, name, init = {}) => fetch('/api/' + op + '?path=' + encodeURIComponent(name || ''), Object.assign({}, init, { credentials: 'same-origin', headers: srv().token ? { 'X-DMF-Token': srv().token } : {} }));
export const canShare = () => !!srv();
const shelfName = rec => (rec.name.replace(/[^A-Za-z0-9 _().,+-]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[^A-Za-z0-9]+/, '').slice(0, 60) || 'Picture') + (rec.blob.type === 'image/jpeg' ? '.jpg' : '.webp');
export const prettyName = file => file.replace(/\.(webp|jpg|png)$/, '');
export async function sharedList() {
  if (!srv()) return [];
  try { const r = await call('art-list'); return r.ok ? await r.json() : []; } catch (e) { return []; }
}
export async function sharedBlob(file) { const r = await call('art-get', file); if (!r.ok) throw new Error('Could not get that picture from the server.'); return r.blob(); }
export async function share(rec) {
  const r = await call('art-put', shelfName(rec), { method: 'POST', body: rec.blob });
  if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch (e) { /* not JSON */ } throw new Error(m || 'The server would not take that picture.'); }
}
export async function unshare(file) { const r = await call('art-delete', file, { method: 'POST' }); if (!r.ok) throw new Error('The server would not remove that picture.'); await remove('srv:' + file); }
/* use a shared picture: fetched once, then kept in this browser like any other, so it also works offline */
export async function useShared(file) {
  const id = 'srv:' + file;
  if (!(await list()).some(x => x.id === id)) await put({ id, name: prettyName(file), blob: await sharedBlob(file), at: Date.now(), shared: true });
  await choose(id);
}
