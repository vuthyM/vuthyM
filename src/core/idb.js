/* Tiny key-value store on IndexedDB. Every call fails soft: if storage is
   unavailable the app still works, it just can't remember things. */
const DB = 'dmforge', STORE = 'kv';

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function run(mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); res(req && req.result); };
    tx.onerror = () => { db.close(); rej(tx.error); };
    tx.onabort = () => { db.close(); rej(tx.error); };
  }));
}
/* the app's preference sync (ui/prefs.js) plugs in here: how a campaign's folders are sorted into categories ("mapping|…") is a preference, so it
   is queued for the server when it is saved, and when this browser has none the server's copy is used */
export const prefsBridge = { queue: null, read: null };
const isMapping = k => typeof k === 'string' && k.startsWith('mapping|');
export async function idbGet(k) {
  let v;
  try { v = await run('readonly', s => s.get(k)); } catch (e) { v = undefined; }
  if (v === undefined && isMapping(k) && prefsBridge.read) {
    const r = prefsBridge.read(k);
    if (r !== undefined) { try { await run('readwrite', s => s.put(r, k)); } catch (e) { /* kept only for now */ } return r; }
  }
  return v;
}
export async function idbSet(k, v) {
  try { await run('readwrite', s => s.put(v, k)); } catch (e) { return false; }
  if (isMapping(k) && prefsBridge.queue) { try { prefsBridge.queue(k, v); } catch (e) { /* a sync problem must not lose the save */ } }
  return true;
}
export async function idbDel(k) { try { await run('readwrite', s => s.delete(k)); return true; } catch (e) { return false; } }
/* every key (used to move settings to another browser) */
export async function idbKeys() { try { return await run('readonly', s => s.getAllKeys()); } catch (e) { return []; } }
