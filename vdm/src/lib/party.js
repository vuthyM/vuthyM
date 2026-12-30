/* The party between fights: how each hero is, kept on the server for each campaign (never only in a browser). What has not reached the server yet waits in an outbox, which
   outlives a closed page; the fight keeper (lib/fightkeep.js) sends it, together with the fight when there is one. Without a server it stays in the browser. */
import { keptOf, putKept, nowOf, rested } from '../../../dmforge-v2/src/core/between.js';
import { matchToken } from '../../../dmforge-v2/src/core/tablelink.js';
import { E } from './combatx.js';

const KEY = 'vdm:party', norm = n => String(n || '').trim().toLowerCase().slice(0, 200), same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const parse = t => { try { const o = t ? JSON.parse(t) : null; return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; } };
/* one hero alone in a fight of their own: the same rules, cards and words count outside a fight */
export const idOf = p => 'p:' + norm(p.name);
const alone = (p, kept) => { const st = E.newCombat(); E.addCombatant(st, { name: p.name, pc: true, hp: p.hp ?? 10, maxHp: p.hp ?? 10, ac: p.ac ?? null, def: p.def || null }); const c = st.combatants[0]; c.id = idOf(p); putKept(c, kept); return st; };

export function createParty(storage = typeof localStorage === 'undefined' ? null : localStorage, hosted = () => false) {
  let camp = '', heroes = {}, out = null, version = -1, known = false, before = null, waiting = [];
  const subs = new Set(), say = () => subs.forEach(f => f());
  const read = k => { try { return parse(storage.getItem(k + '|' + camp)); } catch (e) { return null; } };
  const write = (k, v) => { try { if (v) storage.setItem(k + '|' + camp, JSON.stringify(v)); else storage.removeItem(k + '|' + camp); } catch (e) { /* storage full or off */ } };
  const lay = change => { heroes = { ...heroes }; for (const [n, k] of Object.entries(change)) if (k) heroes[n] = k; else delete heroes[n]; };
  const settle = () => { known = true; waiting.forEach(f => f()); waiting = []; };
  const api = {
    open(c) { camp = c; version = -1; known = false; before = null; heroes = hosted() ? {} : read(KEY) || {}; out = hosted() ? read(KEY + ':out') : null; if (out) lay(out); if (!hosted()) settle(); Promise.resolve().then(say); },
    get: name => heroes[norm(name)] || null,
    /* resolves once the server has said how they are, or when it takes too long */
    ready: (ms = 3000) => (known ? Promise.resolve(true) : new Promise(r => { waiting.push(() => r(true)); setTimeout(() => r(false), ms); })),
    get version() { return version; },
    get known() { return known; },
    subscribe: f => { subs.add(f); return () => subs.delete(f); },
    /* change: { name: how they are now, or null for as good as new }. Returns whether anything is different */
    put(change) {
      const c = {}; for (const [n, k] of Object.entries(change)) if (norm(n) && !same(heroes[norm(n)], k)) c[norm(n)] = k || null;
      if (!Object.keys(c).length) return false;
      lay(c); if (hosted()) { out = { ...(out || {}), ...c }; write(KEY + ':out', out); } else write(KEY, heroes);
      say(); return true;
    },
    /* the fight goes on: whoever is in it is as they are there */
    follow(state) { if (!state) return; const c = {}; for (const x of state.combatants) if (x.pc) c[x.name] = keptOf(x); if (api.put(c)) before = null; },
    now: p => nowOf(api.get(p.name), p.hp),
    /* by hand, outside a fight: card is the hero as a creature of a fight, and act changes them with whatever changes one there */
    card: p => alone(p, api.get(p.name)).combatants[0],
    act(p, fn) { const st = alone(p, api.get(p.name)); fn(st); const c = st.combatants.find(x => x.id === idOf(p)); if (c && api.put({ [p.name]: keptOf(c) })) { before = null; say(); } },
    /* a token was changed on the map: hit points and conditions as they are there now */
    match(p, t) { const st = alone(p, api.get(p.name)), c = st.combatants[0]; if (t.max > 0) c.maxHp = t.max; matchToken(st, c, t); if (api.put({ [p.name]: keptOf(c) })) before = null; },
    /* everybody sleeps; undo takes the last rest back as long as nothing else happened */
    rest(players) { const was = {}, c = {}; for (const p of players) { const k = api.get(p.name), r = rested(k); if (!same(k, r)) { was[p.name] = k; c[p.name] = r; } } if (!Object.keys(c).length) return false; api.put(c); before = was; say(); return true; },
    get rested() { return !!before; },
    undoRest() { const b = before; before = null; if (b) api.put(b); say(); },
    /* ---- the keeper's side ---- */
    outgoing: () => (out ? { ...out } : null),
    sent(c) { if (!out) return; for (const [n, k] of Object.entries(c)) if (same(out[n], k)) delete out[n]; if (!Object.keys(out).length) out = null; write(KEY + ':out', out); },
    drop() { out = null; write(KEY + ':out', null); },                             // another device runs the fight: what it says counts
    there(v, doc) { if (v !== version || !known) { version = v; const next = doc || {}, was = heroes; heroes = { ...next }; if (out) lay(out); settle(); if (!same(was, heroes)) say(); } },
  };
  return api;
}
export const party = createParty(undefined, () => !!(typeof window !== 'undefined' && window.__DMF_SERVER__ && window.__DMF_SERVER__.hosted));
/* a hero enters a fight as they are */
export const joinAs = (st, spec, kept) => { E.addCombatant(st, spec); const c = st.combatants.find(x => x.pc && x.name === spec.name); if (c) putKept(c, kept); };
