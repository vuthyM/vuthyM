import { useEffect, useMemo, useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { Planner } from './planner.jsx';
import { Home } from './home.jsx';
import { createCombatStore } from '../lib/combatx.js';
import { TYPE_LABEL } from '../lib/store.js';

const ORDER = ['session', 'plot', 'npc', 'player', 'location', 'faction', 'item', 'map', 'other'];
const fmChips = n => Object.entries(n.fm || {}).filter(([k, v]) => !['tags', 'tag', 'aliases', 'cssclasses'].includes(k) && v && typeof v !== 'object').slice(0, 6);

const MODES = [['home', 'Home'], ['planner', 'Planner'], ['notes', 'Notes']];
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage off */ } };
const combat = createCombatStore();

export function App({ store, onSwitch }) {
  const [, tick] = useState(0);
  const [mode, setMode] = useState(() => (MODES.some(m => m[0] === lsGet('vdm:mode', '')) ? lsGet('vdm:mode', '') : 'home'));
  const [sessionPath, setSessionPath] = useState('');
  const [recent, setRecent] = useState(() => { try { return JSON.parse(lsGet('vdm:recent', '[]')); } catch (e) { return []; } });
  const go = (m, p) => { setMode(m); lsSet('vdm:mode', m); if (p) { if (m === 'planner') setSessionPath(p); else setPath(p); } };
  useEffect(() => store.subscribe(() => tick(x => x + 1)), [store]);
  const notes = store.all().filter(n => n.type !== 'root');
  const first = store.byType('session')[0] || notes[0] || store.all()[0];
  const [path, setPath] = useState(first && first.path);
  const [q, setQ] = useState('');
  const [toastMsg, setToast] = useState(null);
  const note = store.note(path);
  useEffect(() => { if (!path) return; const r = [{ path, at: Date.now() }, ...recent.filter(x => x.path !== path)].slice(0, 8); setRecent(r); lsSet('vdm:recent', JSON.stringify(r)); }, [path]);
  const toast = (msg, action) => { setToast({ msg, action }); clearTimeout(toast.t); toast.t = setTimeout(() => setToast(null), 6000); };
  const open = name => {
    const n = store.byName(name);
    if (n) setPath(n.path);
    else toast('There is no note called “' + name + '” yet.', { label: 'Make it', run: async () => { const m = await store.create('npc', name); if (m) setPath(m.path); setToast(null); } });
  };
  const groups = useMemo(() => {
    const k = q.trim().toLowerCase();
    return ORDER.map(t => [t, notes.filter(n => n.type === t && (!k || n.name.toLowerCase().includes(k))).sort((a, b) => (t === 'session' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)))]).filter(g => g[1].length);
  }, [notes.length, q]);
  return (
    <div class={'frame m-' + mode}>
      <header class="top">
        <span class="chip camp" id="vdmCamp" title={store.vaultName}>{store.name}</span>
        {onSwitch && <button class="chip" id="vdmSwitch" onClick={onSwitch}>Switch</button>}
        {!store.editing && <button class="chip warn" id="vdmEditOn" onClick={() => store.setEditing(true)} title="vdm opens a vault read-only. Turn editing on to save changes. The first version of each note is kept in a .vdm-backup folder.">Read-only · Turn editing on</button>}
        {mode === 'notes' && note && <span class="chip on" title={note.rel}>{note.name}</span>}
        <span class="spacer" />
        <span class="chip muted">vdm {__VDM_VERSION__}</span>
      </header>
      {mode === 'home' && <main class="stage"><Home store={store} recent={recent} go={go} /></main>}
      {mode === 'planner' && <main class="stage wide"><Planner store={store} combat={combat} sessionPath={sessionPath} setSessionPath={setSessionPath} toast={toast} onOpen={name => { const n = store.byName(name); if (n) go('notes', n.path); else open(name); }} /></main>}
      {mode === 'notes' && <>
        <aside class="side" aria-label="Notes">
          <input class="find" type="search" placeholder="Search notes" aria-label="Search notes" value={q} onInput={e => setQ(e.currentTarget.value)} />
          <div class="list">
            {groups.map(([t, list]) => (
              <section key={t}>
                <h4>{TYPE_LABEL[t].plural}</h4>
                {list.map(n => <button key={n.path} class={'row' + (n.path === path ? ' on' : '')} data-note={n.path} onClick={() => setPath(n.path)}>{n.name}</button>)}
              </section>
            ))}
          </div>
        </aside>
        <main class="stage">
          {note && (
            <article class="sheet" key={note.path}>
              <h1 id="vdmTitle">{note.name}</h1>
              {fmChips(note).length > 0 && <div class="props">{fmChips(note).map(([k, v]) => <span key={k} class="prop"><b>{k}</b> {String(v).replace(/\[\[|\]\]/g, '')}</span>)}</div>}
              <Editor key={note.path} note={note} store={store} toast={toast} onOpen={open} />
            </article>
          )}
        </main>
      </>}
      <nav class="pill" aria-label="Where to work">
        {MODES.map(([m, l]) => <button key={m} id={'mode-' + m} class={mode === m ? 'on' : ''} aria-current={mode === m ? 'page' : undefined} onClick={() => go(m)}>{l}</button>)}
      </nav>
      {toastMsg && <div class="toast" role="status"><span>{toastMsg.msg}</span>{toastMsg.action && <button onClick={toastMsg.action.run}>{toastMsg.action.label}</button>}</div>}
    </div>
  );
}
