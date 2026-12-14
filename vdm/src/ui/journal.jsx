import { useMemo, useState } from 'preact/hooks';
import { TYPE_LABEL } from '../lib/store.js';
import { renderBlock } from '../lib/render.js';
import { displayValue, fieldDefs, getField } from '../../../dmforge-v2/src/core/schema.js';
import './journal.css';

/* The Journal: your campaign as a book to read. Contents on the left page with dotted leaders, the note on the right, ribbons to narrow the
   contents to Story, World, Table or Reference. Reading only: to write, open the note in Notes. */
const GROUP = t => (t === 'session' || t === 'plot' ? 's' : t === 'player' ? 't' : t === 'item' || t === 'map' || t === 'other' ? 'r' : 'w');
const RIB = [['s', 'Story'], ['w', 'World'], ['t', 'Table'], ['r', 'Reference']];

export function Journal({ store, openNote }) {
  const [q, setQ] = useState('');
  const [rib, setRib] = useState('');
  const [pick, setPick] = useState(() => { try { return localStorage.getItem('vdm:journal') || ''; } catch (e) { return ''; } });
  const all = store.all().filter(n => n.type !== 'root').slice().sort((a, b) => a.name.localeCompare(b.name));
  const list = all.filter(n => (!rib || GROUP(n.type) === rib) && (!q || n.name.toLowerCase().includes(q.toLowerCase())));
  const note = store.note(pick) || store.byType('npc')[0] || all[0];
  const choose = n => { setPick(n.path); try { localStorage.setItem('vdm:journal', n.path); } catch (e) { /* storage off */ } };
  const html = useMemo(() => (note ? renderBlock(note.body, name => store.byName(name)) : ''), [note && note.path, note && note.body]);
  const props = note ? fieldDefs(note.type).map(f => [f.label, getField(note, f).value]).filter(x => x[1]) : [];
  const turn = e => { const wl = e.target.closest && e.target.closest('.wl'); if (!wl) return; e.preventDefault(); const n = store.byName(wl.dataset.wl); if (n) choose(n); };
  return (
    <div class="jr" id="vdmJournal">
      <div class="jr-spread">
        <section class="jr-page l" aria-label="Contents">
          <div class="jr-run"><span>Contents</span><em>{list.length} notes</em></div>
          <h1>Contents</h1>
          <input class="jr-find" type="search" placeholder="Find a note" aria-label="Find a note" value={q} onInput={e => setQ(e.currentTarget.value)} />
          <ul class="jr-toc">
            {list.map(n => <li key={n.path}><button class={note && n.path === note.path ? 'on' : ''} data-jnote={n.path} onClick={() => choose(n)}><span>{n.name}</span><i aria-hidden="true" /><em>{TYPE_LABEL[n.type].one}</em></button></li>)}
            {!list.length && <li class="jr-none">Nothing matches.</li>}
          </ul>
        </section>
        <section class="jr-page r" key={note ? note.path : 'none'} aria-label="Page">
          {note ? <>
            <div class="jr-run"><span>{note.name}</span><em>{TYPE_LABEL[note.type].one}</em></div>
            <h1 class="jr-title2">{note.name}</h1>
            {props.length > 0 && <div class="jr-props">{props.map(([k, v]) => <span key={k}><b>{k}</b>{displayValue(v)}</span>)}</div>}
            <div class="jr-body" onClick={turn} dangerouslySetInnerHTML={{ __html: html }} />
            <p class="jr-open"><button onClick={() => openNote(note.path)}>Open in Notes to edit</button></p>
          </> : <p>An empty book. Make a note and it appears here.</p>}
        </section>
      </div>
      <nav class="jr-ribbons" aria-label="Bookmarks">
        {RIB.map(([g, l]) => <button key={g} type="button" class={'jr-ribbon ' + g + (rib === g ? ' here' : '')} data-jribbon={g} aria-pressed={rib === g} onClick={() => setRib(rib === g ? '' : g)}>{l}</button>)}
      </nav>
    </div>
  );
}
