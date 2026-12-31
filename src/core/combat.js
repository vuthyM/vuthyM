import { uid } from './util.js';
import { rollExpr } from './dice.js';
import { takes, withStance } from './defence.js';

export const CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious', 'Concentrating'];

/* 2024 rules: these make a creature Incapacitated as well, and an Unconscious one falls Prone (and stays down when it wakes) */
const OUT = ['Paralyzed', 'Petrified', 'Stunned', 'Unconscious'];
const has = (c, k) => c.conds.includes(k);
const add = (c, k) => { if (!has(c, k)) c.conds.push(k); };
const drop = (c, k) => { const i = c.conds.indexOf(k); if (i >= 0) c.conds.splice(i, 1); return i >= 0; };
/* whether what a creature has now ends its concentration: Incapacitated in any way, or dead */
function letGo(state, c) {
  if (!has(c, 'Concentrating') || !(has(c, 'Incapacitated') || isDown(c) || (c.pc && c.hp <= 0))) return;
  takeOff(c, 'Concentrating');
  logEvent(state, c.name + ' is no longer Concentrating');
}
function put(state, c, k) {
  add(c, k);
  if (k === 'Unconscious') add(c, 'Prone');
  if (OUT.includes(k) && !has(c, 'Incapacitated')) { add(c, 'Incapacitated'); c.inc = true; }   // inc: it came along with the other one and goes with it
  if (k === 'Incapacitated') delete c.inc;
  if (k === 'Exhaustion' && !(c.exh > 0)) c.exh = 1;
  letGo(state, c);
}
function takeOff(c, k) {
  if (!drop(c, k)) return;
  if (k === 'Exhaustion') delete c.exh;
  if (k === 'Concentrating') { delete c.saves; delete c.spell; }
  if (c.ends) delete c.ends[k];
  if (k === 'Incapacitated') delete c.inc;
  if (c.inc && !OUT.some(x => has(c, x))) { drop(c, 'Incapacitated'); delete c.inc; }
}
const fail = (c, n) => { const d = c.ds = Object.assign({ s: 0, f: 0 }, c.ds); if (d.s >= 3) { d.s = 0; d.f = 0; } d.f = Math.min(3, d.f + n); };
/* the DC to keep concentrating after damage: half of it, at least 10, at most 30 */
export const holdDC = n => Math.max(10, Math.min(30, Math.floor(n / 2)));

export function newCombat() {
  return { id: uid(), startedAt: Date.now(), round: 1, turn: 0, seq: 0, combatants: [] };
}

/* ---------- the combat log: every change, by round and by whose turn it is ---------- */
const whoseTurn = state => { const c = state.combatants[state.turn]; return c ? c.name : ''; };
const initLine = state => 'Initiative: ' + state.combatants.map(c => c.name + ' ' + c.init).join(', ');
function openLog(state) {
  if (state.opened) return;
  state.opened = true;
  if (!state.log) state.log = [];
  if (state.combatants.length) {
    state.log.push({ kind: 'init', r: state.round, t: '', text: initLine(state) });
    state.log.push({ kind: 'turn', r: state.round, t: whoseTurn(state), text: '' });
  }
}
/* adds a line to the log. Changes made while setting up the fight (adding creatures, rolling initiative) are left out until the
   fight has begun: its first turn change, hit point change, condition or note. */
export function logEvent(state, text, { setup = false, kind = 'event', id = '' } = {}) {
  if (!state.log) state.log = [];
  if (!state.opened) { if (setup) return; openLog(state); }
  state.log.push({ kind, r: state.round, t: whoseTurn(state), text, id });
}
export function addLogNote(state, text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (t) logEvent(state, 'Note: ' + t, { kind: 'note' });
}

export const isDown = c => (!c.pc && c.hp <= 0) || deathState(c) === 'dead';

export function rollInit(bonus) {
  const r = rollExpr('d20');
  return r.total + (Number(bonus) || 0);
}

function currentId(state) { const c = state.combatants[state.turn]; return c ? c.id : null; }

/* The list is always highest initiative first. Once the fight has begun the turn stays with whoever has it (a late arrival or a changed
   number does not steal it); before that, whoever is on top has it, however the list was put together (adding the party one at a time
   used to leave the turn with whoever was added first, even when they rolled lowest). */
