/* The maps that DMAtlas has (it answers at /dmatlas on the same server). Asked again when it was longer than a few seconds ago. */
let at = 0, going = null, last = [];
export function atlasMaps({ fresh = false } = {}) {
  if (going) return going;
  if (!fresh && Date.now() - at < 8000) return Promise.resolve(last);
  going = fetch('/dmatlas/api/maps').then(r => (r.ok ? r.json() : Promise.reject(new Error('no answer')))).then(d => { last = Array.isArray(d) ? d : d.maps || []; at = Date.now(); return last; }).catch(() => last).finally(() => { going = null; });
  return going;
}
export const mapsNow = () => last;
/* those of this campaign and those of none, as DMAtlas shows them */
export const mapsFor = (maps, campaign) => maps.filter(m => !m.campaign || m.campaign === campaign).sort((a, b) => a.name.localeCompare(b.name));
/* the map a session note names. By its id; a map that was made anew under the same name counts too */
export function mapOfNote(note, maps = last) {
  const fm = (note && note.fm) || {}, id = String(fm.mapid || ''), name = String(fm.map || '');
  if (!id && !name) return null;
  return maps.find(m => m.id === id) || (name && maps.find(m => m.name.toLowerCase() === name.toLowerCase())) || null;
}
