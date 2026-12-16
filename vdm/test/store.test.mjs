import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryVault } from '../../dmforge-v2/src/core/vault.js';
import { openCampaignStore, campaignFolders, openPractice, labelOf } from '../src/lib/store.js';

globalThis.localStorage = (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })();

const messy = () => new MemoryVault({
  'Lost Mine/Sessions/Session 1.md': '---\ndate: 2026-01-05\n---\n# Session 1\n\nThey met [[Gundren]].\n',
  'Lost Mine/Characters/NPCs/Gundren.md': '# Gundren\n\nA dwarf.\n',
  'Lost Mine/Places/Phandalin.md': '# Phandalin\n',
  'Lost Mine/Random Stuff/idea.md': 'just an idea\n',
  'Lost Mine/Lost Mine.md': '# Lost Mine\n',
  'Other Campaign/NPCs/X.md': '# X\n',
  'Templates/t.md': 'tpl',
  '.obsidian/app.json': '{}',
}, 'Messy');

test('campaign folders are found at the top of a vault, hidden ones skipped', async () => {
  const f = await campaignFolders(messy());
  assert.deepEqual(f.map(x => x.name).sort(), ['Lost Mine', 'Other Campaign', 'Templates']);
});
test('a campaign is read and its folders sorted into kinds of note', async () => {
  const s = await openCampaignStore(messy(), 'Lost Mine');
  const types = Object.fromEntries(s.all().map(n => [n.name, n.type]));
  assert.equal(types['Session 1'], 'session');
  assert.equal(types['idea'], 'other');
  assert.equal(types['Lost Mine'], 'root');
  assert.equal(s.byName('gundren').name, 'Gundren');
  assert.equal(s.backlinks(s.byName('Gundren')).length, 1);
});
test('a real vault is read-only until editing is turned on, and nothing is written', async () => {
  const v = messy(); const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'a' });
  await assert.rejects(() => s.writeBody('Lost Mine/Characters/NPCs/Gundren.md', '# Gundren\n\nChanged.\n'), e => e.readOnly === true);
  assert.equal(await v.readText('Lost Mine/Characters/NPCs/Gundren.md'), '# Gundren\n\nA dwarf.\n');
});
test('with editing on, the body is saved and the properties are left alone', async () => {
  const v = messy(); const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'b' }); s.setEditing(true);
  await s.writeBody('Lost Mine/Sessions/Session 1.md', '# Session 1\n\nChanged.\n');
  const t = await v.readText('Lost Mine/Sessions/Session 1.md');
  assert.ok(t.startsWith('---\ndate: 2026-01-05\n---\n') && t.includes('Changed.'));
  assert.ok(s.byName('Session 1').body.includes('Changed.'));
});
test('an untouched note is not rewritten', async () => {
  const v = messy(); const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'c' }); s.setEditing(true);
  let writes = 0; const w = v.writeText.bind(v); v.writeText = async (...a) => { writes++; return w(...a); };
  await s.writeBody('Lost Mine/Sessions/Session 1.md', s.byName('Session 1').body);
  assert.equal(writes, 0);
});
test('the first save of a note in a folder vault keeps the original in a backup folder', async () => {
  const v = messy(); v.kind = 'fsa'; const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'd' }); s.setEditing(true);
  await s.writeBody('Lost Mine/Characters/NPCs/Gundren.md', '# Gundren\n\nA dwarf. Changed.\n');
  await s.writeBody('Lost Mine/Characters/NPCs/Gundren.md', '# Gundren\n\nA dwarf. Changed again.\n');
  const keep = [...v.files.keys()].filter(p => p.startsWith('.vdm-backup/'));
  assert.equal(keep.length, 1);
  assert.equal(await v.readText(keep[0]), '# Gundren\n\nA dwarf.\n');
});
test('a new note goes in the folder for its kind (made if the vault has none), and is a real file', async () => {
  const v = messy(); const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'e' }); s.setEditing(true);
  const n = await s.create('npc', 'Sildar Hallwinter');
  assert.equal(n.path, 'Lost Mine/Characters/Sildar Hallwinter.md');   // the vault's own "Characters" folder is read as the NPC folder
  assert.equal(n.type, 'npc');
  assert.ok((await v.readText(n.path)).includes('# Sildar Hallwinter'));
  assert.equal((await s.create('npc', 'sildar hallwinter')).path, n.path, 'the same name is not made twice');
});
test('a kind with no folder yet gets its usual folder', async () => {
  const v = messy(); const s = await openCampaignStore(v, 'Lost Mine', { vaultId: 'f' }); s.setEditing(true);
  const n = await s.create('faction', 'Redbrands');
  assert.equal(n.path, 'Lost Mine/Factions/Redbrands.md');
});
test('changing which kind a folder is changes its notes', async () => {
  const s = await openCampaignStore(messy(), 'Lost Mine', { vaultId: 'g' });
  s.setMapping('Random Stuff', 'item');
  assert.equal(s.byName('idea').type, 'item');
});
test('the practice campaign opens, with editing on', async () => {
  const s = await openPractice();
  assert.ok(s.editing && s.all().length > 10 && s.byType('session').length >= 2);
  assert.equal(labelOf('npc').plural, 'NPCs');
});

