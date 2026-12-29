/* Clocks and how the factions stand, kept in one note of the campaign ("Clocks and Standing"), the same note DM Forge used. Every change starts from the
   newest lists, also when the one before it is still being saved: pressing + three times fills three slices. */
import { CLOCKS_NOTE, readLists, writeLists } from '../../../dmforge-v2/src/core/clocks.js';

const waiting = new WeakMap();      // store -> { text }: what is on its way to the file
export const clocksPath = store => store.name + '/' + CLOCKS_NOTE + '.md';
const textOf = store => { const w = waiting.get(store), n = store.note(clocksPath(store)); return w ? w.text : n ? n.text : ''; };
export const clocksOf = store => readLists(textOf(store));
/* change(lists) alters { clocks, standings } in place */
export async function changeClocks(store, change) {
  if (!store.editing) { const e = new Error('vdm is read-only on this vault. Turn editing on to save.'); e.readOnly = true; throw e; }
  const was = textOf(store), lists = readLists(was); change(lists);
  const w = { text: writeLists(was, lists.clocks, lists.standings) }; waiting.set(store, w); store.emit();
  try { await store.save(clocksPath(store), w.text); } finally { if (waiting.get(store) === w) { waiting.delete(store); store.emit(); } }
}
