import test from 'node:test';
import assert from 'node:assert/strict';
import { newCombat, addCombatant, beginFight, damage, nextTurn, setExhaustion, toggleCondition } from '../src/core/combat.js';
import { tableView, applyEdits, squaresOf, monsterByName } from '../src/core/tablelink.js';

const fight = () => { const s = newCombat(); addCombatant(s, { name: 'Mira', pc: true, init: 15, hp: 20 }); addCombatant(s, { name: 'Goblin', init: 10, hp: 7, count: 2 }); return s; };
const logOf = s => (s.log || []).filter(e => e.kind === 'event').map(e => e.text);

test('the table hears names, hit points, conditions and whose turn it is, and nothing else', () => {
  const s = fight();
  s.combatants[0].note = 'secret'; s.combatants[0].ac = 17;
  assert.equal(tableView(s).turn, '', 'no turn before the fight has begun');
  nextTurn(s); toggleCondition(s, s.combatants[1].id, 'Prone');
  const v = tableView(s, 4);
  assert.equal(v.turn, s.combatants[1].id); assert.equal(v.seen, 4);
  assert.deepEqual(v.list[1], { id: s.combatants[1].id, name: 'Goblin 1', pc: false, hp: 7, max: 7, temp: 0, conds: ['Prone'], size: 1, token: '', ref: '' });
  assert.ok(!JSON.stringify(v).includes('secret'));
  assert.deepEqual(tableView(null), { id: '', round: 0, turn: '', seen: 0, list: [] });
});

test('damage, healing, temporary points and conditions from a token are logged as if done here, once', () => {
  const s = fight(), g = s.combatants[1], m = s.combatants[0];
  m.temp = 5;
  const e = [{ n: 1, id: g.id, hp: 3, max: 7, temp: 0, conds: ['Prone'] }, { n: 2, id: m.id, hp: 18, max: 20, temp: 0, conds: [] }];
  const r = applyEdits(s, e, 0);
  assert.deepEqual([r.seen, r.changed, g.hp, g.conds, m.hp, m.temp], [2, true, 3, ['Prone'], 18, 0]);
  assert.deepEqual(logOf(s), ['Goblin 1 took 4 (7 \u2192 3)', 'Goblin 1 is now Prone', 'Mira took 7 (20 \u2192 18), 5 absorbed by temporary hit points']);
  damage(s, g.id, 1);
  assert.equal(applyEdits(s, e, r.seen).changed, false); assert.equal(g.hp, 2, 'the same news twice changes nothing');
  applyEdits(s, [{ n: 3, id: g.id, hp: 7, max: 7, temp: 2, conds: [] }], 2);
  assert.deepEqual([g.hp, g.temp, g.conds], [7, 2, []]);
  applyEdits(s, [{ n: 4, id: 'gone', hp: 1, max: 1, temp: 0, conds: [] }], 3);
  // every mix of losing and gaining ends exactly where the token is
  let n = 5;
  for (const hp of [0, 3, 7, 9]) for (const temp of [0, 1, 4]) { applyEdits(s, [{ n, id: g.id, hp, max: 9, temp, conds: [] }], n - 1); n++; assert.deepEqual([g.hp, g.temp, g.maxHp], [hp, temp, 9]); }
});

test('a token joins: the party member already there is linked, a known monster brings its stats, nobody joins twice', () => {
  const s = fight(), spec = name => (/ogre/i.test(name) ? { name: 'Ogre', hp: 59, maxHp: 59, ac: 11, bonus: -1, mon: 'ogre', legendary: 0, uses: [] } : null);
  const j = (n, token, name, more = {}) => ({ n, join: true, token, name, pc: false, hp: 0, max: 0, temp: 0, conds: [], ...more });
  const r = applyEdits(s, [j(1, 't1', 'mira', { pc: true, hp: 5, max: 5 }), j(2, 't2', 'Ogre 2'), j(3, 't3', 'Door', { hp: 4, max: 10, conds: ['On fire'] }), j(4, 't2', 'Ogre 2')], 0, spec);
  assert.deepEqual(r.joined, ['Ogre 2', 'Door']); assert.equal(s.combatants.length, 5);
  const by = t => s.combatants.find(c => c.token === t);
  assert.deepEqual([by('t1').name, by('t1').hp], ['Mira', 20]);
  assert.deepEqual([by('t2').name, by('t2').hp, by('t2').ac, by('t2').mon], ['Ogre 2', 59, 11, 'ogre']);
  assert.deepEqual([by('t3').hp, by('t3').maxHp, by('t3').conds], [4, 10, ['On fire']]);
});

