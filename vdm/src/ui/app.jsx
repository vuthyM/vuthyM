import { useEffect, useMemo, useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { TYPE_LABEL } from '../lib/store.js';

const ORDER = ['session', 'plot', 'npc', 'player', 'location', 'faction', 'item'];
const fmChips = n => Object.entries(n.fm || {}).filter(([k, v]) => !['tags', 'tag', 'aliases', 'cssclasses'].includes(k) && v && typeof v !== 'object').slice(0, 6);

export function App({ store }) {
  const [, tick] = useState(0);
  useEffect(() => store.subscribe(() => tick(x => x + 1)), [store]);
  const notes = store.all();
  const first = notes.filter(n => n.type === 'session').sort((a, b) => b.name.localeCompare(a.name))[0] || notes[0];
  const [path, setPath] = useState(first && first.path);
  const [q, setQ] = useState('');
  const [toastMsg, setToast] = useState(null);
  const note = store.notes.get(path);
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
    <div class="frame">
      <header class="top">
        <span class="chip camp">{store.name}</span>
        <span class="chip on" title={note && note.rel}>{note ? note.name : ''}</span>
        <span class="spacer" />
        <span class="chip muted">vdm {__VDM_VERSION__}</span>
      </header>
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
      {toastMsg && <div class="toast" role="status"><span>{toastMsg.msg}</span>{toastMsg.action && <button onClick={toastMsg.action.run}>{toastMsg.action.label}</button>}</div>}
    </div>
  );
}