function sortKeepTurn(state) {
  const id = state.opened ? currentId(state) : '';
  state.combatants.sort((a, b) => (b.init - a.init) || (a.order - b.order));
  if (id) { const i = state.combatants.findIndex(c => c.id === id); if (i >= 0) state.turn = i; }
  else if (!state.opened) state.turn = 0;
}

/* init: a number, or 'roll' to roll d20 + bonus separately for every creature added */
export function addCombatant(state, { name, init, hp = 1, maxHp, ac = null, pc = false, count = 1, bonus = 0, mon = '', legendary = 0, leg = null, uses = [], def = null, ci = null }) {
  const n = Math.max(1, Math.min(30, count));
  const b = Number(bonus) || 0;
  const made = [];
  // several are numbered; more of a kind that is there already go on counting, so no two have one name
  const nums = pc ? [] : state.combatants.map(c => (c.name === name ? 1 : c.name.startsWith(name + ' ') && /^\d+$/.test(c.name.slice(name.length + 1)) ? +c.name.slice(name.length + 1) : 0));
  const from = Math.max(0, ...nums);
  for (let i = 0; i < n; i++) {
    made.push({
      id: uid(), name: n > 1 || from ? name + ' ' + (from + i + 1) : name,
      init: init === 'roll' ? rollInit(b) : Number(init) || 0,
      bonus: b,
      hp: Number(hp) || 0, maxHp: Number(maxHp ?? hp) || Number(hp) || 0, ac, pc: !!pc, conds: [], order: state.seq++,
      temp: 0, ds: { s: 0, f: 0 }, reaction: false, note: '', mon: mon || '', def: def || null,
      leg: legendary > 0 ? { n: legendary, max: legendary, ...(leg ? { lair: leg.lair || 0, acts: leg.acts || [], did: [] } : {}) } : null, ...(ci && ci.length ? { ci } : {}),
      uses: (uses || []).map(u => ({ name: u.name, kind: u.kind === 'day' ? 'day' : 'recharge', n: Number(u.n) || 0, left: u.kind === 'day' ? Number(u.n) || 0 : 1, ...(u.lair ? { lair: u.lair } : {}) })),
    });
  }
  state.combatants.push(...made);
  sortKeepTurn(state);
  for (const c of made) logEvent(state, c.name + ' joined the fight (initiative ' + c.init + ')', { setup: true });
}

/* a surprised creature rolls its initiative with disadvantage; once: what it would have been, so that taking the surprise back takes that back too */
const first = c => { const a = rollInit(c.bonus || 0); if (!c.sur) { delete c.once; return a; } c.once = a; return Math.min(a, rollInit(c.bonus || 0)); };
export function setSurprised(state, id, on) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !!c.sur === !!on) return;
  if (on) { c.sur = true; if (!c.pc) { c.once = c.init; c.init = Math.min(c.init, rollInit(c.bonus || 0)); } }
  else { delete c.sur; if (c.once !== undefined) c.init = c.once; delete c.once; }
  sortKeepTurn(state);
  logEvent(state, c.name + (on ? ' is surprised (disadvantage on initiative): ' : ' is not surprised: ') + c.init, { setup: true });
}

/* rolls (or re-rolls) one creature's initiative; returns the new value */
export function rollFor(state, id) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return null;
  const v = first(c);
  c.init = v;
  sortKeepTurn(state);
  logEvent(state, c.name + ' rolled initiative: ' + v, { setup: true });
  return v;
}
/* rolls initiative for every creature that is not a player character */
export function rollEnemies(state) {
  let n = 0;
  for (const c of state.combatants) if (!c.pc) { c.init = first(c); n++; }
  sortKeepTurn(state);
  logEvent(state, 'Rolled initiative for ' + n + ' enem' + (n === 1 ? 'y' : 'ies') + '. ' + initLine(state), { setup: true });
  return n;
}

export function setInit(state, id, value) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  c.init = Number(value) || 0;
  sortKeepTurn(state);
  const last = state.log && state.log[state.log.length - 1];
  const text = c.name + '\u2019s initiative set to ' + c.init;
  if (last && last.kind === 'initset' && last.id === c.id) last.text = text;       // typing a number is one change, not one per key
  else logEvent(state, text, { setup: true, kind: 'initset', id: c.id });
}

