import { useEffect, useState } from 'preact/hooks';
import { FsaVault, ServerVault } from '../../../dmforge-v2/src/core/vault.js';
import { idbGet, idbSet } from '../../../dmforge-v2/src/core/idb.js';
import { linkedNote, inCampaign } from '../lib/link.js';
import { campaignFolders, openCampaignStore, openPractice } from '../lib/store.js';

/* The first screen: open a folder of notes, connect to a server, or try the practice campaign. */
const hasFsa = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };

export function Welcome({ onOpen }) {
  const [view, setView] = useState('home');           // home | server | pick | busy
  const [err, setErr] = useState('');
  const [vault, setVault] = useState(null);
  const [folders, setFolders] = useState([]);
  const [last, setLast] = useState(null);
  const [addr, setAddr] = useState('');
  const [token, setToken] = useState('');
  useEffect(() => { idbGet('vdm:lastVault').then(h => { if (h && h.name) setLast(h); }).catch(() => {}); }, []);

  const campaignsOf = async v => {
    setView('busy'); setErr('');
    try {
      const f = await campaignFolders(v);
      if (!f.length) { setErr('No campaign folders found in “' + v.name + '”. A campaign is a folder of notes inside the vault.'); setView('home'); return; }
      const link = linkedNote(), asked = link && f.find(x => inCampaign(link, x.name));
      if (asked) return openCamp(v, asked.name);
      const remembered = lsGet('vdm:camp|' + v.name);
      if (f.length === 1 || (remembered && f.some(x => x.name === remembered))) return openCamp(v, f.length === 1 ? f[0].name : remembered);
      setVault(v); setFolders(f); setView('pick');
    } catch (e) { setErr(e && e.message ? e.message : String(e)); setView('home'); }
  };
  const openCamp = async (v, name) => {
    setView('busy'); setErr('');
    try { lsSet('vdm:camp|' + v.name, name); onOpen(await openCampaignStore(v, name, { vaultId: v.kind + ':' + v.name })); }
    catch (e) { setErr('Could not open “' + name + '”: ' + (e && e.message ? e.message : e)); setView('home'); }
  };
  const pickFolder = async () => {
    try {
      const h = await window.showDirectoryPicker({ id: 'vdm-vault', mode: 'readwrite' });
      await idbSet('vdm:lastVault', h); campaignsOf(new FsaVault(h));
    } catch (e) { if (e && e.name !== 'AbortError') setErr('The browser would not open that folder.'); }
  };
  const reopen = async () => {
    try {
      let p = await last.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') p = await last.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') { setErr('vdm needs permission to read that folder.'); return; }
      campaignsOf(new FsaVault(last));
    } catch (e) { setErr('Could not reopen that folder. Choose it again.'); }
  };
  const connect = async e => {
    e.preventDefault(); setErr('');
    const base = addr.trim().replace(/\/+$/, '');
    campaignsOf(new ServerVault({ name: base || 'Server', token: token.trim(), base }));
  };
  // a hook so the browser tests can hand over a folder without the picker dialog
  useEffect(() => { window.__vdmOpenFolder = h => campaignsOf(new FsaVault(h)); return () => { delete window.__vdmOpenFolder; }; }, []);
  // served by a DM Forge server: it already knows who you are
  useEffect(() => { const info = typeof window !== 'undefined' && window.__DMF_SERVER__; if (info && info.hosted) campaignsOf(new ServerVault({ name: info.name, token: info.token })); }, []);

  if (view === 'busy') return <div class="welcome"><div class="wcard"><h1>vdm</h1><p class="muted">Opening…</p></div></div>;
  if (view === 'pick') {
    return (
      <div class="welcome"><div class="wcard">
        <h1>Which campaign?</h1><p class="muted">In “{vault.name}”</p>
        <div class="wlist">{folders.map(f => <button key={f.name} class="wrow" data-camp={f.name} onClick={() => openCamp(vault, f.name)}><b>{f.name}</b><small>{f.md} notes here{f.dirs ? ', ' + f.dirs + ' folders' : ''}</small></button>)}</div>
        <button class="wlink" onClick={() => setView('home')}>← Back</button>
      </div></div>
    );
  }
  if (view === 'server') {
    return (
      <div class="welcome"><div class="wcard">
        <h1>Connect to a server</h1>
        <form onSubmit={connect}>
          <label>Address<input id="vdmAddr" value={addr} onInput={e => setAddr(e.currentTarget.value)} placeholder="https://your-server (leave empty for this site)" autocomplete="off" /></label>
          <label>Access token<input id="vdmToken" type="password" value={token} onInput={e => setToken(e.currentTarget.value)} autocomplete="off" /></label>
          <button class="wbig" type="submit">Connect</button>
        </form>
        {err && <p class="werr" role="alert">{err}</p>}
        <button class="wlink" onClick={() => { setView('home'); setErr(''); }}>← Back</button>
      </div></div>
    );
  }
  return (
    <div class="welcome"><div class="wcard">
      <h1>vdm</h1>
      <p class="muted">Open your campaign notes.</p>
      <div class="wlist">
        {last && <button class="wrow" id="vdmReopen" onClick={reopen}><b>Reopen “{last.name}”</b><small>The folder you used last</small></button>}
        {hasFsa() && <button class="wrow" id="vdmFolder" onClick={pickFolder}><b>Open a folder…</b><small>Your Obsidian vault or DM Forge notes on this computer</small></button>}
        <button class="wrow" id="vdmServer" onClick={() => setView('server')}><b>Connect to a server</b><small>A DM Forge server, with your access token</small></button>
        <button class="wrow" id="vdmPractice" onClick={async () => { onOpen(await openPractice()); }}><b>Try the practice campaign</b><small>Nothing is saved to disk</small></button>
      </div>
      {!hasFsa() && <p class="muted small">This browser cannot open folders. Use Brave or Chrome on a Mac or PC, or connect to a server.</p>}
      {err && <p class="werr" role="alert">{err}</p>}
    </div></div>
  );
}
