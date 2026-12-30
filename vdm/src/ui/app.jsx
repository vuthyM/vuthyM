import { linkedNote, linkDone, inCampaign } from '../lib/link.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { Planner } from './planner.jsx';
import { playersOf } from './panels.jsx';
import { Home } from './home.jsx';
import { ShelfPage } from './shelf.jsx';
import { openShelf } from '../lib/shelf.js';
import { Props } from './props.jsx';
import { PlayersSide } from './players.jsx';
import { Secrets, Maps, NewNote, FoldersDialog } from './special.jsx';
import { QuickFind } from './quickfind.jsx';
import { Dock } from './dock.jsx';
import { slideAway } from './carousel.js';
import { startEmbers, startLight, settle } from './fx.js';
import { Wiki } from './wiki.jsx';
import { createCombatStore } from '../lib/combatx.js';
import { createFightKeeper } from '../lib/fightkeep.js';
import { party } from '../lib/party.js';
import { deviceId } from '../../../dmforge-v2/src/core/vault.js';
import { createTableLink } from '../lib/tablelink.js';
import { stillToSave } from '../lib/together.js';
import { MapsPage } from './maps.jsx';
import { setOwn } from '../lib/monsterbook.js';
import { atlasMaps, mapOfNote, warmMaps } from '../lib/atlasmaps.js';
import { OnMaps } from './mapcard.jsx';
import { TYPE_LABEL } from '../lib/store.js';
import { ClocksPage } from './clocks.jsx';
import { Older, Archived } from './older.jsx';
import { ServerDialog, useServer, needsLook, canAsk } from './server.jsx';

const ORDER = ['session', 'plot', 'npc', 'player', 'location', 'faction', 'item', 'map', 'other'];
const KINDS = [['npc', 'NPC'], ['location', 'Location'], ['plot', 'Plot thread'], ['faction', 'Faction'], ['item', 'Item'], ['player', 'Player'], ['session', 'Session']];

