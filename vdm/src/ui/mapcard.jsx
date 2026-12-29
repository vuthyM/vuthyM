import { useEffect, useRef, useState } from 'preact/hooks';
import { atlasMaps, atlasPlaces, mapsNow, mapsFor, mapBy, mapsOn } from '../lib/atlasmaps.js';
import { parseMap, writeMap, showMap } from '../lib/mapblock.js';
import { noteRef, placeName } from '../lib/mapnotes.js';

/* A map inside a note: its picture (drawn by DMAtlas, as players would see it), its name, and a click opens it. */
const picture = id => '/dmatlas/picture.html?id=' + encodeURIComponent(id);
const useMaps = () => { const [maps, set] = useState(mapsNow()); useEffect(() => { let on = true; if (mapsOn()) atlasMaps().then(m => { if (on) set(m); }); return () => { on = false; }; }, []); return maps; };

export function MapBlock({ text, id: blockId, active, ro, onOp, onActivate }) {
  const it = parseMap(text) || { id: '', name: '' }, maps = useMaps(), now = it.id || it.name ? mapBy(it.id, it.name, maps) : null, pick = useRef();
  const choosing = !ro && (active || (!it.id && !it.name)), camp = (window.__vdmMaps || {}).campaign || '';
  useEffect(() => { if (active && pick.current) pick.current.focus({ preventScroll: true }); }, [active]);
  if (!mapsOn()) return <figure class="mapfig bare"><figcaption>Map: <b>{it.name || 'none chosen'}</b></figcaption></figure>;
  const set = v => { onOp({ t: 'set', id: blockId, text: v === '-' ? '' : writeMap(maps.find(m => m.id === v)) }); if (v !== '-') onOp({ t: 'escape' }); };
  return (
    <figure class={'mapfig' + (now ? '' : ' bare')} data-map={now ? now.id : ''}>
      {now && <iframe key={now.id} src={picture(now.id)} title="" tabIndex={-1} aria-hidden="true" loading="lazy" />}
      {now && <button class="mapgo" title={'Open ' + now.name} aria-label={'Open the map ' + now.name} onClick={() => showMap(now.id)} />}
      <figcaption>
        {choosing ? <select ref={pick} class="sess-pick" aria-label="Which map" value={now ? now.id : ''} onChange={e => set(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Escape') onOp({ t: 'escape' }); }}>
          {!now && <option value="">Choose a map…</option>}{mapsFor(maps, camp).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}<option value="-">Take it out</option></select>
          : <b>{now ? now.name : it.name ? 'The map “' + it.name + '” is gone' : 'No map'}</b>}
        {!ro && !choosing && <button class="link" onClick={() => onActivate(blockId, 'start')}>Change</button>}
      </figcaption>
    </figure>
  );
}
/* the same in a page that is only read (render.js leaves the places) */
export function fillMaps(el) {
  if (!el || !mapsOn()) return;
  for (const f of el.querySelectorAll('.mapfig[data-map]')) { if (f.querySelector('iframe') || !f.dataset.map) continue; const i = document.createElement('iframe'); i.src = picture(f.dataset.map); i.loading = 'lazy'; i.tabIndex = -1; i.title = ''; i.setAttribute('aria-hidden', 'true'); f.classList.remove('bare'); f.prepend(i); }
}

/* which rooms and pins lead to this note */
export function OnMaps({ note, campaign }) {
  const [all, set] = useState(atlasPlaces.now());
  useEffect(() => { if (!mapsOn()) return; atlasPlaces({ fresh: true }); return atlasPlaces.on(set); }, [note.path]);
  if (!mapsOn()) return null;
  const by = new Map(); for (const m of mapsFor(all, campaign)) for (const p of m.places) if (p.note && noteRef(p.note).path === note.path) by.set(m, [...(by.get(m) || []), p]);
  if (!by.size) return null;
  return <section class="back" id="vdmOnMaps" aria-label="On the maps"><h3>On the maps</h3>{[...by].flatMap(([m, list]) => list.map(p => <button key={m.id + p.id} class="lead" data-place={p.id} onClick={() => showMap(m.id, p.id)}><span>{placeName(p)}</span><i aria-hidden="true" /><em>{m.name}</em></button>))}</section>;
}
