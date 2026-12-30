/* How far a hero sees: what the note says (darkvision, sight; metres), else what their people have by the 2024 rules. The map (DMAtlas) turns metres into squares. */
import { bodyOf, sensesOf, speedOf } from '../../../dmforge-v2/src/core/body.js';
const PEOPLE = [
  [36, /\b(drow|dark elf|duergar|gr[ae]y dwar\w+|svirfneblin|deep gnome|half[- ]?drow|dwar\w+|orc|orcs|orcish)\b/i],
  [18, /\b(half[- ]?orcs?|elf|elves|elven|eladrin|half[- ]?el\w+|gnomes?|gnomish|tieflings?|dragonborn|aasimar)\b/i],
];
const HALF_ORC = /\bhalf[- ]?orcs?\b/i;
export function darkOfPeople(race) {
  const r = String(race || '');
  if (HALF_ORC.test(r)) return 18;
  for (const [m, is] of PEOPLE) if (is.test(r)) return m;
  return 0;
}
/* "18", "18 m", "60 ft", 0; null when nothing is said */
export function metres(v) {
  const m = /(\d+(?:[.,]\d+)?)\s*(ft|feet|foot|')?/i.exec(String(v ?? ''));
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return Math.min(600, m[2] ? Math.round(n * 0.3 * 2) / 2 : n);
}
const first = (fm, ...keys) => { for (const [k, v] of Object.entries(fm || {})) if (keys.includes(k.toLowerCase()) && v !== '' && v != null) return v; return null; };
/* { dark, far, guess }: dark and far in metres, far null when the map decides, guess when darkvision only follows from their people */
export function eyesOfNote(fm) {
  const said = metres(first(fm, 'darkvision', 'dark vision')), far = metres(first(fm, 'sight', 'vision', 'sight distance'));
  return { dark: said ?? darkOfPeople(first(fm, 'race', 'species', 'ancestry')), far: far || null, guess: said == null };
}
/* how a hero moves, and what they sense besides light: what the note says, else what every people has by the 2024 rules (9 m; wood elves and goliaths 10.5 m) */
export function bodyOfNote(fm) {
  const s = speedOf(first(fm, 'speed', 'walking speed')), { dark, ...more } = sensesOf(first(fm, 'senses', 'special senses'));
  return { speed: s.speed || (/\b(wood[- ]?el(f|ves|ven)|goliath)\b/i.test([first(fm, 'race', 'species', 'ancestry'), first(fm, 'subrace', 'lineage')].join(' ')) ? 10.5 : 9), fly: s.fly, ...more, reach: 0 };
}
/* what the map is told of the creatures that stand on it. book: the monsters, once they are there */
export function eyesFor(tokens, players, book = null) {
  const out = [];
  for (const t of tokens) {
    if (t.side !== 'pc') { const m = book && t.ref && book.find(x => x.key === t.ref); if (m) { const { dark, ...b } = bodyOf(m); out.push({ token: t.id, ...b }); } continue; }
    const p = players.find(x => t.ref === 'note:' + x.path) || (!t.ref && players.find(x => x.name.toLowerCase() === String(t.name).toLowerCase()));
    if (p && p.eyes) out.push({ token: t.id, dark: p.eyes.dark, far: p.eyes.far || 0, guess: p.eyes.guess, ...p.body });
  }
  return out;
}
