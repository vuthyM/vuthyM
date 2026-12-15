/* Working out what kind of note something is when its folder does not say. A vault's own folder names come first (the sorting screen can
   always override them); these are the fallbacks, so a vault with "Episodes" and "Party" folders, or no folders at all, still sorts itself. */
import { detectType } from '../../../dmforge-v2/src/core/schema.js';

const fold = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/^\d+\s+/, '').trim().replace(/s$/, '');
const FOLDER_WORDS = {
  session: ['episode', 'chapter', 'game', 'play', 'recap', 'session note', 'adventure log', 'campaign log', 'diary', 'chronicle', 'sessions notes'],
  player: ['party', 'pc', 'player character', 'heroes', 'hero', 'adventurer', 'party member', 'the party', 'player', 'my players'],
  npc: ['character', 'villain', 'ally', 'allies', 'contact', 'person', 'cast of characters', 'dramatis personae', 'npc'],
  location: ['place', 'town', 'city', 'dungeon', 'region', 'world', 'setting', 'geography', 'area', 'site', 'map location'],
  faction: ['organisation', 'organization', 'guild', 'order', 'cult', 'house', 'group', 'faction'],
  plot: ['story', 'storyline', 'arc', 'quest', 'hook', 'mystery', 'thread', 'plot'],
  item: ['loot', 'treasure', 'artifact', 'artefact', 'equipment', 'gear', 'magic item', 'item'],
  map: ['handout', 'image', 'art', 'battlemap', 'picture', 'map'],
  'x:Bestiary': ['bestiary', 'monster', 'creature', 'beast', 'enemy', 'enemies', 'foe', 'stat block', 'statblock', 'monster manual'],
};
export function guessFolderKind(folder) {
  const n = fold(folder);
  if (!n) return null;
  const core = detectType(folder);
  if (core) return core;
  for (const [kind, words] of Object.entries(FOLDER_WORDS)) if (words.some(w => fold(w) === n)) return kind;
  return null;
}

const SESSION_NAME = /^(session|episode|ep\.?|chapter|part|game)\s*#?\s*\d+\b/i;
const dated = /^\d{4}-\d{2}-\d{2}\b/;
/* a note in a folder the app does not know: what is it by the look of it? */
export function inferNoteKind(n) {
  const fm = n.fm || {};
  const tryType = v => { const s = Array.isArray(v) ? v[0] : v; return s ? (guessFolderKind(String(s)) || null) : null; };
  const byType = tryType(fm.type) || tryType(fm.kind) || tryType(fm.category);
  if (byType) return byType;
  for (const t of n.tags || []) { const k = guessFolderKind(String(t).replace(/^#/, '').split('/')[0]); if (k) return k; }
  if (SESSION_NAME.test(n.name) || (dated.test(n.name) && /session|episode/i.test(n.name))) return 'session';
  if (fm.player !== undefined && String(fm.player).trim()) return 'player';
  const body = n.body || '';
  if (fm.cr !== undefined || fm.challenge !== undefined || /\b(armou?r class|hit points)\b/i.test(body) && /\b(challenge|cr)\b/i.test(body) && /\b(str|dex|con)\b/i.test(body)) return 'x:Bestiary';
  return null;
}
