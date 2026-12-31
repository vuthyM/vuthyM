/* How far whoever is up has gone on the map in this turn: the maps' server counts it and says so (lib/tablelink.js). of: who it is in the fight; used: in feet. */
let now = { of: '', used: 0 };
const subs = new Set();
export const walked = {
  get: () => now,
  set(w) { const n = { of: (w && w.of) || '', used: Number(w && w.used) || 0 }; if (n.of === now.of && n.used === now.used) return; now = n; subs.forEach(f => f()); },
  subscribe: f => { subs.add(f); return () => subs.delete(f); },
  giveBack: (fetcher = fetch) => fetcher('/dmatlas/api/fight/legs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {}),
};
export const metres = ft => Math.round(ft * 3) / 10 + ' m';
