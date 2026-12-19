import { useEffect, useRef, useState } from 'preact/hooks';
import * as BG from '../lib/background.js';

/* Background picture: pick any picture from your computer. It is softened and kept in this browser. On your own server you can also put it on the shared shelf, so every device that signs in can use it. */
export function BackgroundDialog({ onClose }) {
  const [pics, setPics] = useState([]);
  const [sel, setSel] = useState(BG.current());
  const [dim, setDim] = useState(BG.dim());
  const [msg, setMsg] = useState('');
  const [urls, setUrls] = useState({});
  const [shared, setShared] = useState([]);
  const [sUrls, setSUrls] = useState({});
  const [alsoShare, setAlsoShare] = useState(true);
  const can = BG.canShare();
  const file = useRef();
  const load = async () => { const l = await BG.list(); setPics(l.sort((a, b) => b.at - a.at)); };
  const loadShared = async () => {
    const l = await BG.sharedList(); setShared(l);
    const u = {}; await Promise.all(l.map(async x => { try { u[x.name] = URL.createObjectURL(await BG.sharedBlob(x.name)); } catch (e) { /* skip */ } })); setSUrls(old => { Object.values(old).forEach(x => URL.revokeObjectURL(x)); return u; });
  };
  useEffect(() => { load(); loadShared(); return () => setSUrls(old => { Object.values(old).forEach(x => URL.revokeObjectURL(x)); return {}; }); }, []);
  useEffect(() => { const u = {}; for (const p of pics) u[p.id] = URL.createObjectURL(p.blob); setUrls(u); return () => Object.values(u).forEach(x => URL.revokeObjectURL(x)); }, [pics]);
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const add = async e => {
    const fs = [...e.currentTarget.files]; e.currentTarget.value = ''; setMsg(fs.length ? 'Softening…' : '');
    try { for (const f of fs) { const rec = await BG.add(f); if (can && alsoShare) await BG.share(rec); } setSel(BG.current()); setMsg(''); await load(); if (can) await loadShared(); } catch (x) { setMsg(x.message || 'Could not add that picture.'); }
  };
  const pick = async id => { setSel(id); await BG.choose(id); };
  const pickShared = async f => { setMsg('Getting it…'); try { await BG.useShared(f); setSel('srv:' + f); setMsg(''); await load(); } catch (x) { setMsg(x.message); } };
  const unshare = async f => { if (!confirm('Take "' + BG.prettyName(f) + '" off the shared shelf? It goes away for every device on this server.')) return; try { await BG.unshare(f); if (sel === 'srv:' + f) { setSel(''); await BG.apply(); } await load(); await loadShared(); } catch (x) { setMsg(x.message); } };
  const del = async id => { await BG.remove(id); if (sel === id) setSel(''); await BG.apply(); await load(); };
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal wide" role="dialog" aria-label="Background picture" id="vdmBackground">
        <h2>Background picture</h2>
        <p class="muted">{can ? 'Pick any picture. It is softened first. Pictures stay in this browser unless you tick "Share" when adding: those go on a shelf on this server for every device that signs in. Never in your notes.' : 'Pick any picture. It is softened and kept in this browser only: it is not saved in your notes or sent anywhere.'}</p>
        <div class="bgs">
          <button class={'bgc none' + (!sel ? ' on' : '')} data-bg="" onClick={() => pick('')} aria-pressed={!sel}><span>The lamp glow</span></button>
          {pics.filter(p => !p.shared).map(p => (
            <div key={p.id} class={'bgc' + (sel === p.id ? ' on' : '')}>
              <button class="bgpick" data-bg={p.id} aria-pressed={sel === p.id} title={p.name} onClick={() => pick(p.id)}>{urls[p.id] && <img src={urls[p.id]} alt={p.name} />}<span>{p.name}</span></button>
              <button class="bgdel" aria-label={'Remove ' + p.name} title="Remove" onClick={() => del(p.id)}>×</button>
            </div>
          ))}
        </div>
        {can && (
          <div id="vdmShared">
            <h3 class="bgh">Shared on this server</h3>
            {shared.length === 0 && <p class="muted">Nothing here yet. Add pictures below with "Share" ticked and they show up here on every device that signs in.</p>}
            <div class="bgs">
              {shared.map(x => (
                <div key={x.name} class={'bgc' + (sel === 'srv:' + x.name ? ' on' : '')}>
                  <button class="bgpick" data-shared={x.name} aria-pressed={sel === 'srv:' + x.name} title={BG.prettyName(x.name)} onClick={() => pickShared(x.name)}>{sUrls[x.name] && <img src={sUrls[x.name]} alt={BG.prettyName(x.name)} />}<span>{BG.prettyName(x.name)}</span></button>
                  <button class="bgdel" aria-label={'Take ' + BG.prettyName(x.name) + ' off the shared shelf'} title="Take off the shared shelf" onClick={() => unshare(x.name)}>×</button>
                </div>
              ))}
            </div>
          </div>
        )}
        <label class="bgdim">Darker<input type="range" min="0" max="0.8" step="0.05" value={dim} aria-label="How dark the picture is" onInput={e => { const v = +e.currentTarget.value; setDim(v); BG.setDim(v); }} /></label>
        {msg && <p class="muted" role="status">{msg}</p>}
        <div class="pe-act"><button class="chip go" id="vdmBgAdd" onClick={() => file.current.click()}>Add a picture…</button>{can && <label class="bgshare"><input type="checkbox" id="vdmBgShare" checked={alsoShare} onChange={e => setAlsoShare(e.currentTarget.checked)} /> Share with every device on this server</label>}<span class="spacer" /><button class="chip" onClick={onClose}>Done</button></div>
        <input ref={file} type="file" accept="image/*" multiple hidden id="vdmBgFile" onChange={add} />
      </div>
    </div>
  );
}
