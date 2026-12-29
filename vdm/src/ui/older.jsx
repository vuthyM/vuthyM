import { useEffect, useMemo, useState } from 'preact/hooks';
import { renderBlock } from '../lib/render.js';
import { splitFrontmatter } from '../../../dmforge-v2/src/core/frontmatter.js';
import { agoText } from '../../../dmforge-v2/src/core/serverinfo.js';

/* What the server keeps of a note: every earlier version, and the notes that were archived. (A folder on a computer has neither: there the first version of a day is in .vdm-backup.) */
const Box = ({ label, id, onClose, children }) => <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}><div class="modal wide older" role="dialog" aria-label={label} id={id} tabIndex={-1} ref={el => el && !el._f && (el._f = 1, el.focus())}>{children}</div></div>;
const when = ms => new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Older({ note, store, toast, onClose }) {
  const [list, setList] = useState(null), [sel, setSel] = useState(null), [text, setText] = useState(''), [err, setErr] = useState('');
  useEffect(() => { let on = true; store.vault.history(note.path).then(l => { if (!on) return; const v = l.filter(x => x.action !== 'trash' && x.size != null); setList(v); setSel(v[1] || null); }).catch(e => { if (on) setErr(e.message); }); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; setText(''); if (sel) store.vault.versionText(note.path, sel.version).then(t => { if (on) setText(t); }).catch(e => { if (on) setErr(e.message); }); return () => { on = false; }; }, [sel]);
  const html = useMemo(() => (text ? renderBlock(splitFrontmatter(text).body, null) : ''), [text]);
  const back = async () => { const was = note.text; try { const now = await store.save(note.path, text); onClose(); toast('“' + note.name + '” is as it was ' + when(sel.mtime) + '.', { label: 'Undo', run: () => store.save(note.path, was, { from: now.text }).catch(e => toast('Could not save: ' + e.message)) }); } catch (e) { toast(e.readOnly ? 'Turn editing on first.' : 'Could not save: ' + e.message); } };
  return (
    <Box label={'Earlier versions of ' + note.name} id="vdmOlder" onClose={onClose}>
      <h2>Earlier versions</h2>
      {err && <p class="muted">{err}</p>}{!list && !err && <p class="muted">Asking the server…</p>}
      {list && list.length < 2 && <p class="muted">“{note.name}” has not been changed since it was made.</p>}
      {list && list.length > 1 && <div class="old-b">
        <div class="comp-list">{list.map((v, i) => <button key={v.seq} class={sel === v ? 'on' : ''} data-version={v.version} disabled={!i} onClick={() => setSel(v)}><span>{when(v.mtime)}</span><small>{i ? agoText(v.mtime) : 'now'}</small></button>)}</div>
        <div class="comp-r">{html ? <div class="statcard" dangerouslySetInnerHTML={{ __html: html }} /> : <p class="muted">{sel ? 'Opening…' : 'Pick one.'}</p>}</div></div>}
      <div class="mrow"><button class="chip" onClick={onClose}>Close</button>{sel && <button class="chip go" id="olderBack" disabled={!text} onClick={back}>Put this one back</button>}</div>
    </Box>
  );
}

export function Archived({ store, toast, onClose, onOpen }) {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const mine = p => p.startsWith('.trash/' + store.name + '/') && /\.md$/i.test(p);
  useEffect(() => { let on = true; store.vault.trashList().then(l => { if (on) setList(l.filter(x => mine(x.path))); }).catch(e => { if (on) setErr(e.message); }); return () => { on = false; }; }, []);
  const back = async x => { if (!store.editing) { toast('Turn editing on first.'); return; } try { const p = await store.vault.trashRestore(x.path); const n = await store.adopt(p); onClose(); toast('“' + n.name + '” is back.'); onOpen(n.path); } catch (e) { toast('Could not put it back: ' + e.message); } };
  return (
    <Box label="Archived notes" id="vdmArchived" onClose={onClose}>
      <h2>Archived notes</h2>
      {err && <p class="muted">{err}</p>}{!list && !err && <p class="muted">Asking the server…</p>}{list && !list.length && <p class="muted">Nothing has been archived in {store.name}.</p>}
      <div class="frows">{(list || []).map(x => <div class="frow" key={x.path + x.mtime} data-archived={x.path}><span class="fname"><b>{x.path.split('/').pop().replace(/\.md$/i, '')}</b><small>{x.path.split('/').slice(2, -1).join(' / ')}{x.mtime ? ' · ' + agoText(x.mtime) : ''}</small></span><button class="chipb" onClick={() => back(x)}>Put back</button></div>)}</div>
      <div class="mrow"><button class="chip" onClick={onClose}>Close</button></div>
    </Box>
  );
}
