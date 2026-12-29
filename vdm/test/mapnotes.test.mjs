import test from 'node:test'; import assert from 'node:assert/strict';
import { parseMap, writeMap } from '../src/lib/mapblock.js';
import { placeName, noteRef, noteOf, noteForPlace, noteForRooms } from '../src/lib/mapnotes.js';
import { segments } from '../src/lib/spoilers.js';
import { playerSafe } from '../../dmforge-v2/src/core/playersafe.js';

/* a store of notes, as much of it as is needed */
function shop(first = {}) {
  const all = new Map(); const put = (path, text, type = 'location') => { const n = { path, name: path.split('/').pop().replace(/\.md$/, ''), type, body: text.replace(/^---\n[\s\S]*?\n---\n/, ''), text }; all.set(path, n); return n; };
  for (const [p, [text, type]] of Object.entries(first)) put(p, text, type);
  return { all, note: p => all.get(p) || null, byName: x => [...all.values()].find(n => n.name.toLowerCase() === x.toLowerCase()) || null,
    async create(type, name, text) { return put('C/Locations/' + name + '.md', text, type); }, async writeBody(p, text) { const n = all.get(p); put(p, text, n.type); } };
}

test('a map in a note is a small block that reads and writes itself', () => {
  const t = writeMap({ id: 'ab-12', name: 'The Crypt' }); assert.equal(t, '```map\nThe Crypt\nid: ab-12\n```'); assert.deepEqual(parseMap(t), { id: 'ab-12', name: 'The Crypt' });
  assert.deepEqual(parseMap(writeMap(null)), { id: '', name: '' }); assert.deepEqual(parseMap('```map\nOnly a name\n```'), { id: '', name: 'Only a name' });
  assert.equal(parseMap('```js\nmap\n```'), null); assert.equal(parseMap('map'), null); assert.equal(parseMap('```map\nA\n```\nmore'), null);
});

test('players never get a map that stands in a note; the wiki folds it away', () => {
  const text = '# Keep\n\nA tall tower.\n\n```map\nKeep\nid: x1\n```\n\nIt leans.\n', safe = playerSafe(text, 'Keep');
  assert.ok(!/x1|```/.test(safe.text)); assert.ok(/tall tower/.test(safe.text) && /leans/.test(safe.text)); assert.equal(safe.removed.maps, 1);
  assert.deepEqual(segments(text).map(s => s.secret), [false, true, false]);
  assert.ok(/map = 1/.test(playerSafe('```js\nmap = 1\n```').text), 'other code is left alone'); assert.equal(playerSafe('```map\nnever closed').text.trim(), '');
});

test('where a room leads: a note, or a part of one; a note that was moved is found by its name', () => {
  assert.deepEqual(noteRef('C/A.md#3. Guard room'), { path: 'C/A.md', heading: '3. Guard room' }); assert.deepEqual(noteRef('C/A.md'), { path: 'C/A.md', heading: '' }); assert.deepEqual(noteRef(''), { path: '', heading: '' });
  const s = shop({ 'C/Elsewhere/Keep.md': ['# Keep'] }); assert.equal(noteOf('C/Locations/Keep.md#1. Hall', s).note.name, 'Keep'); assert.equal(noteOf('C/Gone.md', s), null); assert.equal(noteOf('', s), null);
  assert.equal(placeName({ kind: 'room', n: '3', name: 'Hall' }), '3. Hall'); assert.equal(placeName({ kind: 'pin', n: '', name: '' }), 'Pin');
});

test('a note for one room never takes a note that is there already', async () => {
  const s = shop({ 'C/NPCs/Hall.md': ['# Hall', 'npc'] }), a = await noteForPlace(s, { kind: 'room', map: 'Keep', id: 'a', n: '1', name: 'Hall', text: 'Cold.' });
  assert.equal(a.name, 'Hall (Keep)'); assert.ok(a.body.includes('Cold.')); assert.equal((await noteForPlace(s, { kind: 'room', map: 'Keep', n: '2', name: 'Hall' })).name, 'Hall (Keep) 2');
  assert.equal((await noteForPlace(s, { kind: 'room', map: 'Keep', n: '7', name: '' })).name, 'Keep, room 7');
});

test('one note for all rooms: a part for each, the secret ones where players never look, and nothing twice', async () => {
  const s = shop(), rooms = [{ id: 'a', n: '1', name: 'Hall', text: 'Cold.' }, { id: 'b', n: '2', name: 'Vault', text: 'Gold.', secret: true }, { id: 'c', n: '', name: 'Hall' }, { id: 'd', n: '', name: 'Hall' }];
  const r = await noteForRooms(s, { name: 'Keep', rooms }); assert.deepEqual(r.list.map(x => x.path.split('#')[1]), ['1. Hall', '2. Vault', 'Hall', 'Hall (2)']);
  const safe = playerSafe(r.note.text, 'Keep').text; assert.ok(/Cold/.test(safe)); assert.ok(!/Vault|Gold/.test(safe));
  await s.writeBody(r.note.path, r.note.body.replace('Cold.', 'Cold, and my own words.'));
  const again = await noteForRooms(s, { name: 'Keep', rooms: [...rooms, { id: 'e', n: '3', name: 'Well' }] }), body = s.note(r.note.path).body; assert.equal(again.added, 1); assert.ok(body.includes('my own words')); assert.equal(body.match(/1\. Hall/g).length, 1); assert.ok(body.indexOf('3. Well') < body.indexOf('DM only'));
  const t = shop({ 'C/Players/Mira.md': ['# Mira', 'player'] }); assert.equal((await noteForRooms(t, { name: 'Mira', rooms })).note.name, 'Mira (map)', 'never into the note of a person');
});
