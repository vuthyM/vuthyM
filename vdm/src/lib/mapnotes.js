/* Rooms and pins of a map, and their notes. The map keeps the link (a path, or path.md#heading); nothing is written into the note about it.
   A place: { kind: 'room' | 'pin', map, id, n, name, note, text }. */
import { parseBlocks, serializeBlocks, headingOf, sectionRange, uid } from './blocks.js';

export const placeName = p => [p.n, p.name].filter(Boolean).join('. ') || (p.kind === 'pin' ? 'Pin' : 'Room');
/* path.md#heading */
export function noteRef(ref) { const m = /^(.*\.md)#(.*)$/i.exec(ref || ''); return m ? { path: m[1], heading: m[2] } : { path: ref || '', heading: '' }; }
/* the note a place leads to; one that was moved is found by its name */
export function noteOf(ref, store) {
  const { path, heading } = noteRef(ref); if (!path) return null;
  const note = store.note(path) || store.byName(path.split('/').pop().replace(/\.md$/i, ''));
  return note ? { note, heading } : null;
}
/* a name no other note has: "Guard room", else "Guard room (The Crypt)", else with a number */
function freeName(store, name, map) {
  for (const n of [name, ...(map ? [name + ' (' + map + ')'] : [])]) if (!store.byName(n)) return n;
  for (let i = 2; ; i++) { const n = name + (map ? ' (' + map + ')' : '') + ' ' + i; if (!store.byName(n)) return n; }
}
const page = (name, text) => '---\ntags:\n  - location\n---\n# ' + name + '\n\n' + (text ? text.trim() + '\n' : '');

export function noteForPlace(store, p) {
  const name = freeName(store, p.name || (p.map ? p.map + ', ' : '') + (p.kind === 'pin' ? 'pin' : 'room') + (p.n ? ' ' + p.n : ''), p.name ? p.map : '');
  return store.create('location', name, page(name, p.text));
}

const clean = s => s.replace(/[#\[\]|^`]/g, '').replace(/\s+/g, ' ').trim();
/* One note for all rooms: a part for each. A location note named like the map is added to. Secret rooms come last, under "DM only", which players are never shown.
   Gives the note and which part each room leads to. */
export async function noteForRooms(store, { name, rooms }) {
  const had = store.byName(name), old = had && had.type === 'location' ? had : null;
  const title = old ? old.name : freeName(store, name, 'map');
  let blocks = parseBlocks(old ? old.body : '# ' + title + '\n'); const heads = new Map(), used = new Set();
  const block = text => ({ id: uid(), text });
  for (const r of rooms) {
    const base = clean(placeName({ ...r, kind: 'room' })); let h = base;
    for (let i = 2; used.has(h.toLowerCase()); i++) h = base + ' (' + i + ')';
    used.add(h.toLowerCase()); heads.set(r.id, h);
  }
  const has = h => blocks.some(b => { const x = headingOf(b.text); return x && x.title.toLowerCase() === h.toLowerCase(); });
  const part = (r, l) => [block('#'.repeat(l) + ' ' + heads.get(r.id)), ...(r.text && r.text.trim() ? parseBlocks(r.text) : [])];
  const fresh = rooms.filter(r => !has(heads.get(r.id))), open = fresh.filter(r => !r.secret).flatMap(r => part(r, 2)), dark = fresh.filter(r => r.secret).flatMap(r => part(r, 3));
  const [i, end] = sectionRange(blocks, 'DM only');
  if (dark.length) blocks = i < 0 ? [...blocks, block('## DM only'), ...dark] : [...blocks.slice(0, end), ...dark, ...blocks.slice(end)];
  if (open.length) { const [j] = sectionRange(blocks, 'DM only'), at = j < 0 ? blocks.length : j; blocks = [...blocks.slice(0, at), ...open, ...blocks.slice(at)]; }
  const text = serializeBlocks(blocks);
  const note = old || await store.create('location', title, '---\ntags:\n  - location\n---\n' + text);
  if (old && fresh.length) await store.writeBody(old.path, text, { base: old.body });
  return { note, added: fresh.length, list: rooms.map(r => ({ at: r.id, path: note.path + '#' + heads.get(r.id) })) };
}
