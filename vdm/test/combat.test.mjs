import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatStore, parseHpEntry, applyHp, groupsOf, moveInit, E, hpTone, initials } from '../src/lib/combatx.js';

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const spec = (name, extra = {}) => ({ name, init: 10, hp: 10, maxHp: 10, ac: 12, ...extra });

test('typing in the hit-point box', () => {
  assert.deepEqual(parseHpEntry('7'), { kind: 'damage', n: 7 });
  assert.deepEqual(parseHpEntry('-7'), { kind: 'damage', n: 7 });
  assert.deepEqual(parseHpEntry('+5'), { kind: 'heal', n: 5 });
  assert.deepEqual(parseHpEntry('t4'), { kind: 'temp', n: 4 });
  assert.equal(parseHpEntry('abc'), null);
  assert.equal(parseHpEntry(''), null);
});
test('every change can be undone and redone', () => {
  const s = createCombatStore(mem());
  s.act(st => E.addCombatant(st, spec('Bram', { pc: true, hp: 30, maxHp: 30 })));
  const id = s.get().combatants[0].id;
  s.act(st => applyHp(st, id, { kind: 'damage', n: 7 }));
  assert.equal(s.get().combatants[0].hp, 23);
  s.undo(); assert.equal(s.get().combatants[0].hp, 30);
  s.redo(); assert.equal(s.get().combatants[0].hp, 23);
  s.undo(); s.undo(); assert.equal(s.get().combatants.length, 0);
});
test('ending a fight can be undone too', () => {
  const s = createCombatStore(mem());
  s.act(st => E.addCombatant(st, spec('Goblin')));
  s.end(); assert.equal(s.get(), null);
  s.undo(); assert.equal(s.get().combatants.length, 1);
});
test('a fight survives a refresh', () => {
  const m = mem(); const a = createCombatStore(m);
  a.act(st => E.addCombatant(st, spec('Goblin', { mon: 'srd:goblin' })));
  const b = createCombatStore(m);
  assert.equal(b.get().combatants[0].name, 'Goblin');
});
test('turns and rounds', () => {
  const s = createCombatStore(mem());
  s.act(st => { E.addCombatant(st, spec('A', { init: 15, pc: true })); E.addCombatant(st, spec('B', { init: 10 })); });
  assert.equal(s.get().round, 1);
  s.act(E.nextTurn); assert.equal(s.get().combatants[s.get().turn].name, 'B');
  s.act(E.nextTurn); assert.equal(s.get().round, 2);
});
test('creatures of one kind stack, players stay on their own', () => {
  const s = createCombatStore(mem());
  s.act(st => { E.addCombatant(st, spec('Bram', { pc: true, init: 18 })); E.addCombatant(st, spec('Goblin', { count: 3, mon: 'srd:goblin', init: 12 })); E.addCombatant(st, spec('Ogre', { mon: 'srd:ogre', init: 8 })); });
  const g = groupsOf(s.get());
  assert.deepEqual(g.map(x => x.kind), ['solo', 'group', 'solo']);
  assert.equal(g[1].members.length, 3);
  assert.equal(g[1].name, 'Goblin');
});
test('dragging a card changes the initiative so it sits where it was dropped', () => {
  const s = createCombatStore(mem());
  s.act(st => { E.addCombatant(st, spec('A', { init: 20 })); E.addCombatant(st, spec('B', { init: 15 })); E.addCombatant(st, spec('C', { init: 10 })); });
  const c = () => s.get().combatants.map(x => x.name).join('');
  assert.equal(c(), 'ABC');
  const idOf = n => s.get().combatants.find(x => x.name === n).id;
  s.act(st => moveInit(st, st.combatants.find(x => x.name === 'C').id, 0)); assert.equal(c(), 'CAB');
  s.act(st => moveInit(st, st.combatants.find(x => x.name === 'C').id, 3)); assert.equal(c(), 'ABC');
  s.act(st => moveInit(st, st.combatants.find(x => x.name === 'A').id, 1)); assert.equal(c(), 'BAC');
  void idOf;
});
test('dropping between two equal initiatives still lands in between', () => {
  const s = createCombatStore(mem());
  s.act(st => { E.addCombatant(st, spec('A', { init: 12 })); E.addCombatant(st, spec('B', { init: 12 })); E.addCombatant(st, spec('C', { init: 5 })); });
  s.act(st => moveInit(st, st.combatants.find(x => x.name === 'C').id, 1));
  assert.equal(s.get().combatants.map(x => x.name).join(''), 'ACB');
});
test('hit-point tone and initials', () => {
  assert.equal(hpTone({ hp: 0, maxHp: 10 }), 'down'); assert.equal(hpTone({ hp: 2, maxHp: 10 }), 'low'); assert.equal(hpTone({ hp: 5, maxHp: 10 }), 'mid'); assert.equal(hpTone({ hp: 9, maxHp: 10 }), 'ok');
  assert.equal(initials('Brother Calder'), 'BC'); assert.equal(initials('Goblin 2'), 'G');
});
