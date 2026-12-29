import { useState, useEffect } from 'preact/hooks';
import { canInstall, onInstallChange, install } from '../lib/install.js';
import { carrySummary } from '../lib/carry.js';
import { BackgroundDialog } from './background.jsx';
import { EffectsDialog, FX_NAMES, useFx } from './effects.jsx';
import { secretsFrom } from '../../../dmforge-v2/src/core/secrets.js';
import { parseEncounters } from '../../../dmforge-v2/src/core/encounters.js';

/* Home: the least it can say. Where you are, one thing to do next, and what you touched last. */
const nice = d => { const s = Math.round((Date.now() - d) / 60000); return s < 1 ? 'just now' : s < 60 ? s + ' min ago' : s < 1440 ? Math.round(s / 60) + ' hours ago' : Math.round(s / 1440) + ' days ago'; };
export function Home({ server, store, recent, go, toast, start }) {
  const [more, setMore] = useState(false);
  const [bg, setBg] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const fx = useFx();
  const [canApp, setCanApp] = useState(canInstall());
  useEffect(() => onInstallChange(setCanApp), []);
  const sessions = store.byType('session');
  const next = sessions[0];
  const rows = [
    next && { t: 'Plan ' + next.name, s: 'Your notes and the tools, side by side', run: () => go('planner', next.path) },
    { t: 'Start the next session', s: 'Makes “' + store.nextSession().name + '” and carries over what was left undone', run: async () => { if (!store.editing) { toast('Turn editing on to make a session.'); return; } try { const n = await store.createSession(); if (n) { go('planner', n.path); const c = store.lastCarry; toast('Made “' + n.name + '”' + (c ? ' and carried over ' + carrySummary(c) + '.' : '.')); } } catch (e) { toast('Could not make it: ' + e.message); } } },
    next && start && next.fm.map && { t: 'Start ' + next.name, s: 'Opens “' + next.fm.map + '”, with the fight, your party and your notes beside it', run: () => start(next) },
    { t: 'Run a fight', s: 'Initiative, health and turns', run: () => go('planner', next && next.path) },
    { t: 'Read your notes', s: 'Every NPC, place and plot thread', run: () => go('notes') },
  ].filter(Boolean).slice(0, 5);
  const hidden = secretsFrom(store.index).reduce((n, g) => n + g.items.filter(i => !i.done).length, 0);
  const unrun = next ? parseEncounters(next.body).filter(e => !e.ran).length : 0;
  const waiting = [hidden && [hidden + (hidden === 1 ? ' secret' : ' secrets') + ' the players have not found', 'notes'], unrun && [unrun + (unrun === 1 ? ' encounter' : ' encounters') + ' ready to run in ' + next.name, 'planner']].filter(Boolean);
  const rec = recent.map(p => store.note(p.path) && { ...p, n: store.note(p.path) }).filter(Boolean).slice(0, 6);
  return (
    <div class="home">
      <h1>{store.name}</h1>
      <section class="hcard" aria-label="Next steps">
        {rows.map(r => <button key={r.t} class="hrow" onClick={r.run}><span><b>{r.t}</b><small>{r.s}</small></span><i aria-hidden="true">→</i></button>)}
      </section>
      {waiting.length > 0 && <div class="waiting"><button id="homeWaiting" aria-expanded={more} onClick={() => setMore(!more)}>{waiting.length} {waiting.length === 1 ? 'thing' : 'things'} waiting {more ? '▾' : '▸'}</button>{more && <ul>{waiting.map(w => <li key={w[0]}><button onClick={() => go(w[1], w[1] === 'planner' && next ? next.path : undefined)}>{w[0]}</button></li>)}</ul>}</div>}
      {canApp && <div class="waiting"><button id="homeInstall" onClick={async () => { const r = await install(); if (r === 'installed') toast('vdm is installed. Open it from your apps.'); }}>Install vdm as an app ▸</button></div>}
      <div class="waiting"><button id="homeBackground" onClick={() => setBg(true)}>Background picture ▸</button></div>
      <div class="waiting"><button id="homeEffects" onClick={() => setFxOpen(true)}>Effects: {FX_NAMES[fx]} ▸</button></div>
      {server && <div class={'waiting' + (server.look ? ' look' : '')}><button id="homeServer" onClick={server.open}>{server.look || 'Version, updates and backups'} ▸</button></div>}
      {bg && <BackgroundDialog onClose={() => setBg(false)} />}
      {fxOpen && <EffectsDialog onClose={() => setFxOpen(false)} />}
      <h2>Recent</h2>
      <ul class="recent">
        {rec.length ? rec.map(r => <li key={r.path}><button onClick={() => go('notes', r.path)}>{r.n.name}</button><small>{nice(r.at)}</small></li>) : <li class="muted">Nothing yet. Open a note and it shows up here.</li>}
      </ul>
    </div>
  );
}
