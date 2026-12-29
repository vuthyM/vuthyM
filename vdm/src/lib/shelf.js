/* A shelf: notes that live in a folder of their own at the top of the vault, apart from any campaign (the Workshop's ideas, the Library's
   characters). It has the same small interface as a campaign, so the same editor and property ledger work on it. */
import { parseNote } from '../../../dmforge-v2/src/core/markdown.js';
import { applyBody, patchFrontmatter } from '../../../dmforge-v2/src/core/frontmatter.js';
import { sanitizeName } from '../../../dmforge-v2/src/core/util.js';
import { serializeIdea, blankIdea, STATUSES } from '../../../dmforge-v2/src/core/ideas.js';
import { blankItem, itemMarkdown, ITEM_FOLDER, RARITY, KINDS } from '../../../dmforge-v2/src/core/itemlib.js';
import { CHAR_FOLDER } from '../../../dmforge-v2/src/core/chardata.js';

import { writeSafely, together } from './together.js';
import { parseBlocks, serializeBlocks } from './blocks.js';

export const IDEA_FIELDS = [
  { key: 'status', label: 'Status', kind: 'select', options: STATUSES.map(s => s.id) },
  { key: 'pitch', label: 'Pitch', kind: 'text' }, { key: 'tone', label: 'Tone', kind: 'text' }, { key: 'length', label: 'Length', kind: 'text' },
  { key: 'players', label: 'Players', kind: 'number' }, { key: 'level', label: 'Level', kind: 'number' },
];
export const CHAR_FIELDS = [
  { key: 'class', label: 'Class', kind: 'text' }, { key: 'subclass', label: 'Subclass', kind: 'text' }, { key: 'level', label: 'Level', kind: 'number' }, { key: 'species', label: 'Species', kind: 'text' },
];
export const ITEM_FIELDS = [
  { key: 'rarity', label: 'Rarity', kind: 'select', options: RARITY }, { key: 'form', label: 'Kind', kind: 'select', options: KINDS.map(k => k[0]) }, { key: 'value', label: 'Value', kind: 'text' },
];
export const SHELVES = {
  workshop: { folder: 'Ideas', type: 'idea', title: 'Workshop', one: 'Idea', plural: 'Ideas', defs: IDEA_FIELDS, blank: name => serializeIdea(blankIdea(name)), hint: 'One-shots and campaign ideas, apart from any campaign.' },
  library: { folder: CHAR_FOLDER, type: 'character', title: 'Library', one: 'Character', plural: 'Characters', defs: CHAR_FIELDS, blank: name => '---\ntype: character\nclass: \nlevel: 1\n---\n# ' + name + '\n\n', hint: 'Characters that belong to no campaign. Read them, write about them, level them up, or copy them into a campaign.' },
  items: { folder: ITEM_FOLDER, type: 'item', title: 'Library', one: 'Item', plural: 'Items', defs: ITEM_FIELDS, blank: name => itemMarkdown({ ...blankItem(), name }), hint: 'Magic items that belong to no campaign. Find or make one up, keep it here, and copy it into a campaign when the party gets it.' },
};

export async function openShelf(vault, key, camp) {
  const def = SHELVES[key];
  const texts = new Map();
  let ents = [];
  try { ents = await vault.list(def.folder); } catch (e) { ents = []; }
  for (const e of ents) {
    if (e.kind === 'dir' || !/\.md$/i.test(e.name) || e.name.startsWith('.')) continue;
    const p = def.folder + '/' + e.name;
    try { texts.set(p, await vault.readText(p)); } catch (err) { /* unreadable: left out */ }
  }
  const held = new Map(vault.versions || []), hold = p => { if (vault.versions) held.set(p, vault.versions.get(p)); };
  let notes = [];
  const build = () => { notes = [...texts.entries()].map(([p, t]) => { const n = parseNote(p, t); n.type = def.type; return n; }).sort((a, b) => a.name.localeCompare(b.name)); };
  build();
  const listeners = new Set();
  const api = {
    def, name: def.title, vaultName: vault.name, vault,
    get editing() { return camp.editing; },
    all: () => notes,
    note: p => notes.find(n => n.path === p),
    byName: name => notes.find(n => n.name.toLowerCase() === String(name).toLowerCase()),
    byType: () => notes,
    backlinks: () => [],
    subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    emit: () => listeners.forEach(f => f()),
    async save(path, text, opts) {
      if (!camp.editing) { const e = new Error('vdm is read-only on this vault. Turn editing on to save.'); e.readOnly = true; throw e; }
      const old = texts.get(path);
      if (old !== undefined && !api._kept) api._kept = new Set();
      if (old !== undefined && !api._kept.has(path) && vault.kind === 'fsa') { api._kept.add(path); try { await vault.writeText('.vdm-backup/' + new Date().toISOString().slice(0, 10) + '/' + path, old); } catch (e) { /* a backup that cannot be made must not stop the save */ } }
      const r = await writeSafely(vault, path, text, old, opts); texts.set(path, r.text); hold(path); build(); api.emit(); return r;
    },
    async writeBody(path, body, { base, onWait } = {}) {
      let n = api.note(path), both = false; if (!n) return; const plain = b => serializeBlocks(parseBlocks(b));
      if (base != null && plain(n.body) !== base) { const t = together(base, body, plain(n.body)); body = t.text; both = t.both; }
      const t = applyBody(n.text, body); if (t !== n.text) both = (await api.save(path, t, { onWait })).both || both;
      n = api.note(path); return { body: n ? plain(n.body) : body, both };
    },
    async setProps(path, ch) { const n = api.note(path); if (n) await api.save(path, patchFrontmatter(n.text, ch)); },
    async create(_type, name, body) {
      const clean = sanitizeName(name) || 'Untitled'; const ex = api.byName(clean); if (ex) return ex;
      const path = def.folder + '/' + clean + '.md';
      try { await vault.mkdir(def.folder); } catch (e) { /* it may exist */ }
      await api.save(path, body != null ? body : def.blank(clean)); return api.note(path);
    },
    async archive(path) { if (!camp.editing) { const e = new Error('vdm is read-only on this vault.'); e.readOnly = true; throw e; } const old = texts.get(path); if (old === undefined) return null; await vault.moveToTrash(path); texts.delete(path); build(); api.emit(); return old; },
    images: () => [],
  };
  if (camp.beside) camp.beside.add({ has: p => held.get(p), owns: p => p.startsWith(def.folder + '/') && !p.slice(def.folder.length + 1).includes('/') && /\.md$/i.test(p), take: async (p, gone) => {
    if (gone) { if (!texts.delete(p)) return; } else { const t = await vault.readText(p); hold(p); if (t === texts.get(p)) return; texts.set(p, t); }
    build(); api.emit();
  } });
  return api;
}
