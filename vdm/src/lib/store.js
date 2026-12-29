/* vdm's notes, behind one small interface so the same editor can sit on a folder (the Mac or Windows app), a server, or the practice campaign.
   Reading a campaign, sorting its folders into kinds of note and linking names all use DM Forge's own (tested) code, so a vault looks
   the same here as it does there. Writing is guarded: a real vault is read-only until you turn editing on, and the first time a note
   is saved in a visit its original text is kept in a backup folder. */
import { MemoryVault } from '../../../dmforge-v2/src/core/vault.js';
import { demoFiles, DEMO_CAMPAIGN } from '../../../dmforge-v2/src/core/demo.js';
import { buildIndex, topFolders, newNotePath } from '../../../dmforge-v2/src/core/campaign.js';
import { detectMapping, typeInfo, TYPES as CORE_TYPES, OTHER } from '../../../dmforge-v2/src/core/schema.js';
import { parseNote } from '../../../dmforge-v2/src/core/markdown.js';
import { applyBody } from '../../../dmforge-v2/src/core/frontmatter.js';
import { guessFolderKind, inferNoteKind } from './guess.js';
import { loadCampaignFast } from './bulkopen.js';
import { carryOver } from './carry.js';
import { parseBlocks, serializeBlocks } from './blocks.js';
import { together, writeSafely, follow } from './together.js';

export { OTHER };
export const KIND_ORDER = ['session', 'plot', 'npc', 'player', 'location', 'faction', 'item', 'map'];
export const labelOf = t => { const i = typeInfo(t); return i ? { plural: i.label, one: i.single } : t === 'root' ? { plural: 'Home', one: 'Home' } : { plural: 'Other notes', one: 'Note' }; };
export const TYPE_LABEL = new Proxy({}, { get: (_, t) => labelOf(String(t)) });

const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };
const day = () => new Date().toISOString().slice(0, 10);

/* the folders at the top of a vault that look like a campaign (a folder holding notes) */
export async function campaignFolders(vault) {
  const top = (await vault.list('')).filter(e => e.kind === 'dir' && !e.name.startsWith('.'));
  // all the folders are asked at once (one after another cost a network round trip each)
  const got = await Promise.all(top.map(async d => {
    try {
      const inside = await vault.list(d.name);
      const md = inside.filter(e => e.kind === 'file' && /\.md$/i.test(e.name)).length, dirs = inside.filter(e => e.kind === 'dir' && !e.name.startsWith('.')).length;
      return md || dirs ? { name: d.name, md, dirs } : null;
    } catch (e) { return null; /* unreadable folder: skip */ }
  }));
  return got.filter(Boolean);
}

