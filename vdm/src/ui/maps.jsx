import { eyesFor } from '../lib/eyes.js';
import { playersOf, useSrd } from './panels.jsx';
import { useEffect, useImperativeHandle, useRef, useState } from 'preact/hooks';
import { campaignFolders } from '../lib/store.js';
import { Beside } from './beside.jsx';
import { noteForPlace, noteForRooms } from '../lib/mapnotes.js';
import { atlasPlaces } from '../lib/atlasmaps.js';

/* The Maps page: DMAtlas (a program of its own on the same server, at /dmatlas/) shown in vdm's window. It is opened the first time you come here and then stays as it was
   while you are on other pages, so sound goes on and Undo is still there when you come back. DMAtlas says whether it shows the list of maps or a map, passes on the keys that
   are vdm's, and on a map says what stands there: { dmatlas: { at: 'list' | 'map', url } }, { dmatlas: { key } }, { dmatlas: { tokens, picked, place } }, { dmatlas: { panel } }, { dmatlas: { hit } } (who a spell catches), and what is
   wanted of a room's or a pin's note: { dmatlas: { open: 'note' | 'make' } }, { dmatlas: { makeAll: { name, rooms } } }.
   It reads which campaign is open, and which there are, from window.__vdmMaps. On a map the session can stand beside it (beside.jsx). */
const BASE = '/dmatlas/', AT = 'vdm:maps:at', NONE = { tokens: [], picked: '', place: null };
const kept = name => { try { const u = sessionStorage.getItem(AT + '|' + name) || ''; return idOf(u) ? 'editor.html?id=' + idOf(u) : ''; } catch (e) { return ''; } };
const keep = (name, u) => { try { sessionStorage.setItem(AT + '|' + name, u); } catch (e) { /* storage off */ } };
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };
const idOf = u => (/[?&]id=([\w-]+)/.exec(u || '') || [])[1] || '';
const SAY = {
  old: 'DMAtlas on the server is still an older version, which cannot be shown in here. It updates itself within a few minutes.',
  sign: 'The server wants you to sign in again.',
  away: 'The maps cannot be reached just now.',
};

