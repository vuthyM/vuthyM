import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { clocksOf, changeClocks, clocksPath } from '../src/lib/clocks.js';
import { canLevel, readyToLevel, fresh, setLevel, view, levelledText } from '../src/lib/levels.js';
import { blankCharacter, characterMarkdown, parseCharacterFile } from '../../dmforge-v2/src/core/character.js';
import { loadChars } from '../../dmforge-v2/src/core/chardata.js';
import { serverWarning } from '../../dmforge-v2/src/core/serverinfo.js';

const store = (slow = 0) => { const files = {}; const s = { name: 'C', editing: true, saves: 0, note: p => (files[p] ? { path: p, text: files[p] } : null), emit() {}, async save(p, t) { s.saves++; if (slow) await new Promise(r => setTimeout(r, slow)); if (s.fail) throw new Error('offline'); files[p] = t; }, files }; return s; };
const person = async (cls, level) => { const d = await loadChars(), c = blankCharacter(d, 'pc'); Object.assign(c, { name: 'Mira', cls, level }); return { path: 'x/Mira.md', name: 'Mira', text: characterMarkdown(d, c) }; };

test('one version number for notes, server and what is new', () => {
  const v = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8').trim();
  assert.equal(v('../VERSION'), v('../../dmforge-v2/VERSION'));
});
test('clocks: presses while the one before is still being saved all count', async () => {
  const s = store(20); await changeClocks(s, l => { l.clocks.push({ name: 'Siege', filled: 0, size: 6, link: '', note: '' }); });
  await Promise.all([1, 2, 3].map(() => changeClocks(s, l => { l.clocks[0].filled++; })));
  assert.equal(clocksOf(s).clocks[0].filled, 3); assert.match(s.files[clocksPath(s)], /Siege\*\* — 3\/6/);
});
test('clocks: a save that fails is not shown as saved, and read-only says so', async () => {
  const s = store(); await changeClocks(s, l => { l.clocks.push({ name: 'Siege', filled: 1, size: 6, link: '', note: '' }); });
  s.fail = true; await assert.rejects(changeClocks(s, l => { l.clocks[0].filled = 5; }), /offline/); assert.equal(clocksOf(s).clocks[0].filled, 1);
  s.editing = false; await assert.rejects(changeClocks(s, () => {}), e => e.readOnly);
});
test('every class can go from 1 to 20 with the choices the window offers', async () => {
  const d = await loadChars(), { featsFor, expertiseChoices } = await import('../../dmforge-v2/src/core/levelup.js');
  for (const cls of Object.keys(d.classes)) {
    let note = await person(cls, 1);
    for (let l = 2; l <= 20; l++) {
      assert.ok(canLevel(note), cls + ' ' + l); const { data, spells, c } = await readyToLevel(note), lu = fresh(c), { pv } = view(data, c, lu);
      for (const x of pv.asi) lu.asi[x.lvl] = x.boon ? { k: 'feat', feat: featsFor(data, true)[0].n, plus: { Con: 1 }, boon: true } : { k: 'feat', feat: featsFor(data, false).find(f => !/ability score/i.test(f.n)).n, plus: {} };
      lu.expertise = expertiseChoices(data, { ...c, level: lu.to }).slice(0, pv.expertise);
      assert.deepEqual(view(data, c, lu).wrong, [], cls + ' to ' + l); note = { ...note, text: levelledText(data, c, lu, spells).text }; assert.equal(parseCharacterFile(note.text).state.level, l);
    }
    assert.equal(canLevel(note), false);
  }
});
test('fewer levels again drops the choices of the levels above', async () => {
  const { c } = await readyToLevel(await person('Fighter', 3)); let lu = setLevel(fresh(c), c, 8); lu = { ...lu, hp: { 4: 3, 8: 9 }, asi: { 4: { k: 'asi' }, 8: { k: 'asi' } } };
  lu = setLevel(lu, c, 5); assert.deepEqual([Object.keys(lu.hp), Object.keys(lu.asi)], [['4'], ['4']]); assert.equal(setLevel(lu, c, 1).to, 4); assert.equal(setLevel(lu, c, 99).to, 20);
});
test('a character written by hand is not offered a level', () => { assert.equal(canLevel({ text: '---\nlevel: 3\n---\n# X\n' }), false); assert.equal(canLevel(null), false); });
test('the maps count in what needs a look', () => {
  assert.equal(serverWarning({ backup: { last: { ok: true, at: Date.now() }, maps: { last: { ok: true, at: 1 } } }, maps: {} }), '');
  assert.match(serverWarning({ backup: { maps: { last: { ok: false } } } }), /maps failed/); assert.match(serverWarning({ maps: { update: { state: 'failed', version: '3.1' } } }), /maps did not install \(3\.1\)/);
});

test('nothing beside the bar at the top has a width of its own: the bar\'s column decides (see bar-e2e.mjs)', () => {
  const css = fs.readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, ''), rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [sel.trim(), body]);
  const side = rules.filter(([sel]) => sel.split(',').some(x => /\.top[lr]$/.test(x.trim()))); assert.ok(side.length > 2);
  for (const [sel, body] of side) assert.doesNotMatch(body, /(^|;)(max-)?width:/, sel);
  const top = rules.filter(([sel, body]) => sel === '.top' && /grid-template-columns/.test(body)); assert.equal(top.length, 1); assert.match(top[0][1], /grid-template-columns:minmax\(0,1fr\) auto minmax\(0,1fr\)/);
  assert.ok(rules.some(([sel, body]) => sel === '.proom' && /grid-column:2/.test(body)));
});
