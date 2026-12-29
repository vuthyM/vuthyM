import { useEffect, useImperativeHandle, useRef, useState } from 'preact/hooks';
import { campaignFolders } from '../lib/store.js';

/* The Maps page: DMAtlas (a program of its own on the same server, at /dmatlas/) shown in vdm's window. It is opened the first time you come here and then stays as it was
   while you are on other pages, so sound goes on and Undo is still there when you come back. DMAtlas says whether it shows the list of maps or a map, and passes on the keys that
   are vdm's: { dmatlas: { at: 'list' | 'map', url } } and { dmatlas: { key } }. It reads which campaign is open, and which there are, from window.__vdmMaps. */
const BASE = '/dmatlas/', AT = 'vdm:maps:at';
const kept = name => { try { const u = sessionStorage.getItem(AT + '|' + name) || ''; return /^editor\.html\?id=[\w-]+$/.test(u) ? u : ''; } catch (e) { return ''; } };
const keep = (name, u) => { try { sessionStorage.setItem(AT + '|' + name, u); } catch (e) { /* storage off */ } };
const SAY = {
  old: 'DMAtlas on the server is still an older version, which cannot be shown in here. It updates itself within a few minutes.',
  sign: 'The server wants you to sign in again.',
  away: 'The maps cannot be reached just now.',
};

export function MapsPage({ store, shown, left, atMap, onAt, onKey, handle }) {
  const [state, setState] = useState('');            // '' not opened yet, 'ok', or a key of SAY
  const frame = useRef(), asking = useRef(false), cb = useRef({}); cb.current = { onAt, onKey };
  const first = useRef(''); if (!first.current) first.current = BASE + kept(store.name);   // where the frame begins; from then on it finds its own way (a changed address here would load the map again)
  const look = async () => {
    if (asking.current) return; asking.current = true;
    let s = 'ok';
    try { const r = await fetch(BASE + 'editor.html', { method: 'HEAD', cache: 'no-store' }); s = r.status === 401 ? 'sign' : !r.ok ? 'away' : /deny/i.test(r.headers.get('x-frame-options') || '') ? 'old' : 'ok'; } catch (e) { /* no connection: DMAtlas keeps the last maps on this device */ }
    asking.current = false; setState(s);
  };
  if (!window.__vdmMaps || window.__vdmMaps.campaign !== store.name) window.__vdmMaps = { ...window.__vdmMaps, campaign: store.name };
  useEffect(() => { if (shown && state !== 'ok') look(); }, [shown]);
  useEffect(() => { // the other campaigns, so that a map can be moved to one; asked once, when the maps are first wanted
    if (state !== 'ok') return;
    campaignFolders(store.vault).then(f => { window.__vdmMaps = { ...window.__vdmMaps, campaigns: f.map(x => x.name) }; if (frame.current) frame.current.contentWindow.postMessage({ vdm: 'campaigns' }, location.origin); }).catch(() => {});
  }, [state === 'ok']);
  useEffect(() => {
    const hear = e => {
      const m = e.data && e.data.dmatlas; if (!m || e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow) return;
      if (m.at) { keep(store.name, m.at === 'map' ? String(m.url) : ''); cb.current.onAt(m.at); } else if (m.key) cb.current.onKey(m.key);
    };
    window.addEventListener('message', hear); return () => window.removeEventListener('message', hear);
  }, [store]);
  useImperativeHandle(handle, () => ({
    list: () => { if (frame.current && atMap) frame.current.contentWindow.location.href = BASE; },
    focus: () => { if (frame.current) frame.current.contentWindow.focus(); },
  }), [atMap]);
  if (!state) return shown ? <div class="atlas"><p class="muted atlas-say">Opening…</p></div> : null;
  if (state !== 'ok') return shown ? (
    <main class="stage"><div class="sheet atlas-no" id="vdmMapsNo" role="status"><h1>Maps</h1><p>{SAY[state]}</p>
      <p class="btns">{state === 'sign' ? <button class="chip go" onClick={() => location.reload()}>Sign in</button> : <button class="chip go" onClick={look}>Try again</button>} {state === 'old' && <a class="chip" href={BASE} target="dmatlas">Open in its own window</a>}</p></div></main>
  ) : null;
  return <div class={'atlas' + (shown ? '' : left ? ' away left' : ' away') + (atMap ? ' map' : '')}><iframe id="vdmAtlasFrame" ref={frame} title="Maps" src={first.current} allow="fullscreen; autoplay; clipboard-write" /></div>;
}
