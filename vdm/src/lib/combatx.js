/* vdm's combat: the fight is kept in one small store (with Undo and Redo for every change, and saved so a refresh never loses it),
   on top of DM Forge's tested rules (initiative, damage with temporary hit points, death saves, conditions, rounds). */
import * as E from '../../../dmforge-v2/src/core/combat.js';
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

export function createCombatStore(storage) {
  const ls = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  let state = null, past = [], future = [];
  const subs = new Set();
  try { const raw = ls && ls.getItem(KEY); if (raw) state = sane(JSON.parse(raw)); } catch (e) { state = null; }
  const save = () => { try { if (ls) { if (state) ls.setItem(KEY, JSON.stringify(state)); else ls.removeItem(KEY); } } catch (e) { /* storage full or off */ } };
  const emit = () => { save(); subs.forEach(f => f()); };
  const api = {
    get: () => state,
    can: () => ({ undo: past.length > 0, redo: future.length > 0 }),
    subscribe: f => { subs.add(f); return () => subs.delete(f); },
    /* every change goes through here, so every change can be undone. A state is never altered in place: the change is made on a copy */
    act(fn) {
      if (!state) state = E.newCombat();
      past.push(state); if (past.length > 150) past.shift(); future = [];
      const next = clone(state); fn(next); state = share(state, next); emit();
    },
    undo() { if (!past.length) return; future.push(state); state = share(state, past.pop()); emit(); },
    redo() { if (!future.length) return; past.push(state); state = share(state, future.pop()); emit(); },
    end() { past.push(state); state = null; future = []; emit(); },
    restoreEnded() { /* Undo after ending the fight brings it back */ },
  };
  return api;
}

/* what you type in the hit-point box: "7" or "-7" hurts, "+7" heals, "t5" gives temporary hit points */
export function parseHpEntry(text) {
  const m = /^\s*([+\-−tT]?)\s*(\d{1,4})\s*$/.exec(String(text || ''));
  if (!m) return null;
  const n = parseInt(m[2], 10), s = m[1];
  if (s === '+') return { kind: 'heal', n };
  if (s === 't' || s === 'T') return { kind: 'temp', n };
  return { kind: 'damage', n };
}
export function applyHp(state, id, entry) {
  if (!entry) return;
  if (entry.kind === 'damage') E.damage(state, id, entry.n);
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

export const hpTone = c => { const r = c.maxHp ? c.hp / c.maxHp : 0; return r <= 0 ? 'down' : r <= 0.25 ? 'low' : r <= 0.5 ? 'mid' : 'ok'; };
export const initials = n => String(n).replace(/\s+\d+$/, '').split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
export const hue = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export { E };