/* What a creature was before it was last hurt, so that taking that back on the map takes everything back that came with it */
const before = c => { c.was = { hp: c.hp, temp: c.temp || 0, conds: [...c.conds], ds: { s: 0, f: 0, ...c.ds }, inc: c.inc, saves: c.saves }; };
/* Damage uses up temporary hit points first. A hero who drops to 0 is Unconscious and Prone; with as much damage left over as their maximum they die at once.
   Damage at 0 is a failed death save, two from a critical hit, and ends being stable. A monster at 0 is dead. crit: it came from a critical hit.
   type and save ('half') say what of it gets through: half on a save, then immunity, resistance and vulnerability. Without them the number counts as it stands (the DM has
   worked it out, or it comes from the map); rules: look at what the creature is even when no type is said (a Petrified one resists everything). */
export function damage(state, id, amount, { crit = false, type = '', save = 'full', rules = false } = {}) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const got = !type && save !== 'half' && !rules ? { n: Math.abs(Number(amount) || 0), heal: 0, why: [] } : takes(c, Math.abs(Number(amount) || 0), { type, save });
  if (got.heal) { logEvent(state, c.name + ' ' + got.why[got.why.length - 1]); return heal(state, id, got.heal); }
  let a = got.n;
  const total = a;
  if (total) before(c);
  const t = Math.min(c.temp || 0, a);
  c.temp = (c.temp || 0) - t; a -= t;
  const was = c.hp;
  c.hp = Math.max(0, c.hp - a);
  const how = got.why.length ? ' [' + Math.abs(Number(amount) || 0) + (type ? ' ' + type : '') + ', ' + got.why.join(', ') + ']' : '';
  if (!total && how) { logEvent(state, c.name + ' takes nothing' + how); return; }
  let text = c.name + ' took ' + total + (type && !how ? ' ' + type : '') + how + ' (' + was + ' \u2192 ' + c.hp + ')';
  if (t) text += ', ' + t + ' absorbed by temporary hit points';
  let out = false;
  if (was > 0 && c.hp === 0) {
    if (c.pc) { c.ds = { s: 0, f: 0 }; out = true; if (a - was >= c.maxHp) { c.ds.f = 3; text += ': dead, ' + (a - was) + ' left over'; } else text += ': down, dying'; } else text += ': down';
  } else if (was === 0 && c.pc && a > 0) {
    if (deathState(c) === 'dead') text += ': at 0 already';
    else if (a >= c.maxHp) { c.ds = { s: 0, f: 3 }; text += ': dead'; }
    else { fail(c, crit ? 2 : 1); text += ': at 0 already, ' + (crit ? 'two failed death saves' : 'a failed death save') + ' (' + c.ds.f + ' of 3)' + (c.ds.f >= 3 ? ': dead' : ''); }
  }
  logEvent(state, text);
  if (out && c.ds.f < 3) put(state, c, 'Unconscious');
  letGo(state, c);
  if (total > 0 && has(c, 'Concentrating')) { const dc = holdDC(total); c.saves = [...(c.saves || []), dc]; logEvent(state, c.name + ' is Concentrating: Constitution save, DC ' + dc); }
}
/* one hit with damage of one or more types: it is one hit, so one failed death save and one save to concentrate. parts: [{ n, type }]; by: "Ogre, Greatclub" */
export function hitWith(state, id, list, { crit = false, by = '' } = {}) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const got = list.map(p => ({ ...p, ...takes(c, p.n, { type: p.type }) }));
  const total = got.reduce((a, g) => a + g.n, 0), up = got.reduce((a, g) => a + g.heal, 0);
  logEvent(state, (by ? by + ': ' : '') + (crit ? 'critical hit on ' : 'hits ') + c.name + ', ' + list.map((p, i) => p.n + (p.type ? ' ' + p.type : '') + (got[i].why.length ? ' (' + got[i].why.join(', ') + ')' : '')).join(' + '));
  if (up) heal(state, id, up);
  if (total) damage(state, id, total, { crit });
}
/* one spell or breath on several at once. who: [{ id, save: 'full' | 'half' }] */
export function damageAll(state, who, amount, { type = '' } = {}) {
  for (const w of who) damage(state, w.id, amount, { type, save: w.save, rules: true });
}
/* what a creature does with a type of damage, set by hand: 'r', 'i', 'v' or '' */
export function setStance(state, id, type, kind) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  c.def = withStance(c.def, type, kind);
}
/* the save to keep concentrating was made, or not */
export function holdSave(state, id, made) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !c.saves || !c.saves.length) return;
  const dc = c.saves[0];
  logEvent(state, c.name + (made ? ' kept concentrating (DC ' : ' lost concentration (DC ') + dc + ')');
  if (!made) return takeOff(c, 'Concentrating');
  c.saves = c.saves.slice(1); if (!c.saves.length) delete c.saves;
}
const wake = c => { c.ds = { s: 0, f: 0 }; takeOff(c, 'Unconscious'); };      // awake, but still Prone
export function heal(state, id, amount) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const was = c.hp;
  c.hp = Math.min(c.maxHp, c.hp + Math.abs(Number(amount) || 0));
  if (was === 0 && c.hp > 0) wake(c);
  logEvent(state, c.name + ' healed ' + (c.hp - was) + ' (' + was + ' \u2192 ' + c.hp + ')' + (was === 0 && c.hp > 0 ? ': back up' : ''));
}
/* takes back the last damage as if it had not been: hit points, conditions, death saves and concentration. Only when that is what these numbers mean. */
export function takeBack(state, id, hp, temp) {
  const c = state.combatants.find(x => x.id === id), w = c && c.was;
  if (!w || w.hp !== hp || w.temp !== temp) return false;
  c.hp = w.hp; c.temp = w.temp; c.conds = [...w.conds]; c.ds = { ...w.ds };
  if (w.inc) c.inc = true; else delete c.inc;
  if (w.saves) c.saves = w.saves; else delete c.saves;
  delete c.was;
  logEvent(state, c.name + ': the last damage was taken back (' + c.hp + ')');
  return true;
}
/* temporary hit points do not stack: you keep the larger number */
export function setTemp(state, id, amount) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const before = c.temp || 0;
  c.temp = Math.max(before, Math.abs(Number(amount) || 0));
  logEvent(state, c.name + (c.temp > before ? ' gained ' + c.temp + ' temporary hit points' : ' kept ' + before + ' temporary hit points'));
}
export function clearTemp(state, id) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const had = c.temp || 0;
  c.temp = 0;
  if (had) logEvent(state, c.name + ' lost the temporary hit points');
}

