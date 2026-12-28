/* Keeps the fight and the tokens on the DMAtlas maps in step, both ways (server only: DMAtlas answers at /dmatlas on the same address).
   The fight belongs to DM Forge: it is sent whole when it changes. What is changed on a token comes back as numbered changes; the number of the
   last one taken in goes along with the fight, so none is lost while this page is closed and none counts twice. */
import { S, subscribe, toast, getIndex } from './store.js';
import { saveCombat } from './actions.js';
import { newCombat } from '../core/combat.js';
import { tableView, applyEdits, squaresOf, monsterByName } from '../core/tablelink.js';
import { loadSrd, srdLoaded, bestiaryNotes, noteMonster, combatSpec } from '../core/monsters.js';

const AT = '/dmatlas/api/fight', MINE = 'dmforge:table:fight';
let started = false, on = false, stream = null, timer = 0, retry = 0, busy = false, last = '', seen = 0, seenOf = '', monsters = null, monstersOf = null;
const kept = () => { try { return localStorage.getItem(MINE) || ''; } catch (e) { return ''; } };
const keep = id => { try { if (id) localStorage.setItem(MINE, id); else localStorage.removeItem(MINE); } catch (e) { /* storage unavailable */ } };
const ready = () => S.hosted && S.screen === 'app' && !!S.campaign;

/* every monster by key and by name: your Bestiary first, then the built-in ones */
function known() {
  const idx = getIndex();
  if (!monsters || monstersOf !== idx) { monstersOf = idx; monsters = [...bestiaryNotes(idx).map(noteMonster), ...(S.settings.srdOn === false ? [] : srdLoaded() || [])]; }
  return monsters;
}
const sizeOf = c => { const m = c.mon && known().find(x => x.key === c.mon); return m ? squaresOf(m.sz) : 1; };
const lastSeen = () => (S.combat ? Math.max(S.combat.seen || 0, seenOf === S.combat.id ? seen : 0) : 0);

export function startTableLink() {
  if (started) return;
  started = true;
  subscribe(look);
  look();
}
/* called after every change in the app, so it has to be cheap: the work is done a moment later, once */
function look() { if (!timer) timer = setTimeout(() => { timer = 0; step(); }, 120); }
function step() {
  if (!ready() || !S.online) return;
  if (!on) { if (!retry) connect(); return; }
  send();
}
function later(ms) { clearTimeout(retry); retry = setTimeout(() => { retry = 0; look(); }, ms); }

async function connect() {
  retry = -1;                                                     // on its way
  let r = null;
  try { r = await fetch(AT); } catch (e) { /* no answer: try again */ }
  if (!r || !r.ok) { later(r && (r.status === 503 || r.status === 404) ? 600000 : 30000); return; }      // DMAtlas is not set up here (or is an older one): hardly ever ask again
  const there = await r.json().catch(() => ({}));
  if (S.settings.srdOn !== false) { await loadSrd().catch(() => {}); monsters = null; }
  retry = 0; on = true; last = '';
  if (!S.combat && there.id && there.id === kept()) await put(tableView(null));       // it was ended while DMAtlas could not hear it
  stream = new EventSource(AT + '/events');
  stream.addEventListener('edits', e => hear(JSON.parse(e.data)));
  stream.onerror = () => { if (stream && stream.readyState === 2) { stream.close(); stream = null; on = false; later(15000); } };
  send();
}

async function put(view) {
  try { const r = await fetch(AT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(view) }); return r.ok; } catch (e) { return false; }
}
async function send() {
  if (busy) return;
  if (!S.combat && !kept()) return;                              // no fight here: another device may be running one
  const view = tableView(S.combat, lastSeen(), sizeOf), text = JSON.stringify(view);
  if (text === last) return;
  busy = true;
  const ok = await put(view);
  busy = false;
  if (ok) { last = text; keep(view.id); look(); } else later(5000);
}

function hear({ id, edits }) {
  if (!ready() || !edits || !edits.length) return;
  const joins = edits.some(e => e.join);
  if (!S.combat) {
    if (id || !joins || document.hidden) return;                 // a fight on another device, or nothing to start one for; a page nobody looks at does not start one
    S.combat = newCombat();
  } else if (id && id !== S.combat.id) return;
  const list = known();
  const r = applyEdits(S.combat, edits, lastSeen(), name => { const m = monsterByName(list, name); return m ? combatSpec(m) : null; });
  seen = r.seen; seenOf = S.combat.id; S.combat.seen = r.seen;
  if (r.changed) saveCombat(); else look();
  if (r.joined.length) toast((r.joined.length === 1 ? r.joined[0] + ' joined' : r.joined.length + ' creatures joined') + ' the fight from the map.');
}
document.addEventListener('visibilitychange', () => {
  // someone asked to join from the map while this page was in the background and no fight was on: open the line again, it says what is waiting
  if (!document.hidden && on && !S.combat && stream) { stream.close(); stream = null; on = false; look(); }
});