const odd = () => new MemoryVault({
  'Phandelver/Episodes/Episode 2 - The Three Rings.md': '# Ep 2\n',
  'Phandelver/Episodes/Episode 10.md': '# Ep 10\n',
  'Phandelver/Party/LeBron James.md': '---\nplayer: Angelo\nclass: Rogue\n---\n# LeBron\n',
  'Phandelver/Creatures/Hollow Knight Colossus.md': '# Hollow Knight Colossus\n',
  'Phandelver/Misc/Epilogue.md': '# Epilogue\n',
  'Phandelver/Misc/Episode 3 - Something.md': '# Ep 3\n',
  'Phandelver/Misc/Xir Valen.md': '---\nplayer: Sam\n---\n# Xir\n',
  'Phandelver/Misc/Zombie.md': '---\ncr: 1/4\n---\n# Zombie\n',
  'Phandelver/Misc/Rift.md': '---\ntags: [location]\n---\n# Rift\n',
  'Phandelver/Misc/Note.md': 'plain\n',
}, 'Odd');
test('folders with unusual names are sorted by what they mean', async () => {
  const s = await openCampaignStore(odd(), 'Phandelver', { vaultId: 'odd' });
  const kinds = Object.fromEntries(s.folders().map(f => [f.name, f.kind]));
  assert.equal(kinds.Episodes, 'session'); assert.equal(kinds.Party, 'player'); assert.equal(kinds.Creatures, 'x:Bestiary'); assert.equal(kinds.Misc, 'other');
});
test('loose notes in a folder that says nothing are sorted by what they say about themselves', async () => {
  const s = await openCampaignStore(odd(), 'Phandelver', { vaultId: 'odd2' });
  const t = n => s.byName(n).type;
  assert.equal(t('Episode 3 - Something'), 'session');
  assert.equal(t('Xir Valen'), 'player');
  assert.equal(t('Zombie'), 'x:Bestiary');
  assert.equal(t('Rift'), 'location');
  assert.equal(t('Note'), 'other');
  assert.equal(t('Epilogue'), 'other');
});
test('sessions are sorted newest number first, with their numbers read from the name', async () => {
  const s = await openCampaignStore(odd(), 'Phandelver', { vaultId: 'odd3' });
  assert.deepEqual(s.byType('session').map(n => n.snum), [10, 3, 2]);
});
test('the sorting you choose wins, is remembered, and can be reset', async () => {
  const s = await openCampaignStore(odd(), 'Phandelver', { vaultId: 'odd4' });
  s.setMapping('Misc', 'item'); assert.equal(s.byName('Epilogue').type, 'item');
  const again = await openCampaignStore(odd(), 'Phandelver', { vaultId: 'odd4' });
  assert.equal(again.byName('Epilogue').type, 'item');
  again.resetMapping(); assert.equal(again.byName('Epilogue').type, 'other');
  assert.equal(again.folders().find(f => f.name === 'Misc').count, 6);
});

