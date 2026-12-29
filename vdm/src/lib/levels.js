/* Levelling up a character of the Library: the rules are DM Forge's (tested) ones; this loads what they need and writes the result. */
import { loadChars, charsLoaded, AB } from '../../../dmforge-v2/src/core/chardata.js';
import { characterFromText, characterMarkdown, parseCharacterFile, fitSpells, spellInfo } from '../../../dmforge-v2/src/core/character.js';
import { applyLevelUp, preview, problems, MAX_LEVEL } from '../../../dmforge-v2/src/core/levelup.js';
import { loadSpells, spellsLoaded } from '../../../dmforge-v2/src/core/spells.js';

/* made by the creator, so it knows what it is made of (a note written by hand does not) */
export const canLevel = note => { const s = note && parseCharacterFile(note.text).state; return !!s && s.level < MAX_LEVEL; };
export async function readyToLevel(note) {
  const data = charsLoaded() || await loadChars(), spells = spellsLoaded() || await loadSpells(), c = characterFromText(data, note.text, note.name);
  if (!c) throw new Error('This character was not made by the character creator, so vdm does not know what it is made of.');
  fitSpells(data, c, spells); return { data, spells, c };
}
export const fresh = (c, to = c.level + 1) => ({ to, hp: {}, asi: {}, expertise: [], cantrips: (c.cantrips || []).slice(), prepared: (c.prepared || []).slice() });
export function setLevel(lu, c, to) {
  to = Math.max(c.level + 1, Math.min(MAX_LEVEL, to)); const keep = o => Object.fromEntries(Object.entries(o).filter(([l]) => +l <= to));
  return { ...lu, to, hp: keep(lu.hp), asi: keep(lu.asi) };
}
export function view(data, c, lu) {
  const pv = preview(data, c, lu.to);
  return { pv, wrong: problems(data, c, pv, lu), spells: spellInfo(data, { ...c, level: lu.to }), after: apply(data, c, lu) };
}
export const apply = (data, c, lu, spells) => applyLevelUp(data, c, { ...lu, asi: Object.fromEntries(Object.entries(lu.asi).filter(([, e]) => e && (e.k !== 'feat' || e.feat))) }, spells || spellsLoaded() || null);
export const levelledText = (data, c, lu, spells) => { const n = apply(data, c, lu, spells); return { c: n, text: characterMarkdown(data, n) }; };
export { AB };