const MODES = [['home', 'Home', 'home'], ['planner', 'Planner', 'planner'], ['notes', 'Notes', 'notes'], ['workshop', 'Workshop', 'workshop'], ['library', 'Library', 'library'], ['wiki', 'Wiki', 'wiki']];
const MAPS = ['maps', 'Maps', 'maps'];   // DMAtlas, only on a server that has it
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };
const combat = createCombatStore();
const server = () => { const i = window.__DMF_SERVER__; return i && i.hosted ? i : null; };
const keeper = createFightKeeper(combat, { party, device: deviceId(), call: typeof window !== 'undefined' && server() ? async (method, query, body) => { const r = await fetch('/api/fight?' + query + '&device=' + encodeURIComponent(deviceId()), { method, credentials: 'same-origin', keepalive: !!body && JSON.stringify(body).length < 60000, headers: { 'X-DMF-Token': server().token || '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) }; } : null });
combat.take_ = () => keeper.take();
let keeping = false, tellNow = () => {};
const table = createTableLink(combat, { party });   // the fight and the tokens on the DMAtlas maps

export function App({ store, onSwitch }) {
  const [, tick] = useState(0);
  useMemo(() => { keeper.open((store.vaultName && !server() ? store.vaultName + '|' : '') + store.name); }, [store.name]);                    // every campaign has its own fight
  setOwn(store.index); const storeNow = useRef(); storeNow.current = store;
  const hosted = !!(window.__DMF_SERVER__ && window.__DMF_SERVER__.hosted), maps = hosted && (table.on || (!table.missing && lsGet('vdm:maps', '') === '1'));
  const modes = useMemo(() => (maps ? [MODES[0], MODES[1], MAPS, ...MODES.slice(2)] : MODES), [maps]);
  const [mode, setMode] = useState(() => (modes.some(m => m[0] === lsGet('vdm:mode', '')) ? lsGet('vdm:mode', '') : 'home'));
  const [finding, setFinding] = useState(false);
  const [listing, setListing] = useState(false);
  const [mapAt, setMapAt] = useState(''), atlas = useRef(), now = useRef({}), from = useRef('');
  const [sessionPath, setSessionPath] = useState('');
  const [recent, setRecent] = useState(() => { try { return JSON.parse(lsGet('vdm:recent', '[]')); } catch (e) { return []; } });
  const [wikiPath, setWikiPath] = useState('');
  const step = (m, dir) => { if (m !== mode) { slideAway(dir || (modes.findIndex(x => x[0] === m) > modes.findIndex(x => x[0] === mode) ? 1 : -1)); from.current = mode; } setMode(m); lsSet('vdm:mode', m); };
  const go = (m, p, dir) => {
    if (m === 'maps' && mode === 'maps') { if (atlas.current) atlas.current.list(); return; }   // from a map to all of them
    if (m !== mode) try { history.pushState({ vdm: m }, ''); } catch (e) { /* a page without an address */ }
    step(m, dir); now.current.arrow = !!dir;
    if (p) { if (m === 'planner') setSessionPath(p); else if (m === 'wiki') setWikiPath(p); else setPath(p); }
  };
  /* a session begins: its map opens, with the fight, the party and its notes beside it */
  const start = async note => {
    if (note) setSessionPath(note.path);
    const all = await atlasMaps(), m = mapOfNote(note, all);
    if (atlas.current) atlas.current.start(m ? m.id : ''); if (mode !== 'maps') go('maps');
    if (!m) toast(note && note.fm && note.fm.map ? 'The map “' + note.fm.map + '” is not there any more. Pick another in the Planner.' : 'This session has no map yet. Open one, and press Use this map under Notes.');
  };
  /* a map, from the finder, a note or the wiki: at a room or a pin if one is named */
  const showMap = (id, at) => { setFinding(false); if (mode !== 'maps') go('maps'); if (atlas.current) atlas.current.see(id, at); };
  now.current.showMap = showMap;
  useEffect(() => { const f = e => now.current.showMap(e.detail.id, e.detail.at); window.addEventListener('vdm:map', f); return () => window.removeEventListener('vdm:map', f); }, []);
  Object.assign(now.current, { mode, step, modes });
  useEffect(() => { // Back and Forward go from page to page; on the Maps page they also go between the maps, because the browser keeps both in one row
    try { history.replaceState({ vdm: mode }, ''); } catch (e) { /* a page without an address */ }
    const back = e => { const m = e.state && e.state.vdm; if (m && m !== now.current.mode && now.current.modes.some(x => x[0] === m)) { now.current.arrow = false; now.current.step(m); } };
    window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => { if (table.on) lsSet('vdm:maps', '1'); else if (table.missing) { lsSet('vdm:maps', ''); if (mode === 'maps') step('home'); } }, [table.on, table.missing]);
  useEffect(() => { if (!table.on || mode === 'maps') return; const t = setTimeout(warmMaps, 4000); return () => clearTimeout(t); }, [table.on, mode === 'maps']);
  useLayoutEffect(() => { if (mode === 'maps' && !finding && !now.current.arrow && atlas.current) atlas.current.focus(); }, [mode, mapAt, finding]);   // the map's own keys work at once; coming by arrow key, the arrows go on to the next page
  useEffect(() => store.subscribe(() => tick(x => x + 1)), [store]);
  useEffect(() => (store.follow ? store.follow() : undefined), [store]);       // what is written on another device shows here within seconds
  useEffect(() => { const k = e => { if (stillToSave()) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', k); return () => window.removeEventListener('beforeunload', k); }, []);
  const notes = store.all().filter(n => n.type !== 'root');
  const first = store.byType('session')[0] || notes[0] || store.all()[0];
  const [path, setPath] = useState(first && first.path);
  const [q, setQ] = useState('');
  const [rowLim, setRowLim] = useState(70);   // the first rows of the notes list are drawn at once, the rest a moment later (a big vault otherwise delays the page slide)
  useEffect(() => { if (mode !== 'notes') { setRowLim(70); return undefined; } if (rowLim >= 1e9) return undefined; const t = setTimeout(() => setRowLim(1e9), 500); return () => clearTimeout(t); }, [mode, rowLim]);
  const [special, setSpecial] = useState('');
  const [making, setMaking] = useState(false);
  const [showing, setShowing] = useState(false);
  const [older, setOlder] = useState(''), [srvOpen, setSrvOpen] = useState(false), [srv, askSrv] = useServer(store), [libTab, setLibTab] = useState('library');
  const [sorting, setSorting] = useState(false);
  const [shelves, setShelves] = useState({});
  const shelf = mode === 'library' ? libTab : mode;      // the Library has two: characters and items
  useEffect(() => { if ((mode === 'workshop' || mode === 'library') && !shelves[shelf]) openShelf(store.vault, shelf, store).then(sh => setShelves(x => ({ ...x, [shelf]: sh }))).catch(() => {}); }, [shelf, store]);
  useEffect(() => { const k = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinding(f => !f); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const embers = useRef(), light = useRef(), bgfx = useRef();
  useEffect(() => { const a = startEmbers(embers.current), b = startLight(light.current, bgfx.current); return () => { a(); b(); }; }, []);
  useLayoutEffect(() => { settle(); }, [mode, sessionPath, wikiPath, mode === 'notes' ? path : '', mode === 'notes' ? special : '']);
  const [toastMsg, setToast] = useState(null);
  const note = store.note(path);
  useEffect(() => { if (!path) return; const r = [{ path, at: Date.now() }, ...recent.filter(x => x.path !== path)].slice(0, 8); setRecent(r); lsSet('vdm:recent', JSON.stringify(r)); }, [path]);
  const toastT = useRef(0);      // one timer for all of them, or an older message's timer takes a newer one away early
  const toast = (msg, action) => { setToast({ msg, action }); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), action ? 8000 : 6000); };
  useEffect(() => { const info = window.__DMF_SERVER__; if (info && info.hosted) { table.player = name => playersOf(storeNow.current).find(p => p.name.toLowerCase() === name.toLowerCase()); table.players = () => playersOf(storeNow.current); table.camp = () => storeNow.current.name; table.start(m => { if (!document.querySelector('.beside')) toast(m); }); } return table.subscribe(() => tick(x => x + 1)); }, []);
  useEffect(() => party.subscribe(() => tick(x => x + 1)), []);
  useEffect(() => { tellNow = toast; if (!keeping) { keeping = true; combat.tell(m => tellNow(m)); keeper.start(m => tellNow(m)); } }, []);
  const open = name => {
    const n = store.byName(name);
    if (n) setPath(n.path);
    else toast('There is no note called “' + name + '” yet.', { label: 'Make it', run: async () => { const m = await store.create('npc', name); if (m) setPath(m.path); setToast(null); } });
  };
  useEffect(() => { // a link to a note (lib/link.js), when the page opens and while it is open
    const follow = () => {
      const p = linkedNote(); if (!p || !inCampaign(p, store.name)) return;
      linkDone({ vdm: now.current.mode });
      if (store.note(p)) { setSpecial(''); go('notes', p); } else toast('The note “' + p.split('/').pop().replace(/\.md$/, '') + '” is not there any more. It may have been moved or renamed.');
    };
    follow(); window.addEventListener('hashchange', follow); return () => window.removeEventListener('hashchange', follow);
  }, [store]);
  const archive = async n => {
    try { const old = await store.archive(n.path); if (old == null) return; const next = store.byType(n.type)[0] || store.all()[0]; setPath(next ? next.path : ''); toast('Archived “' + n.name + '”. It is in the vault\'s trash.', { label: 'Undo', run: async () => { await store.save(n.path, old); setPath(n.path); setToast(null); } }); }
    catch (e) { toast(e.readOnly ? 'Turn editing on first.' : 'Could not archive: ' + e.message); }
  };
  const groups = useMemo(() => {
    const k = q.trim().toLowerCase();
    const kinds = [...ORDER.filter(t => t !== 'other'), ...[...new Set(notes.map(n => n.type))].filter(t => !ORDER.includes(t)).sort(), 'other'];
    return kinds.map(t => [t, notes.filter(n => n.type === t && (!k || n.name.toLowerCase().includes(k)))]).filter(g => g[1].length);
  }, [notes.length, q, store.index]);
  const lists = mode === 'notes' || mode === 'workshop' || mode === 'library';       // these have a list at the side; on a narrow screen it opens over the page
  useEffect(() => { setListing(false); }, [mode]);
  useEffect(() => { if (!listing) return; const k = e => { if (e.key === 'Escape') setListing(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [listing]);
  return (
    <div class={'frame m-' + mode + (mode === 'maps' && mapAt === 'map' ? ' inmap' : '') + (lists && listing ? ' listing' : '')} onClick={e => { if (listing && (e.target.closest('.side .row,.side #vdmShelfGo') || e.target.closest('.stage'))) setListing(false); }}>
      <div class="fx bgfx" ref={bgfx} aria-hidden="true" />
      <div class="fx embers" ref={embers} aria-hidden="true" />
      <div class="fx clight" ref={light} aria-hidden="true" />
      <header class="top">
        <div class="topl"><span class="chip camp" id="vdmCamp" title={store.vaultName}>{store.name}</span>
        {onSwitch && <button class="chip" id="vdmSwitch" onClick={onSwitch}>Switch</button>}
        {lists && <button class={'chip listbtn' + (listing ? ' go' : '')} id="vdmList" aria-expanded={listing} onClick={() => setListing(v => !v)}>List</button>}
        {!store.editing && <button class="chip warn" id="vdmEditOn" onClick={() => store.setEditing(true)} title="vdm opens a vault read-only. Turn editing on to save changes. The first version of each note is kept in a .vdm-backup folder.">Read-only<span class="wide"> · Turn editing on</span></button>}
        {mode === 'notes' && note && <span class="chip on" title={note.rel}>{note.name}</span>}</div>
        <Dock modes={modes} mode={mode} go={go} hint={mode === 'maps' && mapAt === 'map' ? 'Back to all maps' : ''} />
        <div class="topr">{mode === 'maps' && <a class="chip" id="vdmAtlas" href={'/dmatlas/?campaign=' + encodeURIComponent(store.name)} target="dmatlas" title="The maps in a window of their own, for a second screen">Own window</a>}{canAsk(store) ? <button class={'chip muted' + (needsLook(srv) ? ' look' : '')} id="vdmVersion" title={needsLook(srv) || 'Version, updates and backups'} onClick={() => setSrvOpen(true)}>vdm {__VDM_VERSION__}</button> : <span class="chip muted">vdm {__VDM_VERSION__}</span>}</div>
      </header>
      {maps && <MapsPage store={store} shown={mode === 'maps'} left={from.current === 'maps'} atMap={mapAt === 'map'} handle={atlas} combat={combat} toast={toast} sessionPath={sessionPath} setSessionPath={setSessionPath} go={go} onAt={setMapAt} onKey={k => { if (k === 'find') setFinding(f => !f); else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); }} />}
      {mode === 'home' && <main class="stage"><Home server={canAsk(store) ? { look: needsLook(srv), open: () => setSrvOpen(true) } : null} store={store} recent={recent} go={go} toast={toast} start={maps ? start : null} /></main>}
      {mode === 'planner' && <main class="stage wide"><Planner start={maps ? start : null} onSort={() => setSorting(true)} store={store} combat={combat} sessionPath={sessionPath} setSessionPath={setSessionPath} toast={toast} onOpen={name => { const n = store.byName(name); if (n) go('notes', n.path); else open(name); }} onClocks={() => { setSpecial('clocks'); go('notes'); }} go={go} /></main>}
      {mode === 'wiki' && <Wiki store={store} target={wikiPath} />}
      {(mode === 'workshop' || mode === 'library') && (shelves[shelf] ? <ShelfPage key={shelf} shelf={shelves[shelf]} toast={toast} camp={store} go={(m, p) => { setSpecial(''); go(m, p); }} tabs={mode === 'library' ? [['library', 'Characters', () => setLibTab('library')], ['items', 'Items', () => setLibTab('items')]] : null} /> : <main class="stage"><p class="muted" style="padding:20px">Opening…</p></main>)}
      {mode === 'notes' && <>
        <aside class="side" aria-label="Notes">
          <div class="findrow"><input class="find" type="search" placeholder="Search notes" aria-label="Search notes" value={q} onInput={e => setQ(e.currentTarget.value)} />{store.editing && <button class="chip plus" id="vdmNew" aria-label="New note" title="New note" onClick={() => setMaking(true)}>＋</button>}</div>
          <div class="spec"><button class="row" id="vdmSort" onClick={() => setSorting(true)} title="Tell vdm what each folder holds">Sort folders…</button><button class={'row' + (special === 'secrets' ? ' on' : '')} id="vdmSpecSecrets" onClick={() => setSpecial('secrets')}>Secrets</button><button class={'row' + (special === 'clocks' ? ' on' : '')} id="vdmSpecClocks" onClick={() => setSpecial('clocks')}>Clocks and factions</button><button class={'row' + (special === 'maps' ? ' on' : '')} id="vdmSpecMaps" onClick={() => setSpecial('maps')}>Map pictures</button>{canAsk(store) && <button class="row" id="vdmArchivedOpen" onClick={() => setOlder('archived')}>Archived notes…</button>}</div>
          <div class="list">
            {(() => { let left = q.trim() ? 1e9 : rowLim; return groups.map(([t, list]) => { const part = left > 0 ? list.slice(0, left) : []; left -= list.length; return [t, part]; }).filter(g => g[1].length); })().map(([t, list]) => (
              <section key={t}>
                <h4>{TYPE_LABEL[t].plural}</h4>
                {list.map(n => <button key={n.path} class={'row' + (n.path === path ? ' on' : '')} data-note={n.path} onClick={() => { setSpecial(''); setPath(n.path); }}>{n.name}</button>)}
              </section>
            ))}
          </div>
        </aside>
        <main class="stage">
          {special === 'secrets' && <Secrets store={store} toast={toast} onOpen={name => { setSpecial(''); open(name); }} />}
          {special === 'maps' && <Maps store={store} />}
          {special === 'clocks' && <ClocksPage store={store} toast={toast} onOpen={name => { setSpecial(''); open(name); }} />}
          {!special && note && (
            <article class="sheet" key={note.path}>
              <div class="titlerow"><h1 id="vdmTitle">{note.name}</h1><span class="tbtns"><button class="chip" id="vdmWikiOpen" title="Read this note as a wiki page" onClick={() => go('wiki', note.path)}>Wiki</button><button class="chip" id="vdmPlayers" title="Show this note to the table, with your secrets taken out" onClick={() => setShowing(true)}>Players' side</button>{canAsk(store) && <button class="chip" id="vdmOlderOpen" title="Every earlier version of this note, kept by the server" onClick={() => setOlder('note')}>Earlier</button>}{store.editing && <button class="chip" id="vdmArchive" title="Move this note to the vault's trash" onClick={() => archive(note)}>Archive</button>}</span></div>
              <Props note={note} store={store} />
              <Editor key={note.path} note={note} store={store} toast={toast} onOpen={open} />
              <OnMaps note={note} campaign={store.name} />
              {store.backlinks(note).length > 0 && <section class="back" aria-label="Mentioned in"><h3>Mentioned in</h3>{store.backlinks(note).map(b => <button key={b.path} class="lead" data-back={b.path} onClick={() => setPath(b.path)}><span>{b.name}</span><i aria-hidden="true" /><em>{TYPE_LABEL[b.type].one}</em></button>)}</section>}
            </article>
          )}
        </main>
      </>}
      {sorting && <FoldersDialog store={store} onClose={() => setSorting(false)} />}
      {making && <NewNote store={store} kinds={KINDS} onCancel={() => setMaking(false)} onDone={n => { setMaking(false); if (n) { setSpecial(''); setPath(n.path); } }} />}
      {older === 'note' && note && <Older note={note} store={store} toast={toast} onClose={() => setOlder('')} />}
      {older === 'archived' && <Archived store={store} toast={toast} onClose={() => setOlder('')} onOpen={p => { setSpecial(''); go('notes', p); }} />}
      {srvOpen && <ServerDialog store={store} info={srv} ask={askSrv} toast={toast} onClose={() => setSrvOpen(false)} />}
      {showing && note && <PlayersSide note={note} store={store} onClose={() => setShowing(false)} />}
      {finding && <QuickFind store={store} maps={maps} showMap={showMap} onClose={() => setFinding(false)} open={what => { setFinding(false); if (what === 'server') setSrvOpen(true); else if (what === 'items') { setLibTab('items'); go('library'); } else { setSpecial(what); go('notes'); } }} go={(m, p) => { setFinding(false); setSpecial(''); if (m === 'library') setLibTab('library'); go(m, p); }} />}
      {toastMsg && <div class="toast" role="status"><span>{toastMsg.msg}</span>{toastMsg.action && <button onClick={() => { const { run } = toastMsg.action; setToast(null); run(); }}>{toastMsg.action.label}</button>}</div>}
    </div>
  );
}
