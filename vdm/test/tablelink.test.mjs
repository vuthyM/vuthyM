/* vdm's fight and the tokens on the map: what is sent, what is taken in, and that nothing counts twice */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createCombatStore, E } from '../src/lib/combatx.js';
import { createTableLink } from '../src/lib/tablelink.js';

const links = []; after(() => links.forEach(l => l.stop()));
const wait = ms => new Promise(r => setTimeout(r, ms));
function table({ status = 200, there = {} } = {}) {
  const t = { puts: [], line: null, tries: 0, down: false };
  t.fetcher = async (at, o) => { if (!o) { t.tries++; return { ok: status === 200, status, json: async () => there }; } if (t.down) return { ok: false }; t.puts.push(JSON.parse(o.body)); return { ok: true }; };
  t.Stream = class { constructor() { t.line = this; this.on = {}; this.readyState = 1; } addEventListener(k, f) { this.on[k] = f; } close() { this.readyState = 2; } };
  t.edits = (id, edits) => t.line.on.edits({ data: JSON.stringify({ id, edits }) });
  return t;
}
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const setup = async (o = {}) => {
  const storage = o.storage || mem(), combat = createCombatStore(storage), t = table(o), said = [];
  if (o.fight) combat.act(st => { E.addCombatant(st, { name: 'Mira', pc: true, init: 15, hp: 20 }); E.addCombatant(st, { name: 'Goblin', init: 10, hp: 7 }); });
  const link = createTableLink(combat, { fetcher: t.fetcher, Stream: t.Stream, storage, monsters: async () => [], hidden: () => !!o.hidden, wait: 1 });
  links.push(link); link.start(x => said.push(x)); await wait(25);
  return { combat, t, link, said, storage };
};

test('the fight is sent when it changes, and only then', async () => {
  const { combat, t, link } = await setup({ fight: true });
  assert.ok(link.on); assert.equal(t.puts.length, 1); assert.equal(t.puts[0].turn, '');
  combat.act(E.goOn); await wait(10); assert.equal(t.puts.at(-1).turn, combat.get().combatants[0].id);
  const n = t.puts.length; combat.act(st => { st.combatants[0].note = 'only here'; }); await wait(10); assert.equal(t.puts.length, n);
  combat.end(); await wait(10); assert.equal(t.puts.at(-1).id, ''); combat.undo(); await wait(10); assert.equal(t.puts.at(-1).list.length, 2, 'Undo brings the fight back there too');
});
test('damage and the next turn from the map count once, are one step for Undo, and survive a reload', async () => {
  const { combat, t, storage } = await setup({ fight: true }), id = combat.get().id, [m, g] = combat.get().combatants;
  combat.act(E.goOn); await wait(5); const hurt = { n: 1, id: g.id, hp: 3, max: 7, temp: 0, conds: [] }, step = { n: 2, step: true, turn: m.id, round: 1 };
  t.edits(id, [hurt]); assert.equal(combat.get().combatants[1].hp, 3); t.edits(id, [hurt, step]); await wait(10);
  assert.equal(t.puts.at(-1).turn, g.id); assert.equal(t.puts.at(-1).seen, 2); t.edits(id, [hurt, step]); assert.equal(combat.get().turn, 1);
  combat.undo(); assert.equal(combat.get().turn, 0); t.edits(id, [hurt, step]); assert.equal(combat.get().turn, 0, 'what was undone does not come back'); combat.redo(); await wait(5);
  const again = createCombatStore(storage), t2 = table(); const link2 = createTableLink(again, { fetcher: t2.fetcher, Stream: t2.Stream, storage, monsters: async () => [], hidden: () => false, wait: 1 }); links.push(link2); link2.start(); await wait(25);
  t2.edits(id, [hurt, step]); assert.equal(again.get().turn, 1); assert.equal(again.get().combatants[1].hp, 3);
});
test('somebody joins from the map; a page nobody looks at starts no fight, and another fight is left alone', async () => {
  const join = [{ n: 1, join: true, token: 'tok-1', name: 'Ogre', hp: 40, max: 59, temp: 0, conds: [] }];
  const a = await setup(); a.t.edits('', join); await wait(10); assert.equal(a.combat.get().combatants[0].token, 'tok-1'); assert.deepEqual(a.said, ['Ogre joined the fight from the map.']); assert.equal(a.t.puts.at(-1).seen, 1);
  const b = await setup({ hidden: true }); b.t.edits('', join); assert.equal(b.combat.get(), null);
  const c = await setup({ fight: true }); c.t.edits('another', join); assert.equal(c.combat.get().combatants.length, 2);
});
test('without DMAtlas it is quiet; a fight ended while it was away is ended there', async () => {
  const off = await setup({ fight: true, status: 404 }); off.combat.act(E.goOn); await wait(10); assert.equal(off.t.tries, 1); assert.equal(off.t.puts.length, 0); assert.ok(!off.link.on);
  const storage = mem(); storage.setItem('vdm:table:fight', 'old'); const e = await setup({ storage, there: { id: 'old' } }); assert.deepEqual(e.t.puts[0].list, []); assert.equal(e.t.puts[0].id, '');
});
