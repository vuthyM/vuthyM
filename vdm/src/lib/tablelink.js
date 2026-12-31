/* Keeps vdm's fight and the tokens on the DMAtlas maps in step, both ways (only on a server: DMAtlas answers at /dmatlas on the same address).
   vdm owns the fight and sends it whole when it changes. What happens on the map (damage, conditions, somebody joining, the next turn) comes back as numbered
   changes; the number of the last one taken in goes along with the fight, so none is lost while vdm is closed and none counts twice. */
import { E } from './combatx.js';
import { tableView, applyEdits, squaresOf, monsterByName } from '../../../dmforge-v2/src/core/tablelink.js';
import { combatSpec } from '../../../dmforge-v2/src/core/monsters.js';
import { book, loadBook } from './monsterbook.js';
import { walked } from './walked.js';
import { putKept } from '../../../dmforge-v2/src/core/between.js';

const AT = '/dmatlas/api/fight', MINE = 'vdm:table:fight';

export function createTableLink(combat, { party = null, fetcher = (...a) => fetch(...a), Stream = typeof EventSource === 'undefined' ? null : EventSource, storage = typeof localStorage === 'undefined' ? null : localStorage, monsters = loadBook, known = book, hidden = () => document.hidden, wait = 40 } = {}) {
  let missing = false, started = false, over = false, on = false, stream = null, timer = 0, retry = 0, busy = false, last = '', tries = 0, seen = 0, seenOf = '', other = '', srd = [], say = () => {};
  const subs = new Set();
  const kept = () => { try { return storage.getItem(MINE) || ''; } catch (e) { return ''; } };
  const keep = id => { try { if (id) storage.setItem(MINE, id); else storage.removeItem(MINE); } catch (e) { /* storage off */ } };
  const over_ = () => !combat.away && kept() === combat.ended;     // the fight the maps have was ended here; not: it is run from another device, or another campaign is open
  const sizeOf = c => { const m = c.mon && (known() || srd).find(x => x.key === c.mon); return m ? squaresOf(m.sz) : 1; };
  const lastSeen = () => { const s = combat.get(); return s ? Math.max(s.seen || 0, seenOf === s.id ? seen : 0) : 0; };
  const turnOn = v => { if (on !== v) { on = v; subs.forEach(f => f()); } };
  const soon = () => Math.min(15000, 700 * 1.6 ** ++tries);       // the maps are away for some seconds when they update themselves: quick at first, then less and less often
  const later = ms => { clearTimeout(retry); if (over) return; retry = setTimeout(() => { retry = 0; look(); }, ms); };

  function look() { if (!timer && !over) timer = setTimeout(() => { timer = 0; if (on) { send(); sendParty(); } else if (!retry) connect(); }, wait); }

  async function connect() {
    retry = -1;                                                   // on its way
    let r = null;
    try { r = await fetcher(AT); } catch (e) { /* no answer: try again */ }
    const none = !!r && (r.status === 503 || r.status === 404); if (none !== missing) { missing = none; subs.forEach(f => f()); }
    if (!r || !r.ok) { later(none ? 600000 : soon()); return; }     // DMAtlas is not set up here: hardly ever ask again
    const there = await r.json().catch(() => ({}));
    try { srd = await monsters() || []; } catch (e) { srd = []; }
    retry = 0; last = ''; other = there.id && there.id !== kept() ? there.id : '';
    if (!combat.get() && there.id && there.id === kept() && over_()) await put(tableView(null));                     // it was ended while DMAtlas could not hear it
    if (stream) stream.close();
    stream = new Stream(AT + '/events');
    stream.addEventListener('edits', e => hear(JSON.parse(e.data)));
    stream.addEventListener('open', () => { last = ''; lastParty = ''; heroSeen = 0; tries = 0; send(); sendParty(); });                                        // also when DMAtlas was away for a moment
    stream.onerror = () => { if (stream && stream.readyState === 2) { stream.close(); stream = null; turnOn(false); later(soon()); } };
    turnOn(true); send(); sendParty();
  }

  async function put(view) {
    try { const r = await fetcher(AT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(view) }); return r.ok; } catch (e) { return false; }
  }
  async function send() {
    if (busy || !on) return;
    const st = combat.get();
    if (!st && (!kept() || !over_())) return;                     // no fight here: another device may be running one, or it belongs to another campaign
    const view = tableView(st, lastSeen(), sizeOf), text = JSON.stringify(view);
    if (text === last) return;
    busy = true;
    const ok = await put(view);
    if (ok && other && view.id && view.id !== other) say('The maps follow this fight now. They had another one until now.');
    other = '';
    busy = false;
    if (ok) { tries = 0; last = text; keep(view.id); send(); } else later(soon());
  }

  /* The heroes who are not in a fight: what the maps show for them, and what was changed on their token there. Only from where the fight is run, or could be.
     It is asked for by the last text sent, so nothing goes twice; seen: the last change from there that is in it. */
  let heroSeen = 0, lastParty = '', partyBusy = false;
  async function sendParty() {
    if (!party || !api.players || partyBusy || !on || combat.away || !party.known) return;
    const st = combat.get(), list = api.players().filter(p => p.hp != null && !(st && st.combatants.some(c => c.pc && c.name === p.name))).slice(0, 60).map(p => {
      const n = p.now || {}, known = !!party.get(p.name);
      return { name: p.name, ref: 'note:' + p.path, known, hp: n.hp ?? p.hp, max: p.hp, temp: n.temp || 0, conds: n.conds || [], ...(n.down ? { down: n.down, saves: [n.ds.s || 0, n.ds.f || 0] } : {}) };
    }), text = JSON.stringify({ camp: api.camp(), seen: heroSeen, list });
    if (text === lastParty) return;
    partyBusy = true; let r = null;
    try { r = await fetcher(AT + '/party', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text }); } catch (e) { /* again below */ }
    partyBusy = false;
    if (r && r.ok) { lastParty = text; sendParty(); } else if (r && r.status === 404) lastParty = text;      // maps from before 3.9.0 do not know this
    else setTimeout(() => { if (!over) sendParty(); }, 3000);
  }
  function hearHeroes(h) {
    if (!party || !api.players || !h || !h.edits || !h.edits.length || combat.away || h.camp !== api.camp()) return;
    const all = api.players(), st = combat.get();
    for (const e of h.edits) {
      if (e.n <= heroSeen) continue; heroSeen = e.n;
      const p = all.find(x => x.name === e.name); if (p && !(st && st.combatants.some(c => c.pc && c.name === p.name))) party.match(p, e);
    }
    sendParty();
  }

  function hear({ id, edits, heroes, walk }) {
    const mine = combat.get(); walked.set(walk && mine && !combat.away && id === mine.id ? walk : null);
    if (heroes) party && party.ready().then(() => hearHeroes(heroes));
    if (!edits || !edits.length) return;
    const now = combat.get();
    if (combat.away) return;
    if (!now) { if (id || hidden() || !edits.some(e => e.join)) return; }   // a fight on another device, or nothing to start one for; a page nobody looks at does not start one
    else if (id && id !== now.id) return;
    const next = now ? JSON.parse(JSON.stringify(now)) : E.newCombat();
    const r = applyEdits(next, edits, lastSeen(), (name, e) => { const all = known() || srd, m = (e.ref && all.find(x => x.key === e.ref)) || monsterByName(all, name); return m ? combatSpec(m) : null; });
    for (const c of next.combatants) if (c.pc && (c.ac == null || r.joined.includes(c.name)) && api.player) { const p = api.player(c.name); if (p && p.ac != null && c.ac == null) c.ac = p.ac; if (p && p.def && !c.def) c.def = p.def; if (p && r.joined.includes(c.name) && party && party.get(p.name)) { if (p.hp) c.maxHp = p.hp; putKept(c, party.get(p.name)); } }   // a player who joined from the map: what the map does not know
    seen = r.seen; seenOf = next.id; next.seen = r.seen;
    if (r.stepped) combat.stepped();
    if (r.changed) combat.act(st => { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, next); });     // one step for Undo
    send();                                                       // at once: a page in the background is slow with its timers
    if (r.joined.length) say((r.joined.length === 1 ? r.joined[0] + ' joined' : r.joined.length + ' creatures joined') + ' the fight from the map.');
  }

  const api = {
    players: null,              // () => the campaign's heroes, with how they are now
    camp: () => combat.camp,
    player: null,               // (name) => { ac }, from the campaign's notes
    start(tell) {
      if (tell) say = tell;
      if (started || !Stream) return;
      started = true;
      combat.subscribe(look); if (party) party.subscribe(look); look();
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!on) { if (retry > 0 || retry) { clearTimeout(retry); retry = 0; } look(); } else if (!combat.get() && stream) { stream.close(); stream = null; on = false; look(); } }); // somebody asked to join while nobody looked: ask again
    },
    stop() { over = true; clearTimeout(timer); clearTimeout(retry); if (stream) stream.close(); on = false; },
    get on() { return on; },
    get missing() { return missing; },          // there is no DMAtlas on this server
    subscribe: f => { subs.add(f); return () => subs.delete(f); },
  };
  return api;
}