/* notes in a folder that says nothing (kind 'other', or loose at the top) are sorted by what they say about themselves */
const dateIn = n => { const f = n.fm && n.fm.date != null ? String(n.fm.date).slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : ((n.name.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || ''); };
function reclassify(index) {
  let moved = false;
  for (const n of index.notes) {
    if (n.type !== OTHER) continue;
    const k = inferNoteKind(n);
    if (!k) continue;
    n.type = k; moved = true;
    if (k === 'session') { const m = /\b(?:session|episode|ep|chapter|part)\.?\s*#?\s*(\d+)/i.exec(n.name); n.sdate = dateIn(n); n.snum = m ? +m[1] : null; }
  }
  if (!moved) return;
  const byType = {};
  for (const n of index.notes) (byType[n.type] = byType[n.type] || []).push(n);
  for (const t of Object.keys(byType)) byType[t].sort(t === 'session' ? (a, b) => (b.sdate || '').localeCompare(a.sdate || '') || (b.snum || 0) - (a.snum || 0) || b.name.localeCompare(a.name) : (a, b) => a.name.localeCompare(b.name));
  index.byType = byType;
}

/* opens one campaign of a vault. editing: false keeps it read-only (the default for anything that is not the practice campaign) */
export async function openCampaignStore(vault, campaignPath, { editing = false, vaultId = '' } = {}) {
  const upTo = vault.hosted && vault.seqNow ? vault.seqNow().then(n => Math.max(0, n - 50), () => null) : null;       // from here on others' changes count; a few too many do no harm, and nothing waits for it
  const camp = await loadCampaignFast(vault, campaignPath);
  const files = camp.files, texts = camp.texts;
  const mapKey = 'vdm:map|' + (vaultId || vault.name) + '|' + campaignPath;
  const folderNames = topFolders(files, campaignPath, camp.dirs);
  let mapping = detectMapping(folderNames);
  for (const f of folderNames) if (mapping[f] === OTHER) { const g = guessFolderKind(f); if (g) mapping[f] = g; }   // a folder the core does not know ("Episodes", "Party")
  const auto = { ...mapping };                                                                                      // what vdm worked out by itself, so the sorting screen can say so
  try { Object.assign(mapping, JSON.parse(lsGet(mapKey) || '{}')); } catch (e) { /* bad saved choice */ }
  const working = { paths: () => [...texts.keys()], get: p => texts.get(p), pending: new Map() };
  let index = null;
  const build = () => { index = buildIndex({ campaign: camp, mapping, working, files }); reclassify(index); };
  build();
  const held = new Map(vault.versions || []), hold = path => { if (vault.versions) held.set(path, vault.versions.get(path)); };       // which version of a note `texts` has
  const listeners = new Set();
  const backedUp = new Set();
  const state = { editing: !!editing };
  const chains = new Map();
  const serial = (path, fn) => { const prev = chains.get(path) || Promise.resolve(); const run = prev.then(fn, fn); const tail = run.then(() => {}, () => {}); chains.set(path, tail); tail.then(() => { if (chains.get(path) === tail) chains.delete(path); }); return run; };
  async function saveNow(path, text, opts) {
    if (!state.editing) { const e = new Error('vdm is read-only on this vault. Turn editing on to save.'); e.readOnly = true; throw e; }
    const old = texts.get(path);
    if (old !== undefined && !backedUp.has(path) && vault.kind === 'fsa') {
      backedUp.add(path);
      try { await vault.writeText('.vdm-backup/' + day() + '/' + path, old); } catch (e) { /* a backup that cannot be made must not stop the save: the vault is the user's own folder */ }
    }
    const r = await writeSafely(vault, path, text, old, opts);
    texts.set(path, r.text); hold(path); if (!files.includes(path)) files.push(path);
    build(); api.emit(); return r;
  }
  /* base: the body the writer started from. When the note says something else by now (another device), the two are put together. -> { body, both } */
  const plain = body => serializeBlocks(parseBlocks(body));
  async function writeBodyNow(path, bodyLf, { base, onWait } = {}) {
    let n = index.byPath.get(path), both = false; if (!n) return;
    if (base != null && plain(n.body) !== base) { const t = together(base, bodyLf, plain(n.body)); bodyLf = t.text; both = t.both; }
    const text = applyBody(n.text, bodyLf);
    if (text !== n.text) both = (await saveNow(path, text, { onWait })).both || both;
    n = index.byPath.get(path); return { body: n ? plain(n.body) : bodyLf, both };
  }
  /* what another device wrote */
  const takeIn = (path, gone) => serial(path, async () => {
    if (gone) { const i = files.indexOf(path); if (i < 0 && !texts.has(path)) return; texts.delete(path); if (i >= 0) files.splice(i, 1); }
    else if (/\.md$/i.test(path)) { const t = await vault.readText(path); hold(path); if (t === texts.get(path)) return; texts.set(path, t); if (!files.includes(path)) files.push(path); }
    else if (!files.includes(path)) files.push(path); else return;
    build(); api.emit();
  });
  const own = path => path.startsWith(campaignPath + '/') && !path.split('/').some(x => x.startsWith('.'));
  const api = {
    name: campaignPath, vaultName: vault.name, vault, mapping,
    get index() { return index; },
    get editing() { return state.editing; },
    setEditing(on) { state.editing = !!on; lsSet('vdm:edit|' + (vaultId || vault.name), on ? '1' : ''); api.emit(); },
    note: p => index.byPath.get(p),
    all: () => index.notes,
    byName: name => index.resolve(name) || undefined,
    byType: t => index.byType[t] || [],
    backlinks: n => index.backlinks.get(n.path) || [],
    subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    emit: () => listeners.forEach(f => f()),
    setMapping(folder, type) { mapping[folder] = type; lsSet(mapKey, JSON.stringify(mapping)); build(); api.emit(); },
    folders: () => topFolders(files, campaignPath, camp.dirs).map(f => ({ name: f, kind: mapping[f] || OTHER, auto: auto[f] || OTHER, count: [...texts.keys()].filter(p => p.startsWith(campaignPath + '/' + f + '/')).length })),
    resetMapping() { for (const f of Object.keys(mapping)) mapping[f] = auto[f] || OTHER; lsSet(mapKey, '{}'); build(); api.emit(); },
    /* every save goes through here. Saves of one note wait their turn: a second save that started before the first one finished would be sent with an
       out-of-date version number (and be refused as "changed somewhere else"), or compare against text that has not been updated yet and be skipped. */
    save: (path, text) => serial(path, () => saveNow(path, text)),
    /* the body is what the editor owns; the properties at the top of the file are left exactly as they were */
    writeBody: (path, bodyLf, opts) => serial(path, () => writeBodyNow(path, bodyLf, opts)),
    /* keeps up with the other devices; the shelves join in (beside). -> stop() */
    beside: new Set(),
    follow: opts => (vault.hosted && vault.changes ? follow(vault, upTo, () => [{ owns: own, has: p => held.get(p), take: takeIn }, ...api.beside], opts) : () => {}),
    setProps: (path, changes) => serial(path, async () => {
      const { patchFrontmatter } = await import('../../../dmforge-v2/src/core/frontmatter.js');
      const n = index.byPath.get(path); if (!n) return;
      await saveNow(path, patchFrontmatter(n.text, changes));
    }),
    /* adds text to a note: a line under one of the session headings, or a block at the end */
    addTo: (path, { heading, line, markdown }) => serial(path, async () => {
      const { fileUnder } = await import('./blocks.js');
      const n = index.byPath.get(path); if (!n) return false;
      let bs = parseBlocks(n.body);
      if (heading) bs = fileUnder(bs, heading, line).blocks;
      else bs = [...bs, ...parseBlocks(markdown)];
      await writeBodyNow(path, serializeBlocks(bs));
      return true;
    }),
    /* the next session: its number is one more than the highest so far, and it is named the way your sessions are ("Session 5", "Episode 5") */
    nextSession() {
      const list = index.byType.session || [];
      const nums = list.map(n => n.snum).filter(Number.isFinite);
      const n = (nums.length ? Math.max(...nums) : list.length) + 1;
      const last = list.find(x => x.snum != null) || list[0];
      const word = last ? ((/^(?:\d{4}-\d{2}-\d{2}\s+)?(session|episode|ep\.?|chapter|part|game)\b/i.exec(last.name) || [])[1] || 'Session') : 'Session';
      const w = word[0].toUpperCase() + word.slice(1).toLowerCase();
      return { n, name: w + ' ' + n, date: new Date().toISOString().slice(0, 10) };
    },
    /* makes the next session; what was unfinished in the last one comes with it (api.lastCarry says what) */
    async createSession({ carry = true } = {}) {
      const { n, name, date } = api.nextSession();
      const prev = (index.byType.session || [])[0];
      const c = carry && prev ? carryOver(prev.body, prev.name) : null;
      api.lastCarry = c && c.count ? c : null;
      return api.create('session', name, '---\ndate: ' + date + '\nnumber: ' + n + '\n---\n# ' + name + '\n\n' + (c && c.count ? c.markdown + '\n' : ''));
    },
    images: () => files.filter(f => /\.(png|jpe?g|gif|webp|svg)$/i.test(f)),
    async imageUrl(path) { const b = await vault.readBlob(path); return URL.createObjectURL(b); },
    /* a note goes to the vault's trash (not deleted); the caller keeps the text so it can be put back */
    async archive(path) {
      if (!state.editing) { const e = new Error('vdm is read-only on this vault.'); e.readOnly = true; throw e; }
      const old = texts.get(path); if (old === undefined) return null;
      await vault.moveToTrash(path);
      texts.delete(path); const i = files.indexOf(path); if (i >= 0) files.splice(i, 1);
      build(); api.emit();
      return old;
    },
    /* a note that came back from the server's trash */
    async adopt(path) {
      texts.set(path, await vault.readText(path)); if (!files.includes(path)) files.push(path);
      build(); api.emit(); return index.byPath.get(path);
    },
    async create(type, name, body) {
      const clean = String(name).trim(); if (!clean) return null;
      const ex = api.byName(clean); if (ex) return ex;
      const { path, folder, isNewFolder } = newNotePath({ path: campaignPath }, mapping, type, clean, working);
      if (isNewFolder) { mapping[folder] = type; lsSet(mapKey, JSON.stringify(mapping)); }
      const info = typeInfo(type);
      const text = body != null ? body : '---\ntags:\n  - ' + type + '\n---\n# ' + clean + '\n\n';
      void info;
      await api.save(path, text);
      return index.byPath.get(path);
    },
  };
  if (!state.editing && lsGet('vdm:edit|' + (vaultId || vault.name))) state.editing = true;
  return api;
}

export async function openPractice() {
  const vault = new MemoryVault(demoFiles(), 'Practice');
  return openCampaignStore(vault, DEMO_CAMPAIGN, { editing: true, vaultId: 'practice' });
}
export { CORE_TYPES };
