/* A link to one note: /vdm#note=<its path, encoded>. DMAtlas uses it ("Open in vdm" on a pin); it can be kept in a bookmark too. */
export function linkedNote() {
  const m = typeof location === 'undefined' ? null : /^#note=(.+)$/.exec(location.hash);
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch (e) { return ''; }
}
/** It has been followed: opening the page again starts where you left off. */
export const linkDone = (state = null) => { try { history.replaceState(state, '', location.pathname + location.search); } catch (e) { /* a page without an address */ } };
/** Is this path inside the campaign folder of this name? */
export const inCampaign = (path, name) => !!name && path.startsWith(name + '/');
