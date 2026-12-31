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
  const storage = mem(); storage.setItem('vdm:table:fight', 'old'); storage.setItem('vdm:combat:ended', 'old'); const e = await setup({ storage, there: { id: 'old' } }); assert.deepEqual(e.t.puts[0].list, []); assert.equal(e.t.puts[0].id, '');
});
test('I14: opening another campaign leaves the fight on the maps alone, and coming back goes on with it', async () => {
  const { combat, t } = await setup({ fight: true }); combat.open('Ashfall'); combat.act(E.goOn); await wait(10); const id = combat.get().id, n = t.puts.length;
  combat.open('Saltmere'); await wait(10); assert.equal(combat.get(), null); assert.equal(t.puts.length, n, 'nothing is ended there');
  t.edits(id, [{ n: 1, id: 'x', hp: 1, max: 7, temp: 0, conds: [] }]); assert.equal(combat.get(), null);
  combat.open('Ashfall'); await wait(10); assert.equal(combat.get().id, id); combat.end(); await wait(10); assert.equal(t.puts.at(-1).id, '');
});
test('I5: Next pressed here in the moment a player ended their turn moves the fight on once', async () => {
  const { combat, t } = await setup({ fight: true }), told = []; combat.tell(x => told.push(x)); combat.next(); await wait(5); const st = combat.get(), [m] = st.combatants;
  t.edits(st.id, [{ n: 1, step: true, turn: m.id, round: 1 }]); assert.equal(combat.get().turn, 1); combat.next(); assert.equal(combat.get().turn, 1); assert.equal(told.length, 1);
  combat.next(); assert.deepEqual([combat.get().turn, combat.get().round], [0, 2], 'pressed again it does go on');
});
test('the maps go away and come back: what changed meanwhile is sent, within seconds and by itself', async () => {
  const { combat, t, link } = await setup({ fight: true }); combat.act(E.goOn); await wait(10);
  t.down = true; t.line.readyState = 2; t.line.onerror(); assert.equal(link.on, false);          // a browser gives up for good when it is told "not now"
  combat.act(st => { st.combatants[1].hp = 2; }); await wait(30); const n = t.puts.length; t.down = false; await wait(1600);
  assert.ok(link.on); assert.ok(t.puts.length > n); assert.equal(t.puts.at(-1).list[1].hp, 2);
});
test('a change the maps did not take is sent again', async () => {
  const { combat, t } = await setup({ fight: true }); t.down = true; combat.act(st => { st.combatants[1].hp = 1; }); await wait(30); t.down = false; await wait(1600);
  assert.equal(t.puts.at(-1).list[1].hp, 1);
});
test('the files of the maps page are fetched ahead once per version, and never where there are no maps', async () => {
  const { warmMaps } = await import('../src/lib/atlasmaps.js'); const got = [], store = mem(), v = 'v-0123456789ab'; let html = `<link rel="modulepreload" href="${v}/js/a.js"><script src="${v}/js/b.js"></script><link href="${v}/js/a.js"><img src="https://elsewhere.example/x.png">`;
  const fetcher = async u => { got.push(new URL(u).pathname); return { ok: true, text: async () => html, arrayBuffer: async () => null }; };
  assert.equal(await warmMaps({ fetcher, storage: store }), 0); assert.equal(got.length, 0);
  const had = ['window', 'location', 'localStorage'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of [['window', { __DMF_SERVER__: { hosted: true } }], ['location', { href: 'http://home.test/vdm' }], ['localStorage', { getItem: k => (k === 'vdm:maps' ? '1' : null) }]]) Object.defineProperty(globalThis, k, { value, configurable: true });
  try {
    assert.equal(await warmMaps({ fetcher, storage: store }), 2); assert.deepEqual(got, ['/dmatlas/editor.html', `/dmatlas/${v}/js/a.js`, `/dmatlas/${v}/js/b.js`]);
    assert.equal(await warmMaps({ fetcher, storage: store }), 0); assert.equal(got.length, 4); html = html.replaceAll(v, 'v-ba9876543210'); assert.equal(await warmMaps({ fetcher, storage: store }), 2);
  } finally { for (const [k, d] of had) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
});

test('what is typed for hit points: a type, a save that was made; and what a hero\'s note says of resistances', async () => {
  const { parseHpEntry: p, applyHp, E: C } = await import('../src/lib/combatx.js'), { defenceOfNote: d } = await import('../src/lib/heroes.js'), { tableView } = await import('../../dmforge-v2/src/core/tablelink.js');
  assert.deepEqual(p('27 fire half'), { kind: 'damage', n: 27, type: 'fire', half: true }); assert.deepEqual(p('-27/2'), { kind: 'damage', n: 27, half: true }); assert.deepEqual(p('7! sl'), { kind: 'damage', n: 7, crit: true, type: 'slashing' }); for (const t of ['+5 fire', '27 foo', 't3 half', '27 f']) assert.equal(p(t), null, t);
  assert.deepEqual(d({ race: 'Hill Dwarf' }).r, ['poison']); assert.equal(d({ race: 'Tiefling' }), null, 'which legacy is not said'); assert.deepEqual(d({ race: 'Dwarf', Resistances: 'cold, fire' }).r, ['cold', 'fire'], 'the note counts first'); assert.deepEqual(d({ immunities: ['fire'] }).i, ['fire']);
  const st = C.newCombat(); C.addCombatant(st, { name: 'Hana', init: 1, hp: 40, pc: true, def: d({ resistances: 'fire' }) }); const c = st.combatants[0]; applyHp(st, c.id, p('27 fire half')); assert.equal(c.hp, 34); applyHp(st, c.id, p('27')); assert.equal(c.hp, 7);
  assert.ok(!/fire|"def"/.test(JSON.stringify(tableView(st))), 'the maps, and so the players, are told nothing of it');
});
test('Dash on a phone is one step for Undo, and how far somebody has gone on the map is told only for this fight', async () => {
  const { walked } = await import('../src/lib/walked.js'), { combat, t } = await setup({ fight: true }), id = combat.get().id, m = combat.get().combatants[0]; combat.act(E.goOn); await wait(5);
  t.edits(id, [{ n: 1, of: m.id, act: 'dash', as: 'action', on: true }]); await wait(10); assert.deepEqual(t.puts.at(-1).list[0].did, [{ k: 'dash', as: 'action' }]); assert.equal(t.puts.at(-1).seen, 1);
  combat.undo(); await wait(10); assert.equal(t.puts.at(-1).list[0].did, undefined); t.edits(id, [{ n: 1, of: m.id, act: 'dash', as: 'action', on: true }]); assert.ok(!(combat.get().combatants[0].did || []).length, 'what was undone does not come back');
  t.line.on.edits({ data: JSON.stringify({ id, edits: [], walk: { of: m.id, used: 20 } }) }); assert.deepEqual(walked.get(), { of: m.id, used: 20 }); t.line.on.edits({ data: JSON.stringify({ id: 'another', edits: [], walk: { of: m.id, used: 5 } }) }); assert.deepEqual(walked.get(), { of: '', used: 0 });
});
