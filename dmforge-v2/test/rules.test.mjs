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

const srd = async n => { const { loadSrd, combatSpec } = await import('../src/core/monsters.js'); return combatSpec((await loadSrd()).find(m => m.n === n)); };
test('C43 to C45: legendary actions by name, once where it says so, back on its own turn; recharge rolled at the start of its turn; Legendary Resistance and spells a day; the lair', async () => {
  const s = C.newCombat(); C.addCombatant(s, { ...await srd('Adult Red Dragon'), init: 20 }); C.addCombatant(s, { name: 'Hana', init: 10, hp: 300, pc: true }); C.beginFight(s); const d = s.combatants[0], use = n => d.uses.find(u => u.name === n), i = n => d.uses.indexOf(use(n));
  assert.deepEqual(d.uses.map(u => u.name + ' ' + u.kind + ' ' + u.n), ['Legendary Resistance day 3', 'Fire Breath recharge 5', 'Fireball day 1']);
  C.useAbility(s, d.id, i('Fire Breath')); C.useAbility(s, d.id, i('Legendary Resistance')); C.nextTurn(s);
  C.legendaryAct(s, d.id, 'Fiery Rays'); C.legendaryAct(s, d.id, 'Fiery Rays'); assert.equal(d.leg.n, 2, 'the same one not twice'); C.legendaryAct(s, d.id, 'Pounce'); C.legendaryAct(s, d.id, 'Pounce'); C.legendaryAct(s, d.id, 'Pounce'); assert.equal(d.leg.n, 0);
  C.nextTurn(s, { roll: () => 4 }); assert.equal(d.leg.n, 3); assert.deepEqual(d.leg.did, []); assert.equal(use('Fire Breath').left, 0, 'a 4 is not enough'); assert.equal(use('Legendary Resistance').left, 2, 'a day is a day');
  C.nextTurn(s); C.nextTurn(s, { roll: () => 5 }); assert.equal(use('Fire Breath').left, 1);
  C.setLair(s, d.id, true); assert.deepEqual([d.leg.max, d.leg.n, use('Legendary Resistance').n, use('Legendary Resistance').left], [4, 4, 4, 3]); C.setLair(s, d.id, false); assert.deepEqual([d.leg.max, d.leg.n, use('Legendary Resistance').n, use('Legendary Resistance').left], [3, 3, 3, 2]);
  assert.ok(C.addUse(s, d.id, 'Tail Swipe 5-6') && C.addUse(s, d.id, 'Misty Step (3/Day)') && C.addUse(s, d.id, 'Legendary actions 5')); assert.deepEqual([d.leg.max, d.uses.at(-2).kind, d.uses.at(-1).n], [5, 'recharge', 3]); for (const t of ['', 'Fire', '5', 'Fire 0']) assert.equal(C.addUse(s, d.id, t), false, t);
});
test('the same is read from the text of a note', async () => {
  const { legendaryOf, usesOf, attacksOf } = await import('../src/core/powers.js'), m = { src: 'note', text: '**Legendary Resistance (2/Day).** If it fails.\n\n**Bite.** *Melee Weapon Attack:* +7 to hit, reach 5 ft., one target. *Hit:* 11 (2d6 + 4) piercing damage plus 3 (1d6) cold damage.\n**Ice Breath (Recharge 5-6).** Each creature must make a DC 15 Constitution saving throw, taking 27 (6d8) cold damage on a failed save, or half as much damage on a successful one.\n\n### Legendary Actions\n\nThe wyrm can take 2 legendary actions.\n\n**Move.** It moves.\n**Bite (Costs 2 Actions).** It bites.\n' };
  assert.deepEqual(usesOf(m).map(u => [u.name, u.kind, u.n]), [['Legendary Resistance', 'day', 2], ['Ice Breath', 'recharge', 5]]); assert.deepEqual([legendaryOf(m).n, legendaryOf(m).acts.map(a => a.name + a.cost)], [2, ['Move1', 'Bite2']]);
  const [b, i] = attacksOf(m); assert.deepEqual([b.hit, b.parts.map(p => p.dice + p.type)], [7, ['2d6+4piercing', '1d6cold']]); assert.deepEqual([i.save, i.dc, i.half, i.parts[0].dice], ['Con', 15, true, '6d8']); assert.equal(legendaryOf({ src: 'note', text: 'x' }), null);
});
test('C46: a critical hit rolls the dice of the stat block twice, the number added once; one hit of two types is one hit', async () => {
  const { attacksOf, critDice, rollParts } = await import('../src/core/powers.js'), { loadSrd } = await import('../src/core/monsters.js'), book = await loadSrd(), of = n => attacksOf(book.find(m => m.n === n));
  assert.equal(critDice('1d10+8'), '2d10+8'); assert.equal(critDice('d6'), '2d6'); assert.ok(book.every(m => (m.ac_ || []).filter(e => /Attack Roll:/.test(e[1])).length <= attacksOf(m).filter(a => a.hit !== undefined).length), 'no attack of the book is missed');
  const seen = []; rollParts(of('Adult Red Dragon')[0].parts, true, x => { seen.push(x); return { total: 9 }; }); assert.deepEqual(seen, ['2d10+8', '4d4']); assert.ok(of('Goblin Warrior')[0].parts[1].cond.startsWith('if the attack roll had'), 'the extra die only with advantage'); assert.deepEqual(of('Mimic')[0].parts.map(p => p.type), ['piercing', 'acid']);
  const s = fight(['Hana', 9, 30, pc]), h = s.combatants[0]; h.hp = 0; C.hitWith(s, h.id, [{ n: 3, type: 'fire' }, { n: 4, type: 'cold' }]); assert.equal(h.ds.f, 1); C.hitWith(s, h.id, [{ n: 3, type: 'fire' }], { crit: true }); assert.equal(h.ds.f, 3);
  const w = fight(['Sel', 9, 60, pc]), x = w.combatants[0]; C.setStance(w, x.id, 'fire', 'r'); C.concentrate(w, x.id, 'Bless'); C.hitWith(w, x.id, [{ n: 13, type: 'slashing' }, { n: 13, type: 'fire' }]); assert.deepEqual([x.hp, x.saves], [41, [10]], 'one save, not two');
});
test('C41: a reminder when a condition ends, at the start or end of the turn it says; a save every turn; nothing is taken off by itself', () => {
  const s = fight(['Hana', 20, 12, pc], ['Ogre', 10, 68], ['Rat', 5, 1]); C.beginFight(s); const [h, o, r] = s.combatants, due = () => C.dueOf(s).map(d => d.k);
  C.toggleCondition(s, o.id, 'Frightened'); C.setEnd(s, o.id, 'Frightened', { when: 'end', who: h.id }); C.nextTurn(s); assert.deepEqual(due(), [], 'said during her turn, it is her next one'); C.nextTurn(s); C.nextTurn(s); assert.deepEqual(due(), []); C.nextTurn(s); assert.deepEqual(due(), ['Frightened']); assert.ok(o.conds.includes('Frightened'));
  C.settle(s, o.id, 'Frightened', false); assert.ok(o.conds.includes('Frightened') && !due().length); C.setEnd(s, o.id, 'Frightened', { when: 'start', who: r.id }); r.hp = 0; C.nextTurn(s); assert.deepEqual(due(), ['Frightened'], 'also on the turn of one who died'); C.settle(s, o.id, 'Frightened', true); assert.ok(!o.conds.includes('Frightened'));
  C.toggleCondition(s, o.id, 'Paralyzed'); C.setEnd(s, o.id, 'Paralyzed', { save: 'WIS DC 15' }); C.nextTurn(s); C.nextTurn(s); assert.deepEqual(C.dueOf(s), [{ id: o.id, k: 'Paralyzed', save: 'WIS DC 15' }]); C.settle(s, o.id, 'Paralyzed', false); C.nextTurn(s); C.nextTurn(s); assert.deepEqual(due(), ['Paralyzed'], 'again the next turn'); C.toggleCondition(s, o.id, 'Paralyzed'); assert.deepEqual(due(), [], 'taken off by hand: nothing to ask');
  C.toggleCondition(s, h.id, 'Poisoned'); C.setEnd(s, h.id, 'Poisoned', { when: 'start', who: o.id, left: 10 }); for (let i = 0; i < 9; i++) { while (up(s) !== 'Ogre') C.nextTurn(s); C.nextTurn(s); } assert.deepEqual(due(), []); while (up(s) !== 'Ogre') C.nextTurn(s); assert.deepEqual(due(), ['Poisoned'], 'a minute is ten rounds');
  C.toggleCondition(s, h.id, 'Prone'); C.setEnd(s, h.id, 'Prone', { when: 'start', who: r.id }); C.removeCombatant(s, r.id); assert.equal(h.ends.Prone.who, h.id, 'the turn of one who left goes to the next');
});
test('C39, C31, C3: a second concentration spell ends the first; knocked out instead of dead; surprised', () => {
  const s = fight(['Sel', 9, 30, pc], ['Ogre', 5, 68]), [x, o] = s.combatants; C.concentrate(s, x.id, 'Bless'); C.damage(s, x.id, 4); assert.deepEqual([x.spell, x.saves], ['Bless', [10]]); C.concentrate(s, x.id, 'Fog Cloud'); assert.deepEqual([x.spell, x.saves, x.conds.filter(k => k === 'Concentrating').length, x.held], ['Fog Cloud', undefined, 1, 2]); assert.ok(s.log.some(l => /stops concentrating on Bless/.test(l.text)));
  C.toggleCondition(s, x.id, 'Stunned'); assert.ok(!x.spell && !x.conds.includes('Concentrating'));
  C.damage(s, o.id, 99); assert.ok(C.isDown(o)); C.knockOut(s, o.id); assert.ok(!C.isDown(o) && o.hp === 1 && ['Unconscious', 'Prone', 'Incapacitated'].every(k => o.conds.includes(k)));
  const f = C.newCombat(); C.addCombatant(f, { name: 'Ogre', init: 18, bonus: -1, hp: 5 }); C.addCombatant(f, { name: 'Hana', init: 0, hp: 5, pc: true }); const g = by(f, 'Ogre'); C.setSurprised(f, g.id, true); assert.ok(g.init <= 18 && g.once === 18); C.setSurprised(f, g.id, false); assert.equal(g.init, 18);
  let low = 0, all = 0; for (let i = 0; i < 400; i++) { C.setSurprised(f, g.id, true); all += C.rollFor(f, g.id); C.setSurprised(f, g.id, false); low += C.rollFor(f, g.id); } assert.ok(all / 400 < low / 400 - 1.5, 'the lower of two: about 3 less');
});
