/* The fight and the tokens on a DMAtlas map are the same creatures. This says what DMAtlas is told about the fight, and what a change made on
   a token means for it. No page code in here, so it can be tested; ui/tablelink.js does the talking. */
import { addCombatant, damage, deathState, dropAct, exhaustion, goOn, heal, logEvent, takeAct, takeBack, toggleCondition } from './combat.js';

const SQUARES = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
/* a size in words ("Large", "Medium or Small") as squares on the map */
export const squaresOf = sz => SQUARES[(/tiny|small|medium|large|huge|gargantuan/i.exec(String(sz || '')) || [''])[0].toLowerCase()] || 1;

const cut = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

/* the whole fight as DMAtlas is told it (it asks for no more: no notes, no log, no armour class). seen: the last change from there that is in it. */
export function tableView(state, seen = 0, sizeOf = () => 1) {
  if (!state) return { id: '', round: 0, turn: '', seen, list: [] };
  const cur = state.combatants[state.turn];
  return {
    id: state.id, round: int(state.round, 0, 1e6), turn: cur && state.opened ? cur.id : '', seen,
    list: state.combatants.slice(0, 200).map(c => ({
      id: c.id, name: cut(c.name, 80), pc: !!c.pc, hp: int(c.hp, 0, 99999), max: int(c.maxHp, 0, 99999), temp: int(c.temp, 0, 9999),
      conds: [...new Set((c.conds || []).map(x => cut(x, 40)).filter(Boolean))].slice(0, 20), size: sizeOf(c), token: c.token || '', ref: cut(c.ref || c.mon, 300),
      ...((c.did && c.did.length) || c.reaction ? { did: [...(c.did || []), ...(c.reaction ? [{ k: 'reaction', as: 'reaction' }] : [])] } : {}),   // what was done since the last turn began
      ...(exhaustion(c) ? { tired: exhaustion(c) } : {}),                                                                       // it slows
      ...(c.held ? { held: int(c.held, 0, 1e9) } : {}),                                                                      // a new spell: what the one before made goes from the map
      ...(deathState(c) ? { down: deathState(c), saves: [int(c.ds && c.ds.s, 0, 3), int(c.ds && c.ds.f, 0, 3)] } : {}),       // for the player's own phone
    })),
  };
}

/* one creature's hit points, temporary hit points and conditions become what they are on its token; the log says it as if it was done here.
   e.hits: the damage as it was dealt, which the hit points alone do not say (how much was left over, or that somebody at 0 was hit); each counts once.
   e.back: it was an Undo on the map */
function match(state, c, e, seen) {
  const was = { hp: c.hp, temp: c.temp || 0, conds: c.conds.map(x => cut(x, 40)) };
  const hp = int(e.hp, 0, 99999), temp = int(e.temp, 0, 9999), max = int(e.max, 0, 99999), hits = (Array.isArray(e.hits) ? e.hits : []).filter(h => h && h.n > seen && h.hit > 0);
  const want = [...new Set((e.conds || []).map(x => cut(x, 40)).filter(Boolean))];
  let changed = false;
  if (max && max !== c.maxHp) { c.maxHp = max; changed = true; }
  if (e.back && takeBack(state, c.id, hp, temp)) return true;
  for (const h of hits) { damage(state, c.id, int(h.hit, 0, 99999)); changed = true; }
  const lost = Math.max(0, c.hp - hp) + Math.max(0, (c.temp || 0) - temp), up = c.hp, soft = c.temp || 0;
  if (lost && (hp === up || temp === 0 || temp >= soft)) { if (temp >= soft) c.temp = 0; damage(state, c.id, lost); changed = true; }
  else if (hp > up) { heal(state, c.id, hp - up); changed = true; }
  if (c.hp !== hp) { c.hp = hp; changed = true; }
  if ((c.temp || 0) !== temp) { if (temp > soft) logEvent(state, c.name + ' has ' + temp + ' temporary hit points'); c.temp = temp; changed = true; }
  // what was put on or taken off there, and not what the rules added here meanwhile
  for (const k of was.conds) if (!want.includes(k) && c.conds.some(x => cut(x, 40) === k)) { toggleCondition(state, c.id, c.conds.find(x => cut(x, 40) === k)); changed = true; }
  for (const k of want) if (!was.conds.includes(k) && !c.conds.some(x => cut(x, 40) === k)) { toggleCondition(state, c.id, k); changed = true; }
  return changed;
}

/* the same for a hero outside a fight */
export const matchToken = (state, c, e) => match(state, c, e, 0);

/* the changes that came from the map, oldest first, except those up to `seen`. specFor(name): the stats of a known monster, or null.
   -> { seen, changed, joined: [names] } */
export function applyEdits(state, edits, seen = 0, specFor = () => null) {
  const out = { seen, changed: false, joined: [] };
  for (const e of [...(edits || [])].filter(x => x && x.n > seen).sort((a, b) => a.n - b.n)) {
    out.seen = e.n;
    if (e.step) {                                                // Next turn, pressed on the map or on a phone: only if it still is the turn that was seen there, so two presses never skip somebody
      const cur = state.combatants[state.turn];
      if (cur && (state.opened ? cur.id === e.turn && state.round === e.round : !e.turn)) { goOn(state); out.changed = true; out.stepped = true; }
      continue;
    }
    if (e.act) {                                                 // Dash and the like, from a phone or the map
      if (state.combatants.some(x => x.id === e.of)) { if (e.on) takeAct(state, e.of, e.act, e.as); else dropAct(state, e.of, e.act, e.as); out.changed = true; }
      continue;
    }
    if (!e.join) {
      const c = state.combatants.find(x => x.id === e.id);
      if (c && match(state, c, e, seen)) out.changed = true;
      continue;
    }
    if (!e.token || state.combatants.some(c => c.token === e.token)) continue;
    const name = cut(e.name, 80) || 'Creature';
    const known = e.pc && state.combatants.find(c => c.pc && !c.token && c.name.toLowerCase() === name.toLowerCase());     // the party is often in the fight already
    if (known) { known.token = e.token; out.changed = true; continue; }
    const spec = e.pc ? null : specFor(name, e);
    const had = new Set(state.combatants.map(c => c.id));
    addCombatant(state, { ...(spec || {}), name, pc: !!e.pc, init: e.pc ? 0 : 'roll', hp: e.max ? e.hp : spec ? spec.hp : 1, maxHp: e.max || (spec ? spec.maxHp : 1) });
    const c = state.combatants.find(x => !had.has(x.id));
    c.token = e.token; if (e.ref) c.ref = cut(e.ref, 300);
    c.temp = int(e.temp, 0, 9999);
    c.conds = (e.conds || []).map(x => cut(x, 40)).filter(Boolean);
    out.joined.push(name);
    out.changed = true;
  }
  return out;
}

/* "Goblin Boss 3" -> the monster of that name, else the longest name it contains ("Young Red Dragon" before "Dragon") */
export function monsterByName(list, name) {
  const plain = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const n = plain(name);
  let best = null;
  for (const m of list) {
    const k = plain(m.n);
    if (k.length > 2 && n.includes(k) && (!best || k.length > plain(best.n).length)) best = m;
  }
  return best;
}
