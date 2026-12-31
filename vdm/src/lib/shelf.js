/* A shelf: notes that live in a folder of their own at the top of the vault, apart from any campaign (the Workshop's ideas, the Library's
   characters). It has the same small interface as a campaign, so the same editor and property ledger work on it. */
import { parseNote } from '../../../dmforge-v2/src/core/markdown.js';
import { sanitizeName } from '../../../dmforge-v2/src/core/util.js';
import { serializeIdea, blankIdea, STATUSES } from '../../../dmforge-v2/src/core/ideas.js';
import { blankItem, itemMarkdown, ITEM_FOLDER, RARITY, KINDS } from '../../../dmforge-v2/src/core/itemlib.js';
import { CHAR_FOLDER } from '../../../dmforge-v2/src/core/chardata.js';

import { keeper } from './keep.js';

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
  let notes = [];
  const build = () => { notes = [...texts.entries()].map(([p, t]) => { const n = parseNote(p, t); n.type = def.type; return n; }).sort((a, b) => a.name.localeCompare(b.name)); };
  build();
  const listeners = new Set(), keep = keeper(vault, texts, { editing: () => camp.editing, note: p => api.note(p), changed: () => { build(); api.emit(); } });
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
    save: keep.save, writeBody: keep.writeBody, setProps: keep.setProps, writing: keep.writing, archive: keep.archive,
    async create(_type, name, body) {
      const clean = sanitizeName(name) || 'Untitled'; const ex = api.byName(clean); if (ex) return ex;
      const path = def.folder + '/' + clean + '.md';
      try { await vault.mkdir(def.folder); } catch (e) { /* it may exist */ }
      await api.save(path, body != null ? body : def.blank(clean)); return api.note(path);
    },
    images: () => [],
  };
  if (camp.beside) camp.beside.add({ owns: p => p.startsWith(def.folder + '/') && !p.slice(def.folder.length + 1).includes('/') && /\.md$/i.test(p), has: keep.has, take: (p, gone, version) => (gone ? keep.gone(p, version) : keep.read(p)) });
  return api;
}
