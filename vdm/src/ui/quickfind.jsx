import { useEffect, useMemo, useState } from 'preact/hooks';
import { atlasMaps, atlasPlaces, mapsNow, mapsFor } from '../lib/atlasmaps.js';
import { placeName } from '../lib/mapnotes.js';
import { TYPE_LABEL } from '../lib/store.js';
import { canAsk } from './server.jsx';

/* Ctrl or Cmd + K: jump to any note, to a map, to a room or a pin on one, or to a place in the app. */
export function QuickFind({ store, go, open, onClose, maps, showMap }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [have, setHave] = useState({ maps: mapsNow(), places: atlasPlaces.now() });
  useEffect(() => { let on = true; if (maps) Promise.all([atlasMaps(), atlasPlaces()]).then(([m, p]) => { if (on) setHave({ maps: m, places: p }); }); return () => { on = false; }; }, []);
  const items = useMemo(() => {
    const k = q.trim().toLowerCase();
    const places = [['Home', 'home'], ['Planner', 'planner'], ...(maps ? [['Maps', 'maps']] : []), ['Notes', 'notes'], ['Workshop', 'workshop'], ['Library', 'library']].filter(p => !k || p[0].toLowerCase().includes(k)).map(p => ({ key: 'p:' + p[1], label: p[0], hint: 'Go to', run: () => go(p[1]) }));
    if (k) for (const [l, w] of [['Clocks and factions', 'clocks'], ['Secrets', 'secrets'], ['Magic items', 'items'], ...(canAsk(store) ? [['Version, updates and backups', 'server']] : [])]) if (l.toLowerCase().includes(k)) places.push({ key: 'o:' + w, label: l, hint: 'Go to', run: () => open(w) });
    const notes = store.all().filter(n => n.type !== 'root' && (!k || n.name.toLowerCase().includes(k))).sort((a, b) => (+b.name.toLowerCase().startsWith(k)) - (+a.name.toLowerCase().startsWith(k)) || a.name.localeCompare(b.name)).slice(0, 12).map(n => ({ key: n.path, label: n.name, hint: TYPE_LABEL[n.type].one, run: () => go('notes', n.path) }));
    if (!k) return [...places, ...notes].slice(0, 14);
    const first = (a, b) => (+b.label.toLowerCase().startsWith(k)) - (+a.label.toLowerCase().startsWith(k)) || a.label.localeCompare(b.label);
    const charts = maps ? mapsFor(have.maps, store.name).filter(m => m.name.toLowerCase().includes(k)).map(m => ({ key: 'm:' + m.id, label: m.name, hint: 'Map', run: () => showMap(m.id) })).sort(first).slice(0, 5) : [];
    const rooms = maps ? mapsFor(have.places, store.name).flatMap(m => m.places.filter(p => p.name.toLowerCase().includes(k)).map(p => ({ key: 'r:' + m.id + p.id, label: placeName(p), hint: (p.kind === 'pin' ? 'Pin · ' : 'Room · ') + m.name, run: () => showMap(m.id, p.id) }))).sort(first).slice(0, 6) : [];
    const room = 14 - places.length - charts.length - rooms.length;
    return [...notes.slice(0, Math.max(4, room)), ...charts, ...rooms, ...places];
  }, [q, have]);
  const key = e => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(items.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); items[sel].run(); }
  };
  return (
    <div class="qf-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="qf" role="dialog" aria-label="Find">
        <input id="vdmFind" ref={el => el && !el._f && (el._f = 1, el.focus())} value={q} onInput={e => { setQ(e.currentTarget.value); setSel(0); }} onKeyDown={key} placeholder={maps ? 'Jump to a note, a map or a room' : 'Jump to a note or a place'} aria-label="Jump to" />
        <div class="qf-list">{items.map((it, i) => <button key={it.key} class={'qf-i' + (i === sel ? ' on' : '')} data-qf={it.key} onMouseEnter={() => setSel(i)} onClick={it.run}><span>{it.label}</span><small>{it.hint}</small></button>)}</div>
      </div>
    </div>
  );
}
