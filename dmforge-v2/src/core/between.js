/* How a hero is between two fights: hit points, temporary ones, death saves and the conditions that do not end with the fight. Kept by vdm for each campaign on the server
   (lib/party.js), so the next fight begins where the last one stopped. No page code in here, so it can be tested. */
import { exhaustion } from './combat.js';

/* what a creature or the moment did to somebody ends with the fight; so does whatever had an end set. The rest (Exhaustion, Poisoned, a curse of your own) stays until it is taken off */
const FLEETING = new Set(['Charmed', 'Frightened', 'Grappled', 'Incapacitated', 'Paralyzed', 'Prone', 'Restrained', 'Stunned', 'Unconscious']);
const DOWN = new Set(['Incapacitated', 'Prone', 'Unconscious']);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

/* a hero of the fight -> what is kept of them */
export function keptOf(c) {
  const ends = c.ends || {}, down = c.hp <= 0, conds = (c.conds || []).filter(k => (down && DOWN.has(k)) || (k === 'Incapacitated' && c.inc && c.conds.includes('Petrified')) || (!FLEETING.has(k) && !ends[k])), ds = c.ds || {}, exh = conds.includes('Exhaustion') ? exhaustion(c) : 0, holds = conds.includes('Concentrating');
  return {
    hp: int(c.hp, 0, 99999), max: int(c.maxHp, 0, 99999), ...(c.temp ? { temp: int(c.temp, 0, 9999) } : {}), ...(conds.length ? { conds } : {}), ...(exh ? { exh } : {}), ...(down && (ds.s || ds.f) ? { ds: { s: ds.s || 0, f: ds.f || 0 } } : {}),
    ...(c.inc && conds.includes('Incapacitated') ? { inc: true } : {}), ...(holds && c.spell ? { spell: c.spell } : {}), ...(holds && c.held ? { held: c.held } : {}),
  };
}
/* and back: a hero who joins a fight is as they were. max: the hit points their note says now. Whoever was unhurt still is, also with a level more */
export function putKept(c, k) {
  if (!k) return c;
  const max = c.maxHp || k.max || 0;
  c.hp = k.hp >= k.max ? max : Math.min(k.hp, max); c.temp = k.temp || 0; c.conds = [...(k.conds || [])]; c.ds = { s: 0, f: 0, ...(k.ds || {}) };
  for (const f of ['exh', 'inc', 'spell', 'held']) if (k[f]) c[f] = k[f]; else delete c[f];
  return c;
}
/* hit points as they are now, for somebody whose note says max */
export const nowOf = (k, max) => { const c = putKept({ hp: max || 0, maxHp: max || 0, conds: [], temp: 0 }, k); return { hp: c.hp, max: c.maxHp, temp: c.temp, conds: c.conds, exh: c.exh || 0, ds: c.ds, down: c.maxHp > 0 && c.hp <= 0 ? (c.ds && c.ds.f >= 3 ? 'dead' : c.ds && c.ds.s >= 3 ? 'stable' : 'dying') : '' }; };
/* A long rest (2024): all hit points, no temporary ones, one level of Exhaustion less, no concentration. The dead do not rest. null: as good as new, so nothing has to be kept */
export function rested(k) {
  if (!k) return null;
  if (k.hp <= 0 && ((k.ds && k.ds.f >= 3) || k.exh >= 6)) return k;
  const exh = Math.max(0, (k.exh || 0) - 1), conds = (k.conds || []).filter(x => !DOWN.has(x) && x !== 'Concentrating' && (x !== 'Exhaustion' || exh)), stone = conds.includes('Petrified');
  if (stone && k.inc) conds.push('Incapacitated');
  return { hp: k.max, max: k.max, ...(conds.length ? { conds } : {}), ...(exh ? { exh } : {}), ...(stone && k.inc ? { inc: true } : {}) };     // also when all is well again: the maps have to hear it
}