/* death saving throws for a player character at 0 hit points */
export function deathState(c) {
  if (!c.pc || c.hp > 0) return '';
  const d = c.ds || { s: 0, f: 0 };
  return d.f >= 3 ? 'dead' : d.s >= 3 ? 'stable' : 'dying';
}
export function deathSave(state, id, kind) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !c.pc || c.hp > 0) return;
  const d = c.ds = Object.assign({ s: 0, f: 0 }, c.ds);
  const then = deathState(c);
  let say = '';
  if (kind === 'success') { d.s = Math.min(3, d.s + 1); say = 'death save: success'; }
  else if (kind === 'fail') { d.f = Math.min(3, d.f + 1); say = 'death save: fail'; }
  else if (kind === 'crit') { d.f = Math.min(3, d.f + 2); say = 'was hit while dying: two failures'; }
  else if (kind === 'nat1') { d.f = Math.min(3, d.f + 2); say = 'rolled a natural 1 on a death save: two failures'; }
  else if (kind === 'undo-success') d.s = Math.max(0, d.s - 1);
  else if (kind === 'undo-fail') d.f = Math.max(0, d.f - 1);
  else if (kind === 'nat20') { c.hp = 1; wake(c); say = 'rolled a natural 20 on a death save: back up with 1 hit point'; }
  else if (kind === 'reset') { c.ds = { s: 0, f: 0 }; say = 'death saves reset'; }
  if (!say) return;
  let text = c.name + ' ' + say;
  const after = deathState(c);
  if (c.hp === 0 && kind !== 'reset') text += ' (' + c.ds.s + ' successes, ' + c.ds.f + ' failures)';
  if (after !== then && after === 'dead') text += ': dead';
  else if (after !== then && after === 'stable') text += ': stable';
  logEvent(state, text);
}
export function toggleReaction(state, id) { const c = state.combatants.find(x => x.id === id); if (!c) return; c.reaction = !c.reaction; if (c.reaction) logEvent(state, c.name + ' used its reaction'); }
/* what somebody did on their turn (SRD 5.2.1). It stays until their next turn begins, for Dodge and Ready last that long.
   as: 'action', 'bonus', 'extra' (Action Surge and the like), 'move' (standing up) or 'reaction' */
