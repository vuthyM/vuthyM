/* vdm's notes, behind one small interface (list, read, write, create) so the same editor can sit on top of
   a folder of files (desktop app), the browser's own storage, or a server. For now: the practice campaign, in memory. */
import { MemoryVault } from '../../../dmforge-v2/src/core/vault.js';
import { demoFiles, DEMO_CAMPAIGN } from '../../../dmforge-v2/src/core/demo.js';
import { parseNote } from '../../../dmforge-v2/src/core/markdown.js';
import { applyBody } from '../../../dmforge-v2/src/core/frontmatter.js';

export const TYPES = {
  Sessions: ['session', 'Sessions', 'Session'], 'Plot Threads': ['plot', 'Plot threads', 'Plot thread'], NPCs: ['npc', 'NPCs', 'NPC'],
  Players: ['player', 'Players', 'Player'], Locations: ['location', 'Locations', 'Location'], Factions: ['faction', 'Factions', 'Faction'], Items: ['item', 'Items', 'Item'],
};
export const TYPE_LABEL = Object.fromEntries(Object.values(TYPES).map(([k, plural, one]) => [k, { plural, one }]));
export const typeOfPath = p => { const parts = p.split('/'); const f = parts.length > 2 ? parts[1] : ''; return TYPES[f] ? TYPES[f][0] : (parts.length === 2 ? 'home' : 'other'); };
const folderOf = type => Object.keys(TYPES).find(k => TYPES[k][0] === type);

const TEMPLATES = {
  npc: n => `---\ntags:\n  - npc\n---\n# ${n}\n\n`,
  location: n => `---\ntags:\n  - location\n---\n# ${n}\n\n`,
  faction: n => `---\ntags:\n  - faction\n---\n# ${n}\n\n`,
  item: n => `---\ntags:\n  - item\n---\n# ${n}\n\n`,
};

export async function openPractice() {
  const vault = new MemoryVault(demoFiles(), 'Practice');
  const base = DEMO_CAMPAIGN;
  const notes = new Map();
  for (const p of vault.files.keys()) {
    if (!p.startsWith(base + '/') || !/\.md$/i.test(p)) continue;
    const n = parseNote(p, await vault.readText(p)); n.type = typeOfPath(p); notes.set(p, n);
  }
  const listeners = new Set();
  const api = {
    name: base, vault, notes,
    all: () => [...notes.values()],
    byName: name => api.all().find(n => n.name.toLowerCase() === String(name).toLowerCase()),
    subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    emit: () => listeners.forEach(f => f()),
    /* the body is what the editor owns; the properties at the top of the file are left exactly as they were */
    async writeBody(path, bodyLf) {
      const n = notes.get(path); if (!n) return;
      const text = applyBody(n.text, bodyLf);
      if (text === n.text) return;
      await vault.writeText(path, text);
      const fresh = parseNote(path, text); fresh.type = n.type; notes.set(path, fresh);
      api.emit();
    },
    async create(type, name) {
      const clean = String(name).replace(/[\\/:*?"<>|#^[\]]/g, '').trim(); if (!clean) return null;
      const ex = api.byName(clean); if (ex) return ex;
      const folder = folderOf(type) || 'NPCs';
      const path = base + '/' + folder + '/' + clean + '.md';
      const text = (TEMPLATES[type] || TEMPLATES.npc)(clean);
      await vault.writeText(path, text);
      const n = parseNote(path, text); n.type = type; notes.set(path, n); api.emit();
      return n;
    },
  };
  return api;
}
