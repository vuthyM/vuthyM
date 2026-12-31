/* Notes on more than one device: putting two changes together, waiting for the server, and following what others write */
import test from 'node:test';
import assert from 'node:assert/strict';
import { together, writeSafely, follow, stillToSave } from '../src/lib/together.js';
import { readLists } from '../../dmforge-v2/src/core/clocks.js';
import { changeClocks } from '../src/lib/clocks.js';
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
      async readText(p) { if (s.down) throw off(); const f = s.files.get(p); if (!f) { const e = new Error('none'); e.status = 404; throw e; } seen.set(p, f.v); return f.t; },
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

test('the properties at the top: two devices change different ones, both changes hold and none is there twice', () => {
  const b = '---\ntype: character\nclass: wizard\nlevel: 3\nspells:\n  - Shield\n  - Sleep\n---\n# Ann\n\nx\n';
  const m = b.replace('level: 3', 'level: 4').replace('  - Sleep\n', '  - Sleep\n  - Web\n'), t = b.replace('class: wizard', 'class: Wizard').replace('---\n# Ann', 'mapid: q1\n---\n# Ann').replace('\nx\n', '\nx\n\ny\n');
  const r = together(b, m, t); assert.equal(r.both, false);
  assert.equal(r.text, '---\ntype: character\nclass: Wizard\nlevel: 4\nspells:\n  - Shield\n  - Sleep\n  - Web\nmapid: q1\n---\n# Ann\n\nx\n\ny\n');
  assert.equal(together('---\na: 1\nb: 2\n---\nx\n', '---\na: 1\n---\nx\n', '---\na: 5\nb: 2\n---\nx\n').text, '---\na: 5\n---\nx\n', 'what one took out stays out');
  assert.equal(together('x\n', '---\na: 1\n---\nx\n', 'x\n\ny\n').text, '---\na: 1\n---\nx\n\ny\n', 'a note that gets its first properties');
  assert.equal(together('---\na: 1\n---\nx\n\n---\n\ny\n', '---\na: 1\n---\nx\n\n---\n\nz\n', '---\na: 2\n---\nx\n\n---\n\ny\n').text, '---\na: 2\n---\nx\n\n---\n\nz\n', 'a line across the page is not the end of the properties');
  assert.equal(together('---\r\na: 1\r\n---\r\nx\r\n', '---\r\na: 2\r\n---\r\nx\r\n', '---\r\na: 1\r\nb: 1\r\n---\r\nx\r\n').text, '---\r\na: 2\r\nb: 1\r\n---\r\nx\r\n', 'line ends of Windows');
});
const pair = async files => { const s = server(files), va = s.device(), vb = s.device(), open = (v, id) => openCampaignStore(v, 'Camp', { editing: true, vaultId: id }), a = await open(va, 'a'), b = await open(vb, 'b'), o = { every: 5, hidden: () => false, on: null }; return { s, a, b, va, vb, o }; };
test('a newer version that something else has read meanwhile does not make a save undo it', async () => {
  const s = server({ 'C/NPCs/A.md': '# A\n\none\n' }), v1 = s.device(), v2 = s.device(), a = await openCampaignStore(v1, 'C', { editing: true }), b = await openCampaignStore(v2, 'C', { editing: true }), P = 'C/NPCs/A.md';
  await b.save(P, '# A\n\none\n\nfrom b\n'); await v1.readText(P);                 // read past the store: its version is known now, its text is not in the store
  await a.save(P, '# A\n\none\n\nfrom a\n'); const now = s.files.get(P).t; assert.match(now, /from a/); assert.match(now, /from b/);
});
test('a note archived on one device while it is typed in on the other comes back with what was typed', async () => {
  const P = 'Camp/NPCs/Ann.md', { s, a, b, o } = await pair({ [P]: '---\ntype: npc\n---\n# Ann\n\nold\n' }), stop = b.follow(o);
  await a.archive(P); await wait(40); assert.equal(b.note(P), undefined);
  assert.equal(await b.writeBody(P, '# Ann\n\nold\n', { base: '# Ann\n\nold\n' }), undefined, 'nothing typed: it stays archived'); assert.equal(s.files.has(P), false);
  const r = await b.writeBody(P, '# Ann\n\nold\n\nnew\n', { base: '# Ann\n\nold\n' }); stop();
  assert.equal(r.back, true); assert.equal(s.files.get(P).t, '---\ntype: npc\n---\n# Ann\n\nold\n\nnew\n'); assert.ok(b.note(P));
});
test('a note archived elsewhere stays open while somebody writes in it here, and closes when nobody does', async () => {
  const P = 'Camp/NPCs/Ann.md', old = '# Ann\n\nold\n', { s, a, b, o } = await pair({ [P]: old }), stop = b.follow(o), stopA = a.follow(o); let one = true, two = false;
  const w = b.writing(P, () => one), v = b.writing(P, () => two);
  await a.archive(P); await wait(40); assert.ok(b.note(P), 'the cursor is in it: it stays'); assert.equal(s.files.has(P), false, 'and is not written by that alone');
  w.free(); await wait(5); assert.ok(b.note(P));
  const r = await b.writeBody(P, old + '\nnew\n', { base: old }); assert.equal(r.back, true); assert.equal(s.files.get(P).t, old + '\nnew\n');
  assert.equal((await b.writeBody(P, old + '\nnew, more\n', { base: old + '\nnew\n' })).back, false, 'said once'); await wait(20); assert.match(a.note(P).text, /new, more/);
  // again, and now nothing is typed: open as long as one of the two pages is in use
  await a.archive(P); await wait(40); assert.ok(b.note(P)); one = false; two = true; w.free(); await wait(5); assert.ok(b.note(P)); two = false; v.free(); await wait(5); assert.equal(b.note(P), undefined); assert.equal(s.files.has(P), false);
  await b.save(P, old); one = true; await wait(20); await a.archive(P); await wait(40); assert.ok(b.note(P)); w.stop(); v.stop(); await wait(5); assert.equal(b.note(P), undefined, 'the page is gone'); stop(); stopA();
});
test('a note that is only still open here: archived here too, brought back elsewhere, or written to by something else', async () => {
  const P = 'Camp/NPCs/Ann.md', old = '# Ann\n\nold\n', { s, a, b, vb, o } = await pair({ [P]: old }), stop = b.follow(o), w = b.writing(P, () => true); let trashed = 0; const trash = vb.moveToTrash; vb.moveToTrash = p => { trashed++; return trash.call(vb, p); };
  await a.archive(P); await wait(40); assert.equal(await b.archive(P), old); assert.equal(trashed, 0, 'it is in the trash already'); assert.equal(b.note(P), undefined);
  await a.save(P, old); await wait(40); assert.ok(b.note(P)); await a.archive(P); await wait(40); await a.save(P, old); await wait(40);          // brought back as it was
  assert.equal((await b.writeBody(P, old + '\nnew\n', { base: old })).back, false, 'it was not away any more'); w.free(); await wait(5); assert.ok(b.note(P));
  await a.archive(P); await wait(40); await b.addTo(P, { markdown: 'added' }); assert.match(s.files.get(P).t, /new\n\nadded/); stop(); w.stop(); await wait(5); assert.ok(b.note(P));
});
test('the same before the other device has heard of it, and a new note of that name is not refused', async () => {
  const P = 'Camp/NPCs/Ann.md', { s, a, b, o } = await pair({ [P]: '# Ann\n\nold\n' });
  await a.archive(P); await b.writeBody(P, '# Ann\n\nold\n\nnew\n', { base: '# Ann\n\nold\n' }); assert.match(s.files.get(P).t, /new/);
  const stop = a.follow(o); await wait(30); assert.match(a.note(P).text, /new/); stop();
  const go = b.follow(o); await a.archive(P); await wait(40); go(); await b.create('npc', 'Ann'); assert.ok(s.files.get(P));
});
test('ticks, clocks and properties set from an old copy keep what the other device did', async () => {
  const P = 'Camp/Sessions/One.md', C = 'Camp/Clocks and Standing.md', { s, a, b } = await pair({ [P]: '---\nnumber: 1\n---\n# One\n\n- [ ] a\n\n- [ ] b\n' });
  const old = b.note(P).text; await a.save(P, a.note(P).text.replace('- [ ] a', '- [x] a')); await b.save(P, old.replace('- [ ] b', '- [x] b'), { from: old });
  assert.match(s.files.get(P).t, /\[x\] a[^]*\[x\] b/);
  await a.setProps(P, { map: 'Crypt' }); await b.setProps(P, { date: '2026-01-01' }); assert.match(s.files.get(P).t, /map: Crypt/); assert.match(s.files.get(P).t, /date:/);
  // clocks: b has not heard of a's yet
  await changeClocks(a, l => l.clocks.push({ name: 'Flood', size: 6, filled: 1, link: '', note: '' })); await changeClocks(b, l => l.clocks.push({ name: 'War', size: 4, filled: 2, link: '', note: '' }));
  await changeClocks(a, x => { x.clocks[0].filled++; }); await changeClocks(b, x => { x.clocks.find(c => c.name === 'Flood').filled += 2; });      // both fill slices of the same one
  assert.equal(readLists(s.files.get(C).t).clocks.find(c => c.name === 'Flood').filled, 4); await changeClocks(a, x => { x.clocks.splice(x.clocks.findIndex(c => c.name === 'War'), 1); x.standings.push({ name: 'Court', value: 1, note: '' }); });
  assert.deepEqual(readLists(s.files.get(C).t).clocks.map(c => c.name), ['Flood']); await changeClocks(b, x => { x.clocks.push({ name: 'War', filled: 3, size: 4, link: '', note: '' }); }); assert.equal(readLists(s.files.get(C).t).standings.length, 1);
  const l = readLists(s.files.get(C).t); assert.deepEqual(l.clocks.map(c => c.name).sort(), ['Flood', 'War'], s.files.get(C).t);
});
test('one note that cannot be read does not hold up the rest, and a copy from before is asked for again', async () => {
  const { s, a, b, vb, o } = await pair({ 'Camp/NPCs/Ann.md': '# Ann\n', 'Camp/NPCs/Bob.md': '# Bob\n' }), read = vb.readText;
  vb.readText = async p => { if (p.endsWith('Ann.md')) throw Object.assign(new Error('broken'), { status: 500 }); return read(p); };
  await a.save('Camp/NPCs/Ann.md', '# Ann\n\n1\n'); await a.save('Camp/NPCs/Bob.md', '# Bob\n\n1\n'); const stop = b.follow(o); await wait(40);
  assert.match(b.note('Camp/NPCs/Bob.md').text, /1/); vb.readText = read; await wait(40); assert.match(b.note('Camp/NPCs/Ann.md').text, /1/); stop(); void s;
});
test('two hundred notes changed elsewhere are taken in together', async () => {
  const files = {}; for (let i = 0; i < 200; i++) files['Camp/NPCs/N' + i + '.md'] = '# N' + i + '\n'; const { a, b, o } = await pair(files);
  for (let i = 0; i < 200; i++) await a.save('Camp/NPCs/N' + i + '.md', '# N' + i + '\n\nnew\n'); let told = 0; b.subscribe(() => told++); const stop = b.follow(o);
  for (let i = 0; i < 60 && !b.all().every(n => /new/.test(n.text)); i++) await wait(10); await wait(70); stop(); assert.ok(b.all().every(n => /new/.test(n.text))); assert.ok(told >= 1 && told < 12, 'told ' + told);
});