export const ACTS = { attack: 'Attack', dash: 'Dash', disengage: 'Disengage', dodge: 'Dodge', help: 'Help', hide: 'Hide', influence: 'Influence', magic: 'Magic', ready: 'Ready', search: 'Search', study: 'Study', utilize: 'Utilize' };
export const actName = k => ACTS[k] || (k === 'stand' ? 'Stood up' : k);
const AS = { action: '', bonus: ' (bonus action)', extra: ' (extra action)', move: '' };
export function takeAct(state, id, k, as = 'action') {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  if (as === 'reaction') { if (!c.reaction) toggleReaction(state, id); return; }
  if (!(as in AS) || (k !== 'stand' && !ACTS[k]) || (c.did || []).length >= 12) return;
  c.did = [...(c.did || []), { k, as }];
  if (k === 'stand' && has(c, 'Prone')) toggleCondition(state, id, 'Prone'); else logEvent(state, c.name + ': ' + actName(k) + AS[as]);
}
export function dropAct(state, id, k, as = 'action') {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  if (as === 'reaction') { if (c.reaction) toggleReaction(state, id); return; }
  const l = c.did || [], i = l.map(d => d.k === k && d.as === as).lastIndexOf(true);
  if (i < 0) return;
  c.did = l.filter((_, j) => j !== i);
  if (k === 'stand' && !has(c, 'Prone')) toggleCondition(state, id, 'Prone'); else logEvent(state, c.name + ' took back ' + actName(k));
}
export function setNote(state, id, text) { const c = state.combatants.find(x => x.id === id); if (c) c.note = String(text || '').slice(0, 200); }
export function legendary(state, id, delta) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !c.leg) return;
  const before = c.leg.n;
  c.leg.n = Math.max(0, Math.min(c.leg.max, c.leg.n + delta));
  if (c.leg.n < before) logEvent(state, c.name + ' used a legendary action (' + c.leg.n + '/' + c.leg.max + ' left)');
  else if (c.leg.n > before) logEvent(state, c.name + ' got a legendary action back (' + c.leg.n + '/' + c.leg.max + ')');
}
/* one of its legendary actions by name; it costs one or more, and some can be taken only once until its next turn */
export function legendaryAct(state, id, name) {
  const c = state.combatants.find(x => x.id === id), a = c && c.leg && (c.leg.acts || []).find(x => x.name === name);
  if (!a || c.leg.n < a.cost || (a.once && (c.leg.did || []).includes(name))) return;
  c.leg.n -= a.cost; c.leg.did = [...(c.leg.did || []), name];
  logEvent(state, c.name + ' took the legendary action ' + name + ' (' + c.leg.n + '/' + c.leg.max + ' left)');
}
/* in its lair a creature has one legendary action and one Legendary Resistance more */
export function setLair(state, id, on) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !!c.lair === !!on) return;
  const by = on ? 1 : -1, more = u => { const d = (u.lair - (u.base ?? u.n)) * by; if (on) u.base = u.n; u.n += d; u.left = Math.max(0, u.left + d); if (!on) delete u.base; };
  if (c.leg && c.leg.lair) { const d = on ? c.leg.lair - c.leg.max : (c.leg.base ?? c.leg.max) - c.leg.max; if (on) c.leg.base = c.leg.max; else delete c.leg.base; c.leg.max += d; c.leg.n = Math.max(0, Math.min(c.leg.max, c.leg.n + d)); }
  for (const u of c.uses || []) if (u.lair) more(u);
  if (on) c.lair = true; else delete c.lair;
  logEvent(state, c.name + (on ? ' is in its lair' : ' is not in its lair'), { setup: true });
}
/* counted by hand: "Fire Breath 5-6" recharges, "Misty Step 3" is three a day, "Legendary actions 3" are legendary actions. Returns whether it could be read */
export function addUse(state, id, text) {
  const c = state.combatants.find(x => x.id === id), m = /^\s*(\S.*?)[\s(]+(?:recharge\s*)?(\d{1,2})(\s*[-\u2013]\s*6)?(?:\s*\/\s*day)?\)?\s*$/i.exec(String(text || ''));
  if (!c || !m || !+m[2]) return false;
  const name = m[1].replace(/\s*\($/, '').slice(0, 60), n = +m[2];
  if (/^legendary actions?$/i.test(name)) c.leg = { ...(c.leg || { acts: [], did: [], lair: 0 }), n, max: n };
  else c.uses = [...(c.uses || []).filter(u => u.name.toLowerCase() !== name.toLowerCase()), { name, kind: m[3] ? 'recharge' : 'day', n: m[3] ? Math.min(6, n) : n, left: m[3] ? 1 : n }];
  return true;
}
export function dropUse(state, id, i) {
  const c = state.combatants.find(x => x.id === id); if (!c) return;
  if (i === 'leg') c.leg = null; else c.uses = (c.uses || []).filter((u, j) => j !== i);
}
/* a recharge ability is ready or spent; a "per day" one counts down (dir -1) or back up (dir +1) */
export function useAbility(state, id, i, dir = -1) {
  const c = state.combatants.find(x => x.id === id);
  const u = c && c.uses && c.uses[i];
  if (!u) return;
  const short = u.name.replace(/\s*\(.*$/, '');
  if (u.kind === 'recharge') { u.left = u.left ? 0 : 1; delete u.rolled; logEvent(state, c.name + '\u2019s ' + short + (u.left ? ' is ready again' : ' is spent')); }
  else { const before = u.left; u.left = Math.max(0, Math.min(u.n, u.left + dir)); if (u.left !== before) logEvent(state, c.name + (u.left < before ? ' used ' : ' got back ') + short + ' (' + u.left + '/' + u.n + ' left)'); }
}
/* rolls a d6 for a spent recharge ability; returns the roll, or null */
export function rollRecharge(state, id, i, roll = () => 1 + Math.floor(Math.random() * 6)) {
  const c = state.combatants.find(x => x.id === id);
  const u = c && c.uses && c.uses[i];
  if (!u || u.kind !== 'recharge') return null;
  const r = roll();
  if (r >= u.n) u.left = 1;
  u.rolled = r;
  logEvent(state, c.name + ' rolled ' + r + ' to recharge ' + u.name.replace(/\s*\(.*$/, '') + ': ' + (r >= u.n ? 'recharged' : 'still spent'));
  return r;
}
export function toggleCondition(state, id, cond) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const on = has(c, cond);
  logEvent(state, c.name + (on ? ' is no longer ' : ' is now ') + cond);
  if (on) takeOff(c, cond); else put(state, c, cond);
}
/* a new spell to concentrate on ends the one before. spell: its name, or '' */
export function concentrate(state, id, spell = '') {
  const c = state.combatants.find(x => x.id === id), name = String(spell || '').trim().slice(0, 60);
  if (!c) return;
  if (has(c, 'Concentrating')) { logEvent(state, c.name + ' stops concentrating' + (c.spell ? ' on ' + c.spell : '') + ' for a new spell' + (name ? ': ' + name : '')); takeOff(c, 'Concentrating'); }
  else logEvent(state, c.name + ' is now Concentrating' + (name ? ' on ' + name : ''));
  put(state, c, 'Concentrating');
  if (has(c, 'Concentrating')) { c.held = (c.held || 0) + 1; if (name) c.spell = name; }
}
export function nameSpell(state, id, spell) { const c = state.combatants.find(x => x.id === id), s = String(spell || '').trim().slice(0, 60); if (c && has(c, 'Concentrating')) { if (s) c.spell = s; else delete c.spell; } }

/* When a condition ends: at the start or the end of somebody's turn (who), after so many of these (left), or by a save at the end of each of its turns (save: "DC 15").
   Nothing is taken off by itself: when the time comes it stands in state.due, and the DM says whether it ended. */
export function setEnd(state, id, k, end) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || !has(c, k)) return;
  c.ends = { ...(c.ends || {}) };
  if (!end) { delete c.ends[k]; return; }
  const who = end.who || c.id, cur = state.opened ? currentId(state) : '';
  c.ends[k] = { when: end.when === 'start' ? 'start' : 'end', who, left: Math.max(1, Math.round(Number(end.left) || 1)), ...(end.save !== undefined ? { save: String(end.save).slice(0, 20) } : {}), ...(end.save === undefined && end.when !== 'start' && who === cur ? { skip: true } : {}) };   // "the end of its next turn" said during its turn is not the end of this one
}
function tick(state, who, when) {
  for (const c of state.combatants) for (const [k, e] of Object.entries(c.ends || {})) {
    if (e.who !== who || e.when !== when || !has(c, k) || isDown(c)) continue;
    if (e.skip) { delete e.skip; continue; }
    if (e.save === undefined && --e.left > 0) continue;
    if (e.save === undefined) delete c.ends[k];
    if (!(state.due || []).some(d => d.id === c.id && d.k === k)) state.due = [...(state.due || []), { id: c.id, k, ...(e.save !== undefined ? { save: e.save } : {}) }];
  }
}
/* what is due and still stands */
export const dueOf = state => (state.due || []).filter(d => { const c = state.combatants.find(x => x.id === d.id); return c && has(c, d.k) && !isDown(c); });
export function settle(state, id, k, off) {
  const c = state.combatants.find(x => x.id === id), d = (state.due || []).find(x => x.id === id && x.k === k);
  state.due = (state.due || []).filter(x => x !== d);
  if (!c || !d || !has(c, k)) return;
  logEvent(state, c.name + (d.save !== undefined ? (off ? ' made the save: no longer ' : ' failed the save: still ') : off ? ' is no longer ' : ' is still ') + k);
  if (off) takeOff(c, k);
}
/* a creature that was brought to 0 with a melee attack may be knocked out instead: 1 hit point and Unconscious */
export function knockOut(state, id) {
  const c = state.combatants.find(x => x.id === id);
  if (!c || c.pc || c.hp > 0) return;
  c.hp = 1; logEvent(state, c.name + ' is knocked out, not dead (1 hit point)');
  put(state, c, 'Unconscious');
}
/* Exhaustion has levels: each is -2 on every d20 roll and -1.5 m speed, and the sixth is death */
export const exhaustion = c => (has(c, 'Exhaustion') ? Math.max(1, c.exh || 1) : 0);
export function setExhaustion(state, id, level) {
  const c = state.combatants.find(x => x.id === id);
  if (!c) return;
  const n = Math.max(0, Math.min(6, Math.round(Number(level) || 0)));
  if (n === exhaustion(c)) return;
  if (n) { add(c, 'Exhaustion'); c.exh = n; } else takeOff(c, 'Exhaustion');
  if (n === 6) { c.hp = 0; if (c.pc) c.ds = { s: 0, f: 3 }; }
  logEvent(state, c.name + (n ? ' has Exhaustion ' + n + (n === 6 ? ': dead' : '') : ' is no longer Exhausted'));
  letGo(state, c);
}
/* When the one whose turn it is leaves, the turn goes to whoever comes next and is still up; past the end of the order that is a new round */
export function removeCombatant(state, id) {
  const i = state.combatants.findIndex(c => c.id === id);
  if (i < 0) return;
  const c = state.combatants[i];
  logEvent(state, c.name + ' left the fight', { setup: true });
  if (state.opened && !isDown(c)) state.left = [...(state.left || []), c.name];
  // what was to end on its turn ends on the turn of whoever comes after it
  const heir = state.combatants[(i + 1) % state.combatants.length];
  for (const x of state.combatants) for (const e of Object.values(x.ends || {})) if (e.who === id && heir) e.who = heir.id;
  state.combatants.splice(i, 1);
  if (i < state.turn) state.turn--;
  else if (i === state.turn && state.opened && state.combatants.length) { state.turn = i - 1; nextTurn(state, { gone: true }); }
  if (state.turn >= state.combatants.length || state.turn < 0) state.turn = 0;
}

