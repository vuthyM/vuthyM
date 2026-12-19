import { useEffect, useRef, useState } from 'preact/hooks';
import * as BG from '../lib/background.js';

/* Background picture: pick any picture from your computer. It is softened and kept in this browser only; it never goes into your notes or onto a server. */
export function BackgroundDialog({ onClose }) {
  const [pics, setPics] = useState([]);
  const [sel, setSel] = useState(BG.current());
  const [dim, setDim] = useState(BG.dim());
  const [msg, setMsg] = useState('');
  const [urls, setUrls] = useState({});
  const file = useRef();
  const load = async () => { const l = await BG.list(); setPics(l.sort((a, b) => b.at - a.at)); };
  useEffect(() => { load(); }, []);
  useEffect(() => { const u = {}; for (const p of pics) u[p.id] = URL.createObjectURL(p.blob); setUrls(u); return () => Object.values(u).forEach(x => URL.revokeObjectURL(x)); }, [pics]);
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const add = async e => {
    const fs = [...e.currentTarget.files]; e.currentTarget.value = ''; setMsg(fs.length ? 'Softening…' : '');
    try { for (const f of fs) await BG.add(f); setSel(BG.current()); setMsg(''); await load(); } catch (x) { setMsg(x.message || 'Could not add that picture.'); }
  };
  const pick = async id => { setSel(id); await BG.choose(id); };
  const del = async id => { await BG.remove(id); if (sel === id) setSel(''); await BG.apply(); await load(); };
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal wide" role="dialog" aria-label="Background picture" id="vdmBackground">
        <h2>Background picture</h2>
        <p class="muted">Pick any picture. It is softened and kept in this browser only: it is not saved in your notes or sent to the server.</p>
        <div class="bgs">
          <button class={'bgc none' + (!sel ? ' on' : '')} data-bg="" onClick={() => pick('')} aria-pressed={!sel}><span>The lamp glow</span></button>
          {pics.map(p => (
            <div key={p.id} class={'bgc' + (sel === p.id ? ' on' : '')}>
              <button class="bgpick" data-bg={p.id} aria-pressed={sel === p.id} title={p.name} onClick={() => pick(p.id)}>{urls[p.id] && <img src={urls[p.id]} alt={p.name} />}<span>{p.name}</span></button>
              <button class="bgdel" aria-label={'Remove ' + p.name} title="Remove" onClick={() => del(p.id)}>×</button>
            </div>
          ))}
        </div>
        <label class="bgdim">Darker<input type="range" min="0" max="0.8" step="0.05" value={dim} aria-label="How dark the picture is" onInput={e => { const v = +e.currentTarget.value; setDim(v); BG.setDim(v); }} /></label>
        {msg && <p class="muted" role="status">{msg}</p>}
        <div class="pe-act"><button class="chip go" id="vdmBgAdd" onClick={() => file.current.click()}>Add a picture…</button><span class="spacer" /><button class="chip" onClick={onClose}>Done</button></div>
        <input ref={file} type="file" accept="image/*" multiple hidden id="vdmBgFile" onChange={add} />
      </div>
    </div>
  );
}
