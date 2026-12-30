/* Who runs the fight. A fight is run from one window of one device at a time; the server keeps it, so it is not lost with a browser, is in the nightly backup, and another device can
   go on with it. Two windows of one browser are told apart by a lock the browser keeps (free again the moment that window is gone). Taking over is always a button. */
const HERE = 'another window of this browser';

export const deviceName = (n = typeof navigator === 'undefined' ? {} : navigator) => {
  const u = n.userAgent || '', b = n.brave ? 'Brave' : /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'a browser';
  const o = /iPad/.test(u) || (/Macintosh/.test(u) && n.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'a Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '';
  return b + (o ? ' on ' + o : '');
};
const parse = t => { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } };

/* call(method, query, body) -> { ok, status, json }, or throws when there is no answer; null when there is no server.
   mine: this window has the lock. ver: the server's number of what is known here. sent: the fight as the server has it, as text (undefined: not known) */
export function createFightKeeper(combat, { call = null, device = 'x', label = deviceName(), storage = typeof localStorage === 'undefined' ? null : localStorage, locks = typeof navigator === 'undefined' ? null : navigator.locks, say = () => {}, hidden = () => typeof document !== 'undefined' && document.hidden, poll = 4000, wait = 250 } = {}) {
  let camp = '', mine = false, ready = false, free = null, ver = null, sent, busy = false, timer = 0, ticker = 0, due = 0, tries = 0, over = false;
  const ls = { get: k => { try { return storage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { storage.setItem(k, v); } catch (e) { /* storage off */ } } };
  const mark = v => { ver = v; ls.set('vdm:fight:v|' + camp, String(v)); };
  const text = () => { const s = combat.get(); return s ? JSON.stringify(s) : null; }, stored = () => parse(ls.get('vdm:combat|' + camp));
  const ask = (method, more, body) => call(method, 'camp=' + encodeURIComponent(camp) + more, body && { camp, label, ...body });
  const elsewhere = () => !!combat.away && combat.away.who === HERE;

  /* whoever has the lock may run the fight in this browser; the others wait in line, so when that window closes the next one has it by itself. turn: which of the asks has it */
  let turn = 0;
  function ask4(o, resolve) {
    const c = camp; let my = 0;
    locks.request('vdm:fight|' + c, o, l => {
      if (camp !== c || over) { resolve(false); return undefined; }
      if (!l) { resolve(false); ask4({}, () => {}); return undefined; }
      const was = elsewhere(); my = ++turn; mine = true; if (was) combat.take(stored()); resolve(true); soon();
      return new Promise(f => { free = f; });
    }).catch(() => {                                                // another window took it
      if (camp !== c || over || my !== turn || !mine) return;
      mine = false; free = null; const st = combat.get(); if (st) { combat.leave(HERE, st); say('The fight is run from another window now.'); }
      ask4({}, () => {});
    });
  }
  function lock(steal) {
    if (mine) return Promise.resolve(true);
    if (!locks) { mine = true; if (elsewhere()) combat.take(stored()); return Promise.resolve(true); }
    return new Promise(resolve => ask4(steal ? { steal: true } : { ifAvailable: true }, resolve));
  }

  function soon() { clearTimeout(timer); if (!over) timer = setTimeout(sync, wait); }
  /* sends what changed here, or asks what is there */
  async function sync() {
    if (!call || !camp || over) return;
    if (busy) { soon(); return; }
    busy = true; const c = camp;
    try {
      const t = text(), send = mine && !combat.away && ver != null && t !== sent;
      const r = send ? await ask('POST', '', { base: ver, data: t }) : await ask('GET', ver == null ? '' : '&since=' + ver);
      if (!r.ok && r.status !== 409) throw new Error('' + r.status);
      if (c === camp) { if (send && r.ok) { sent = t; mark(r.json.version); } else if (!r.json.same) there(r.json); }
      tries = 0; due = 0;
    } catch (e) { due = Date.now() + Math.min(30000, 1000 * 2 ** ++tries); }
    busy = false;
    if (c !== camp || (!due && mine && !combat.away && text() !== sent)) soon();
  }
  /* what the server has is something else than was known here */
  function there(f) {
    const st = parse(f.data), had = ver, t = text(), away = combat.away;
    if (st && f.device !== device) {                                                   // it is run from another device
      ver = f.version; if (t && had != null && had > 0) say('The fight is run from ' + f.label + ' now.');
      combat.leave(f.label || 'another device', st); return;
    }
    if (!mine) { ver = f.version; if (st) combat.leave(HERE, st); return; }
    mark(f.version); sent = f.data || null;
    if (away) { combat.take(st); sent = text(); return; }                              // ended over there, or given back
    if (!t && st && st.id !== combat.ended) { combat.take(st); sent = text(); return; } // this browser forgot it
    if (t && !st && had > 0 && f.version > had && f.device !== device) { combat.take(null); sent = null; }       // taken over and ended there while this one was away
  }                                                                                     // anything else: what is here goes there next

  return {
    async open(c) {
      if (c === camp) return;
      if (free) { free(); free = null; }
      camp = c; mine = false; ready = false; sent = undefined; due = 0; tries = 0; combat.open(c);
      const v = ls.get('vdm:fight:v|' + c); ver = v == null || !combat.get() ? null : +v;     // nothing here: ask for all of it
      const got = await lock(false); if (camp !== c) return;
      if (!got && combat.get()) combat.leave(HERE, combat.get());
      ready = true; await sync();
    },
    /* the button: this window runs the fight from now on, as it is now */
    async take() {
      if (elsewhere()) return lock(true);
      try {
        const r = await ask('POST', '', { take: true }); if (!r.ok) throw new Error('' + r.status);
        await lock(true); mark(r.json.version); combat.take(parse(r.json.data)); sent = text(); return true;
      } catch (e) { say('The server does not answer. Try again in a moment.'); return false; }
    },
    start(tell) {
      if (tell) say = tell;
      combat.subscribe(() => { if (!ready) return; if (!mine && combat.get()) lock(true); if (text() !== sent) soon(); });       // lock: a fight begun in a window that did not have it
      const look = () => { ticker = setTimeout(look, poll); if (!hidden() && Date.now() >= due) sync(); }; ticker = setTimeout(look, poll);
      if (typeof document === 'undefined') return;
      document.addEventListener('visibilitychange', () => { due = 0; sync(); });
      window.addEventListener('storage', e => {                                         // another window of this browser changed it
        if (e.key !== 'vdm:combat|' + camp || (mine && locks)) return;
        if (e.newValue) { mine = false; combat.leave(HERE, parse(e.newValue)); } else if (elsewhere()) combat.take(null);
      });
    },
    stop() { over = true; clearTimeout(timer); clearTimeout(ticker); if (free) free(); },
    sync, get mine() { return mine; },
  };
}