/* the fight begins: the first in the order is up, and nobody is skipped */
export function beginFight(state) {
  if (state.opened || !state.combatants.length) return;
  state.turn = Math.max(0, state.combatants.findIndex(c => !isDown(c)));
  openLog(state);
}
/* one button for both: Begin, and after that Next turn */
export function goOn(state) { if (state.opened) nextTurn(state); else beginFight(state); }

/* advances to the next combatant that is still up; wrapping bumps the round */
export function nextTurn(state, { gone = false, roll } = {}) {
  const n = state.combatants.length;
  if (!n) return;
  openLog(state);
  if (!gone && state.combatants[state.turn]) tick(state, state.combatants[state.turn].id, 'end');
  for (let step = 0; step < n; step++) {
    state.turn++;
    if (state.turn >= n) { state.turn = 0; state.round++; }
    if (!isDown(state.combatants[state.turn])) {
      const c = state.combatants[state.turn];
      c.reaction = false; c.did = [];                                // a turn begins: the reaction is back, and so are legendary actions
      if (c.leg) { c.leg.n = c.leg.max; if (c.leg.did) c.leg.did = []; }
      if (!state.log) state.log = [];
      state.log.push({ kind: 'turn', r: state.round, t: c.name, text: '' });
      (c.uses || []).forEach((u, i) => { if (u.kind === 'recharge' && !u.left) rollRecharge(state, c.id, i, roll); });
      tick(state, c.id, 'start');
      return;
    }
    tick(state, state.combatants[state.turn].id, 'start'); tick(state, state.combatants[state.turn].id, 'end');      // the turn of a dead one passes too
  }
}

