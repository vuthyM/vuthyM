/* Damage types, and what a creature does with each: resistance (half), immunity (none), vulnerability (double), absorption (it heals). */
export const DAMAGE = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
/* "fire", "Fi" or "fire damage" -> 'fire'; two letters are enough to tell them apart. '' when it is none, or could be several */
export function damageType(word) {
  const w = String(word || '').trim().toLowerCase().replace(/\s+damage$/, '');
  const hits = w.length >= 2 ? DAMAGE.filter(t => t.startsWith(w)) : [];
  return hits.length === 1 ? hits[0] : '';
}
/* "cold, fire; bludgeoning and piercing" -> the types it names. A part with a condition ("from nonmagical attacks", "while in dim light") is for the DM to judge: it goes
   into notes as it stands and is not counted. "all damage" is 'all'. */
export function readTypes(text) {
  const types = [], notes = [];
  for (const part of String(text || '').replace(/[.\s]+$/, '').split(';')) {
    const words = part.split(/,|\band\b/i).map(x => x.trim()).filter(Boolean).map(x => (/^all( damage)?( types)?$/i.test(x) ? 'all' : DAMAGE.find(t => t === x.toLowerCase().replace(/\s+damage$/, '')) || x));
    if (words.every(w => w === 'all' || DAMAGE.includes(w))) types.push(...words);
    else if (words.every(w => w === 'all' || DAMAGE.includes(w) || CONDITION.test(w))) types.push(...words.filter(w => DAMAGE.includes(w)));      // "Poison, Poisoned": the 2024 blocks list both kinds of immunity in one line
    else notes.push(part.trim());
  }
  return { types: [...new Set(types)], notes };
}
const CONDITION = /^(blinded|charmed|deafened|exhaustion|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)$/i;
/* a creature of the monster book, or a hero ({ dr, di, dv } as text) -> { r: [], i: [], v: [], a: [], notes: [] }; null when it has none */
export function defencesOf(m) {
  const r = readTypes(m.dr), i = readTypes(m.di), v = readTypes(m.dv), a = (m.tr || []).map(t => /^(\w+) Absorption\b/i.exec(t[0])).map(x => x && damageType(x[1])).filter(Boolean);
  const notes = [...r.notes.map(x => 'Resists ' + x), ...i.notes.map(x => 'Immune to ' + x), ...v.notes.map(x => 'Vulnerable to ' + x)];
  const d = { r: r.types, i: i.types, v: v.types, a, notes };
  return d.r.length || d.i.length || d.v.length || a.length || notes.length ? d : null;
}
const KINDS = ['', 'r', 'i', 'v'];
export const stanceOf = (def, type) => (!def || !type ? '' : (def.a || []).includes(type) ? 'a' : def.i.includes(type) ? 'i' : def.r.includes(type) ? 'r' : def.v.includes(type) ? 'v' : '');
/* set by hand: 'r', 'i', 'v' or '' */
export function withStance(def, type, kind) {
  const d = { r: [], i: [], v: [], a: [], notes: [], ...def }, out = { ...d };
  for (const k of ['r', 'i', 'v', 'a']) out[k] = (d[k] || []).filter(t => t !== type);
  if (KINDS.includes(kind) && kind) out[kind] = [...out[kind], type];
  return out;
}
export const nextStance = kind => KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length];
/* What n damage comes to: first the save (half, rounded down), then immunity, resistance (half, rounded down), then vulnerability (double). The rules' own order.
   -> { n, heal, why: ['saved', 'resists fire'] } */
export function takes(c, n, { type = '', save = 'full' } = {}) {
  const def = c.def, why = [], has = (k, t) => !!def && (def[k] || []).includes(t);
  let a = Math.max(0, Math.floor(Number(n) || 0));
  if (save === 'half') { a = Math.floor(a / 2); why.push('half'); }
  if (type && has('a', type)) return { n: 0, heal: a, why: [...why, 'absorbs ' + type] };
  if (has('i', 'all') || (type && has('i', type))) return { n: 0, heal: 0, why: [...why, 'immune to ' + (type || 'all damage')] };
  if (has('r', 'all') || (type && has('r', type)) || (c.conds || []).includes('Petrified')) { a = Math.floor(a / 2); why.push('resists ' + (type || 'all damage')); }
  if (has('v', 'all') || (type && has('v', type))) { a *= 2; why.push('vulnerable to ' + (type || 'all damage')); }
  return { n: a, heal: 0, why };
}
