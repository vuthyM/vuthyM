import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { parseTable, serializeTable } from '../lib/tablemd.js';
import { inlineToHtml, lock, domToInline, caretIn, placeEnd, placeStart, atStart, atEnd, onEdge, inlineShortcut } from '../lib/richdom.js';

/* A table edited as a grid: click a cell and type. Tab and Enter move around (and make a new row at the end), the arrows move between cells,
   and the buttons under the table add or remove rows and columns and set how a column lines up. The note stays an ordinary Markdown table. */
let cid = 0;
const cell = (md, byName) => ({ id: 'c' + (++cid), md, html: inlineToHtml(md, byName) });
const fromModel = (t, byName) => ({ head: t.head.map(x => cell(x, byName)), rows: t.rows.map(r => ({ id: 'r' + (++cid), cells: r.map(x => cell(x, byName)) })), align: t.align.slice() });
const toModel = m => ({ head: m.head.map(c => c.md), rows: m.rows.map(r => r.cells.map(c => c.md)), align: m.align });
const ALIGN = { l: 'left', c: 'center', r: 'right', '': 'left' };

export function TableEdit({ text, blockId, focusReq, onFocusDone, onText, onApply, onOp, byName }) {
  const root = useRef(), M = useRef(null), own = useRef(null), pending = useRef(null), cur = useRef([0, 0]);
  const [, bump] = useState(0);
  if (own.current === null || text !== own.current) {
    M.current = fromModel(parseTable(text) || { head: [''], rows: [['']], align: [''] }, byName);
    own.current = text;
  }
  const m = M.current;
  const emit = () => { own.current = serializeTable(toModel(M.current)); onText(blockId, own.current, null); };
  const struct = (at) => { pending.current = at || null; own.current = serializeTable(toModel(M.current)); onApply(blockId, own.current); bump(x => x + 1); };
  const cellEl = (r, c) => root.current && root.current.querySelector('.tc[data-r="' + r + '"][data-c="' + c + '"]');
  const cellAt = (r, c) => (r < 0 ? m.head[c] : m.rows[r] && m.rows[r].cells[c]);
  const focusCell = (r, c, where) => { const e = cellEl(r, c); if (!e) return false; e.focus({ preventScroll: true }); if (where === 'start') placeStart(e); else placeEnd(e); cur.current = [r, c]; return true; };

  useLayoutEffect(() => {
    lock(root.current);
    const p = pending.current; if (!p) return; pending.current = null;
    focusCell(p.r, p.c, p.where || 'end');
  });
  useLayoutEffect(() => {
    if (!focusReq || focusReq.id !== blockId) return;
    const lastR = m.rows.length - 1;
    if (focusReq.cell) focusCell(Math.min(focusReq.cell[0], lastR), Math.min(focusReq.cell[1], m.head.length - 1), 'end');
    else if (focusReq.caret === 'end') focusCell(lastR, m.head.length - 1, 'end');
    else focusCell(-1, 0, 'start');
    onFocusDone();
  }, [focusReq]);

  const addRow = (at, then) => { const r = { id: 'r' + (++cid), cells: m.head.map(() => cell('', byName)) }; m.rows.splice(at, 0, r); struct(then || { r: at, c: cur.current[1], where: 'start' }); };
  const addCol = at => { m.head.splice(at, 0, cell('', byName)); m.rows.forEach(r => r.cells.splice(at, 0, cell('', byName))); m.align.splice(at, 0, ''); struct({ r: cur.current[0], c: at, where: 'start' }); };
  const delRow = () => { const [r, c] = cur.current; if (r < 0 || m.rows.length < 1) return; m.rows.splice(r, 1); struct({ r: Math.min(r, m.rows.length - 1), c, where: 'start' }); };
  const delCol = () => { const [r, c] = cur.current; if (m.head.length < 2) return; m.head.splice(c, 1); m.rows.forEach(x => x.cells.splice(c, 1)); m.align.splice(c, 1); struct({ r, c: Math.min(c, m.head.length - 1), where: 'start' }); };
  const setAlign = a => { m.align[cur.current[1]] = a; struct({ r: cur.current[0], c: cur.current[1], where: 'end' }); };
  const drop = () => onOp({ t: 'set', id: blockId, text: '' });

  const onInput = e => {
    const el = e.target.closest && e.target.closest('.tc'); if (!el) return;
    if (e.inputType === 'insertText' && e.data && /[*`~]/.test(e.data)) inlineShortcut(el);
    const c = cellAt(+el.dataset.r, +el.dataset.c); if (c) c.md = domToInline(el);
    emit();
  };
  const next = (r, c, d) => {       // one cell on (d = 1) or back (d = -1), row by row
    const cols = m.head.length; let i = (r + 1) * cols + c + d;
    const total = (m.rows.length + 1) * cols;
    if (i < 0) return onOp({ t: 'move', id: blockId, d: -1, caret: 'end' });
    if (i >= total) return addRow(m.rows.length, { r: m.rows.length, c: 0, where: 'start' });
    focusCell(Math.floor(i / cols) - 1, i % cols, d > 0 ? 'start' : 'end');
  };
  const onKeyDown = e => {
    const el = e.target.closest && e.target.closest('.tc'); if (!el) return;
    const r = +el.dataset.r, c = +el.dataset.c, key = e.key, mod = e.metaKey || e.ctrlKey;
    cur.current = [r, c];
    if (mod && key.toLowerCase() === 'z') { e.preventDefault(); onOp({ t: e.shiftKey ? 'redo' : 'undo' }); return; }
    if (mod && key.toLowerCase() === 'y') { e.preventDefault(); onOp({ t: 'redo' }); return; }
    if (mod && (key === 'b' || key === 'i') && !e.shiftKey) { e.preventDefault(); document.execCommand(key === 'b' ? 'bold' : 'italic'); return; }
    if (key === 'Escape') { e.preventDefault(); onOp({ t: 'escape' }); return; }
    if (mod && key === 'Enter') { e.preventDefault(); onOp({ t: 'after', id: blockId }); return; }
    if (e.isComposing) return;
    if (key === 'Tab' && !mod) { e.preventDefault(); next(r, c, e.shiftKey ? -1 : 1); return; }
    if (key === 'Enter') { e.preventDefault(); if (r >= m.rows.length - 1) addRow(m.rows.length, { r: m.rows.length, c, where: 'start' }); else focusCell(r + 1, c, 'start'); return; }
    if (e.shiftKey || mod || e.altKey) return;
    const sel = caretIn(el), collapsed = !sel || sel.collapsed;
    if (key === 'ArrowUp' && onEdge(el, 'top')) { e.preventDefault(); if (r > -1) focusCell(r - 1, c, 'end'); else onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); return; }
    if (key === 'ArrowDown' && onEdge(el, 'bottom')) { e.preventDefault(); if (r < m.rows.length - 1) focusCell(r + 1, c, 'start'); else onOp({ t: 'move', id: blockId, d: 1, caret: 'start' }); return; }
    if (key === 'ArrowLeft' && collapsed && atStart(el)) { e.preventDefault(); if (c > 0) focusCell(r, c - 1, 'end'); else if (r > -1) focusCell(r - 1, m.head.length - 1, 'end'); else onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); return; }
    if (key === 'ArrowRight' && collapsed && atEnd(el)) { e.preventDefault(); if (c < m.head.length - 1) focusCell(r, c + 1, 'start'); else if (r < m.rows.length - 1) focusCell(r + 1, 0, 'start'); else onOp({ t: 'move', id: blockId, d: 1, caret: 'start' }); }
  };
  const onFocusIn = e => { const el = e.target.closest && e.target.closest('.tc'); if (el) cur.current = [+el.dataset.r, +el.dataset.c]; };
  const onPaste = e => {
    const el = e.target.closest && e.target.closest('.tc'); if (!el) return;
    e.preventDefault(); const t = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').replace(/\n/g, ' ');
    if (t) document.execCommand('insertText', false, t);
  };
  const btn = (label, title, fn, id) => <button type="button" class="tb" id={id} title={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={fn}>{label}</button>;
  const cellView = (c, r, ci) => (
    <div key={c.id} class="tc" data-r={r} data-c={ci} contentEditable spellcheck data-ph={r < 0 ? 'Heading' : ''} style={{ textAlign: ALIGN[m.align[ci]] }} dangerouslySetInnerHTML={{ __html: c.html }} />
  );
  return (
    <div class="md tbl-edit" ref={root} role="group" aria-label="Edit this table" onInput={onInput} onKeyDown={onKeyDown} onPaste={onPaste} onFocusIn={onFocusIn} onClick={e => { const a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); }}>
      <div class="tbl-scroll">
        <table>
          <thead><tr>{m.head.map((c, ci) => <th key={c.id}>{cellView(c, -1, ci)}</th>)}</tr></thead>
          <tbody>{m.rows.map((row, ri) => <tr key={row.id}>{row.cells.map((c, ci) => <td key={c.id}>{cellView(c, ri, ci)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div class="tbl-bar" role="toolbar" aria-label="Table">
        {btn('＋ Row', 'Add a row below', () => addRow(Math.max(0, cur.current[0] + 1)), 'tblAddRow')}
        {btn('＋ Column', 'Add a column to the right', () => addCol(cur.current[1] + 1), 'tblAddCol')}
        {btn('− Row', 'Remove this row', delRow, 'tblDelRow')}
        {btn('− Column', 'Remove this column', delCol, 'tblDelCol')}
        <span class="tb-sep" />
        {btn('⇤', 'Line this column up to the left', () => setAlign('l'))}
        {btn('↔', 'Centre this column', () => setAlign('c'))}
        {btn('⇥', 'Line this column up to the right', () => setAlign('r'))}
        <span class="tb-sep" />
        {btn('Delete table', 'Delete the whole table', drop, 'tblDrop')}
      </div>
    </div>
  );
}