/* the log by round and turn: [{ r, init, turns: [{ name, events: [text] }] }] */
export function logGroups(state) {
  const rounds = [];
  let round = null, turn = null;
  for (const e of state.log || []) {
    if (!round || round.r !== e.r) { round = { r: e.r, init: '', turns: [] }; rounds.push(round); turn = null; }
    if (e.kind === 'init') { round.init = e.text; continue; }
    if (e.kind === 'turn') { turn = { name: e.t, events: [] }; round.turns.push(turn); continue; }
    if (!turn || turn.name !== e.t) { turn = { name: e.t, events: [] }; round.turns.push(turn); }
    turn.events.push(e.text);
  }
  return rounds;
}

/* the log as an Obsidian callout (folded), a heading for each turn, and turns where nothing happened joined on one line */
export function logMarkdown(state, date) {
  const rounds = logGroups(state);
  if (!rounds.some(r => r.turns.some(t => t.events.length))) return '';
  const lines = ['> [!note]- Combat log: ' + date + ' (' + state.round + ' round' + (state.round === 1 ? '' : 's') + ')'];
  for (const r of rounds) {
    lines.push('> **Round ' + r.r + '**');
    if (r.init) lines.push('> - ' + r.init);
    let quiet = [];
    const flush = () => { if (quiet.length) { lines.push('> - Nothing logged: ' + quiet.join(', ')); quiet = []; } };
    for (const t of r.turns) {
      if (!t.events.length) { if (t.name) quiet.push(t.name); continue; }
      flush();
      lines.push('> - \u25B6 **' + (t.name || 'Before the first turn') + '**');
      for (const e of t.events) lines.push('>   - ' + e);
    }
    flush();
  }
  return lines.join('\n');
}