test('the next session is numbered one more than the highest and named the way yours are', async () => {
  const v = new MemoryVault({ 'G/Episodes/Episode 2 - Rings.md': '# a\n', 'G/Episodes/Episode 4.md': '# b\n' }, 'G');
  const s = await openCampaignStore(v, 'G', { vaultId: 'ns' }); s.setEditing(true);
  const n = s.nextSession();
  assert.equal(n.n, 5); assert.equal(n.name, 'Episode 5');
  const made = await s.createSession();
  assert.equal(made.path, 'G/Episodes/Episode 5.md');
  assert.equal(made.type, 'session'); assert.equal(made.snum, 5);
  assert.ok(made.text.startsWith('---\ndate: ') && made.text.includes('number: 5'));
  assert.equal(s.nextSession().name, 'Episode 6');
});
test('a vault with no sessions starts at Session 1', async () => {
  const s = await openCampaignStore(new MemoryVault({ 'G/Notes/a.md': '# a\n' }, 'G2'), 'G', { vaultId: 'ns2' });
  assert.equal(s.nextSession().name, 'Session 1');
});

/* a vault that behaves like the server: every write is slow, and a write that is not based on the latest version is refused */
function slowServerVault() {
  const v = new MemoryVault({ 'Camp/NPCs/Tam.md': '---\nrole: ferryman\n---\n# Tam\n\nOne.\n', 'Camp/Sessions/S1.md': '# S1\n' }, 'slow');
  v.version = 1; v.writes = 0; v.refused = 0; v.inflight = 0; v.maxInflight = 0;
  const w = v.writeText.bind(v);
  v.writeText = async (p, t) => {
    const based = v.version; v.inflight++; v.maxInflight = Math.max(v.maxInflight, v.inflight);
    await new Promise(r => setTimeout(r, 20));
    v.inflight--;
    if (v.sabotage) v.version++;           // somebody else wrote while this was on its way
    if (based !== v.version) { v.refused++; const e = new Error('changed somewhere else'); e.conflict = true; throw e; }
    v.version++; v.writes++; await w(p, t);
  };
  return v;
}
test('saves of one note take turns, so quick saves are never refused as "changed elsewhere"', async () => {
  const v = slowServerVault(); const s = await openCampaignStore(v, 'Camp', { editing: true });
  const p = 'Camp/NPCs/Tam.md';
  await Promise.all([s.writeBody(p, '# Tam\n\nTwo.\n'), s.writeBody(p, '# Tam\n\nThree.\n'), s.writeBody(p, '# Tam\n\nFour.\n')]);
  assert.equal(v.refused, 0); assert.equal(v.maxInflight, 1);
  assert.equal(s.byName('Tam').body.trim().endsWith('Four.'), true);
  assert.ok((await v.readText(p)).includes('Four.')); assert.ok((await v.readText(p)).startsWith('---\nrole: ferryman'));
});
test('putting a note back to how it was while a save is still running is not skipped', async () => {
  const v = slowServerVault(); const s = await openCampaignStore(v, 'Camp', { editing: true });
  const p = 'Camp/NPCs/Tam.md'; const original = s.byName('Tam').body;
  const a = s.writeBody(p, '# Tam\n\nChanged.\n'); const b = s.writeBody(p, original); await Promise.all([a, b]);
  assert.ok((await v.readText(p)).includes('One.') && !(await v.readText(p)).includes('Changed.'));
});
test('a failed save does not hold up the next one', async () => {
  const v = slowServerVault(); const s = await openCampaignStore(v, 'Camp', { editing: true });
  const p = 'Camp/NPCs/Tam.md'; v.sabotage = true;                     // somebody else wrote: the first save is refused
  const first = s.writeBody(p, '# Tam\n\nMine.\n').catch(e => e); const err = await first; assert.ok(err.conflict);
  v.sabotage = false;                                                 // the next one is tried (and goes through)
  await s.writeBody(p, '# Tam\n\nAgain.\n'); assert.ok((await v.readText(p)).includes('Again.'));
  assert.equal(v.maxInflight, 1);
});
test('jotting two lines at once keeps both', async () => {
  const v = slowServerVault(); const s = await openCampaignStore(v, 'Camp', { editing: true });
  const p = 'Camp/Sessions/S1.md';
  await Promise.all([s.addTo(p, { heading: 'NPCs', line: '- [[Tam]]' }), s.addTo(p, { heading: 'Locations', line: '- [[Dock]]' })]);
  const t = await v.readText(p); assert.ok(t.includes('[[Tam]]') && t.includes('[[Dock]]'), t); assert.equal(v.refused, 0);
});
