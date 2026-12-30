/* The party between fights: kept on the server, never only in a browser; the next fight begins where the last one stopped */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createCombatStore, E, applyHp, parseHpEntry } from '../src/lib/combatx.js';
import { createFightKeeper } from '../src/lib/fightkeep.js';
import { createParty, joinAs } from '../src/lib/party.js';
import { createTableLink } from '../src/lib/tablelink.js';
import { keptOf, putKept, rested, nowOf } from '../../dmforge-v2/src/core/between.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), all = []; after(() => all.forEach(k => k.stop()));
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
/* the server as dmforge_hosted.py answers */
function server() {
  const fights = new Map(), party = new Map(), s = { down: false, fights, party };
  s.call = device => async (method, query, b) => {
    await wait(1); if (s.down) throw new Error('no answer');
    const q = new URLSearchParams(query), camp = q.get('camp'), f = fights.get(camp) || { version: 0, device: '', data: null }, p = () => party.get(camp) || { party_version: 0, party: {} };
    const put = c => { if (!c) return; const n = { ...p().party }; for (const [k, v] of Object.entries(c)) if (v) n[k] = v; else delete n[k]; party.set(camp, { party_version: p().party_version + 1, party: n }); };
    if (method === 'GET') { const o = q.get('since') === String(f.version) ? { ...f, data: null, same: true } : f; return { ok: true, status: 200, json: q.get('pv') === String(p().party_version) ? o : { ...o, ...p() } }; }
    if (b.only === 'party') { put(b.party); return { ok: true, status: 200, json: p() }; }
    let data = b.data; if (b.take) data = f.data; else if (f.version && (f.version !== b.base || (f.data != null && f.device !== device))) return { ok: false, status: 409, json: { ...f, ...p() } };
    const n = { version: f.version + 1, device, label: b.label, data }; fights.set(camp, n); if (!b.take) put(b.party); return { ok: true, status: 200, json: { ...(b.take ? n : { ...n, data: null, same: true }), ...p() } };
  };
  return s;
}
const HANA = { name: 'Hana', path: 'p/Hana.md', hp: 12, ac: 15 }, PIP = { name: 'Pip', path: 'p/Pip.md', hp: 9 }, ALL = [HANA, PIP];
const device = async (s, name, storage = mem(), camp = 'Ashfall') => {
  const combat = createCombatStore(storage), party = createParty(storage, () => true), k = createFightKeeper(combat, { party, call: s.call(name), device: name, label: name, storage, locks: null, hidden: () => false, poll: 15, wait: 2 });
  all.push(k); k.start(() => {}); await k.open(camp); await party.ready(); return { combat, party, k, storage };
};
const begin = ({ combat, party }) => combat.act(st => { for (const p of ALL) joinAs(st, { name: p.name, pc: true, hp: p.hp, maxHp: p.hp }, party.get(p.name)); E.addCombatant(st, { name: 'Ogre', hp: 68, init: 3 }); });
const of = (d, n) => d.combat.get().combatants.find(c => c.name === n);

test('what ends with a fight and what stays', () => {
  const st = E.newCombat(); E.addCombatant(st, { name: 'Hana', pc: true, hp: 12 }); const c = st.combatants[0];
  E.damage(st, c.id, 5); E.setTemp(st, c.id, 3); E.setExhaustion(st, c.id, 2); for (const k of ['Poisoned', 'Prone', 'Grappled', 'Blinded', 'Cursed']) E.toggleCondition(st, c.id, k); E.setEnd(st, c.id, 'Blinded', { when: 'end' });
  const k = keptOf(c); assert.deepEqual(k, { hp: 7, max: 12, temp: 3, conds: ['Exhaustion', 'Poisoned', 'Cursed'], exh: 2 });
  assert.deepEqual(rested(k), { hp: 12, max: 12, conds: ['Exhaustion', 'Poisoned', 'Cursed'], exh: 1 });
  assert.deepEqual(rested({ hp: 3, max: 12 }), { hp: 12, max: 12 }); assert.equal(rested(null), null); const dead = { hp: 0, max: 12, ds: { s: 0, f: 3 } }; assert.equal(rested(dead), dead, 'the dead do not rest');
  assert.equal(nowOf({ hp: 12, max: 12 }, 20).hp, 20, 'unhurt stays unhurt with a level more'); assert.equal(nowOf({ hp: 7, max: 12 }, 20).hp, 7); assert.equal(nowOf({ hp: 15, max: 17 }, 12).hp, 12);
  E.damage(st, c.id, 10); E.deathSave(st, c.id, 'fail'); const low = keptOf(c), back = putKept({ hp: 12, maxHp: 12, conds: [], temp: 0 }, low); assert.equal(back.hp, 0); assert.deepEqual(back.ds, { s: 0, f: 1 }); assert.ok(back.conds.includes('Unconscious') && back.conds.includes('Prone') && back.inc);
});