export function MapsPage({ store, shown, left, atMap, onAt, onKey, handle, combat, toast, sessionPath, setSessionPath, go }) {
  const [state, setState] = useState('');            // '' not opened yet, 'ok', or a key of SAY
  const frame = useRef(), asking = useRef(false), cb = useRef({}); cb.current = { onAt, onKey };
  const first = useRef(''); if (!first.current) first.current = BASE + kept(store.name);   // where the frame begins; from then on it finds its own way (a changed address here would load the map again)
  const [url, setUrl] = useState(''), [there, setThere] = useState(NONE);
  const [open, setOpen0] = useState(() => lsGet('vdm:beside', '') === '1' || !!(combat.get() || combat.away)), [tab, setTab0] = useState(() => lsGet('vdm:beside:tab', 'fight'));
  const setOpen = v => { setOpen0(v); lsSet('vdm:beside', v ? '1' : ''); }, setTab = t => { setTab0(t); lsSet('vdm:beside:tab', t); };
  const [fighting, setFighting] = useState(!!(combat.get() || combat.away));
  useEffect(() => combat.subscribe(() => setFighting(!!(combat.get() || combat.away))), [combat]);
  const send = m => {
    if (frame.current) frame.current.contentWindow.postMessage(m, location.origin);
    if (m.vdm === 'notes') for (const ms of [1300, 3600]) setTimeout(() => atlasPlaces({ fresh: true }), ms);   // the map saves itself within a few seconds: the notes and the finder hear of it
  };
  const beside = atMap && open, hits = useRef(0), [hit, setHit] = useState(null);      // who a spell caught on the map, until it is dealt or put away
  const now = useRef({}); Object.assign(now.current, { url, open, beside, tab, fighting });
  const tell = () => { const n = now.current; send({ vdm: 'panel', open: n.beside, tab: n.tab, fight: n.fighting }); };
  useEffect(tell, [beside, tab, fighting, there === NONE]);
  /* how far each hero sees follows their note: said again when a hero comes onto the map or a note changes */
  const monsters = useSrd(), eyes = atMap && there.tokens.length ? JSON.stringify(eyesFor(there.tokens, playersOf(store), monsters)) : '';
  useEffect(() => { if (eyes && eyes !== '[]') send({ vdm: 'eyes', list: JSON.parse(eyes) }); }, [eyes, url]);
  const [nudge, setNudge] = useState(0), show = () => { setOpen(true); setNudge(n => n + 1); };
  /* notes for the rooms and pins of a map: made here, linked there */
  const can = again => { if (!store.editing) toast('vdm is read-only here, so it cannot make notes.', { label: 'Turn editing on', run: () => { store.setEditing(true); toast('Editing is on.'); again(); } }); return store.editing; };
  const link = list => send({ vdm: 'notes', list });
  const make = async p => {
    if (!p || !can(() => make(p))) return; show();
    try { const n = await noteForPlace(store, p); if (n) link([{ at: p.id, path: n.path }]); } catch (e) { toast('Could not make the note: ' + e.message); }
  };
  const makeAll = async all => {
    if (!can(() => makeAll(all))) return;
    try { const { note, list } = await noteForRooms(store, all); link(list); setOpen(true); toast('“' + note.name + '” has a part for ' + (list.length === 1 ? 'the room.' : 'each of the ' + list.length + ' rooms.'), { label: 'Open', run: () => go('notes', note.path) }); } catch (e) { toast('Could not make the note: ' + e.message); }
  };
  now.current.there = there; now.current.make = make; now.current.makeAll = makeAll; now.current.show = show;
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
    campaignFolders(store.vault).then(f => { window.__vdmMaps = { ...window.__vdmMaps, campaigns: f.map(x => x.name) }; send({ vdm: 'campaigns' }); }).catch(() => {});
  }, [state === 'ok']);
  useEffect(() => {
    const hear = e => {
      const m = e.data && e.data.dmatlas; if (!m || e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow) return;
      if (m.at) { keep(store.name, m.at === 'map' ? String(m.url) : ''); setUrl(m.at === 'map' ? String(m.url) : ''); setThere(NONE); cb.current.onAt(m.at); }
      else if (m.tokens) setThere({ tokens: m.tokens, picked: m.picked || '', place: m.place || null });
      else if (m.open === 'make') now.current.make(now.current.there.place);
      else if (m.open) now.current.show();
      else if (m.makeAll) now.current.makeAll(m.makeAll);
      else if (Array.isArray(m.hit)) { setOpen(true); setTab('fight'); setHit({ n: ++hits.current, tokens: m.hit.map(String), done: () => setHit(null) }); }
      else if (m.panel) setOpen(!now.current.open);
      else if (m.key) cb.current.onKey(m.key);
    };
    window.addEventListener('message', hear); return () => window.removeEventListener('message', hear);
  }, [store]);
  useImperativeHandle(handle, () => ({
    list: () => { if (frame.current && atMap) frame.current.contentWindow.location.href = BASE; },
    focus: () => { if (frame.current) frame.current.contentWindow.focus(); },
    /* a map by its id, with the session beside it */
    start: id => {
      setOpen(true); setTab(combat.get() || combat.away ? 'fight' : 'notes'); if (!id) return;
      const to = 'editor.html?id=' + id;
      if (!frame.current) first.current = BASE + to; else if (idOf(now.current.url) !== id) frame.current.contentWindow.location.href = BASE + to;
    },
    /* a map as it was, at one of its rooms or pins if one is named */
    see: (id, at) => {
      const to = 'editor.html?id=' + id + (at ? '&at=' + at : '');
      if (!frame.current) first.current = BASE + to; else if (idOf(now.current.url) !== id) frame.current.contentWindow.location.href = BASE + to; else if (at) send({ vdm: 'see', at });
    },
  }), [atMap]);
  if (!state) return shown ? <div class="atlas"><p class="muted atlas-say">Opening…</p></div> : null;
  if (state !== 'ok') return shown ? (
    <main class="stage"><div class="sheet atlas-no" id="vdmMapsNo" role="status"><h1>Maps</h1><p>{SAY[state]}</p>
      <p class="btns">{state === 'sign' ? <button class="chip go" onClick={() => location.reload()}>Sign in</button> : <button class="chip go" onClick={look}>Try again</button>} {state === 'old' && <a class="chip" href={BASE} target="dmatlas">Open in its own window</a>}</p></div></main>
  ) : null;
  return <div class={'atlas' + (shown ? '' : left ? ' away left' : ' away') + (atMap ? ' map' : '') + (beside ? ' two' : '')}>
    <iframe id="vdmAtlasFrame" ref={frame} title="Maps" src={first.current} allow="fullscreen; autoplay; clipboard-write" />
    {beside && shown && <Beside store={store} combat={combat} toast={toast} nudge={nudge} talk={{ ...there, send, make, hit }} tab={tab} setTab={setTab} onClose={() => { setOpen(false); frame.current.contentWindow.focus(); }} sessionPath={sessionPath} setSessionPath={setSessionPath} go={go} here={idOf(url)} />}
  </div>;
}
