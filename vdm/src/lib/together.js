/* Notes on more than one device. Two changes to one note are put together; a save waits for a server that is away for a moment (an update restarts it); and what
   another device wrote is taken in by itself. Nothing is ever thrown away: where both changed the same words, both stay in the note. */
import { merge3, hunks } from '../../../dmforge-v2/src/core/merge3.js';

/* base: what both started from. -> { text, both }: both is true when the same place was changed twice, so there are two versions of it to look at */
export function together(base, mine, theirs) {
  const sure = merge3(base, mine, theirs); if (sure != null) return { text: sure, both: false };
  const a = base.split('\n'), hm = hunks(a, mine.split('\n')), ht = hunks(a, theirs.split('\n'));
  if (!hm || !ht) return { text: mine + '\n\n' + theirs, both: true };                  // very long and nothing alike
  const top = a[0] === '---' ? a.indexOf('---', 1) : -1;                                 // the properties at the top hold each thing once: there mine counts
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
    else if (g.s <= top) out.push(...m);
    else { const has = new Set([...m, ...a.slice(g.s, g.e)]), more = t.filter(l => l.trim() && !has.has(l)); if (more.length) { out.push(...more); both = both || m.length > 0; if (m.length && a.slice(g.s, g.e).every(l => !/^\s*([-*+]|\d+\.|\|)/.test(l))) out.push(''); } out.push(...m); }
  }
  for (; at < a.length; at++) out.push(a[at]);
  return { text: out.join('\n'), both };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let unsent = 0; export const stillToSave = () => unsent;
/* writes a note that said `old` when it was read. -> { text, both }: what is on the server now. With onWait (the editor, which says so on the page) it waits as long as
   it takes for a server that is away; without, about as long as an update takes. */
export async function writeSafely(vault, path, text, old, { onWait, pause = 2500, patience = 25000 } = {}) {
  const from = Date.now(); let both = false, waiting = false;
  try {
    for (let tries = 0; ; ) {
      try { await vault.writeText(path, text); return { text, both }; } catch (e) {
        if (e.offline && vault.hosted && (onWait || Date.now() - from < patience)) { if (!waiting) { waiting = true; unsent++; } if (onWait) onWait(); await wait(pause); continue; }
        if (!e.conflict || old === undefined || ++tries > 4) throw e;
        let now; try { now = await vault.readText(path); } catch (x) { if (x.offline) continue; throw e; }
        const t = together(old, text, now); old = now; text = t.text; both = both || t.both;
        if (text === now) return { text, both };
      }
    }
  } finally { if (waiting) unsent--; }
}

/* asks the server now and then what changed. takers: () => [{ owns(path), has(path): the version it holds, take(path, gone) }]. -> stop() */
export function follow(vault, since, takers, { every = 4000, hidden = () => typeof document !== 'undefined' && document.hidden, on = typeof window === 'undefined' ? null : window } = {}) {
  let stopped = false, timer = 0, busy = false, seq = since;                             // since: a number, or the promise of one
  const look = async () => {
    clearTimeout(timer); if (stopped || busy) return;
    busy = true;
    try {
      seq = await seq; if (seq == null) seq = await vault.seqNow();
      else if (!hidden()) for (let more = true; more && !stopped;) {
        const r = await vault.changes(seq); more = r.more;
        for (const c of r.changes) { if (stopped) break; const gone = c.action === 'trash'; for (const t of takers()) if (t.owns(c.path) && (gone || t.has(c.path) !== c.version)) await t.take(c.path, gone); }
        if (!stopped) seq = r.seq;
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
