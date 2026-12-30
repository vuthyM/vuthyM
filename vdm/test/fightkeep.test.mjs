/* One fight per campaign, run from one place at a time, kept on the server (S6, I6, I14 of the QA checklist) */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createCombatStore, E } from '../src/lib/combatx.js';
import { createFightKeeper, deviceName } from '../src/lib/fightkeep.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), all = []; after(() => all.forEach(k => k.stop()));
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
/* the server as dmforge_db.fight_put works */
function server() {
  const rows = new Map(), s = { down: false, posts: 0, rows };
  s.call = device => async (method, query, b) => {
    await wait(1); if (s.down) throw new Error('no answer'); const q = new URLSearchParams(query), camp = q.get('camp'), f = rows.get(camp) || { version: 0, device: '', label: '', data: null };
    if (method === 'GET') return { ok: true, status: 200, json: q.get('since') === String(f.version) ? { ...f, data: null, same: true } : f };
    s.posts++; let data = b.data;
    if (b.take) data = f.data; else if (f.version && (f.version !== b.base || (f.data != null && f.device !== device))) return { ok: false, status: 409, json: f };
    const n = { version: f.version + 1, device, label: b.label, data }; rows.set(camp, n); return { ok: true, status: 200, json: b.take ? n : { ...n, data: null, same: true } };
  };
  return s;
}
/* the locks of one browser */
function browser() {
  const held = new Map(), line = new Map();
  const next = k => { const q = line.get(k) || []; if (!held.has(k) && q.length) { const j = q.shift(); run(k, j); } };
  const run = (k, { f, ok, no }) => { const h = { no }; held.set(k, h); Promise.resolve(f({ name: k })).then(v => { if (held.get(k) === h) { held.delete(k); next(k); } ok(v); }); };
  return { request(k, o, f) { if (typeof o === 'function') { f = o; o = {}; } return new Promise((ok, no) => { if (o.steal) { const h = held.get(k); if (h) { held.delete(k); h.no(new Error('AbortError')); } run(k, { f, ok, no }); } else if (o.ifAvailable) { if (held.has(k)) Promise.resolve(f(null)).then(ok); else run(k, { f, ok, no }); } else { if (!line.has(k)) line.set(k, []); line.get(k).push({ f, ok, no }); next(k); } }); } };
}
const device = async (s, name, { storage = mem(), locks = browser(), camp = 'Ashfall' } = {}) => {
  const combat = createCombatStore(storage), said = [], k = createFightKeeper(combat, { call: s && s.call(name), device: name, label: name, storage, locks, hidden: () => false, poll: 15, wait: 2 });
  all.push(k); k.start(x => said.push(x)); await k.open(camp); return { combat, k, said, storage, locks };
};
const begin = c => { c.act(st => { E.addCombatant(st, { name: 'Hana', pc: true, init: 15, hp: 12 }); E.addCombatant(st, { name: 'Ogre', init: 9, hp: 68 }); }); c.act(E.goOn); };

test('S6: the fight is on the server, and another device goes on with it when asked to', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a.combat); await wait(30);
  assert.equal(JSON.parse(s.rows.get('Ashfall').data).combatants.length, 2);
  const b = await device(s, 'pc'); assert.equal(b.combat.get(), null); assert.deepEqual(b.combat.away, { who: 'mac', round: 1, up: 'Hana' });
  b.combat.act(st => { st.round = 99; }); await wait(20); assert.equal(JSON.parse(s.rows.get('Ashfall').data).round, 1, 'I6: nothing is changed from a device that does not run it');
  assert.ok(await b.k.take()); assert.equal(b.combat.get().combatants[1].name, 'Ogre'); b.combat.act(E.goOn); await wait(50);
  assert.equal(a.combat.get(), null); assert.equal(a.combat.away.who, 'pc'); assert.equal(a.combat.away.up, 'Ogre'); assert.equal(a.said.length, 1);
  b.combat.end(); await wait(50); assert.equal(a.combat.away, null); assert.equal(a.combat.get(), null); begin(a.combat); await wait(40); assert.equal(b.combat.away.who, 'mac');
});
test('a browser that lost everything finds the fight again; one that ended it while the server was away does not get it back', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a.combat); await wait(20); const id = a.combat.get().id; a.k.stop();
  const lost = await device(s, 'mac'); assert.equal(lost.combat.get().id, id); await wait(10);
  s.down = true; lost.combat.end(); await wait(10); lost.k.stop(); s.down = false;
  const again = await device(s, 'mac', { storage: lost.storage }); await wait(20); assert.equal(again.combat.get(), null); assert.equal(s.rows.get('Ashfall').data, null);
});
test('what was done while the server was away goes there afterwards', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a.combat); await wait(20); s.down = true; a.combat.act(st => { E.damage(st, st.combatants[1].id, 5); }); await wait(10); a.k.stop(); s.down = false;
  const b = await device(s, 'mac', { storage: a.storage }); await wait(20); assert.equal(b.combat.get().combatants[1].hp, 63); assert.equal(JSON.parse(s.rows.get('Ashfall').data).combatants[1].hp, 63);
});
test('I6: two windows of one browser: one runs the fight, the other says so, and has it when the first is gone', async () => {
  for (const s of [server(), null]) {
    const a = await device(s, 'mac'); begin(a.combat); await wait(20); const o = { storage: a.storage, locks: a.locks };
    const b = await device(s, 'mac', o); assert.equal(b.combat.get(), null); assert.match(b.combat.away.who, /another window/);
    assert.ok(await b.k.take()); await wait(5); assert.equal(a.combat.get(), null); assert.equal(b.combat.get().combatants.length, 2); b.combat.act(E.goOn);
    b.k.stop(); await wait(20); assert.equal(a.combat.get().turn, 1, 'the window that is left goes on with it as it was left');
  }
});
test('I14: every campaign has its own fight, and its own Undo; the one from before belongs to the campaign opened first', async () => {
  const s = server(), storage = mem(), old = createCombatStore(storage); begin(old); const id = old.get().id;
  const a = await device(s, 'mac', { storage }); assert.equal(a.combat.get().id, id); a.combat.act(E.goOn);
  await a.k.open('Saltmere'); assert.equal(a.combat.get(), null); assert.equal(a.combat.can().undo, false); begin(a.combat); await wait(20); assert.notEqual(a.combat.get().id, id);
  await a.k.open('Ashfall'); assert.equal(a.combat.get().id, id); assert.equal(a.combat.get().turn, 1); a.combat.undo(); assert.equal(a.combat.get().turn, 0); await wait(20);
  assert.equal(JSON.parse(s.rows.get('Ashfall').data).id, id); assert.notEqual(JSON.parse(s.rows.get('Saltmere').data).id, id);
});
test('a quiet page sends nothing', async () => { const s = server(), a = await device(s, 'mac'); begin(a.combat); await wait(30); const n = s.posts; await wait(60); assert.equal(s.posts, n); });
test('the device says what it is', () => { assert.equal(deviceName({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', brave: {} }), 'Brave on a Mac'); });
