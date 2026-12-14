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
  assert.equal(n.path, 'Lost Mine/NPCs/Sildar Hallwinter.md');   // no top folder is mapped to NPCs here, so its usual folder is made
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
