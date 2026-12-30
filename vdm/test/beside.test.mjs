import test from 'node:test'; import assert from 'node:assert/strict';
import { fromMonster, fromPlayer, fromFighter, apart, whoIs } from '../src/lib/beside.js';
import { bodyOfNote, eyesOfNote, eyesFor, metres } from '../src/lib/eyes.js';
import { mapsFor, mapOfNote } from '../src/lib/atlasmaps.js';
import * as E from '../../dmforge-v2/src/core/combat.js';

const book = [{ key: 'note:C/Bestiary/Bridge Troll.md', path: 'C/Bestiary/Bridge Troll.md', src: 'note', n: 'Bridge Troll', sz: 'Large', hp: 84 }, { key: 'srd:goblin', src: 'srd', n: 'Goblin', sz: 'Small', hp: 7 }, { key: 'srd:ogre', src: 'srd', n: 'Ogre', sz: 'Large', hp: 68 }];
const notes = [{ path: 'C/NPCs/Old Tam.md', name: 'Old Tam', type: 'npc' }, { path: 'C/Bestiary/Bridge Troll.md', name: 'Bridge Troll', type: 'other' }, { path: 'C/Players/Mira.md', name: 'Mira', type: 'player' }, { path: 'C/Sessions/Ogre.md', name: 'Ogre', type: 'session' }];
const know = { book, note: p => notes.find(n => n.path === p), byName: x => notes.find(n => n.name.toLowerCase() === x.toLowerCase()) };

test('a creature as the map is told it', () => {
  assert.deepEqual(fromMonster(book[2]), { name: 'Ogre', side: 'foe', hp: 68, max: 68, size: 2, ref: 'srd:ogre' });
  const st = E.newCombat(), p = { path: 'C/Players/Mira.md', name: 'Mira', hp: 25, klass: 'Wizard' };
  assert.equal(fromPlayer(p, st).hp, 25); assert.equal(fromPlayer(p, null).look, 'Wizard');
  E.addCombatant(st, { name: 'mira', init: 9, hp: 25, maxHp: 25, pc: true }); E.damage(st, st.combatants[0].id, 6);
  const now = fromPlayer(p, st); assert.equal(now.hp, 19, 'hurt as she is'); assert.equal(now.fight, st.combatants[0].id); assert.equal(now.ref, 'note:C/Players/Mira.md');
  E.addCombatant(st, { name: 'Ogre', init: 1, hp: 68, mon: 'srd:ogre' }); assert.equal(fromFighter(st.combatants[1], book).size, 2);
});

test('who is missing on the map, and who in the fight', () => {
  const st = E.newCombat(); E.addCombatant(st, { name: 'Goblin', init: 3, count: 2 }); E.addCombatant(st, { name: 'Ogre', init: 1 });
  const [a, b, c] = st.combatants; b.token = 't2';
  const r = apart(st, [{ id: 't1', fight: a.id }, { id: 't2', fight: '' }, { id: 't3', fight: '' }]);
  assert.deepEqual(r.missing, [c]); assert.deepEqual(r.extra.map(t => t.id), ['t3']); assert.equal(apart(null, [{ id: 'x' }]).extra.length, 1);
});

test('what a token is: what it was told to be, else by its name', () => {
  assert.equal(whoIs({ name: 'Snaggle', ref: 'srd:goblin' }, know).mon.n, 'Goblin');
  assert.equal(whoIs({ name: 'Somebody', ref: 'note:C/NPCs/Old Tam.md' }, know).note.name, 'Old Tam');
  assert.equal(whoIs({ name: 'Old Tam', ref: 'note:gone.md' }, know).note.name, 'Old Tam', 'a note that is gone: by name');
  assert.equal(whoIs({ name: 'Goblin Boss 3' }, know).mon.n, 'Goblin');
  assert.equal(whoIs({ name: 'Ogre 2' }, know).mon.n, 'Ogre', 'a session called Ogre is not it');
  assert.equal(whoIs({ name: 'Bridge Troll 2' }, know).note.name, 'Bridge Troll');
  assert.equal(whoIs({ name: 'Ogre', side: 'pc' }, know), null, 'a player is never a monster');
  assert.equal(whoIs({ name: 'Chest' }, know), null); assert.equal(whoIs({ name: '' }, know), null);
});

