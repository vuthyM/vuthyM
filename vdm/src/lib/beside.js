/* What stands beside the map while a session runs: creatures as the map is told them, and which note or stat block belongs to a token.
   A creature: { name, side, hp, max, size, ref, look, fight, conds, temp, dark, far }. dark and far: metres. ref is what it is in vdm: a monster's key ("srd:12"), or "note:<path>". */
import { bodyOf } from '../../../dmforge-v2/src/core/body.js';
import { squaresOf, monsterByName } from '../../../dmforge-v2/src/core/tablelink.js';

export const KIND = 'application/x-vdm-creature';
const sizeOfKey = (key, book) => { const m = key && (book || []).find(x => x.key === key); return m ? squaresOf(m.sz) : 1; };
const some = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v));      // what is not known, or not there, is not said
const bodyOfKey = (key, book) => { const m = key && (book || []).find(x => x.key === key); return m ? some(bodyOf(m)) : {}; };
export const refOf = c => c.ref || c.mon || '';

export const fromMonster = m => ({ name: m.n, side: 'foe', hp: m.hp || 0, max: m.hp || 0, size: squaresOf(m.sz), ref: m.key, ...some(bodyOf(m)) });
const num = v => { const m = /\d+/.exec(String(v ?? '')); return m ? +m[0] : 0; };
export const fromNpc = n => ({ name: n.name, side: 'ally', hp: num(n.fm && n.fm.hp), max: num(n.fm && n.fm.hp), size: 1, ref: 'note:' + n.path });
export const fromFighter = (c, book) => ({ name: c.name, side: c.pc ? 'pc' : 'foe', hp: c.hp, max: c.maxHp, temp: c.temp || 0, conds: c.conds || [], size: sizeOfKey(c.mon, book), ref: refOf(c), fight: c.id, ...bodyOfKey(c.mon, book) });
/* a player: as in the fight when they are in it (with the hit points they have now), else as they are after the last one (now), or as on their note */
export function fromPlayer(p, state) {
  const c = state && state.combatants.find(x => x.pc && x.name.toLowerCase() === p.name.toLowerCase());
  const it = { ...p.body, name: p.name, side: 'pc', hp: p.now ? p.now.hp : p.hp || 0, max: p.hp || 0, ...(p.now && p.now.temp ? { temp: p.now.temp } : {}), ...(p.now && p.now.conds.length ? { conds: p.now.conds } : {}), size: 1, ref: 'note:' + p.path, look: p.klass || '', ...(p.eyes ? { dark: p.eyes.dark, far: p.eyes.far || 0 } : {}) };
  return c ? { ...p.body, ...fromFighter(c), ref: it.ref, look: it.look, ...(p.eyes ? { dark: it.dark, far: it.far } : {}) } : it;
}

/* which of the fight is not on this map, and which of this map is not in the fight */
export function apart(state, tokens) {
  const list = state ? state.combatants : [], here = c => tokens.some(t => t.fight === c.id || (c.token && c.token === t.id));
  return { missing: list.filter(c => !here(c)), extra: tokens.filter(t => !list.some(c => t.fight === c.id || c.token === t.id)) };
}

const bare = n => String(n || '').replace(/\s+\d+$/, '').trim();
/* what a token (or a creature of the fight) is in vdm: { note }, { mon }, or null when vdm has nothing by that name */
export function whoIs(t, { note, byName, book }) {
  const ref = refOf(t);
  if (ref) {
    const m = (book || []).find(x => x.key === ref); if (m && m.src !== 'note') return { mon: m };
    if (ref.startsWith('note:')) { const n = note(ref.slice(5)); if (n) return { note: n }; }
  }
  const n = bare(t.name) && (byName(t.name) || byName(bare(t.name)));
  if (n && n.type !== 'session' && n.type !== 'root') return { note: n };
  if (t.side === 'pc' || t.pc) return null;
  const m = book && monsterByName(book, t.name);
  return m ? (m.src === 'note' ? { note: note(m.path) || null, mon: m } : { mon: m }) : null;
}

/* who of the fight stands on the map as these tokens: one put there from here says whose it is (fight), one that joined from there is known by its token */
export const caughtOf = (state, tokens, ids) => (state ? state.combatants : []).filter(c => ids.includes(c.token) || tokens.some(t => t.fight === c.id && ids.includes(t.id))).map(c => c.id);
