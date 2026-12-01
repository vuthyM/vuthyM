/* Preferences on the server, step two: noticing changes and sending them (the first half, src/ui/prefsboot.js, copies the server's
   preferences into this browser before the page draws).

   Everything the app remembers about how you like things (settings, theme, fonts, layout, favourites, list sorting, where you left off, and how
   the folders of each campaign are sorted into categories) is already written to localStorage or IndexedDB by the code that owns it. Rather
   than touch all of that, this watches the writes: a change to a key that belongs in the preferences is queued (the "outbox", kept in
   localStorage so it survives a reload and a lost connection) and sent to the server a moment later. Nothing waits on the network.

   The server is the source of truth: another browser starts from it. If it is changed from another browser while this one is open, this
   one is told (a bar offers a reload) rather than being silently switched, because the page already on screen was drawn from the old values. */
import { S, emit, toast } from './store.js';
import { idbKeys, idbGet, prefsBridge } from '../core/idb.js';

const boot = () => window.__dmfPrefsBoot;
const hosted = () => !!(window.__DMF_SERVER__ && window.__DMF_SERVER__.hosted) && !!boot();
const K = () => boot().KEYS;

const raw = { set: null, remove: null, get: null };
let started = false, timer = null, retry = null, sending = false, signedOut = false, lastError = '';
const ls = () => window.localStorage;

const jget = (k, d) => { try { const v = JSON.parse(raw.get.call(ls(), k)); return v == null ? d : v; } catch (e) { return d; } };
const jset = (k, v) => { try { raw.set.call(ls(), k, JSON.stringify(v)); } catch (e) { /* storage full or unavailable */ } };
const loadOut = () => { const o = jget(K().OUT, {}) || {}; return { set: o.set || {}, remove: Array.isArray(o.remove) ? o.remove : [] }; };
const saveOut = o => jset(K().OUT, o);

export function prefsStatus() {
  if (!started) return null;
  const o = loadOut();
  return { waiting: Object.keys(o.set).length + o.remove.length, version: +raw.get.call(ls(), K().VER) || 0, error: lastError, signedOut, lastSync: S.prefsSyncedAt || 0, backup: Object.keys(jget(K().BACKUP, {}) || {}).length };
}
const refresh = () => { S.prefsInfo = prefsStatus(); emit(); };

/* ---------------------------------------------------------------- watching */
function queueSet(k, v) {
  if (v.length > 400 * 1024) return;                                  // far larger than any real preference: not worth sending
  const o = loadOut();
  o.set[k] = v;
  o.remove = o.remove.filter(x => x !== k);
  saveOut(o);
  schedule();
}
function queueRemove(k) {
  const o = loadOut();
  delete o.set[k];
  if (jget(K().KNOWN, []).includes(k) && !o.remove.includes(k)) o.remove.push(k);
  saveOut(o);
  schedule();
}
function install() {
  const proto = Storage.prototype;
  raw.set = proto.setItem; raw.remove = proto.removeItem; raw.get = proto.getItem;
  proto.setItem = function (k, v) {
    if (this !== ls() || !boot().syncable(k)) return raw.set.call(this, k, v);
    const same = raw.get.call(this, k) === String(v);
    raw.set.call(this, k, v);
    if (!same) queueSet(k, String(v));
  };
  proto.removeItem = function (k) {
    const had = this === ls() && boot().syncable(k) && raw.get.call(this, k) !== null;
    raw.remove.call(this, k);
    if (had) queueRemove(k);
  };
}

/* how the folders of a campaign are sorted into categories lives in IndexedDB: the same bridge */
function bridgeIdb() {
  prefsBridge.queue = (k, value) => { try { const v = JSON.stringify(value); const cur = window.__DMF_PREFS__ && window.__DMF_PREFS__.data && window.__DMF_PREFS__.data['idb:' + k]; if (cur !== v) queueSet('idb:' + k, v); } catch (e) { /* not JSON: not a mapping */ } };
  prefsBridge.read = k => {
    const d = window.__DMF_PREFS__ && window.__DMF_PREFS__.data;
    if (!d || typeof d['idb:' + k] !== 'string') return undefined;
    try { return JSON.parse(d['idb:' + k]); } catch (e) { return undefined; }
  };
}
async function queueLocalMappings() {
  const d = (window.__DMF_PREFS__ && window.__DMF_PREFS__.data) || {};
  for (const k of await idbKeys()) {
    if (typeof k !== 'string' || !k.startsWith('mapping|') || d['idb:' + k] !== undefined) continue;
    const v = await idbGet(k);
    if (v && typeof v === 'object') queueSet('idb:' + k, JSON.stringify(v));
  }
}

