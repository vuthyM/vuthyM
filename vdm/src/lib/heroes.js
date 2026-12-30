/* What a hero does with damage: what the note says (resistances, immunities, vulnerabilities), else what their people have by the 2024 rules, as far as the note tells which. */
import { DAMAGE, defencesOf } from '../../../dmforge-v2/src/core/defence.js';
const PEOPLE = [
  [/\b(half[- ]?)?dwar(f|ves|ven)\b|\bduergar\b/i, 'poison'], [/\baasimar\b/i, 'necrotic, radiant'],
  [/\babyssal\b/i, 'poison', /tiefling/i], [/\bchthonic\b/i, 'necrotic', /tiefling/i], [/\binfernal\b/i, 'fire', /tiefling/i],
  [/\b(black|copper)\b/i, 'acid', /dragonborn/i], [/\b(blue|bronze)\b/i, 'lightning', /dragonborn/i], [/\b(brass|gold|red)\b/i, 'fire', /dragonborn/i], [/\bgreen\b/i, 'poison', /dragonborn/i], [/\b(silver|white)\b/i, 'cold', /dragonborn/i],
];
export function resistOfPeople(race) { const r = String(race || ''), p = PEOPLE.find(([is, , of]) => is.test(r) && (!of || of.test(r))); return p ? p[1] : ''; }
const said = (fm, ...keys) => { for (const [k, v] of Object.entries(fm || {})) if (keys.includes(k.toLowerCase()) && v !== '' && v != null) return [].concat(v).join(', '); return null; };
export function defenceOfNote(fm) {
  return defencesOf({ dr: said(fm, 'resistances', 'resistance', 'resist', 'damage resistances') ?? resistOfPeople(said(fm, 'race', 'species', 'ancestry')), di: said(fm, 'immunities', 'immunity', 'immune', 'damage immunities'), dv: said(fm, 'vulnerabilities', 'vulnerability', 'vulnerable', 'damage vulnerabilities') });
}
/* a hero as the fight takes one */
export const heroSpec = p => ({ name: p.name, init: 0, hp: p.hp ?? 10, maxHp: p.hp ?? 10, ac: p.ac ?? null, pc: true, def: p.def || null });
export { DAMAGE };
