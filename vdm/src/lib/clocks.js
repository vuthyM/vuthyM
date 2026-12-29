/* Clocks and how the factions stand, kept in one note of the campaign ("Clocks and Standing"), the same note DM Forge used. Every change starts from the
   newest lists, also when the one before it is still being saved: pressing + three times fills three slices. */
import { CLOCKS_NOTE, readLists, writeLists } from '../../../dmforge-v2/src/core/clocks.js';

/* two devices changed the lists: each thing by its name. Slices filled on both add up; of anything else changed twice, mine counts */
const both = (b, m, t, sum) => {
  const keyed = l => { const out = new Map(); for (const x of l) { let k = x.name.toLowerCase(); while (out.has(k)) k += ' '; out.set(k, x); } return out; };       // two of one name: the first and the second
  const had = keyed(b), my = keyed(m), at = keyed(t), same = (x, y) => JSON.stringify(x) === JSON.stringify(y), out = [];
  for (const [k, o] of at) {
    const was = had.get(k), now = my.get(k);
    if (!now) { if (!was || !same(o, was)) out.push(o); continue; }                       // taken out here, unless it was changed there
    const x = { ...o }; for (const f of Object.keys(now)) if (!was || now[f] !== was[f]) x[f] = now[f];
    if (sum && was && now.size === was.size) x.filled = Math.max(0, Math.min(x.size, o.filled + now.filled - was.filled)); out.push(x);
  }
  for (const [k, n] of my) if (!at.has(k) && !same(n, had.get(k))) out.push(n);           // new here, or changed here and taken out there
  return out;
};
export function mergeClocks(base, mine, theirs) {
  const b = readLists(base), m = readLists(mine), t = readLists(theirs);
  return { text: writeLists(theirs, both(b.clocks, m.clocks, t.clocks, true), both(b.standings, m.standings, t.standings)), both: false };
}
const waiting = new WeakMap();      // store -> { text }: what is on its way to the file
export const clocksPath = store => store.name + '/' + CLOCKS_NOTE + '.md';
const textOf = store => { const w = waiting.get(store), n = store.note(clocksPath(store)); return w ? w.text : n ? n.text : ''; };
export const clocksOf = store => readLists(textOf(store));
/* change(lists) alters { clocks, standings } in place */
export async function changeClocks(store, change) {
  if (!store.editing) { const e = new Error('vdm is read-only on this vault. Turn editing on to save.'); e.readOnly = true; throw e; }
  const was = textOf(store), lists = readLists(was); change(lists);
  const w = { text: writeLists(was, lists.clocks, lists.standings) }; waiting.set(store, w); store.emit();
  try { await store.save(clocksPath(store), w.text, { from: was, merge: mergeClocks }); } finally { if (waiting.get(store) === w) { waiting.delete(store); store.emit(); } }
}