test('the map of a session: by its id, else by its name', () => {
  const maps = [{ id: 'b', name: 'Mill', campaign: '' }, { id: 'a', name: 'Bridge', campaign: 'C' }, { id: 'z', name: 'Cave', campaign: 'Other' }];
  assert.deepEqual(mapsFor(maps, 'C').map(m => m.id), ['a', 'b']);
  assert.equal(mapOfNote({ fm: { map: 'Old name', mapid: 'a' } }, maps).id, 'a'); assert.equal(mapOfNote({ fm: { map: 'mill', mapid: 'gone' } }, maps).id, 'b');
  assert.equal(mapOfNote({ fm: {} }, maps), null); assert.equal(mapOfNote(null, maps), null); assert.equal(mapOfNote({ fm: { map: 'Nowhere' } }, maps), null);
});

test('how far a hero sees: what the note says, else what their people have', () => {
  const dark = fm => eyesOfNote(fm).dark;
  for (const [race, m] of [['Human', 0], ['High Elf', 18], ['Half-Elf', 18], ['Drow', 36], ['Mountain Dwarf', 36], ['Half-Orc', 18], ['Orc', 36], ['Tiefling', 18], ['Rock Gnome', 18], ['Deep Gnome', 36], ['Halfling', 0], ['Goliath', 0], ['', 0], ['Elfin fox', 0]]) assert.equal(dark({ race }), m, race);
  assert.equal(dark({ species: 'Dwarf' }), 36); assert.equal(dark({ race: 'Dwarf', darkvision: 0 }), 0, 'the note counts first'); assert.equal(dark({ Darkvision: '60 ft' }), 18);
  assert.deepEqual(eyesOfNote({ race: 'Elf', sight: 9 }), { dark: 18, far: 9, guess: true }); assert.equal(eyesOfNote({ darkvision: 27 }).guess, false); assert.equal(metres('18 m'), 18); assert.equal(metres(''), null); assert.equal(metres('120 feet'), 36);
  const p = { path: 'C/Players/Mira.md', name: 'Mira', hp: 25, klass: 'Wizard', eyes: eyesOfNote({ race: 'Elf' }) };
  assert.equal(fromPlayer(p, null).dark, 18); assert.equal(fromPlayer(p, null).far, 0);
  assert.deepEqual(eyesFor([{ id: 'a', side: 'pc', name: 'mira' }, { id: 'b', side: 'foe', name: 'Mira' }, { id: 'c', side: 'pc', name: 'M', ref: 'note:' + p.path }, { id: 'd', side: 'pc', name: 'Mira', ref: 'note:other' }], [p]).map(x => x.token), ['a', 'c']);
});

test('how far a creature goes, flies and reaches, and what else it senses, in metres', async () => {
  const { bodyOf, speedOf } = await import('../../dmforge-v2/src/core/body.js'), { loadSrd } = await import('../../dmforge-v2/src/core/monsters.js'), book = await loadSrd(), of = n => bodyOf(book.find(m => m.n === n));
  assert.deepEqual(of('Adult Red Dragon'), { speed: 12, fly: 24, dark: 36, blindsight: 18, truesight: 0, tremor: 0, reach: 3 }); assert.deepEqual([of('Ogre').speed, of('Ogre').reach, of('Purple Worm').tremor], [12, 0, 18]);
  assert.deepEqual([speedOf('9 m'), speedOf('9'), speedOf('10,5 m, fly 18 m'), speedOf('30 ft'), speedOf('')].map(s => [s.speed, s.fly]), [[9, 0], [9, 0], [10.5, 18], [9, 0], [0, 0]]);
  assert.deepEqual(bodyOfNote({ race: 'Wood Elf' }), { speed: 10.5, fly: 0, blindsight: 0, truesight: 0, tremor: 0, reach: 0 }); assert.equal(bodyOfNote({}).speed, 9); assert.deepEqual([bodyOfNote({ speed: '12, fly 9', senses: 'Blindsight 3 m, truesight 36 m' })].map(b => [b.speed, b.fly, b.blindsight, b.truesight])[0], [12, 9, 3, 36]);
  const ogre = book.find(m => m.n === 'Ogre'), told = eyesFor([{ id: 'o', side: 'foe', ref: ogre.key }, { id: 'x', side: 'foe', ref: '' }], [], book); assert.deepEqual(told.map(t => [t.token, t.speed, t.dark]), [['o', 12, undefined]]);
});
