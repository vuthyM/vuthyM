/* The Cockpit layout groups every page of the app into six modes along the top bar. This decides which mode a page belongs to,
   so the bar can show where you are. Plain functions (no screen code) so they can be tested. */
export const MODES = [
  { id: 'today', label: 'Today', icon: 'home', hint: 'What needs you before the next session' },
  { id: 'plan', label: 'Plan', icon: 'lines', hint: 'Sessions, plot threads, secrets and clocks' },
  { id: 'run', label: 'Run', icon: 'book', hint: 'The session you are running' },
  { id: 'fight', label: 'Fight', icon: 'swords', hint: 'Combat' },
  { id: 'world', label: 'World', icon: 'pin', hint: 'The party, people, places, factions, items and maps' },
  { id: 'library', label: 'Library', icon: 'rules', hint: 'Characters, monsters, rules, graph, generators and the Workshop' },
];
export const MODE_IDS = MODES.map(m => m.id);

const PLAN = new Set(['session', 'plot', 'secrets', 'clocks']);
const LIBRARY = new Set(['rules', 'monsters', 'graph', 'generate']);
const NONE = new Set(['history', 'settings', 'cheatsheet']);

/* `section`: the page key (overview, combat, secrets, npc, ...). `noteType`: the type of the note open in the tab, if one is.
   `noteIsLive`: that note is the session being run. Returns a mode id, or '' for pages that belong to none (settings, history). */
export function modeOf({ section, noteType, noteIsLive, asset } = {}) {
  if (asset) return 'world';
  if (noteType) {
    if (noteType === 'session') return noteIsLive ? 'run' : 'plan';
    if (noteType === 'plot') return 'plan';
    return 'world';
  }
  if (section === 'overview') return 'today';
  if (section === 'combat') return 'fight';
  if (PLAN.has(section)) return 'plan';
  if (LIBRARY.has(section)) return 'library';
  if (NONE.has(section)) return '';
  return 'world';                       // party, people, places, factions, items, maps, players, other notes and any category of your own
}

/* the setting: 'classic' (the sidebar) or 'cockpit' (the mode bar). Anything else means classic. */
export const SHELLS = ['classic', 'cockpit', 'tome'];
export const shellId = v => (v === 'cockpit' ? 'cockpit' : v === 'tome' ? 'tome' : 'classic');
export const COCKPIT_MIN_WIDTH = 1024;
/* the address can force a choice for this browser (?layout=classic is the way back if something looks wrong) */
export function shellFromQuery(search) {
  const m = /[?&](?:layout|shell)=([a-z]+)/i.exec(search || '');
  return m && SHELLS.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : '';
}
