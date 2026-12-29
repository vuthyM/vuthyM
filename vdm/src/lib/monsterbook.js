/* Every creature vdm knows: the monster book that comes with it, and the notes in the campaign's own Bestiary (or Monsters, Creatures) folder, which come first. */
import { loadSrd, bestiaryNotes, noteMonster } from '../../../dmforge-v2/src/core/monsters.js';

let srd = null, own = [], of = null, all = null;
export const book = () => (srd ? (all = all || (own.length ? [...own, ...srd] : srd)) : null);
export const loadBook = () => loadSrd().then(l => { if (srd !== l) { srd = l; all = null; } return book(); });
/* the campaign that is open; asked on every change of its notes, so it does nothing when they are the same */
export function setOwn(index) { if (index === of) return; of = index; own = index ? bestiaryNotes(index).map(noteMonster) : []; all = null; }
export const monsterByKey = key => (book() || []).find(m => m.key === key);
