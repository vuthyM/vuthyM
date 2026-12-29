/* Notes on more than one device. Two changes to one note are put together; a save waits for a server that is away for a moment (an update restarts it); and what
   another device wrote is taken in by itself. Nothing is ever thrown away: where both changed the same words, both stay in the note. */
import { merge3, hunks } from '../../../dmforge-v2/src/core/merge3.js';

/* the properties at the top of a note, each with the lines that belong to it. Every property is there once: where both changed one, mine counts */
const TOP = /^---\r?\n(?:[^]*?\r?\n)?---[ \t]*(?:\r?\n|$)/, topOf = t => (TOP.exec(t) || [''])[0];
function props(b, m, t) {
  if (m === t || t === b) return m; if (m === b) return t;
  if (!m || !t) return m || t;
  const read = s => { const out = new Map(), l = s.split('\n'); let k = ''; for (const x of l.slice(1, l.findLastIndex(y => /^---\s*$/.test(y)))) { const h = /^([^\s#-][^:]*):/.exec(x); if (h) k = h[1]; out.set(k, (out.has(k) ? out.get(k) + '\n' : '') + x); } return out; };
  const B = read(b), M = read(m), T = read(t), out = [], end = m.split('\n');
  for (const [k, v] of M) { if (v !== B.get(k)) out.push(v); else if (T.has(k)) out.push(T.get(k)); }
  for (const [k, v] of T) if (!M.has(k) && !B.has(k)) out.push(v);
  return [end[0], ...out, ...end.slice(end.findLastIndex(y => /^---\s*$/.test(y)))].join('\n');
}
/* base: what both started from. -> { text, both }: both is true when the same place was changed twice, so there are two versions of it to look at.
   opts.mine: of two versions of the same place only mine stays (for a sheet that is worked out as a whole) */
export function together(base, mine, theirs, opts = {}) {
  if (mine === theirs || theirs === base) return { text: mine, both: false };
  if (mine === base) return { text: theirs, both: false };
  const b = topOf(base), m = topOf(mine), t = topOf(theirs), r = bodies(base.slice(b.length), mine.slice(m.length), theirs.slice(t.length), !!opts.mine);
  return { text: props(b, m, t) + r.text, both: r.both };
}
function bodies(base, mine, theirs, only) {
  const sure = merge3(base, mine, theirs); if (sure != null) return { text: sure, both: false };
  const a = base.split('\n'), hm = hunks(a, mine.split('\n')), ht = hunks(a, theirs.split('\n'));
  if (!hm || !ht) return only ? { text: mine, both: false } : { text: mine + '\n\n' + theirs, both: true };                  // very long and nothing alike
  const all = [...hm.map(h => ({ ...h, m: true })), ...ht.map(h => ({ ...h, m: false }))].sort((x, y) => x.s - y.s || x.e - y.e), groups = [];
  // what merely touches (a line changed, another added right after it) goes side by side; only the same lines changed twice, or two things added at one spot, belong together
  for (const h of all) { const g = groups[groups.length - 1]; if (g && (h.s < g.e || (h.s === h.e && g.s === g.e && h.s === g.s))) { g.e = Math.max(g.e, h.e); g.list.push(h); } else groups.push({ s: h.s, e: h.e, list: [h] }); }
  const as = (g, m) => { const out = []; let at = g.s; for (const h of g.list) if (h.m === m) { for (; at < h.s; at++) out.push(a[at]); out.push(...h.lines); at = h.e; } for (; at < g.e; at++) out.push(a[at]); return out; };
  const out = []; let at = 0, both = false;
  for (const g of groups) {
    for (; at < g.s; at++) out.push(a[at]);
    at = g.e; const m = as(g, true), t = as(g, false);
    if (g.list.every(h => h.m) || m.join('\n') === t.join('\n')) out.push(...m);
    else if (g.list.every(h => !h.m)) out.push(...t);
    else if (g.s === g.e) out.push(...t, ...m);                                           // both added something at one spot: one after the other
    else if (only) out.push(...m);
    else { const has = new Set([...m, ...a.slice(g.s, g.e)]), more = t.filter(l => l.trim() && !has.has(l)); if (more.length) { out.push(...more); both = both || m.length > 0; if (m.length && a.slice(g.s, g.e).every(l => !/^\s*([-*+]|\d+\.|\|)/.test(l))) out.push(''); } out.push(...m); }
  }
  for (; at < a.length; at++) out.push(a[at]);
  return { text: out.join('\n'), both };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let unsent = 0; export const stillToSave = () => unsent;
/* writes a note that said `old` when it was read. -> { text, both }: what is on the server now. With onWait (the editor, which says so on the page) it waits as long as
   it takes for a server that is away; without, about as long as an update takes. merge: how two changes are put together, if not as text. */
export async function writeSafely(vault, path, text, old, { onWait, merge = together, pause = 2500, patience = 25000 } = {}) {
  const from = Date.now(); let both = false, waiting = false;
  try {
    for (let tries = 0; ; ) {
      try { await vault.writeText(path, text); return { text, both }; } catch (e) {
        if (e.offline && vault.hosted && (onWait || Date.now() - from < patience)) { if (!waiting) { waiting = true; unsent++; } if (onWait) onWait(); await wait(pause); continue; }
        if (!e.conflict || ++tries > 4) throw e;
        let now; try { now = await vault.readText(path); } catch (x) { if (x.offline) { await wait(pause); continue; } if (x.status !== 404 || !vault.versions) throw e; vault.versions.delete(path); continue; }       // archived elsewhere meanwhile: it is made again
        const t = merge(old || '', text, now); old = now; text = t.text; both = both || t.both;
        if (text === now) return { text, both };
      }
    }
  } finally { if (waiting) unsent--; }
}

/* asks the server now and then what changed. takers: () => [{ owns(path), has(path): the version it holds, take(path, gone, version) }]. -> stop() */
export function follow(vault, since, takers, { every = 4000, hidden = () => typeof document !== 'undefined' && document.hidden, on = typeof window === 'undefined' ? null : window } = {}) {
  let stopped = false, timer = 0, busy = false, seq = since, again = 0;                             // since: a number, or the promise of one
  const look = async () => {
    clearTimeout(timer); if (stopped || busy) return;
    busy = true;
    try {
      seq = await seq; if (seq == null) seq = await vault.seqNow();
      else if (!hidden()) for (let more = true, from = seq, missed = false; more && !stopped;) {
        const r = await vault.changes(from); more = r.more; from = r.seq;
        for (const c of r.changes) {
          const t = !stopped && takers().find(x => x.owns(c.path)); if (!t || (c.action !== 'trash' && t.has(c.path) === c.version)) continue;
          try { await t.take(c.path, c.action === 'trash', c.version); } catch (e) { if (e.offline) throw e; /* one note that cannot be read must not hold up the others */ }
          if (c.action !== 'trash' && t.has(c.path) < c.version) missed = true;              // it could not be read, or only the copy from before
        }
        if (stopped || more) continue;
        if (!missed || ++again > 20) { seq = from; again = 0; }                              // what was missed is asked for again, but not for ever
      }
    } catch (e) { /* not now: the same number is asked for again */ }
    busy = false; if (!stopped) { clearTimeout(timer); timer = setTimeout(look, every); }
  };
  const back = () => { if (!hidden()) look(); };
  if (on) { on.addEventListener('focus', back); on.addEventListener('visibilitychange', back, true); on.addEventListener('online', back); }
  timer = setTimeout(look, every);
  const stop = () => { stopped = true; clearTimeout(timer); if (on) { on.removeEventListener('focus', back); on.removeEventListener('visibilitychange', back, true); on.removeEventListener('online', back); } };
  stop.look = look; return stop;
}
