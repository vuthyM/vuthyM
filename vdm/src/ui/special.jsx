import { useEffect, useState } from 'preact/hooks';
import { secretsFrom, setRevealed, CLUES_WANTED, needsClues } from '../../../dmforge-v2/src/core/secrets.js';
import { splitFrontmatter } from '../../../dmforge-v2/src/core/frontmatter.js';

/* Secrets: what the players could learn and where they can find it, gathered from every session and plot thread. */
export function Secrets({ store, toast, onOpen }) {
  const groups = secretsFrom(store.index);
  const latest = store.byType('session')[0];
  const tick = async (g, it) => {
    const n = store.note(g.path); const t = setRevealed(n.text, it.raw, !it.done, latest ? latest.name : '');
    if (t == null) return;
    try { await store.save(g.path, t); } catch (e) { toast(e.readOnly ? 'Turn editing on to tick secrets.' : 'Could not save: ' + e.message); }
  };
  const open = groups.reduce((n, g) => n + g.items.filter(i => !i.done).length, 0);
  return (
    <article class="sheet" id="vdmSecrets">
      <h1>Secrets</h1>
      <p class="muted">{open} still hidden. A secret is a tick box under “Secrets and clues” in a session or plot thread. Tick it when the players learn it.</p>
      {!groups.length && <p class="muted">No secrets yet. In a session, use <b>/</b> then “Secret”, and write a line like <code>- [ ] The bells are in the vault — Old Tam's ledger; Calder's confession</code>.</p>}
      {groups.map(g => (
        <section key={g.path} class="sgroup">
          <h2><button class="linkb" onClick={() => onOpen(g.name)}>{g.name}</button></h2>
          {g.items.map(it => (
            <div key={it.raw} class={'secret' + (it.done ? ' done' : '')} data-secret>
              <input type="checkbox" checked={it.done} aria-label={'Revealed: ' + it.secret} onChange={() => tick(g, it)} />
              <div><b>{it.secret}</b>
                <div class="clues">{it.clues.map(c => <span key={c} class="clue">{c.replace(/\[\[|\]\]/g, '')}</span>)}{needsClues(it) && <span class="need">{it.clues.length}/{CLUES_WANTED} ways to find it</span>}{it.done && it.revealedIn && <span class="rev">revealed in {it.revealedIn}</span>}</div>
              </div>
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}

/* Maps: the pictures in the campaign folder */
export function Maps({ store }) {
  const imgs = store.images();
  const [sel, setSel] = useState(imgs[0] || '');
  const [url, setUrl] = useState('');
  const [zoom, setZoom] = useState(1);
  useEffect(() => { let u = ''; let dead = false; setZoom(1); if (sel) store.imageUrl(sel).then(x => { u = x; if (!dead) setUrl(x); }).catch(() => setUrl('')); return () => { dead = true; if (u) URL.revokeObjectURL(u); }; }, [sel]);
  return (
    <article class="sheet" id="vdmMaps">
      <h1>Map pictures</h1>
      {!imgs.length && <p class="muted">No pictures in this campaign yet. Put map images in the campaign's Maps folder.</p>}
      {imgs.length > 0 && <div class="mapbar">{imgs.map(p => <button key={p} class={'chip' + (p === sel ? ' on' : '')} data-map={p} onClick={() => setSel(p)}>{p.split('/').pop().replace(/\.[^.]+$/, '')}</button>)}<span class="spacer" /><button class="chip" onClick={() => setZoom(z => Math.max(.4, z - .25))} aria-label="Zoom out">−</button><button class="chip" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button><button class="chip" onClick={() => setZoom(z => Math.min(4, z + .25))} aria-label="Zoom in">+</button></div>}
      {url && <div class="mapview"><img src={url} alt={sel.split('/').pop()} style={{ width: (zoom * 100) + '%' }} /></div>}
    </article>
  );
}

/* the page for creating a note: its kind and its name */
export function NewNote({ store, onDone, onCancel, kinds }) {
  const [type, setType] = useState('npc');
  const [name, setName] = useState('');
  const go = async e => { e.preventDefault(); if (!name.trim()) return; const n = await store.create(type, name.trim()); onDone(n); };
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <form class="modal" onSubmit={go} role="dialog" aria-label="New note">
        <h2>New note</h2>
        <div class="kinds" role="radiogroup" aria-label="Kind of note">{kinds.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={type === k} class={'cap' + (type === k ? ' on' : '')} data-kind={k} onClick={() => setType(k)}>{l}</button>)}</div>
        <input id="vdmNewName" autofocus ref={el => el && !el._f && (el._f = 1, el.focus())} value={name} onInput={e => setName(e.currentTarget.value)} placeholder="Name" aria-label="Name" />
        <div class="mrow"><button type="button" class="chip" onClick={onCancel}>Cancel</button><button class="chip go" type="submit" id="vdmNewGo">Make it</button></div>
      </form>
    </div>
  );
}

/* Sort folders: which kind of note each folder of the campaign holds. vdm works it out from the names; here you can say so yourself. */
export const FOLDER_KINDS = [['session', 'Sessions'], ['player', 'Players'], ['npc', 'NPCs'], ['location', 'Locations'], ['plot', 'Plot threads'], ['faction', 'Factions'], ['item', 'Items'], ['map', 'Maps'], ['x:Bestiary', 'Bestiary'], ['other', 'Other notes']];
const nameOfKind = k => (FOLDER_KINDS.find(x => x[0] === k) || [k, k.startsWith('x:') ? k.slice(2) : k])[1];
export function FoldersDialog({ store, onClose }) {
  const [, tick] = useState(0);
  const folders = store.folders();
  const set = (f, k) => { store.setMapping(f, k); tick(x => x + 1); };
  const other = folders.filter(f => f.kind === 'other').reduce((n, f) => n + f.count, 0);
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal wide" role="dialog" aria-label="Sort folders" id="vdmFolders">
        <h2>Sort folders</h2>
        <p class="muted">Tell vdm what each folder of “{store.name}” holds. Nothing is moved or renamed in your vault; this only changes how vdm lists it.</p>
        <div class="frows">
          {folders.map(f => (
            <div class="frow" key={f.name} data-folder={f.name}>
              <span class="fname"><b>{f.name}</b><small>{f.count} note{f.count === 1 ? '' : 's'}{f.kind !== f.auto ? ' · you chose this' : f.kind === 'other' ? '' : ' · worked out from the name'}</small></span>
              <select aria-label={'What ' + f.name + ' holds'} value={f.kind} onChange={e => set(f.name, e.currentTarget.value)}>
                {FOLDER_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                {!FOLDER_KINDS.some(x => x[0] === f.kind) && <option value={f.kind}>{nameOfKind(f.kind)}</option>}
              </select>
            </div>
          ))}
          {!folders.length && <p class="muted">This campaign has no folders, only loose notes. vdm sorts those by their properties and names.</p>}
        </div>
        {other > 0 && <p class="muted small">{other} note{other === 1 ? ' is' : 's are'} still under “Other notes”.</p>}
        <div class="mrow"><button class="chip" id="vdmFoldersReset" onClick={() => { store.resetMapping(); tick(x => x + 1); }}>Start again</button><button class="chip go" id="vdmFoldersDone" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
