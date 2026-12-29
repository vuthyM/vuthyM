/* The maps that DMAtlas has (it answers at /dmatlas on the same server), and the rooms and pins on them. Asked again when it was longer than a few seconds ago. */
const asker = (path, list) => {
  let at = 0, going = null, last = []; const hear = new Set();
  const ask = ({ fresh = false } = {}) => {
    if (going) return going;
    if (!fresh && Date.now() - at < 8000) return Promise.resolve(last);
    going = fetch('/dmatlas/api/' + path).then(r => (r.ok ? r.json() : Promise.reject(new Error('no answer')))).then(d => { last = Array.isArray(d) ? d : d[list] || []; at = Date.now(); for (const f of hear) f(last); return last; }).catch(() => last).finally(() => { going = null; });
    return going;
  };
  ask.now = () => last;
  ask.on = f => { hear.add(f); return () => hear.delete(f); };      // told of every new answer
  return ask;
};
export const atlasMaps = asker('maps', 'maps');
export const mapsNow = atlasMaps.now;
/* [{ id, name, campaign, places: [{ kind: 'room' | 'pin', id, n, name, note }] }] */
export const atlasPlaces = asker('places', 'places');
/* is there a DMAtlas here? (the app remembers it) */
export const mapsOn = () => { try { return !!(window.__DMF_SERVER__ && window.__DMF_SERVER__.hosted) && localStorage.getItem('vdm:maps') === '1'; } catch (e) { return false; } };
/* those of this campaign and those of none, as DMAtlas shows them */
export const mapsFor = (maps, campaign) => maps.filter(m => !m.campaign || m.campaign === campaign).sort((a, b) => a.name.localeCompare(b.name));
/* a map by its id. One that was made anew under the same name counts too */
export const mapBy = (id, name, maps = mapsNow()) => maps.find(m => m.id === id) || (name && maps.find(m => m.name.toLowerCase() === name.toLowerCase())) || null;
/* the map a session note names */
export function mapOfNote(note, maps = mapsNow()) {
  const fm = (note && note.fm) || {}, id = String(fm.mapid || ''), name = String(fm.map || '');
  return id || name ? mapBy(id, name, maps) : null;
}
/* After an update the maps' page has some ninety small files to fetch, a second or more on the night itself. So they are fetched here once, quietly, a while after
   vdm opened; their addresses carry the version, so the browser keeps them. Nothing of DMAtlas is started by it. */
export async function warmMaps({ fetcher = (...a) => fetch(...a), storage = localStorage } = {}) {
  if (!mapsOn()) return 0;
  try {
    const at = new URL('/dmatlas/editor.html', location.href), r = await fetcher(at, { priority: 'low' }); if (!r.ok) return 0;
    const html = await r.text(), version = (/v-[0-9a-f]{12}/.exec(html) || [''])[0]; if (!version || storage.getItem('vdm:warm') === version) return 0;
    const list = [...new Set([...html.matchAll(/(?:href|src)="(v-[0-9a-f]{12}\/[^"]+)"/g)].map(m => new URL(m[1], at).href))], all = list.length;
    const next = async () => { while (list.length) { const u = list.shift(); const f = await fetcher(u, { priority: 'low' }); await f.arrayBuffer(); } };
    await Promise.all([next(), next(), next()]); storage.setItem('vdm:warm', version); return all;
  } catch (e) { return 0; }        // no matter: they are fetched when a map is opened
}
