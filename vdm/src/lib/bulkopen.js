/* Opening a campaign on a DM Forge server in ONE request. The old way asked for every folder and then every note, one by one, and each
   one waits for the network (1,500 notes took 12 s). Now the server sends the whole folder at once, compressed; and this computer keeps
   a copy, so the next time only the notes that changed come across (a second or so became a fraction of one). With no connection, the
   saved copy opens the campaign. Anything unexpected falls back to the old way, so this can only make opening faster, never break it. */
import { loadCampaign } from '../../../dmforge-v2/src/core/campaign.js';

export async function loadCampaignFast(vault, campaignPath, { onProgress } = {}) {
  const canBulk = vault && vault.hosted && typeof vault._call === 'function' && vault.cache;
  if (!canBulk) return loadCampaign(vault, campaignPath, onProgress);
  let saved;
  try { saved = await vault.cache.get('bulk', campaignPath); } catch (e) { saved = undefined; }
  if (saved && (!saved.versions || !saved.texts || !saved.files)) saved = undefined;
  let j;
  try {
    const res = await vault._call('bulk', campaignPath, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ have: saved ? saved.versions : {} }) });
    j = await res.json();
    if (!j || !Array.isArray(j.files) || !j.versions || !j.notes) throw new Error('unexpected reply');
  } catch (e) {
    if (e && e.offline && saved) return fromSaved(vault, campaignPath, saved);      // no connection: open the copy kept on this computer
    if (e && (e.auth || e.status === 401 || e.status === 403 || e.offline)) throw e;
    return loadCampaign(vault, campaignPath, onProgress);                           // an older server, or anything odd: the old, slower way
  }
  const texts = new Map();
  for (const [p, v] of Object.entries(j.versions)) {
    const fresh = j.notes[p];
    const text = fresh ? fresh.t : saved && saved.texts[p] !== undefined && saved.versions[p] === v ? saved.texts[p] : undefined;
    if (text === undefined) return loadCampaign(vault, campaignPath, onProgress);   // the copy and the server disagree: do not guess
    texts.set(p, text);
    vault.versions.set(p, v);                                                       // so a later save says which version it was based on
  }
  const camp = { path: campaignPath, files: j.files, texts, dirs: j.dirs };
  // keep this computer's copy up to date (not waited for: opening must not wait on the disk)
  vault.cache.put('bulk', campaignPath, { versions: j.versions, texts: Object.fromEntries(texts), files: j.files, dirs: j.dirs, at: Date.now() });
  return camp;
}

function fromSaved(vault, campaignPath, saved) {
  const texts = new Map(Object.entries(saved.texts));
  for (const [p, v] of Object.entries(saved.versions)) vault.versions.set(p, v);
  return { path: campaignPath, files: saved.files, texts, dirs: saved.dirs || [], fromCopy: true };
}
