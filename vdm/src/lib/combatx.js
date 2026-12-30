/* vdm's combat: the fight is kept in one small store (with Undo and Redo for every change, and saved so a refresh never loses it),
   on top of DM Forge's tested rules (initiative, damage with temporary hit points, death saves, conditions, rounds). */
import * as E from '../../../dmforge-v2/src/core/combat.js';
import { damageType } from '../../../dmforge-v2/src/core/defence.js';
export { DAMAGE, damageType, stanceOf, nextStance, takes } from '../../../dmforge-v2/src/core/defence.js';
export const { CONDITIONS, isDown, deathState } = E;

const clone = o => JSON.parse(JSON.stringify(o));
/* After a change, every creature that came out the same as before keeps its old object, so the screen can tell at a glance which cards actually changed */
function share(prev, next) {
  if (!prev || !next || !Array.isArray(prev.combatants) || !Array.isArray(next.combatants)) return next;
  const was = new Map(prev.combatants.map(c => [c.id, c]));
  next.combatants = next.combatants.map(c => { const o = was.get(c.id); return o && JSON.stringify(o) === JSON.stringify(c) ? o : c; });
  // the same for the lines of its log: 150 steps of Undo would otherwise each hold a copy of the whole evening
  if (Array.isArray(prev.log) && Array.isArray(next.log)) next.log = next.log.map((l, i) => { const o = prev.log[i]; return o && o.kind === l.kind && o.r === l.r && o.t === l.t && o.text === l.text && o.id === l.id ? o : l; });
  return next;
}
const KEY = 'vdm:combat';

/* a saved fight is only used if it still looks like one: a damaged or old save is dropped rather than breaking the screen */
function sane(st) {
  if (!st || typeof st !== 'object' || !Array.isArray(st.combatants)) return null;
  for (const c of st.combatants) if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !Number.isFinite(c.hp) || !Number.isFinite(c.maxHp) || !Number.isFinite(c.init)) return null;
  const base = E.newCombat();
  for (const k of Object.keys(base)) if (st[k] === undefined) st[k] = base[k];
  return st;
}

/* One fight per campaign. open(camp) goes to that campaign's; without a campaign (tests) there is one. away: { who, round, up } when another device or window runs
   this fight; then get() is null and nothing can be changed here until it is taken over (lib/fightkeep.js does that). */
export function createCombatStore(storage) {
  const ls = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  let state = null, past = [], future = [], camp = '', away = null, told = () => {}, moved = 0;
  const subs = new Set(), kept = new Map(), at = c => (c ? KEY + '|' + c : KEY);
  const read = k => { try { const raw = ls && ls.getItem(k); return raw ? sane(JSON.parse(raw)) : null; } catch (e) { return null; } };
  const write = (k, v) => { try { if (ls) { if (v == null) ls.removeItem(k); else ls.setItem(k, v); } } catch (e) { /* storage full or off */ } };
  state = read(KEY);
  const say = () => subs.forEach(f => f());
  const emit = () => { write(at(camp), state && JSON.stringify(state)); say(); };
  const locked = () => { if (away) told('The fight is run from ' + away.who + '. Press “Carry on here” in Combat to run it from here.'); return !!away; };
  const api = {
    take_: () => {},                      // set by whoever keeps the fight (lib/fightkeep.js)
    get: () => (away ? null : state),
    get camp() { return camp; },
    get away() { return away; },
    can: () => ({ undo: !away && past.length > 0, redo: !away && future.length > 0 }),
    subscribe: f => { subs.add(f); return () => subs.delete(f); },
    tell(f) { told = f; },
    open(c) {
      if (c === camp) return;
      kept.set(camp, { past, future }); ({ past, future } = kept.get(c) || { past: [], future: [] });
      camp = c; away = null; state = read(at(c));
      const old = !state && read(KEY);                                      // the one fight there was before every campaign had its own: it belongs to the campaign that is opened first
      let done = '1'; try { done = ls && ls.getItem(KEY + ':moved'); } catch (e) { /* storage off */ }
      if (!done) { write(KEY + ':moved', '1'); if (old) { state = old; write(at(c), JSON.stringify(old)); } }
      Promise.resolve().then(say);
    },
    /* another device or window runs it (who), or it is here again with what it says now */
    leave(who, st) { away = { who, round: (st && st.round) || 0, up: st && st.opened && st.combatants && st.combatants[st.turn] ? st.combatants[st.turn].name : '' }; past = []; future = []; say(); },
    take(st) { away = null; state = sane(st); past = []; future = []; emit(); },
    /* every change goes through here, so every change can be undone. A state is never altered in place: the change is made on a copy */
    act(fn) {
      if (locked()) return;
      if (!state) state = E.newCombat();
      past.push(state); if (past.length > 150) past.shift(); future = [];
      const next = clone(state); fn(next); state = share(state, next); emit();
    },
    /* Next turn, as pressed here. When a player ended the turn on their phone in the same moment, that was this press: the turn moves on once. */
    next() { if (Date.now() - moved < 900) { moved = 0; told('That turn had just been ended on the map or a phone. Press Next again to go on.'); return; } api.act(E.goOn); },
    stepped() { moved = Date.now(); },
    /* something about the fight that is no change to it (its recap was saved): no step for Undo, and Undo does not lose it */
    mark(key, value) { if (!state || away) return; const id = state.id, put = s => (s && s.id === id ? { ...s, [key]: value } : s); state = put(state); past = past.map(put); future = future.map(put); emit(); },
    undo() { if (!past.length || locked()) return; future.push(state); state = share(state, past.pop()); if (state) write(KEY + ':ended', null); emit(); },
    redo() { if (!future.length || locked()) return; past.push(state); const was = state; state = share(state, future.pop()); if (!state && was) write(KEY + ':ended', was.id); emit(); },
    end() { if (locked()) return; if (state) write(KEY + ':ended', state.id); past.push(state); state = null; future = []; emit(); },
    /* the fight that was ended here last, which is something else than a campaign without one */
    get ended() { try { return (ls && ls.getItem(KEY + ':ended')) || ''; } catch (e) { return ''; } },
  };
  return api;
}