/* ---------------------------------------------------------------- sending */
function schedule(ms = 1500) {
  clearTimeout(timer);
  timer = setTimeout(flush, ms);
}
export async function flush() {
  if (!started || sending || signedOut) return false;
  const out = loadOut();
  if (!Object.keys(out.set).length && !out.remove.length) { refresh(); return true; }
  sending = true;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
  try {
    const res = await fetch('/api/prefs', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ set: out.set, remove: out.remove }), signal: ctl ? ctl.signal : undefined });
    if (res.status === 401) { signedOut = true; lastError = 'Signed out: reload to sign in again.'; return false; }
    if (!res.ok) throw new Error('The server answered ' + res.status);
    const j = await res.json();
    const now = loadOut();
    for (const k of Object.keys(out.set)) if (now.set[k] === out.set[k]) delete now.set[k];
    for (const k of out.remove) now.remove = now.remove.filter(x => x !== k);
    for (const k of j.rejected || []) delete now.set[k];
    saveOut(now);
    takeOthers(j, now);
    lastError = '';
    S.prefsSyncedAt = Date.now();
    return true;
  } catch (e) {
    lastError = e && e.name === 'AbortError' ? 'The server is not answering.' : 'Could not reach the server.';
    clearTimeout(retry); retry = setTimeout(flush, 60000);              // kept in the outbox: tried again
    return false;
  } finally {
    if (t) clearTimeout(t);
    sending = false;
    refresh();
  }
}

/* the server's version of everything: bring in what other browsers changed (without touching what this one has waiting), and say so */
function takeOthers(j, out) {
  if (!j || !j.data) return false;
  let changed = false;
  for (const [k, v] of Object.entries(j.data)) {
    if (k.startsWith('idb:') || typeof v !== 'string' || out.set[k] !== undefined || out.remove.includes(k)) continue;
    if (raw.get.call(ls(), k) !== v) { raw.set.call(ls(), k, v); changed = true; }
  }
  for (const k of jget(K().KNOWN, [])) {
    if (k.startsWith('idb:') || j.data[k] !== undefined || out.set[k] !== undefined) continue;
    if (raw.get.call(ls(), k) !== null) { raw.remove.call(ls(), k); changed = true; }
  }
  if (window.__DMF_PREFS__) window.__DMF_PREFS__ = { version: j.version, data: j.data };
  jset(K().KNOWN, Object.keys(j.data));
  raw.set.call(ls(), K().VER, String(j.version));
  if (changed) S.prefsStale = true;
  return changed;
}

/* called now and then (with the change feed): has another browser saved something newer? */
export async function prefsCheck(serverVersion) {
  if (!started || signedOut || !Number.isFinite(serverVersion)) return;
  if (serverVersion <= (+raw.get.call(ls(), K().VER) || 0)) return;
  try {
    const res = await fetch('/api/prefs', { credentials: 'same-origin' });
    if (!res.ok) return;
    const changed = takeOthers(await res.json(), loadOut());
    if (changed) { toast('Your preferences were changed in another browser. Reload to use them.'); refresh(); }
  } catch (e) { /* offline: the next check will do it */ }
}

/* ---------------------------------------------------------------- by hand (Settings, Server) */
export async function prefsSendAll() {
  const o = loadOut();
  for (let i = 0; i < ls().length; i++) { const k = ls().key(i); if (boot().syncable(k) && !k.startsWith('dmforge:prefs:')) o.set[k] = raw.get.call(ls(), k); }
  saveOut(o);
  const ok = await flush();
  toast(ok ? 'Sent this browser\'s settings to the server.' : 'Could not reach the server yet. They are kept and will go when it answers.', !ok);
  return ok;
}
export async function prefsTakeServer() {
  try {
    const res = await fetch('/api/prefs', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('The server answered ' + res.status);
    const j = await res.json();
    for (const [k, v] of Object.entries(j.data)) if (!k.startsWith('idb:') && typeof v === 'string') raw.set.call(ls(), k, v);
    saveOut({ set: {}, remove: [] });
    jset(K().KNOWN, Object.keys(j.data));
    raw.set.call(ls(), K().VER, String(j.version));
    location.reload();
  } catch (e) { toast('Could not get them: ' + (e && e.message), true); }
}
/* put back what this browser had before it was linked to the server, and send it up */
export async function prefsRestoreBackup() {
  const b = jget(K().BACKUP, {}) || {};
  const o = loadOut();
  for (const [k, v] of Object.entries(b)) { raw.set.call(ls(), k, v); o.set[k] = v; }
  saveOut(o);
  raw.set.call(ls(), K().BACKUP, '{}');
  const ok = await flush();
  if (ok) location.reload(); else toast('Put them back here; they will go to the server when it answers. Reload to use them.', true);
}

/* ---------------------------------------------------------------- start */
export function initPrefs() {
  if (started || !hosted()) return;
  started = true;
  install();
  bridgeIdb();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  window.addEventListener('online', () => flush());
  window.addEventListener('pagehide', () => {
    const o = loadOut();
    if (Object.keys(o.set).length || o.remove.length) { try { navigator.sendBeacon('/api/prefs', new Blob([JSON.stringify({ set: o.set, remove: o.remove })], { type: 'application/json' })); } catch (e) { /* the outbox is kept either way */ } }
  });
  queueLocalMappings().catch(() => {});
  schedule(800);
}
