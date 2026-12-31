import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { parseBlocks, serializeBlocks, headingOf, enter, fileUnder, sectionHas, filterSlash, itemPrefix, sameHeading, sectionsFor, uid } from '../lib/blocks.js';
import { renderBlock } from '../lib/render.js';
import { TYPE_LABEL } from '../lib/store.js';
import { memo } from './memo.js';
import { Rich } from './rich.jsx';
import { parseRich } from '../lib/rich.js';
import { parseTable } from '../lib/tablemd.js';
import { parseCode, blankCode } from '../lib/codemd.js';
import { TableEdit } from './table.jsx';
import { CodeEdit } from './code.jsx';
import { MapBlock } from './mapcard.jsx';
import { parseMap } from '../lib/mapblock.js';
import { mapsOn } from '../lib/atlasmaps.js';

const kindOf = t => (parseMap(t) ? 'map' : parseRich(t) ? 'rich' : parseTable(t) ? 'table' : parseCode(t) ? 'code' : 'raw');

/* The editor. A note is a stack of blocks; click one and it turns into plain Markdown you can type in, click away and it is a clean page.
   "/" makes a block or files a line under one of the session headings; "@" links a note (and lists it under its heading);
   the box at the top jots a line under the right heading. Every change can be undone. */

const SECTION_OF_TYPE = { npc: 'NPCs', player: 'Players', location: 'Locations' };
const SLASH_RE = /(^|\s)\/([A-Za-z-]*)$/;
const AT_RE = /(^|[\s(])@([^\n@[\]]{0,40})$/;

function Menu({ menu, onPick, onHover }) {
  if (!menu || !menu.items.length) return null;
  return (
    <div class="menu" role="listbox" style={{ top: menu.top + 'px' }} onMouseDown={e => e.preventDefault()}>
      {menu.kind === 'slash' && <div class="menu-h">Add</div>}
      {menu.kind === 'at' && <div class="menu-h">Link a note</div>}
      {menu.items.map((it, i) => (
        <button key={it.key} role="option" aria-selected={i === menu.sel} class={'menu-i' + (i === menu.sel ? ' on' : '')} data-menu-item={it.key} onMouseEnter={() => onHover(i)} onClick={() => onPick(it)}>
          <span class="menu-ico" aria-hidden="true">{it.ico}</span><span class="menu-t">{it.label}</span><span class="menu-s">{it.hint}</span>
        </button>
      ))}
    </div>
  );
}

const Block = memo(function Block({ ro, b, index, active, focusReq, onFocusDone, onActivate, onText, onKey, onToggle, onOpenLink, byName, dragging, onDragStart, onDragOver, onDrop, flash, only, rich }) {
  const ta = useRef();
  const way = useRef('raw'), was = useRef(false);
  if (active && !was.current) way.current = kindOf(b.text);       // what it can show as a page it shows as a page, a table as a grid, code as a code box; the rest stays plain text
  if (active && focusReq && focusReq.id === b.id && focusReq.rekind) way.current = kindOf(b.text);       // the block was just turned into something else (a new table, a code box)
  if (active && (way.current === 'table' || way.current === 'code' || way.current === 'map') && way.current !== kindOf(b.text)) way.current = kindOf(b.text);
  was.current = active;
  useLayoutEffect(() => {
    const t = ta.current; if (!t) return;
    t.style.height = '0px'; t.style.height = t.scrollHeight + 'px';
  }, [b.text, active]);
  useLayoutEffect(() => {
    if (active && focusReq && focusReq.id === b.id && ta.current) {
      const t = ta.current; t.focus();
      const c = focusReq.caret === 'start' ? 0 : typeof focusReq.caret === 'number' ? focusReq.caret : t.value.length;
      t.setSelectionRange(c, c); onFocusDone();
    }
  }, [active, focusReq]);
  const h = headingOf(b.text);
  const cls = 'blk' + (active ? ' editing' : '') + (h ? ' h' + h.level : '') + (flash ? ' flash' : '') + (dragging ? ' dragging' : '');
  const html = useMemo(() => (active ? '' : renderBlock(b.text, byName)), [b.text, active, byName]);
  return (
    <div class={cls} data-bid={b.id} onDragOver={e => onDragOver(e, index)} onDrop={e => onDrop(e, index)}>
      {!ro && <span class="grip" draggable="true" title="Drag to move" aria-label="Drag to move this block" onDragStart={e => onDragStart(e, index)}>⋮⋮</span>}
      {parseMap(b.text)
        ? <MapBlock text={b.text} id={b.id} active={active} ro={ro} onOp={rich.onOp} onActivate={onActivate} />
        : active && way.current === 'rich'
        ? <Rich text={b.text} blockId={b.id} focusReq={focusReq} onFocusDone={onFocusDone} byName={byName} {...rich} />
        : active && way.current === 'table'
        ? <TableEdit text={b.text} blockId={b.id} focusReq={focusReq} onFocusDone={onFocusDone} byName={byName} {...rich} />
        : active && way.current === 'code'
        ? <CodeEdit text={b.text} blockId={b.id} focusReq={focusReq} onFocusDone={onFocusDone} {...rich} />
        : active
        ? <textarea ref={ta} class="blk-ta" rows={1} value={b.text} spellcheck aria-label="Edit this block" onInput={e => onText(b.id, e)} onKeyDown={e => onKey(e, b, index)} />
        : (b.text.trim()
          ? <div class="blk-view md" dangerouslySetInnerHTML={{ __html: html }}
              onClick={e => {
                const wl = e.target.closest && e.target.closest('.wl'); if (wl) { e.preventDefault(); onOpenLink(wl.dataset.wl); return; }
                const cb = e.target.closest && e.target.closest('input[type=checkbox]'); if (cb) { if (ro) e.preventDefault(); else onToggle(b.id, +cb.dataset.ti); return; }
                if (e.target.closest && e.target.closest('a[href]')) return;
                const tc = e.target.closest && e.target.closest('td, th');
                if (tc && !ro) { const tr = tc.parentElement, sec = tr.parentElement; onActivate(b.id, { cell: [sec.tagName === 'THEAD' ? -1 : [...sec.children].indexOf(tr), [...tr.children].indexOf(tc)] }); return; }
                if (!ro) { const at = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null; let chars; if (at && e.currentTarget.contains(at.startContainer)) { const r = document.createRange(); r.setStart(e.currentTarget, 0); r.setEnd(at.startContainer, at.startOffset); chars = r.toString().replace(/\s/g, '').length; } onActivate(b.id, chars == null ? 'end' : { chars }); }
              }} />
          : <div class="blk-view empty" tabIndex={ro ? -1 : 0} onClick={() => !ro && onActivate(b.id, 'end')} onFocus={() => !ro && onActivate(b.id, 'end')}>{only && !ro ? 'Start writing, or press / to add something' : ''}</div>)}
    </div>
  );
}, (a, b) => {
  // a block is drawn again only when its own text, place or state changed. The functions it is given always call the editor's latest version (see `fns` in Editor).
  for (const k of ['ro', 'b', 'index', 'active', 'flash', 'dragging', 'only', 'byName', 'rich']) if (a[k] !== b[k]) return false;
  return !a.active || a.focusReq === b.focusReq;
});

export function Editor({ note, store, toast, onOpen }) {
  const ro = !store.editing;
  const sections = sectionsFor(note.type);          // the headings this kind of note files things under (none for an NPC)
  const isSession = note.type === 'session';
  const [blocks, setBlocks] = useState(() => parseBlocks(note.body));
  const [active, setActive] = useState(null);
  const [limit, setLimit] = useState(14);   // the first screenful is drawn at once; the rest a moment later, so opening a long note does not hold up the page slide
  const [focusReq, setFocusReq] = useState(null);
  const [menu, setMenu] = useState(null);
  const [saved, setSaved] = useState('Saved');
  const [flash, setFlash] = useState('');
  const [drag, setDrag] = useState(-1);
  const [hover, setHover] = useState(null);
  const [cap, setCap] = useState('');
  const [capSec, setCapSec] = useState(() => (sections || [])[note.type === 'session' ? 1 : 0] || '');
  const [source, setSource] = useState(false);
  const hist = useRef({ s: [serializeBlocks(parseBlocks(note.body))], i: 0 });
  const live = useRef(blocks); live.current = blocks;
  useEffect(() => { if (limit >= blocks.length) return undefined; const t = setTimeout(() => setLimit(1e9), 450); return () => clearTimeout(t); }, [limit, blocks.length]);
  const saveT = useRef(0), snapT = useRef(0), root = useRef(), plainPage = useRef();
  const byName = useMemo(() => n => store.byName(n), [store]);
  const richApi = useRef({});                                    // the page-style editor of each block being edited (its menu choices go through it)

  /* ---- saving ---- */
  /* synced: what this page and the file last had in common. One save at a time, so that always holds; what is typed meanwhile goes with the next one. */
  const norm = md => serializeBlocks(parseBlocks(md)), now = () => norm(serializeBlocks(live.current));       // as the file has it: an empty line that was only just begun is not in there
  const synced = useRef(norm(serializeBlocks(blocks))), flight = useRef(null), gone = useRef(false);
  const show = body => {                                                                         // the same blocks keep their id, so the one being typed in stays open
    const old = live.current.slice(), bs = parseBlocks(body).map(b => { const i = old.findIndex(o => serializeBlocks([o]) === serializeBlocks([b])); return i < 0 ? b : old.splice(i, 1)[0]; });
    live.current.forEach((b, i, all) => { if (b.text.trim()) return; const at = i ? bs.findIndex(x => x.id === all[i - 1].id) : -1; bs.splice(i && at < 0 ? bs.length : at + 1, 0, b); });       // a line just begun stays where it is
    live.current = bs; if (!gone.current) { setBlocks(bs); pushHist(bs); setActive(a => (bs.some(b => b.id === a) ? a : null)); }
  };
  function catchUp() {
    const n = store.note(note.path); if (!n || gone.current || flight.current || now() !== synced.current) return;
    const theirs = norm(n.body);
    if (theirs !== synced.current) { synced.current = theirs; show(theirs); }
  }
  /* somebody writes here: the cursor is in it, or something is not saved yet. A note archived on another device then stays open (keep.js), and closes once neither is so */
  const inUse = () => { const a = document.activeElement, el = root.current || plainPage.current; return now() !== synced.current || !!(a && el && el.contains(a) && (a.isContentEditable || /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName))); };
  const open = useRef(null), leftT = useRef(0), free = () => { if (open.current) open.current.free(); };
  const left = () => { clearTimeout(leftT.current); leftT.current = setTimeout(free, 600); };      // from one block to the next the cursor is nowhere for a moment
  useLayoutEffect(() => { open.current = store.writing(note.path, inUse); }, []);
  useEffect(left, [active, source]);
  const flushSave = () => {
    clearTimeout(saveT.current); saveT.current = 0;
    if (flight.current) return flight.current.then(flushSave);
    const t = now();
    if (t === synced.current) { setSaved('Saved'); free(); return Promise.resolve(); }
    const run = store.writeBody(note.path, t, { base: synced.current, onWait: () => { if (!gone.current) setSaved('Waiting for the server…'); } }).then(r => {
      flight.current = null; const same = now() === t;
      if (r && r.body !== t && same) { synced.current = r.body; show(r.body); } else synced.current = t;
      if (same) { setSaved('Saved'); catchUp(); free(); }
      if (r && r.back) toast('“' + note.name + '” was archived on another device while you wrote in it. It is back, with what you wrote.');
      else if (r && r.both) toast('This note was changed on another device in the same place. Both are in it now: keep what you want.');
    }, e => { flight.current = null; setSaved(e.readOnly ? 'Read-only' : 'Not saved'); if (!e.readOnly) toast(e.conflict ? 'This note was changed or removed somewhere else. Reload before editing it.' : 'Could not save: ' + (e.message || e)); });
    flight.current = run; return run;
  };
  const queueSave = () => { setSaved('Saving…'); clearTimeout(saveT.current); saveT.current = setTimeout(flushSave, 600); };
  useEffect(() => () => { gone.current = true; clearTimeout(saveT.current); clearTimeout(snapT.current); clearTimeout(leftT.current); flushSave(); open.current.stop(); }, []);

  /* ---- history ---- */
  const pushHist = bs => {
    const s = serializeBlocks(bs), h = hist.current;
    if (s === h.s[h.i]) return;
    h.s = h.s.slice(0, h.i + 1); h.s.push(s); if (h.s.length > 300) h.s.shift(); h.i = h.s.length - 1;
  };
  const apply = (next, { focus, push = true } = {}) => {
    live.current = next; setBlocks(next);
    if (push) { clearTimeout(snapT.current); pushHist(next); }
    queueSave();
    if (focus) { setActive(focus.id); setFocusReq(focus); }
  };
  const typing = next => { live.current = next; setBlocks(next); clearTimeout(snapT.current); snapT.current = setTimeout(() => pushHist(live.current), 500); queueSave(); };
  const undo = () => { clearTimeout(snapT.current); pushHist(live.current); const h = hist.current; if (h.i <= 0) return; h.i--; restore(h.s[h.i]); };
  const redo = () => { const h = hist.current; if (h.i >= h.s.length - 1) return; h.i++; restore(h.s[h.i]); };
  const mark = () => { clearTimeout(snapT.current); pushHist(live.current); return hist.current.i; };
  const restoreTo = i => { const h = hist.current; if (i < 0 || i >= h.s.length) return; h.i = i; restore(h.s[i]); };
  const restore = s => { const bs = parseBlocks(s); live.current = bs; setBlocks(bs); setActive(null); setMenu(null); queueSave(); };

  useEffect(() => {
    const k = e => {
      const mod = e.metaKey || e.ctrlKey; if (!mod || e.defaultPrevented) return;
      const t = e.target; if (t && t !== document.body && !(root.current && root.current.contains(t) && t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
      const key = e.key.toLowerCase();
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (key === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  /* the note changed from outside the editor (a recap or a generated result was added, or another device wrote in it): show it. What is being typed here is put together with it when it is saved */
  useEffect(catchUp, [note.body]);
  const idxOf = id => live.current.findIndex(b => b.id === id);
  const setText = (id, text) => typing(live.current.map(b => (b.id === id ? { ...b, text } : b)));
  const say = (msg, back) => toast(msg, back != null ? { label: 'Undo', run: () => restoreTo(back) } : null);
  const flashBlock = id => { setFlash(id); setTimeout(() => setFlash(f => (f === id ? '' : f)), 1400); setTimeout(() => { const e = root.current && root.current.querySelector('[data-bid="' + id + '"]'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); };

  /* ---- menus ---- */
  const placeMenu = id => { const e = root.current && root.current.querySelector('[data-bid="' + id + '"]'); return e ? e.offsetTop + e.offsetHeight + 4 : 0; };
  const openMenu = (kind, id, from, query) => {
    let items = [];
    if (kind === 'slash') items = filterSlash(query, sections).filter(i => i.id !== 'map' || mapsOn()).slice(0, 13).map(i => ({ key: i.id, label: i.label, hint: i.hint, ico: i.id === 'table' ? '▦' : i.id === 'code' ? '‹›' : i.id === 'map' ? '⌖' : i.kind === 'file' ? '↳' : i.kind === 'turn' ? '¶' : '—', slash: i }));
    else {
      const q = query.trim().toLowerCase();
      const all = store.all().filter(n => n.type !== 'home');
      const hits = all.filter(n => !q || n.name.toLowerCase().includes(q)).sort((a, b) => (+b.name.toLowerCase().startsWith(q)) - (+a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name)).slice(0, 6);
      items = hits.map(n => ({ key: 'n:' + n.path, label: n.name, hint: (TYPE_LABEL[n.type] || { one: '' }).one, ico: '@', note: n }));
      if (q && !all.some(n => n.name.toLowerCase() === q)) {
        const nm = query.trim();
        items.push({ key: 'c:npc', label: 'New NPC “' + nm + '”', hint: 'Creates the note', ico: '+', create: 'npc', name: nm });
        items.push({ key: 'c:location', label: 'New location “' + nm + '”', hint: 'Creates the note', ico: '+', create: 'location', name: nm });
      }
    }
    setMenu(items.length ? { kind, id, from, query, items, sel: 0, top: placeMenu(id) } : null);
  };
  const detect = (id, text, caret) => {
    const left = text.slice(0, caret);
    const s = SLASH_RE.exec(left);
    if (s && !/^(https?:)/.test(left.slice(-12))) return openMenu('slash', id, caret - s[2].length - 1, s[2]);
    const a = AT_RE.exec(left);
    if (a) return openMenu('at', id, caret - a[2].length - 1, a[2]);
    setMenu(null);
  };

  const pickSlash = (it, m) => {
    const i = idxOf(m.id), b = live.current[i]; if (!b) return;
    const caret = m.from + 1 + m.query.length;
    const rich = richApi.current[m.id];
    const s = it.slash; setMenu(null);
    if (rich && s.kind === 'turn' && rich.lineEmpty(true, '/' + m.query) && rich.lineCount() > 1) {      // an empty line in a longer block: the new thing goes in a block of its own below
      const keep = rich.dropLine(), fresh = { id: uid(), text: s.prefix }, list = live.current.slice();
      list.splice(i, 1, { ...b, text: keep }, fresh); apply(list, { focus: { id: fresh.id, caret: 'end' } }); return;
    }
    const rest = (rich ? rich.cut('/' + m.query) : b.text.slice(0, m.from) + b.text.slice(caret)).replace(/^\s+/, '');
    if (s.kind === 'turn') {
      const clean = rest.replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+>]\s+(?:\[[ x]\]\s+)?|\d+[.)]\s+)/, '');
      const text = s.prefix + clean;
      const next = live.current.map(x => (x.id === b.id ? { ...x, text } : x));
      apply(next, { focus: { id: b.id, caret: s.prefix.length + clean.length } });
    } else if (s.kind === 'insert') {
      const next = live.current.slice(); const div = { id: uid(), text: s.text }, fresh = { id: uid(), text: '' };
      if (s.focus) {          // a table or a code box: you go straight into it
        if (rest.trim()) next.splice(i, 1, { ...b, text: rest }, div); else next.splice(i, 1, div);
        if (!next[next.indexOf(div) + 1]) next.push(fresh);
        apply(next, { focus: { id: div.id, caret: 'start', rekind: true } }); return;
      }
      if (rest.trim()) next.splice(i, 1, { ...b, text: rest }, div, fresh); else next.splice(i, 1, div, fresh);
      apply(next, { focus: { id: fresh.id, caret: 'end' } });
    } else if (s.kind === 'file') {
      const back = mark();
      let base = live.current.slice();
      if (rest.trim()) base[i] = { ...b, text: rest }; else base.splice(i, 1);
      const r = fileUnder(base, s.section, null, { asNew: true, canon: sections });
      apply(r.blocks, { focus: { id: r.id, caret: 'end' } });
      flashBlock(r.id); say('Added under “' + s.section + '”' + (r.created ? ' (new heading)' : ''), back);
    }
  };
  const pickAt = async (it, m) => {
    const i = idxOf(m.id), b = live.current[i]; if (!b) return;
    let n = it.note;
    setMenu(null);
    const back = mark();
    if (it.create) { n = await store.create(it.create, it.name); if (!n) return; }
    const caret = m.from + 1 + m.query.length;
    const link = '[[' + n.name + ']] ';
    const rich = richApi.current[m.id];
    const text = rich ? rich.link(n.name, '@' + m.query) : b.text.slice(0, m.from) + link + b.text.slice(caret).replace(/^ /, '');
    let next = live.current.map(x => (x.id === b.id ? { ...x, text } : x));
    const sec = SECTION_OF_TYPE[n.type];
    let listed = false;
    if (isSession && sec && !sectionHas(next, sec, n.name)) { next = fileUnder(next, sec, '- [[' + n.name + ']]', { canon: sections }).blocks; listed = true; }
    apply(next, { focus: rich ? { id: b.id, keep: true } : { id: b.id, caret: m.from + link.length } });
    if (it.create) say('Made the note “' + n.name + '”' + (listed ? ' and listed it under “' + sec + '”' : ''), back);
    else if (listed) say('Listed “' + n.name + '” under “' + sec + '”', back);
  };
  const pick = it => { const m = menu; if (!m) return; if (m.kind === 'slash') pickSlash(it, m); else pickAt(it, m); };

  /* ---- keys ---- */
  const move = (i, d, caret) => { const t = live.current[i + d]; if (t) { setActive(t.id); setFocusReq({ id: t.id, caret }); } };
  const onKey = (e, b, i) => {
    const ta = e.currentTarget, caret = ta.selectionStart, mod = e.metaKey || e.ctrlKey;
    if (menu && menu.id === b.id) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setMenu({ ...menu, sel: (menu.sel + 1) % menu.items.length }); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setMenu({ ...menu, sel: (menu.sel + menu.items.length - 1) % menu.items.length }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(menu.items[menu.sel]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setMenu(null); return; }
    }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod && (e.key === 'b' || e.key === 'i') && ta.selectionStart !== ta.selectionEnd) {
      e.preventDefault(); const w = e.key === 'b' ? '**' : '*', a = ta.selectionStart, z = ta.selectionEnd;
      const text = b.text.slice(0, a) + w + b.text.slice(a, z) + w + b.text.slice(z);
      apply(live.current.map(x => (x.id === b.id ? { ...x, text } : x)), { focus: { id: b.id, caret: z + 2 * w.length } }); return;
    }
    if (e.key === 'Escape') { setActive(null); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !mod) {
      e.preventDefault();
      const r = enter(b.text, caret);
      const list = live.current.slice();
      if (r.kind === 'continue') {
        const text = b.text.slice(0, caret) + r.insert + b.text.slice(caret);
        apply(list.map(x => (x.id === b.id ? { ...x, text } : x)), { focus: { id: b.id, caret: caret + r.insert.length } }); return;
      }
      if (r.kind === 'leave') {
        if (r.keep) { const fresh = { id: uid(), text: '' }; list.splice(i, 1, { ...b, text: r.keep }, fresh); apply(list, { focus: { id: fresh.id, caret: 'start' } }); }
        else apply(list.map(x => (x.id === b.id ? { ...x, text: '' } : x)), { focus: { id: b.id, caret: 0 } });
        return;
      }
      const fresh = { id: uid(), text: r.after };
      list.splice(i, 1, { ...b, text: r.before }, fresh);
      apply(list, { focus: { id: fresh.id, caret: 'start' } }); return;
    }
    if (e.key === 'Backspace' && caret === 0 && ta.selectionEnd === 0 && i > 0) {
      e.preventDefault();
      const prev = live.current[i - 1], list = live.current.slice();
      if (!b.text) { list.splice(i, 1); apply(list, { focus: { id: prev.id, caret: 'end' } }); return; }
      const plain = t => !headingOf(t) && !/^\s*(```|~~~)/.test(t);
      if (plain(prev.text) && plain(b.text) && prev.text) {
        const join = prev.text + ' ' + b.text; list.splice(i - 1, 2, { ...prev, text: join });
        apply(list, { focus: { id: prev.id, caret: prev.text.length + 1 } });
      } else move(i, -1, 'end');
      return;
    }
    if (e.key === 'ArrowUp' && !e.shiftKey && b.text.lastIndexOf('\n', caret - 1) === -1 && caret === ta.selectionEnd) { if (i > 0) { e.preventDefault(); move(i, -1, 'end'); } return; }
    if (e.key === 'ArrowDown' && !e.shiftKey && b.text.indexOf('\n', caret) === -1 && caret === ta.selectionEnd) { if (i < live.current.length - 1) { e.preventDefault(); move(i, 1, 'start'); } return; }
  };
  const onInput = (id, e) => { const t = e.currentTarget; setText(id, t.value); detect(id, t.value, t.selectionStart); };
  const onToggle = (id, n) => apply(live.current.map(b => (b.id === id ? { ...b, text: toggleCheckAny(b.text, n) } : b)));
  const addAtEnd = () => { if (ro) return; const last = live.current[live.current.length - 1]; if (last && !last.text.trim()) { setActive(last.id); setFocusReq({ id: last.id, caret: 'end' }); return; } const f = { id: uid(), text: '' }; apply([...live.current, f], { focus: { id: f.id, caret: 0 } }); };

  /* ---- jotting under a heading ---- */
  const sectionFromWord = w => (sections || []).find(s => sameHeading(s, w));
  const capture = e => {
    e.preventDefault(); let text = cap.trim(); if (!text) return;
    let sec = capSec; const m = /^([A-Za-z ]{2,14}):\s*(.+)$/.exec(text);
    if (m && sectionFromWord(m[1].trim())) { sec = sectionFromWord(m[1].trim()); text = m[2]; }
    const back = mark();
    const r = fileUnder(live.current, sec, itemPrefix(sec) + text, { canon: sections });
    apply(r.blocks); setCap(''); flashBlock(r.id); say('Filed under “' + sec + '”' + (r.created ? ' (new heading)' : ''), back);
  };

  /* ---- dragging blocks ---- */
  const dragStart = (e, i) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch (x) { /* some browsers */ } };
  const dragOver = (e, i) => { if (drag >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } };
  const drop = (e, i) => { if (drag < 0) return; e.preventDefault(); const list = live.current.slice(); const [m] = list.splice(drag, 1); list.splice(i, 0, m); setDrag(-1); apply(list); flashBlock(m.id); };

  /* ---- hover preview on a link ---- */
  const hoverT = useRef(0);
  const over = e => {
    const wl = e.target.closest && e.target.closest('.wl'); clearTimeout(hoverT.current);
    if (!wl) { if (hover) hoverT.current = setTimeout(() => setHover(null), 200); return; }
    hoverT.current = setTimeout(() => { const n = store.byName(wl.dataset.wl); const r = wl.getBoundingClientRect(); setHover({ x: r.left, y: r.bottom + 6, name: wl.dataset.wl, note: n }); }, 280);
  };

  /* ---- the page-style editor reports here ---- */
  const richType = (id, text, left) => { typing(live.current.map(b => (b.id === id ? { ...b, text } : b))); if (left != null) detect(id, left, left.length); else setMenu(null); };
  const richApply = (id, text) => { setMenu(null); apply(live.current.map(b => (b.id === id ? { ...b, text } : b))); };
  const menuKey = (e, id) => {
    if (!(menu && menu.id === id)) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); setMenu({ ...menu, sel: (menu.sel + 1) % menu.items.length }); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setMenu({ ...menu, sel: (menu.sel + menu.items.length - 1) % menu.items.length }); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(menu.items[menu.sel]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); setMenu(null); return true; }
    return false;
  };
  const richOp = op => {
    const i = idxOf(op.id), list = live.current.slice(), b = live.current[i];
    if (op.t === 'undo') return undo();
    if (op.t === 'redo') return redo();
    if (op.t === 'escape') return setActive(null);
    if (!b) return;
    if (op.t === 'move') return move(i, op.d, op.caret);
    if (op.t === 'set') return apply(list.map(x => (x.id === b.id ? { ...x, text: op.text } : x)), { focus: { id: b.id, caret: 'start', rekind: true } });
    if (op.t === 'code') return apply(list.map(x => (x.id === b.id ? { ...x, text: blankCode(op.info || '') } : x)), { focus: { id: b.id, caret: 'start', rekind: true } });
    if (op.t === 'after') { const fresh = { id: uid(), text: '' }; list.splice(i + 1, 0, fresh); return apply(list, { focus: { id: fresh.id, caret: 'start' } }); }
    if (op.t === 'split') { const fresh = { id: uid(), text: op.after }; list.splice(i, 1, { ...b, text: op.before }, fresh); return apply(list, { focus: { id: fresh.id, caret: 'start' } }); }
    if (op.t === 'leave') {
      if (op.keep) { const fresh = { id: uid(), text: op.rest || '' }; list.splice(i, 1, { ...b, text: op.keep }, fresh); return apply(list, { focus: { id: fresh.id, caret: 'start' } }); }
      if (op.rest) { const fresh = { id: uid(), text: op.rest }; list.splice(i, 1, { ...b, text: '' }, fresh); return apply(list, { focus: { id: fresh.id, caret: 'start' } }); }
      return apply(list.map(x => (x.id === b.id ? { ...x, text: '' } : x)), { focus: { id: b.id, caret: 'start' } });
    }
    if (op.t === 'back') {
      if (i === 0) return;
      const prev = live.current[i - 1];
      if (op.empty) { list.splice(i, 1); return apply(list, { focus: { id: prev.id, caret: 'end' } }); }
      const plain = t => !headingOf(t) && !/^\s*(```|~~~)/.test(t) && parseRich(t) && !/^\[\^[^\]\s]+\]:/.test(t);
      if (op.simple && prev.text && plain(prev.text)) { const join = prev.text + ' ' + b.text; list.splice(i - 1, 2, { ...prev, text: join }); return apply(list, { focus: { id: prev.id, back: op.chars } }); }
      return move(i, -1, 'end');
    }
    if (op.t === 'paste') { const bs = parseBlocks(op.text); if (!bs.length) bs.push({ id: uid(), text: '' }); list.splice(i, 1, ...bs); return apply(list, { focus: { id: bs[bs.length - 1].id, caret: 'end' } }); }
  };
  const richLatest = useRef({}); richLatest.current = { richType, richApply, richOp, menuKey };
  const rich = useMemo(() => ({ onText: (...a) => richLatest.current.richType(...a), onApply: (...a) => richLatest.current.richApply(...a), onOp: (...a) => richLatest.current.richOp(...a), menuKey: (...a) => richLatest.current.menuKey(...a), api: richApi }), []);

  /* The same few functions every time, each calling the newest version, so a block that did not change is not drawn again when you type in another one */
  const latest = useRef({}); latest.current = { onFocusDone: () => setFocusReq(null), onActivate: (id, c) => { setActive(id); setFocusReq(c && typeof c === 'object' ? { id, ...c } : { id, caret: c }); }, onInput, onKey, onToggle, onOpen, dragStart, dragOver, drop };
  const fns = useMemo(() => { const o = {}; for (const k of ['onFocusDone', 'onActivate', 'onInput', 'onKey', 'onToggle', 'onOpen', 'dragStart', 'dragOver', 'drop']) o[k] = (...a) => latest.current[k](...a); return o; }, []);

  if (source) {
    return (
      <div class="source" ref={plainPage} onFocusOut={left}>
        <div class="ed-bar"><button class="chip" onClick={() => { setSource(false); }}>← Back to the page</button><span class="muted">The note as plain Markdown. Edits here are kept.</span></div>
        <textarea class="src-ta" id="vdmSource" spellcheck={false} value={serializeBlocks(blocks)} onInput={e => { const bs = parseBlocks(e.currentTarget.value); live.current = bs; setBlocks(bs); pushHist(bs); queueSave(); }} />
      </div>
    );
  }

  return (
    <div class="ed" ref={root} onMouseOver={over} onFocusOut={left}>
      <div class="ed-bar">
        {sections && !ro && (
          <form class="capture" onSubmit={capture}>
            <input id="vdmCapture" value={cap} onInput={e => setCap(e.currentTarget.value)} placeholder="Jot something. It goes under the heading you pick." aria-label="Jot a line" />
            <span class="caps" role="radiogroup" aria-label="File it under">
              {sections.map(s => <button type="button" key={s} role="radio" aria-checked={capSec === s} class={'cap' + (capSec === s ? ' on' : '')} data-cap={s} onClick={() => setCapSec(s)}>{s}</button>)}
            </span>
            <button class="chip go" type="submit">File it</button>
          </form>
        )}
        <span class="spacer" />
        <span class="status" id="vdmSaved" aria-live="polite">{saved}</span>
        <button class="chip" id="vdmSourceBtn" title="See this note as plain Markdown" onClick={() => { flushSave(); setSource(true); }}>Source</button>
      </div>
      <div class="doc">
        {(limit >= blocks.length || active || flash || focusReq ? blocks : blocks.slice(0, limit)).map((b, i) => (
          <Block key={b.id} b={b} index={i} active={active === b.id} focusReq={focusReq} onFocusDone={fns.onFocusDone} onActivate={fns.onActivate}
            onText={fns.onInput} onKey={fns.onKey} onToggle={fns.onToggle} onOpenLink={fns.onOpen} byName={byName} ro={ro} dragging={drag === i} onDragStart={fns.dragStart} onDragOver={fns.dragOver} onDrop={fns.drop} flash={flash === b.id} only={blocks.length === 1} rich={rich} />
        ))}
        <div class="tail" onClick={addAtEnd} aria-hidden="true" />
        <Menu menu={menu} onPick={pick} onHover={i => setMenu(m => (m ? { ...m, sel: i } : m))} />
      </div>
      {hover && (
        <div class="peek" style={{ left: Math.min(hover.x, innerWidth - 320) + 'px', top: hover.y + 'px' }} onMouseLeave={() => setHover(null)}>
          {hover.note ? <><strong>{hover.note.name}</strong><em>{(TYPE_LABEL[hover.note.type] || { one: '' }).one}</em><p>{hover.note.summary || 'Nothing written yet.'}</p><button class="chip" onClick={() => { setHover(null); onOpen(hover.name); }}>Open</button></> : <><strong>{hover.name}</strong><p>This note does not exist yet.</p></>}
        </div>
      )}
    </div>
  );
}

/* a tick box inside a callout or a list: flip the nth box wherever it sits (also inside "> - [ ]") */
function toggleCheckAny(text, n) {
  let i = -1;
  return text.replace(/^((?:>\s*)?\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/gm, (m, a, c) => { i++; return i === n ? a + '[' + (c === ' ' ? 'x' : ' ') + ']' : m; });
}