/* what you type in the hit-point box: "7" or "-7" hurts, "7!" is a critical hit, "+7" heals, "t5" gives temporary hit points.
   "27 fire" (two letters do) looks at resistances, "27 half" or "27 fire half" is a save that was made */
export function parseHpEntry(text) {
  const m = /^\s*([+\-−tT]?)\s*(\d{1,4})\s*(!?)\s*(?:\/\s*2|([a-z]{2,}))?\s*(half|\/\s*2)?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  const n = parseInt(m[2], 10), s = m[1], word = (m[4] || '').toLowerCase(), half = !!m[5] || word === 'half' || /\/\s*2/.test(text), type = word && word !== 'half' ? damageType(word) : '';
  if (word && word !== 'half' && !type) return null;
  if ((s === '+' || s === 't' || s === 'T') && (word || half || m[3])) return null;
  if (s === '+') return { kind: 'heal', n };
  if (s === 't' || s === 'T') return { kind: 'temp', n };
  return { kind: 'damage', n, ...(m[3] ? { crit: true } : {}), ...(type ? { type } : {}), ...(half ? { half } : {}) };
}
export function applyHp(state, id, entry) {
  if (!entry) return;
  if (entry.kind === 'damage') E.damage(state, id, entry.n, { crit: !!entry.crit, type: entry.type || '', save: entry.half ? 'half' : 'full' });
  else if (entry.kind === 'heal') E.heal(state, id, entry.n);
  else E.setTemp(state, id, entry.n);
}

/* the fight as cards: players and one-offs on their own, creatures of the same kind stacked together */
const baseName = n => String(n).replace(/\s+\d+$/, '');
export function groupsOf(state) {
  const out = []; const seen = new Map();
  for (const c of state.combatants) {
    if (!c.pc && c.mon) {
      if (seen.has(c.mon)) { seen.get(c.mon).members.push(c); continue; }
      const g = { kind: 'group', mon: c.mon, name: baseName(c.name), members: [c] };
      seen.set(c.mon, g); out.push(g);
    } else out.push({ kind: 'solo', c });
  }
  return out.map(g => (g.kind === 'group' && g.members.length === 1 ? { kind: 'solo', c: g.members[0] } : g));
}

/* drag a card to a new place in the turn order: its initiative becomes a number that puts it there */
export function moveInit(state, id, toIndex) {
  const c = state.combatants.find(x => x.id === id); if (!c) return;
  const rest = state.combatants.filter(x => x.id !== id);
  const i = Math.max(0, Math.min(rest.length, toIndex));
  const above = rest[i - 1], below = rest[i];
  let v;
  if (!above && !below) return;
  if (!above) v = below.init + 1;
  else if (!below) v = above.init - 1;
  else v = above.init === below.init ? above.init : (above.init + below.init) / 2;
  if (!Number.isInteger(v) && Math.abs(v * 2 - Math.round(v * 2)) > 1e-9) v = Math.round(v * 100) / 100;
  E.setInit(state, id, v);
  /* a tie keeps the order it had; make the dragged card win the tie when it was dropped above its equal */
  if (above && below && above.init === below.init) { const cc = state.combatants.find(x => x.id === id); cc.order = above.order + 0.5; state.combatants.sort((a, b) => (b.init - a.init) || (a.order - b.order)); }
}

/* 2024: half the hit points or fewer, and still up */
export const isBloodied = c => c.hp > 0 && c.maxHp > 0 && c.hp * 2 <= c.maxHp;
export const hpTone = c => { const r = c.maxHp ? c.hp / c.maxHp : 0; return r <= 0 ? 'down' : r <= 0.25 ? 'low' : r <= 0.5 ? 'mid' : 'ok'; };
export const initials = n => String(n).replace(/\s+\d+$/, '').split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
export const hue = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export { E };
