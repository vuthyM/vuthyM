/* Home: the least it can say. Where you are, one thing to do next, and what you touched last. */
const nice = d => { const s = Math.round((Date.now() - d) / 60000); return s < 1 ? 'just now' : s < 60 ? s + ' min ago' : s < 1440 ? Math.round(s / 60) + ' hours ago' : Math.round(s / 1440) + ' days ago'; };
export function Home({ store, recent, go }) {
  const sessions = store.all().filter(n => n.type === 'session').sort((a, b) => b.name.localeCompare(a.name));
  const next = sessions[0];
  const rows = [
    next && { t: 'Plan ' + next.name, s: 'Your notes and the tools, side by side', run: () => go('planner', next.path) },
    { t: 'Run a fight', s: 'Initiative, health and turns', run: () => go('planner', next && next.path) },
    { t: 'Read your notes', s: 'Every NPC, place and plot thread', run: () => go('notes') },
  ].filter(Boolean);
  const rec = recent.map(p => store.notes.get(p.path) && { ...p, n: store.notes.get(p.path) }).filter(Boolean).slice(0, 6);
  return (
    <div class="home">
      <h1>{store.name}</h1>
      <section class="hcard" aria-label="Next steps">
        {rows.map(r => <button key={r.t} class="hrow" onClick={r.run}><span><b>{r.t}</b><small>{r.s}</small></span><i aria-hidden="true">→</i></button>)}
      </section>
      <h2>Recent</h2>
      <ul class="recent">
        {rec.length ? rec.map(r => <li key={r.path}><button onClick={() => go('notes', r.path)}>{r.n.name}</button><small>{nice(r.at)}</small></li>) : <li class="muted">Nothing yet. Open a note and it shows up here.</li>}
      </ul>
    </div>
  );
}