test('sizes and names', () => {
  assert.deepEqual(['Tiny', 'Medium or Small', 'Large', 'Huge', 'Gargantuan', ''].map(squaresOf), [0.5, 1, 2, 3, 4, 1]);
  const l = [{ n: 'Dragon' }, { n: 'Young Red Dragon' }, { n: 'Goblin' }];
  assert.equal(monsterByName(l, 'Young Red Dragon 2').n, 'Young Red Dragon'); assert.equal(monsterByName(l, 'Hobgoblin'), null); assert.equal(monsterByName(l, 'goblin').n, 'Goblin');
});

test('the next turn, pressed on the map: begins the fight, goes on once, and never skips somebody', () => {
  const s = fight(), [m, g] = s.combatants, step = (n, turn, round) => ({ n, step: true, turn, round });
  applyEdits(s, [step(1, '', 1)], 0); assert.equal(tableView(s).turn, m.id, 'the first is up'); assert.equal(s.log.filter(e => e.kind === 'turn').length, 1);
  assert.equal(applyEdits(s, [step(2, '', 1)], 1).changed, false, 'begun already');
  assert.equal(applyEdits(s, [step(3, m.id, 1), step(4, m.id, 1)], 2).changed, true); assert.equal(tableView(s).turn, g.id, 'two presses for the same turn are one');
  assert.equal(applyEdits(s, [step(5, g.id, 2)], 4).changed, false, 'the turn of another round'); assert.equal(applyEdits(s, [step(6, g.id, 1)], 5).seen, 6);
});

test('more of a kind go on counting; what a creature is comes along both ways', () => {
  const s = newCombat();
  addCombatant(s, { name: 'Goblin', init: 5, count: 2, mon: 'srd:goblin' }); addCombatant(s, { name: 'Goblin', init: 4, count: 2 }); addCombatant(s, { name: 'Ogre', init: 3 }); addCombatant(s, { name: 'Ogre', init: 2 });
  assert.deepEqual(s.combatants.map(c => c.name), ['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4', 'Ogre', 'Ogre 2']);
  assert.equal(tableView(s).list[0].ref, 'srd:goblin');
  const got = []; applyEdits(s, [{ n: 1, join: true, token: 't9', name: 'Snaggle', ref: 'srd:goblin', hp: 4, max: 9, temp: 0, conds: [] }], 0, (name, e) => { got.push([name, e.ref]); return { name: 'Goblin', mon: 'srd:goblin', ac: 15, hp: 7, maxHp: 7 }; });
  const c = s.combatants.find(x => x.name === 'Snaggle'); assert.deepEqual(got, [['Snaggle', 'srd:goblin']]); assert.equal(c.hp, 4); assert.equal(c.maxHp, 9); assert.equal(c.ac, 15); assert.equal(c.ref, 'srd:goblin');
});

test('actions: Dash from a phone counts once and is logged, the maps hear what was done, standing up ends Prone, and the next turn clears it', () => {
  const s = fight(), [m, g] = s.combatants; beginFight(s); toggleCondition(s, m.id, 'Prone'); const e = (n, act, as, on = true) => ({ n, of: m.id, act, as, on });
  let r = applyEdits(s, [e(1, 'dash', 'action'), e(2, 'hide', 'bonus'), e(3, 'stand', 'move'), e(4, 'reaction', 'reaction'), e(5, 'nonsense', 'action'), e(6, 'dash', 'nonsense'), { ...e(7, 'dash', 'action'), of: 'nobody' }], 0);
  assert.equal(r.seen, 7); assert.equal(m.hp, 20, 'nothing of it is damage'); assert.deepEqual(m.did, [{ k: 'dash', as: 'action' }, { k: 'hide', as: 'bonus' }, { k: 'stand', as: 'move' }]); assert.ok(m.reaction); assert.deepEqual(m.conds, []);
  applyEdits(s, [e(1, 'dash', 'action')], 7); assert.equal(m.did.length, 3, 'not twice'); assert.deepEqual(tableView(s).list[0].did.map(d => d.k), ['dash', 'hide', 'stand', 'reaction']); assert.equal(tableView(s).list[1].did, undefined);
  assert.ok(logOf(s).includes('Mira: Dash')); assert.ok(logOf(s).includes('Mira: Hide (bonus action)'));
  applyEdits(s, [e(8, 'dash', 'action', false), e(9, 'stand', 'move', false), e(10, 'reaction', 'reaction', false), e(11, 'dodge', 'action')], 7); assert.deepEqual(m.did.map(d => d.k), ['hide', 'dodge']); assert.deepEqual(m.conds, ['Prone']); assert.ok(!m.reaction); assert.ok(logOf(s).includes('Mira took back Dash'));
  nextTurn(s); assert.deepEqual(m.did.map(d => d.k), ['hide', 'dodge'], 'Dodge lasts until their next turn'); nextTurn(s); nextTurn(s); assert.equal(s.combatants[s.turn], m); assert.deepEqual(m.did, []);
  setExhaustion(s, m.id, 2); assert.equal(tableView(s).list[0].tired, 2); assert.equal(g.did === undefined || g.did.length === 0, true);
});
