/* The notes one part of vdm holds (a campaign, the Workshop, the Library) and how they are saved, on one device or several. Saves of one note wait their turn; a save never
   undoes what another device wrote meanwhile; what others write is taken in; and a note archived elsewhere while something is typed in it here comes back with what was typed. */
import { applyBody, patchFrontmatter } from '../../../dmforge-v2/src/core/frontmatter.js';
import { parseBlocks, serializeBlocks } from './blocks.js';
import { together, writeSafely } from './together.js';

const plain = body => serializeBlocks(parseBlocks(body));
const locked = () => Object.assign(new Error('vdm is read-only on this vault. Turn editing on to save.'), { readOnly: true });
/* texts: Map path -> text. note(path): the note as it is read. changed(path, away): what is held of it is different now; away: another device did it */
export function keeper(vault, texts, { editing, note, changed }) {
  const chains = new Map(), backedUp = new Set(), lost = new Map();                       // lost: the last text of what was archived on another device
  const held = new Map([...texts.keys()].map(p => [p, vault.versions && vault.versions.get(p)])), hold = p => { if (vault.versions) held.set(p, vault.versions.get(p)); };
  const asHeld = p => { if (vault.versions && held.get(p) !== undefined) vault.versions.set(p, held.get(p)); };      // a save goes out from the version whose text is held here, also when something else has read a newer one meanwhile
  const serial = (path, fn) => { const prev = chains.get(path) || Promise.resolve(), run = prev.then(fn, fn), tail = run.then(() => {}, () => {}); chains.set(path, tail); tail.then(() => { if (chains.get(path) === tail) chains.delete(path); }); return run; };
  /* from: the text the writer made this one out of (when that may not be the newest). merge: how two changes are put together, if not as text */
  async function saveNow(path, text, { from, merge = together, onWait } = {}) {
    if (!editing()) throw locked();
    const old = texts.get(path); let both = false;
    if (from !== undefined && old !== undefined && from !== old) { const t = merge(from, text, old); text = t.text; both = t.both; if (text === old) return { text, both }; }
    if (old !== undefined && !backedUp.has(path) && vault.kind === 'fsa') {
      backedUp.add(path);
      try { await vault.writeText('.vdm-backup/' + new Date().toISOString().slice(0, 10) + '/' + path, old); } catch (e) { /* a backup that cannot be made must not stop the save: the vault is the user's own folder */ }
    }
    asHeld(path);
    const r = await writeSafely(vault, path, text, old, { onWait, merge });
    texts.set(path, r.text); lost.delete(path); hold(path); changed(path);
    return { text: r.text, both: both || r.both };
  }
  /* base: the body the writer started from. When the note says something else by now, the two are put together. -> { body, both, back }: what the note says now */
  async function bodyNow(path, body, { base, onWait } = {}) {
    let n = note(path), both = false, back = false;
    if (!n) {
      const was = lost.get(path); if (was === undefined || base == null || plain(body) === plain(base)) return undefined;
      back = true; await saveNow(path, applyBody(was, body), { onWait });
    } else {
      if (base != null && plain(n.body) !== plain(base)) { const t = together(plain(base), plain(body), plain(n.body)); body = t.text; both = t.both; }
      const text = applyBody(n.text, body); if (text !== n.text) both = (await saveNow(path, text, { onWait })).both || both;
    }
    n = note(path); return { body: n ? plain(n.body) : body, both, back };
  }
  return {
    save: (path, text, opts) => serial(path, () => saveNow(path, text, opts)),
    writeBody: (path, body, opts) => serial(path, () => bodyNow(path, body, opts)),
    /* fn: the body as it is now -> the new one */
    editBody: (path, fn) => serial(path, async () => { const n = note(path); if (!n) return false; await bodyNow(path, fn(n.body)); return true; }),
    setProps: (path, changes) => serial(path, async () => { const n = note(path); if (n) await saveNow(path, patchFrontmatter(n.text, changes)); }),
    archive: path => serial(path, async () => {
      if (!editing()) throw locked();
      const old = texts.get(path); if (old === undefined) return null;
      asHeld(path); await vault.moveToTrash(path); texts.delete(path); held.delete(path); changed(path); return old;
    }),
    read: path => serial(path, async () => { const t = await vault.readText(path); hold(path); if (t !== texts.get(path)) { texts.set(path, t); lost.delete(path); changed(path, true); } }),
    has: path => held.get(path),
    /* archived on another device */
    gone: (path, version) => serial(path, async () => {
      if (held.get(path) >= version) return;                                             // brought back here meanwhile
      if (vault.versions) vault.versions.delete(path);                                   // else a new note of that name would be sent as a change to the old one, and refused
      held.delete(path); if (!texts.has(path)) return; lost.set(path, texts.get(path)); texts.delete(path); changed(path, true);
    }),
  };
}