test('the next fight begins where the last one stopped, on another device with an empty browser too', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a); a.combat.act(st => { E.damage(st, st.combatants.find(c => c.name === 'Hana').id, 5); E.setExhaustion(st, st.combatants.find(c => c.name === 'Pip').id, 1); }); await wait(30);
  assert.equal(s.party.get('Ashfall').party.hana.hp, 7, 'on the server while the fight still runs'); a.combat.end(); await wait(30);
  const b = await device(s, 'pc'); assert.equal(b.storage.getItem('vdm:party|Ashfall'), null, 'the browser keeps none of it'); begin(b); assert.equal(of(b, 'Hana').hp, 7); assert.equal(of(b, 'Pip').exh, 1); assert.equal(of(b, 'Ogre').hp, 68);
  const other = await device(s, 'mac', mem(), 'Saltmere'); assert.equal(other.party.get('Hana'), null, 'nothing crosses to another campaign');
});

test('Undo of damage counts for what is kept as well', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a); a.combat.act(st => E.damage(st, st.combatants.find(c => c.name === 'Hana').id, 5)); await wait(15); a.combat.undo(); a.combat.end(); await wait(30);
  assert.equal(nowOf(s.party.get('Ashfall').party.hana, 12).hp, 12);
});

test('outside a fight: by hand, a long rest, and the rest taken back; every device hears of it', async () => {
  const s = server(), a = await device(s, 'mac'), b = await device(s, 'pc');
  a.party.act(HANA, st => applyHp(st, a.party.card(HANA).id, parseHpEntry('8'))); assert.equal(a.party.now(HANA).hp, 4); await wait(50); assert.equal(b.party.now(HANA).hp, 4); assert.equal(s.fights.get('Ashfall'), undefined, 'no fight was made for it');
  assert.ok(a.party.rest(ALL)); assert.equal(a.party.now(HANA).hp, 12); assert.ok(a.party.rested); await wait(50); assert.equal(b.party.now(HANA).hp, 12); a.party.undoRest(); await wait(50); assert.equal(b.party.now(HANA).hp, 4); assert.ok(!a.party.rested);
});

test('the server is away: what happened goes there afterwards, also when the page was closed meanwhile', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a); await wait(20); s.down = true; a.combat.act(st => E.damage(st, st.combatants.find(c => c.name === 'Hana').id, 5)); a.combat.end(); await wait(20); a.k.stop(); s.down = false;
  const again = await device(s, 'mac', a.storage); await wait(30); assert.equal(s.party.get('Ashfall').party.hana.hp, 7); assert.equal(again.combat.get(), null); assert.equal(a.storage.getItem('vdm:party:out|Ashfall'), null, 'and then the browser keeps nothing');
});

test('a device that lost the fight to another does not write its old hit points over the new ones', async () => {
  const s = server(), a = await device(s, 'mac'); begin(a); await wait(20); const b = await device(s, 'pc'); await b.k.take(); b.combat.act(st => E.damage(st, st.combatants.find(c => c.name === 'Hana').id, 9)); await wait(10);
  a.combat.act(st => E.damage(st, st.combatants.find(c => c.name === 'Hana').id, 1)); await wait(60); assert.equal(s.party.get('Ashfall').party.hana.hp, 3); assert.equal(a.party.get('Hana').hp, 3);
});

test('the maps are told how the heroes are who are in no fight, and what is changed there comes back', async () => {
  const s = server(), a = await device(s, 'mac'), sent = []; a.party.act(HANA, st => applyHp(st, a.party.card(HANA).id, parseHpEntry('5')));
  let events; class Stream { constructor() { this.on = {}; events = this; } addEventListener(k, f) { this.on[k] = f; } close() {} }
  const link = createTableLink(a.combat, { party: a.party, storage: mem(), monsters: async () => [], known: () => [], hidden: () => false, wait: 1, Stream, fetcher: async (url, o = {}) => { if (o.method === 'PUT') sent.push([url, JSON.parse(o.body)]); return { ok: true, status: 200, json: async () => ({ id: '' }) }; } });
  link.players = () => ALL.map(p => ({ ...p, now: a.party.now(p) })); link.camp = () => 'Ashfall'; link.start(); await wait(30); events.on.open(); await wait(20);
  const last = () => sent.filter(x => x[0].endsWith('/party')).at(-1)[1]; assert.deepEqual(last().list.map(h => [h.name, h.known, h.hp, h.max]), [['Hana', true, 7, 12], ['Pip', false, 9, 9]]); assert.equal(last().camp, 'Ashfall');
  events.on.edits({ data: JSON.stringify({ id: '', n: 4, edits: [], heroes: { camp: 'Ashfall', edits: [{ n: 4, name: 'Pip', hp: 2, max: 9, temp: 0, conds: ['Poisoned'] }] } }) }); await wait(20);
  assert.deepEqual([a.party.now(PIP).hp, a.party.now(PIP).conds], [2, ['Poisoned']]); assert.equal(last().seen, 4); assert.equal(last().list[1].hp, 2);
  events.on.edits({ data: JSON.stringify({ id: '', n: 5, edits: [], heroes: { camp: 'Saltmere', edits: [{ n: 5, name: 'Pip', hp: 1, max: 9, temp: 0, conds: [] }] } }) }); await wait(20); assert.equal(a.party.now(PIP).hp, 2, 'another campaign\'s Pip is somebody else');
  begin(a); await wait(20); assert.deepEqual(last().list, [], 'in a fight the fight says it'); link.stop();
});
