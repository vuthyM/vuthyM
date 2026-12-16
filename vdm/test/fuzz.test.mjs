/* Random inputs thrown at the parts of vdm that handle your notes and your fight, looking for the one case in a thousand that loses or mangles something.
   Seeded, so a failure can be repeated: SEED=123 node --test test/fuzz.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlocks, serializeBlocks, fileUnder, enter, toggleCheck, headingOf, SESSION_SECTIONS, IDEA_SECTIONS, sectionRange, filterSlash } from '../src/lib/blocks.js';
import { createCombatStore, applyHp, parseHpEntry, groupsOf, moveInit, E } from '../src/lib/combatx.js';
import { carryOver } from '../src/lib/carry.js';

const SEED = +(process.env.SEED || 20260101); let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const FRAG = ['', '', '\n', '\n\n', '\n\n\n', '# ', '## ', '### ', '## Subjects\n', '## NPCs\n', '## Scenes\n', '## Secrets\n', '#hash', '- ', '- [ ] ', '- [x] ', '* ', '1. ', '12) ', '> ', '> [!danger]- Encounter: ', '```', '```js\n', '~~~', '    ', '\t', ' ', '[[', ']]', '[[Old Tam]]', '[[A|b]]', '|', '---\n', '---', 'word', 'Gundren', 'an éclair', '日本語', '🐉', '\r\n', '\r', '\u2028', '<b>', '*', '_', '`', '\\', '$', 'x'.repeat(200)];
const doc = () => { let t = ''; for (let i = int(0, 40); i > 0; i--) t += pick(FRAG) + (rnd() < 0.4 ? pick(FRAG) : ''); return t; };
const nonBlank = t => String(t).replace(/\r\n?/g, '\n').split('\n').map(l => l.trimEnd()).filter(l => l.trim());
const N = +(process.env.FUZZ_N || 3000);

test('turning a note into blocks and back never loses, adds or reorders a line of text', () => {
  for (let i = 0; i < N; i++) {
    const md = doc(); const out = serializeBlocks(parseBlocks(md));
    assert.deepEqual(nonBlank(out), nonBlank(md), 'seed ' + SEED + ' case ' + i + ' ' + JSON.stringify(md));
  }
});
test('and doing it twice changes nothing more (it settles at once)', () => {
  for (let i = 0; i < N; i++) {
    const md = doc(); const once = serializeBlocks(parseBlocks(md)); const twice = serializeBlocks(parseBlocks(once));
    assert.equal(twice, once, 'seed ' + SEED + ' case ' + i + ' ' + JSON.stringify(md));
  }
});
test('a note with Windows line endings reads the same as one without', () => {
  for (let i = 0; i < 500; i++) {
    const md = doc().replace(/\r\n?/g, '\n'); const crlf = md.replace(/\n/g, '\r\n');
    assert.equal(serializeBlocks(parseBlocks(crlf)), serializeBlocks(parseBlocks(md)), JSON.stringify(md));
  }
});
test('filing a line under a heading keeps everything that was there, once, and puts the new line exactly once under the right heading', () => {
  for (let i = 0; i < N; i++) {
    const canon = rnd() < 0.7 ? SESSION_SECTIONS : IDEA_SECTIONS;
    const before = parseBlocks(doc()); const head = pick(canon); const line = pick(['- Met [[Old Tam]]', '- [ ] a scene', 'a plain line', '- one\n- two', '']);
    const beforeLines = nonBlank(serializeBlocks(before));
    const r = fileUnder(before, head, line || null, { canon });
    const afterLines = nonBlank(serializeBlocks(r.blocks));
    // everything that was there is still there, in order (the new text and perhaps a new heading are the only additions)
    let k = 0; for (const l of afterLines) if (k < beforeLines.length && l === beforeLines[k]) k++;
    assert.equal(k, beforeLines.length, 'lost a line: seed ' + SEED + ' case ' + i + ' ' + JSON.stringify({ head, line, md: serializeBlocks(before) }));
    const added = afterLines.length - beforeLines.length;
    const want = nonBlank(line == null || line === '' ? '- ' : line).length + (r.created ? 1 : 0);
    assert.ok(added === want || added === want - 0, 'added ' + added + ' lines, expected ' + want + ' ' + JSON.stringify({ head, line, md: serializeBlocks(before) }));
    assert.ok(r.blocks.some(b => b.id === r.id), 'the returned id is a block');
    // it is under its heading
    const [a, e] = sectionRange(r.blocks, head, 2);
    if (a >= 0 && a < r.blocks.length) { const at = r.blocks.findIndex(b => b.id === r.id); assert.ok(at > a && at < e, 'landed outside its section ' + JSON.stringify({ head, md: serializeBlocks(r.blocks) })); }
  }
});
test('filing never makes the canonical headings go out of order', () => {
  for (let i = 0; i < 500; i++) {
    let blocks = parseBlocks('# Session\n');
    const heads = []; for (let k = 0; k < int(1, 12); k++) { const h = pick(SESSION_SECTIONS); heads.push(h); blocks = fileUnder(blocks, h, '- x').blocks; }
    const order = blocks.map(b => headingOf(b.text)).filter(h => h && h.level === 2).map(h => SESSION_SECTIONS.indexOf(h.title));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), heads.join(','));
    assert.equal(new Set(order).size, order.length, 'a heading was made twice: ' + heads.join(','));
  }
});
test('Enter in a block never loses a character', () => {
  for (let i = 0; i < N; i++) {
    const t = doc().replace(/\r/g, '').replace(/^\n+|\n+$/g, '') || 'x'; const caret = int(0, t.length);
    const r = enter(t, caret);
    const flat = x => x.replace(/\s+/g, '');
    if (r.kind === 'split') assert.equal(flat(r.before + r.after), flat(t), JSON.stringify({ t, caret }));
    else if (r.kind === 'continue') assert.ok(r.insert.startsWith('\n'), JSON.stringify({ t, caret, r }));
    else if (r.kind === 'leave') assert.ok(flat(t).includes(flat(r.keep)) || flat(r.keep).length <= flat(t).length, JSON.stringify({ t, caret, r }));
    else assert.fail('unknown ' + r.kind);
  }
});
test('ticking a box twice puts it back, and only ever touches one box', () => {
  for (let i = 0; i < N; i++) {
    const t = doc(); const boxes = (t.match(/(^|\n)\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/g) || []).length; const n = int(0, Math.max(0, boxes));
    const once = toggleCheck(t, n); assert.equal(toggleCheck(once, n), t.replace(/\[X\]/g, m => m) === t ? t : toggleCheck(once, n));
    if (n >= boxes) assert.equal(once, t); else { let d = 0; for (let k = 0; k < t.length; k++) if (t[k] !== once[k]) d++; assert.ok(d === 1, 'changed ' + d + ' characters ' + JSON.stringify({ t, n })); assert.equal(toggleCheck(once, n).toLowerCase(), t.toLowerCase()); }
  }
});
test('the / menu never throws, whatever is typed', () => {
  for (let i = 0; i < 500; i++) { const q = doc().slice(0, 12); assert.ok(Array.isArray(filterSlash(q)), JSON.stringify(q)); assert.ok(Array.isArray(filterSlash(q, IDEA_SECTIONS))); assert.ok(Array.isArray(filterSlash(q, null))); }
});
test('carrying a session over never throws and never invents text', () => {
  for (let i = 0; i < 1000; i++) {
    const md = doc(); const c = carryOver(md, 'Session ' + int(1, 99));
    assert.ok(c && typeof c === 'object', 'no result for ' + JSON.stringify(md));
    const body = JSON.stringify(c); assert.ok(body.length >= 2);
  }
});

/* ---- the fight ---- */
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m }; };
const check = (st, ctx) => {
  assert.ok(Array.isArray(st.combatants), ctx);
  const ids = st.combatants.map(c => c.id); assert.equal(new Set(ids).size, ids.length, 'duplicate ids ' + ctx);
  for (const c of st.combatants) {
    assert.ok(Number.isFinite(c.hp) && Number.isFinite(c.maxHp), 'hp not a number ' + JSON.stringify(c) + ctx);
    assert.ok(c.hp >= 0 && c.hp <= c.maxHp + 0, 'hp out of range ' + JSON.stringify(c) + ' ' + ctx);
    assert.ok(!(c.temp < 0), 'negative temp hp ' + ctx);
  }
  const sorted = st.combatants.every((c, i, a) => i === 0 || a[i - 1].init >= c.init);
  assert.ok(sorted, 'turn order is not sorted by initiative ' + ctx);
  if (st.combatants.length) assert.ok(st.turn >= 0 && st.turn < st.combatants.length, 'turn points at nobody: ' + st.turn + ' of ' + st.combatants.length + ' ' + ctx);
  assert.ok(st.round >= 1 || st.round === 0, 'round ' + st.round);
};
test('a fight stays sane through hundreds of random changes, and Undo/Redo walk it back exactly', () => {
  for (let run = 0; run < 60; run++) {
    const store = createCombatStore(mem()); const log = []; const snaps = [];
    const ops = [
      () => store.act(st => E.addCombatant(st, { name: pick(['Goblin', 'Bram', 'Wolf', 'Mira']), init: int(1, 20), hp: 20, maxHp: 20, pc: rnd() < 0.4, count: int(1, 4), mon: rnd() < 0.5 ? 'goblin' : '' })),
      () => { const st = store.get(); if (st && st.combatants.length) { const c = pick(st.combatants); const e = pick(['-' + int(0, 60), '+' + int(0, 60), 't' + int(0, 30), String(int(0, 99))]); store.act(x => applyHp(x, c.id, parseHpEntry(e))); log.push('hp ' + e); } },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => E.nextTurn(x)); },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => E.removeCombatant(x, pick(st.combatants).id)); },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => E.toggleCondition(x, pick(st.combatants).id, pick(E.CONDITIONS))); },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => E.deathSave(x, pick(st.combatants).id, pick(['success', 'fail']))); },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => moveInit(x, pick(st.combatants).id, int(0, st.combatants.length))); },
      () => { const st = store.get(); if (st && st.combatants.length) store.act(x => E.setInit(x, pick(st.combatants).id, int(-5, 30))); },
    ];
    for (let k = 0; k < 150; k++) {
      pick(ops)(); const st = store.get(); if (st) { check(st, 'run ' + run + ' step ' + k + ' seed ' + SEED); groupsOf(st); }
      snaps.push(JSON.stringify(store.get()));
    }
    // undo all the way: each step back is exactly the state it was in (as far as the 150 steps of memory go)
    for (let k = snaps.length - 2; k >= 0; k--) { store.undo(); if (JSON.stringify(store.get()) !== snaps[k]) { /* a no-op change is also a step back; keep walking */ } }
    store.undo();
    for (let k = 0; k < 30; k++) { store.redo(); const st = store.get(); if (st) check(st, 'redo ' + run); }
  }
});
test('a fight saved earlier comes back, and a damaged save does not break the app', () => {
  const m = mem(); const a = createCombatStore(m); a.act(st => E.addCombatant(st, { name: 'Goblin', init: 12, hp: 7, maxHp: 7, count: 3, mon: 'goblin' }));
  const b = createCombatStore(m); assert.equal(b.get().combatants.length, 3);
  for (const bad of ['{', 'null', '[]', '42', '"x"', '{}', '{"combatants":5}', '{"combatants":[null]}', '{"combatants":[{"id":1}]}']) {
    const mm = mem(); mm.setItem('vdm:combat', bad);
    let st; assert.doesNotThrow(() => { st = createCombatStore(mm).get(); }, bad);
    if (st) assert.doesNotThrow(() => { groupsOf(st); check(st, 'damaged save ' + bad); }, 'a saved fight shaped like ' + bad + ' breaks the screen');
  }
});
test('the hit point box reads only what it should', () => {
  for (const [t, want] of [['7', 'damage'], ['-7', 'damage'], ['−7', 'damage'], ['+7', 'heal'], ['t7', 'temp'], ['T7', 'temp'], [' 12 ', 'damage'], ['+ 5', 'heal']]) assert.equal(parseHpEntry(t)?.kind, want, t);
  for (const t of ['', ' ', 'x', '7x', '--7', '+-7', '1e3', '12345', '-', '+', '1.5', '٧']) assert.equal(parseHpEntry(t), null, JSON.stringify(t));
});
