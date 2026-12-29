import { useEffect, useMemo, useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { Props } from './props.jsx';
import { ItemFinder, itemText } from './items.jsx';
import { LevelUp } from './levelup.jsx';
import { canLevel } from '../lib/levels.js';
import { itemFileName } from '../../../dmforge-v2/src/core/itemlib.js';
import { campaignNoteText, typeForCharacter } from '../../../dmforge-v2/src/core/libimport.js';

/* The Workshop and the Library: a list on the left, the note on a sheet on the right. */
export function ShelfPage({ shelf, toast, tabs, camp, go }) {
  const [, tick] = useState(0);
  useEffect(() => shelf.subscribe(() => tick(x => x + 1)), [shelf]);
  const [q, setQ] = useState('');
  const [path, setPath] = useState('');
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const def = shelf.def;
  const list = shelf.all().filter(n => !q || n.name.toLowerCase().includes(q.toLowerCase()));
  const note = shelf.note(path) || shelf.all()[0];
  const make = async e => { e.preventDefault(); if (!name.trim()) return; try { const n = await shelf.create(def.type, name.trim()); setName(''); setMaking(false); if (n) setPath(n.path); } catch (err) { toast(err.readOnly ? 'Turn editing on first.' : 'Could not make it: ' + err.message); } };
  const archive = async n => {
    try { const old = await shelf.archive(n.path); if (old == null) return; setPath(''); toast('Archived “' + n.name + '”.', { label: 'Undo', run: async () => { await shelf.save(n.path, old); setPath(n.path); } }); }
    catch (e) { toast(e.readOnly ? 'Turn editing on first.' : 'Could not archive: ' + e.message); }
  };
  const [doing, setDoing] = useState('');
  const keep = async it => { const name = itemFileName(it), was = shelf.byName(name); if (was) { setPath(was.path); setDoing(''); toast('“' + name + '” is in the library already.'); return; } try { const n = await shelf.create('item', name, itemText(it)); setDoing(''); setPath(n.path); toast('Kept “' + n.name + '”.'); } catch (e) { toast(e.readOnly ? 'Turn editing on first.' : 'Could not keep it: ' + e.message); } };
  const copy = async n => {
    const type = def.type === 'item' ? 'item' : typeForCharacter(n.fm), was = camp.byName(n.name);
    if (was) { toast('“' + n.name + '” is in ' + camp.name + ' already.', { label: 'Open', run: () => go('notes', was.path) }); return; }
    try { const m = await camp.create(type, n.name, campaignNoteText(n.text, type, n.name)); toast('Copied “' + n.name + '” into ' + camp.name + '.', { label: 'Open', run: () => go('notes', m.path) }); } catch (e) { toast(e.readOnly ? 'Turn editing on first.' : 'Could not copy it: ' + e.message); }
  };
  const status = n => (def.type === 'idea' ? (n.fm.status || 'spark') : n.fm.class ? n.fm.class + ' ' + (n.fm.level || '') : def.type === 'item' ? n.fm.rarity || '' : '');
  return (
    <>
      <aside class="side" aria-label={def.plural}>
        {tabs && <div class="kinds shelf-t" role="tablist">{tabs.map(([k, l, run]) => <button key={k} role="tab" id={'shelf-' + k} aria-selected={l === def.plural} class={'cap' + (l === def.plural ? ' on' : '')} onClick={run}>{l}</button>)}</div>}
        <div class="findrow"><input class="find" type="search" placeholder={'Search ' + def.plural.toLowerCase()} aria-label={'Search ' + def.plural.toLowerCase()} value={q} onInput={e => setQ(e.currentTarget.value)} />{shelf.editing && <button class="chip plus" id="vdmShelfNew" aria-label={'New ' + def.one.toLowerCase()} title={'New ' + def.one.toLowerCase()} onClick={() => setMaking(true)}>＋</button>}</div>
        {making && <form class="newrow" onSubmit={make}><input id="vdmShelfName" ref={el => el && !el._f && (el._f = 1, el.focus())} value={name} onInput={e => setName(e.currentTarget.value)} placeholder={def.one + ' name'} aria-label="Name" /><button class="chip go" id="vdmShelfGo" type="submit">Make</button></form>}
        <p class="shelfhint">{def.hint}</p>
        {def.type === 'item' && <button class="chipb go shelf-f" id="vdmFindItem" onClick={() => setDoing('find')}>Find or make one up</button>}
        <div class="list" data-shelf-list>
          {list.map(n => <button key={n.path} class={'row' + (note && n.path === note.path ? ' on' : '')} data-note={n.path} onClick={() => setPath(n.path)}>{n.name}{status(n) ? <small class="rowtag">{status(n)}</small> : null}</button>)}
          {!list.length && <p class="muted pad8">{shelf.all().length ? 'Nothing matches.' : 'Nothing here yet.' + (shelf.editing ? ' Press ＋ to start one.' : ' Turn editing on to start one.')}</p>}
        </div>
      </aside>
      <main class="stage">
        {note && (
          <article class="sheet" key={note.path}>
            <div class="titlerow"><h1 id="vdmTitle">{note.name}</h1><span class="tbtns">{def.type === 'character' && canLevel(note) && <button class="chip go" id="vdmLevel" onClick={() => (shelf.editing ? setDoing('level') : toast('Turn editing on first.'))}>Level up</button>}{def.type !== 'idea' && camp && <button class="chip" id="vdmCopyIn" title={'As a note in ' + camp.name} onClick={() => copy(note)}>Copy into the campaign</button>}{shelf.editing && <button class="chip" id="vdmArchive" onClick={() => archive(note)}>Archive</button>}</span></div>
            <Props note={note} store={shelf} defs={def.defs} />
            <Editor key={note.path} note={note} store={shelf} toast={toast} onOpen={n => { const m = shelf.byName(n); if (m) setPath(m.path); }} />
          </article>
        )}
      </main>
      {doing === 'level' && note && <LevelUp note={note} shelf={shelf} toast={toast} onClose={() => setDoing('')} />}
      {doing === 'find' && <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) setDoing(''); }} onKeyDown={e => { if (e.key === 'Escape') setDoing(''); }}><div class="modal finder" role="dialog" aria-label="Find a magic item"><h2>Magic items</h2><ItemFinder use={[{ label: 'Keep it in the library', go: true, run: keep }]} /><div class="mrow"><button class="chip" onClick={() => setDoing('')}>Close</button></div></div></div>}
    </>
  );
}
