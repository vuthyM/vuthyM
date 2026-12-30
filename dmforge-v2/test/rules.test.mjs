/* The rules of the 2024 game that the fight keeps by itself. The numbers in the names are those of the QA checklist of 30 December 2026. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core/combat.js';
import { applyEdits, tableView } from '../src/core/tablelink.js';

const fight = (...list) => { const s = C.newCombat(); for (const [name, init, hp, o] of list) C.addCombatant(s, { name, init, hp, ...o }); return s; };
const by = (s, n) => s.combatants.find(c => c.name === n), up = s => s.combatants[s.turn].name;
const pc = { pc: true };
const hana = (hp = 12) => { const s = fight(['Hana', 15, 12, pc], ['Ogre', 9, 68]); C.beginFight(s); const h = by(s, 'Hana'); h.hp = hp; return [s, h]; };

test('C6: when the one whose turn it is leaves, the next one is up, nobody is skipped and a dead one gets no turn', () => {
  let s = fight(['A', 20, 5], ['B', 15, 5], ['C', 10, 5]); C.beginFight(s); C.nextTurn(s);
  C.addCombatant(s, { name: 'Late', init: 12, hp: 5 }); C.removeCombatant(s, by(s, 'B').id);
  assert.deepEqual([up(s), s.round], ['Late', 1]);
  C.damage(s, by(s, 'C').id, 9); C.removeCombatant(s, by(s, 'Late').id);
  assert.deepEqual([up(s), s.round], ['A', 2], 'past the end of the order is a new round, and the dead one is passed over');
  s = fight(['A', 20, 5], ['B', 15, 5]); C.beginFight(s); C.nextTurn(s); by(s, 'A').reaction = true; C.removeCombatant(s, by(s, 'B').id);
  assert.deepEqual([up(s), s.round, by(s, 'A').reaction], ['A', 2, false]);
  s = fight(['A', 20, 5], ['B', 15, 5]); C.removeCombatant(s, by(s, 'A').id);
  assert.deepEqual([up(s), s.round, !!s.opened], ['B', 1, false], 'before the fight has begun it is only a shorter list');
});
test('C23, C29: at 0 a hero is Unconscious, Prone and Incapacitated; healed they are awake and still Prone', () => {
  const [s, h] = hana(6); C.damage(s, h.id, 6);
  assert.deepEqual([h.conds, C.deathState(h)], [['Unconscious', 'Prone', 'Incapacitated'], 'dying']);
  C.deathSave(s, h.id, 'fail'); C.heal(s, h.id, 5);
  assert.deepEqual([h.hp, h.conds, h.ds], [5, ['Prone'], { s: 0, f: 0 }]);
  C.damage(s, h.id, 5); C.deathSave(s, h.id, 'nat20'); assert.deepEqual([h.hp, h.conds], [1, ['Prone']]);
});
test('C24, C25: as much damage left over as the maximum is death at once', () => {
  for (const [hp, temp, hit, state] of [[6, 0, 17, 'dying'], [6, 0, 18, 'dead'], [6, 5, 22, 'dying'], [6, 5, 23, 'dead']]) {
    const [s, h] = hana(hp); if (temp) C.setTemp(s, h.id, temp); C.damage(s, h.id, hit); assert.equal(C.deathState(h), state, hit + ' with ' + temp);
  }
});
test('C27, C28, C30: a natural 1 is two failures; damage at 0 is one, two from a critical hit, death from the maximum or more, and ends being stable', () => {
  let [s, h] = hana(1); C.damage(s, h.id, 1); C.deathSave(s, h.id, 'nat1'); assert.equal(h.ds.f, 2);
  C.damage(s, h.id, 1); assert.equal(C.deathState(h), 'dead');
  [s, h] = hana(1); C.damage(s, h.id, 1); C.damage(s, h.id, 3); assert.equal(h.ds.f, 1); C.damage(s, h.id, 3, { crit: true }); assert.equal(C.deathState(h), 'dead');
  [s, h] = hana(1); C.damage(s, h.id, 1); C.damage(s, h.id, 12); assert.equal(C.deathState(h), 'dead');
  [s, h] = hana(1); C.damage(s, h.id, 1); C.deathSave(s, h.id, 'fail'); for (let i = 0; i < 3; i++) C.deathSave(s, h.id, 'success');
  assert.equal(C.deathState(h), 'stable'); C.damage(s, h.id, 2); assert.deepEqual([C.deathState(h), h.ds], ['dying', { s: 0, f: 1 }]);
});
test('C35: Exhaustion has six levels and the sixth is death', () => {
  const [s, h] = hana(); C.toggleCondition(s, h.id, 'Exhaustion'); assert.equal(C.exhaustion(h), 1);
  for (let i = 2; i <= 6; i++) { C.setExhaustion(s, h.id, i); assert.equal(C.exhaustion(h), i); }
  assert.equal(C.deathState(h), 'dead');
  const [t, k] = hana(); C.setExhaustion(t, k.id, 3); C.setExhaustion(t, k.id, 0); assert.deepEqual([k.conds, C.exhaustion(k)], [[], 0]);
  assert.equal(C.exhaustion({ conds: ['Exhaustion'] }), 1, 'a fight from before there were levels');
});
test('C36: what makes a creature Incapacitated says so, and takes it along when it ends', () => {
  for (const k of ['Paralyzed', 'Petrified', 'Stunned', 'Unconscious']) {
    const [s, h] = hana(); C.toggleCondition(s, h.id, k); assert.deepEqual(h.conds, k === 'Unconscious' ? [k, 'Prone', 'Incapacitated'] : [k, 'Incapacitated']);
    C.toggleCondition(s, h.id, k); assert.deepEqual(h.conds, k === 'Unconscious' ? ['Prone'] : []);
  }
  const [s, h] = hana(); C.toggleCondition(s, h.id, 'Incapacitated'); C.toggleCondition(s, h.id, 'Stunned'); C.toggleCondition(s, h.id, 'Stunned');
  assert.deepEqual(h.conds, ['Incapacitated'], 'put on by hand it stays');
});
test('C37, C38: concentration ends when Incapacitated or down, and damage asks for a save', () => {
  for (const f of [(s, h) => C.toggleCondition(s, h.id, 'Stunned'), (s, h) => C.damage(s, h.id, 12), (s, h) => C.setExhaustion(s, h.id, 6)]) { const [s, h] = hana(); C.toggleCondition(s, h.id, 'Concentrating'); f(s, h); assert.ok(!h.conds.includes('Concentrating')); }
  const s = fight(['Mage', 10, 200]); const m = by(s, 'Mage'); C.toggleCondition(s, m.id, 'Concentrating');
  for (const n of [7, 22, 70]) C.damage(s, m.id, n); assert.deepEqual(m.saves, [10, 11, 30]);
  C.holdSave(s, m.id, true); assert.deepEqual(m.saves, [11, 30]); C.holdSave(s, m.id, false); assert.deepEqual([m.saves, m.conds], [undefined, []]);
  C.toggleCondition(s, m.id, 'Concentrating'); C.damage(s, m.id, 500); assert.deepEqual(m.conds, [], 'a dead monster holds no spell');
});
test('C32: the recap tells dead, unconscious, stable and gone apart', () => {
  const s = fight(['Hana', 9, 12, pc], ['Brok', 8, 10, pc], ['Sel', 7, 8, pc], ['Goblin', 5, 10], ['Rat', 4, 1]); C.beginFight(s);
  C.damage(s, by(s, 'Hana').id, 12); C.damage(s, by(s, 'Brok').id, 10); for (let i = 0; i < 3; i++) C.deathSave(s, by(s, 'Brok').id, 'success'); C.damage(s, by(s, 'Sel').id, 90); C.damage(s, by(s, 'Goblin').id, 10); C.removeCombatant(s, by(s, 'Rat').id);
  const t = C.summaryMarkdown(s, 'x');
  assert.match(t, /Hana 0\/12 \(unconscious, dying\), Brok 0\/10 \(unconscious, stable\), Sel 0\/8 \(dead\)/); assert.match(t, /\*\*Defeated:\*\* Goblin\n- \*\*Left the fight:\*\* Rat/);
});
test('damage dealt on the map counts as it was dealt: left over, at 0, and once', () => {
  const [s, h] = hana(6); const e = (n, hp, o) => ({ n, id: h.id, hp, max: 12, temp: 0, conds: [], ...o });
  let r = applyEdits(s, [e(1, 0, { hits: [{ n: 1, hit: 18 }] })], 0); assert.deepEqual([C.deathState(h), r.changed], ['dead', true]);
  const [t, k] = hana(6), f = (n, hp, o) => ({ n, id: k.id, hp, max: 12, temp: 0, conds: [], ...o });
  r = applyEdits(t, [f(1, 0, { hits: [{ n: 1, hit: 6 }] })], 0); assert.deepEqual([C.deathState(k), k.conds], ['dying', ['Unconscious', 'Prone', 'Incapacitated']], 'the token did not know of these yet, which takes none of them off');
  applyEdits(t, [f(2, 0, { hits: [{ n: 1, hit: 6 }, { n: 2, hit: 3 }], conds: k.conds })], r.seen); assert.deepEqual(k.ds, { s: 0, f: 1 }, 'the first one was counted already');
  applyEdits(t, [f(3, 0, { conds: [...k.conds, 'Poisoned'] })], 2); assert.ok(k.conds.includes('Poisoned') && k.ds.f === 1);
});
test('an Undo on the map takes back all that came with the damage', () => {
  const [s, h] = hana(6); C.toggleCondition(s, h.id, 'Concentrating'); C.damage(s, h.id, 9);
  applyEdits(s, [{ n: 1, id: h.id, hp: 6, max: 12, temp: 0, conds: ['Unconscious', 'Prone', 'Incapacitated'], back: true }], 0);
  assert.deepEqual([h.hp, h.conds, h.ds], [6, ['Concentrating'], { s: 0, f: 0 }]);
});
test('P15: the table is told who is down and how the death saves stand', () => {
  const [s, h] = hana(1); C.damage(s, h.id, 1); C.deathSave(s, h.id, 'fail');
  const [a, b] = tableView(s).list; assert.deepEqual([a.down, a.saves, 'down' in b], ['dying', [0, 1], false]);
});

test('one spell on several: half on a save, then immunity, resistance and vulnerability, each rounded down (C18, C19)', async () => {
  const { damageAll, setStance, newCombat, addCombatant, damage } = C, { takes } = await import('../src/core/defence.js'), { loadSrd, combatSpec } = await import('../src/core/monsters.js');
  const book = await loadSrd(), of = n => combatSpec(book.find(m => m.n === n)), st = newCombat(); addCombatant(st, { ...of('Ogre'), init: 9 }); addCombatant(st, { ...of('Goblin Warrior'), init: 5, count: 3 });
  const [o, ...g] = st.combatants; damageAll(st, [{ id: o.id, save: 'half' }, ...g.map(c => ({ id: c.id, save: 'full' }))], 27, { type: 'fire' }); assert.equal(o.hp, 55); assert.deepEqual(g.map(c => c.hp), [0, 0, 0]);
  const c = { conds: [], def: { r: ['fire'], i: ['poison'], v: ['cold'], a: ['acid'], notes: [] } };
  assert.equal(takes(c, 27).n, 27); assert.equal(takes({ conds: [] }, 27, { type: 'fire', save: 'half' }).n, 13); assert.equal(takes(c, 27, { type: 'fire', save: 'half' }).n, 6);
  assert.equal(takes(c, 27, { type: 'poison' }).n, 0); assert.equal(takes(c, 27, { type: 'cold', save: 'half' }).n, 26); assert.equal(takes(c, 27, { type: 'acid', save: 'half' }).heal, 13); assert.equal(takes({ conds: ['Petrified'] }, 27, {}).n, 13);
  assert.equal(takes({ conds: [], def: { r: ['fire'], i: [], v: ['fire'], a: [], notes: [] } }, 27, { type: 'fire' }).n, 26, 'both: first half, then double');
  const h = newCombat(); addCombatant(h, { name: 'Brok', init: 1, hp: 0, maxHp: 10, pc: true, def: { r: [], i: ['fire'], v: [], a: [], notes: [] } }); const b = h.combatants[0];
  damage(h, b.id, 9, { type: 'fire' }); assert.equal(b.ds.f, 0, 'nothing got through: no failed death save'); damage(h, b.id, 9, { type: 'cold' }); assert.equal(b.ds.f, 1);
  const w = newCombat(); addCombatant(w, { name: 'Sel', init: 1, hp: 60, maxHp: 60, pc: true }); const s = w.combatants[0]; s.conds = ['Concentrating']; setStance(w, s.id, 'fire', 'r');
  damage(w, s.id, 44, { type: 'fire' }); assert.equal(s.hp, 38); assert.deepEqual(s.saves, [11], 'the DC follows what got through'); damage(w, s.id, 10); assert.equal(s.hp, 28, 'without a type a number counts as it stands');
  setStance(w, s.id, 'fire', ''); damage(w, s.id, 10, { type: 'fire' }); assert.equal(s.hp, 18);
  setStance(w, s.id, 'all', 'r'); damageAll(w, [{ id: s.id, save: 'full' }], 9); assert.equal(s.hp, 14, 'all damage, also without a type'); setStance(w, s.id, 'all', ''); damageAll(w, [{ id: s.id, save: 'full' }], 4); assert.equal(s.hp, 10);
});

test('resistances as they are written: conditions of the rules are not counted, the 2024 line of both immunities is, and the monster book has what the SRD says', async () => {
  const { readTypes, damageType, DAMAGE } = await import('../src/core/defence.js'), { loadSrd, combatSpec, noteMonster } = await import('../src/core/monsters.js'), { SRD_DEFENCES } = await import('../src/data/srd-defences.js');
  assert.deepEqual(readTypes('cold; bludgeoning, piercing, and slashing from nonmagical attacks'), { types: ['cold'], notes: ['bludgeoning, piercing, and slashing from nonmagical attacks'] });
  assert.deepEqual(readTypes('Fire, Poison; Charmed, Poisoned').types, ['fire', 'poison']); assert.deepEqual(readTypes('all damage').types, ['all']); assert.deepEqual(readTypes('').types, []);
  assert.equal(new Set(DAMAGE.map(t => t.slice(0, 2))).size, 13); assert.equal(damageType('fi'), 'fire'); assert.equal(damageType('f'), ''); assert.equal(damageType('sword'), '');
  const book = await loadSrd(), of = n => combatSpec(book.find(m => m.n === n)).def; assert.ok(Object.keys(SRD_DEFENCES).every(id => book.some(m => m.id === id)), 'every correction finds its creature');
  assert.deepEqual(of('Skeleton'), { r: [], i: ['poison'], v: ['bludgeoning'], a: [], notes: [] }); assert.ok(of('Ghost').r.includes('slashing') && of('Mummy').v.includes('fire') && of('Swarm of Rats').r.length === 3); assert.equal(of('Ogre'), null); assert.deepEqual(of('Iron Golem').a, ['fire']); assert.equal(of('Rakshasa').v.length, 0);
  const own = combatSpec(noteMonster({ name: 'Bog Thing', path: 'x', fm: {}, body: '**AC** 12\n\n**Damage Resistances** cold, acid  \n**Damage Immunities** poison  \n**Condition Immunities** charmed' })).def; assert.deepEqual([own.r, own.i], [['cold', 'acid'], ['poison']]);
});