export function summaryMarkdown(state, date) {
  const party = state.combatants.filter(c => c.pc);
  const foes = state.combatants.filter(c => !c.pc);
  const down = foes.filter(isDown);
  const up = foes.filter(c => !isDown(c));
  const lines = ['### Combat — ' + date + ' (' + state.round + ' round' + (state.round === 1 ? '' : 's') + ')'];
  const how = c => { const d = deathState(c), rest = c.conds.filter(k => !d || !['Unconscious', 'Incapacitated', 'Prone'].includes(k)).map(k => (k === 'Exhaustion' ? k + ' ' + exhaustion(c) : k)); return [d === 'dead' ? 'dead' : d ? 'unconscious, ' + d : '', ...rest].filter(Boolean).join(', '); };
  if (party.length) lines.push('- **Party:** ' + party.map(c => c.name + ' ' + c.hp + '/' + c.maxHp + (c.temp ? ' +' + c.temp + ' temp' : '') + (how(c) ? ' (' + how(c) + ')' : '')).join(', '));
  if (down.length) lines.push('- **Defeated:** ' + down.map(c => c.name).join(', '));
  if (up.length) lines.push('- **Still standing:** ' + up.map(c => c.name + ' ' + c.hp + '/' + c.maxHp).join(', '));
  if (state.left && state.left.length) lines.push('- **Left the fight:** ' + state.left.join(', '));
  return lines.join('\n');
}
