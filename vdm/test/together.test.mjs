/* Notes on more than one device: putting two changes together, waiting for the server, and following what others write */
import test from 'node:test';
import assert from 'node:assert/strict';
import { together, writeSafely, follow, stillToSave } from '../src/lib/together.js';
import { openCampaignStore } from '../src/lib/store.js';
import { MemoryVault } from '../../dmforge-v2/src/core/vault.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
/* a server with several devices on it */
function server(files) {
  const s = { files: new Map(Object.entries(files).map(([p, t]) => [p, { t, v: 1 }])), log: [], down: false };
  s.device = () => {
    const seen = new Map(), off = () => { const e = new Error('away'); e.offline = true; return e; }, mem = () => new MemoryVault(Object.fromEntries([...s.files].map(([p, f]) => [p, f.t])), 'S');
    return { hosted: true, kind: 'server', name: 'S', versions: seen, writes: 0,
      async list(p) { return mem().list(p); }, async exists(p) { return s.files.has(p); },
      async readText(p) { if (s.down) throw off(); const f = s.files.get(p); if (!f) throw new Error('none'); seen.set(p, f.v); return f.t; },
      async writeText(p, t) { if (s.down) throw off(); await wait(1); const f = s.files.get(p); if (f && f.v !== seen.get(p)) { const e = new Error('This note changed on the server since you started editing it.'); e.conflict = 'changed'; throw e; } const v = (f ? f.v : 0) + 1; s.files.set(p, { t, v }); seen.set(p, v); s.log.push({ path: p, version: v, action: 'write' }); this.writes++; },
      async moveToTrash(p) { s.files.delete(p); seen.delete(p); s.log.push({ path: p, version: 9, action: 'trash' }); },
      async changes(n) { if (s.down) throw off(); const c = new Map(); for (const x of s.log.slice(n)) c.set(x.path, x); return { seq: s.log.length, more: false, changes: [...c.values()] }; }, async seqNow() { return s.log.length; } };
  };
  return s;
}

test('two changes are put together, and nothing that either wrote is lost', () => {
  const base = '# A\n\none\n\ntwo\n';
  assert.deepEqual(together(base, '# A\n\none!\n\ntwo\n', '# A\n\none\n\ntwo?\n'), { text: '# A\n\none!\n\ntwo?\n', both: false });
  assert.deepEqual(together(base, base + '\nmine\n', base + '\ntheirs\n'), { text: base + '\ntheirs\n\nmine\n', both: false });
  const t = together(base, '# A\n\nmine\n\ntwo\n', '# A\n\ntheirs\n\ntwo\n'); assert.equal(t.both, true); assert.match(t.text, /theirs\n\nmine\n\ntwo/);
  assert.deepEqual(together('a\nb\n', 'a\nb, mine\n', 'a\nb\n\ntheirs\n'), { text: 'a\nb, mine\n\ntheirs\n', both: false }, 'one changes the last line, the other adds after it');
  assert.deepEqual(together('a\nb\n', 'a\nb\n\nmine\n', 'a\nb, theirs\n'), { text: 'a\nb, theirs\n\nmine\n', both: false });
  assert.equal(together('---\nhp: 5\n---\nx\n', '---\nhp: 7\n---\nx\n', '---\nhp: 9\n---\nx\n').text, '---\nhp: 7\n---\nx\n', 'a property is there once');
});
test('two hundred made-up pairs of changes: every line either of them wrote is there', () => {
  let r = 7; const rnd = n => (r = (r * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 200; k++) {
    const base = Array.from({ length: 1 + rnd(8) }, (_, i) => 'line ' + i), edit = who => { const a = base.slice(), mine = []; for (let i = 0; i <= rnd(3); i++) { const at = rnd(a.length + 1), l = who + k + '-' + i; mine.push(l); if (rnd(2)) a.splice(at, 0, l); else a.splice(at, 1, l); } return [a, mine.filter(l => a.includes(l))]; };
    const [m, ml] = edit('m'), [t, tl] = edit('t'), out = together(base.join('\n'), m.join('\n'), t.join('\n')).text.split('\n');
    for (const l of [...ml, ...tl]) assert.ok(out.includes(l), l + ' of ' + JSON.stringify({ base, m, t, out })); for (const l of base) if (m.includes(l) && t.includes(l)) assert.ok(out.includes(l), l);
  }
});
test('a save waits for a server that is away, and is not refused because another device was quicker', async () => {
  const s = server({ 'A/n.md': 'x\n' }), a = s.device(), b = s.device(); await a.readText('A/n.md'); await b.readText('A/n.md');
  let told = 0; s.down = true; const p = writeSafely(a, 'A/n.md', 'x\n\nfrom a\n', 'x\n', { pause: 5, onWait: () => told++ }); await wait(20); assert.equal(stillToSave(), 1); assert.ok(told);
  s.down = false; assert.equal((await p).text, 'x\n\nfrom a\n'); assert.equal(stillToSave(), 0);
  assert.match((await writeSafely(b, 'A/n.md', 'x\n\nfrom b\n', 'x\n')).text, /from a[^]*from b/); assert.match(s.files.get('A/n.md').t, /from a[^]*from b/);
});
test('what one device writes, makes or archives, the other shows; its own writes are not fetched again', async () => {
  const s = server({ 'Camp/Sessions/One.md': '# One\n\nstart\n', 'Camp/NPCs/Ann.md': '# Ann\n' }), va = s.device(), vb = s.device();
  const a = await openCampaignStore(va, 'Camp', { editing: true, vaultId: 'a' }), b = await openCampaignStore(vb, 'Camp', { editing: true, vaultId: 'b' }), stop = b.follow({ every: 5, hidden: () => false, on: null }), P = 'Camp/Sessions/One.md';
  await a.save(P, a.note(P).text + '\nmore\n'); await a.create('npc', 'Bob'); await a.archive('Camp/NPCs/Ann.md'); await wait(60);
  assert.match(b.note(P).text, /more/); assert.ok(b.byName('Bob')); assert.equal(b.byName('Ann'), undefined);
  let reads = 0; const read = vb.readText; vb.readText = p => { reads++; return read.call(vb, p); }; await b.save(P, b.note(P).text + '\nb\n'); await wait(40); assert.equal(reads, 0); stop();
  // both type in the same note without having heard of each other
  const base = '# One\n\nstart\n\nmore\n\nb\n', a0 = await a.writeBody(P, '# One\n\nstart, says a\n\nmore\n', { base: '# One\n\nstart\n\nmore\n' }); assert.match(a0.body, /says a[^]*\nb\n/);
  const b0 = await b.writeBody(P, '# One\n\nstart\n\nmore\n\nb, says b\n', { base }); assert.match(b0.body, /start, says a[^]*b, says b/); assert.equal(b0.both, false); assert.equal(s.files.get(P).t, b0.body);
});
