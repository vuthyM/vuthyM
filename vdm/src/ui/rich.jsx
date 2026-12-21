import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { parseRich, serializeRich, lineText, quoted, line, nextMarker, indentMore, indentLess } from '../lib/rich.js';
import { inlineToHtml, lock, domToInline, caretIn, placeEnd, placeStart, placeChars, charsBefore, splitAtCaret, atStart, atEnd, onEdge, inlineShortcut } from '../lib/richdom.js';

/* One block of a note, edited as a page: you see the words and the formatting, never the symbols (no "> [!quote]", no "- ", no "**").
   The note is still Markdown underneath: every change is turned back into Markdown and handed to the editor, which saves it. */
const markerOf = l => (/^\d/.test(l.mk) ? l.mk : '•');
const plainChars = rt => charsBefore(rt, rt, rt.childNodes.length);

export function Rich({ text, blockId, focusReq, onFocusDone, onText, onApply, onOp, menuKey, api, byName }) {
  const root = useRef(), M = useRef(null), own = useRef(null), pending = useRef(null);
  const [, bump] = useState(0);
  const fresh = l => { l.html = inlineToHtml(l.md, byName); l.rev = (l.rev || 0) + 1; };
  const prepare = m => { m.lines.forEach(fresh); if (m.quote) { m.quote.th = inlineToHtml(m.quote.title, byName); m.quote.trev = 1; } return m; };
  if (own.current === null || text !== own.current) {           // first time, or the text was changed from outside (a menu choice, undo): read it again
    M.current = prepare(parseRich(text) || parseRich(String(text).replace(/\n/g, ' ')) || parseRich(''));
    own.current = text;
  }
  const m = M.current;
  const rts = () => [...root.current.querySelectorAll('.rt')];
  const byId = id => m.lines.find(l => l.id === id);
  const lineOf = rt => byId(rt.getAttribute('data-lid'));
  const textNow = () => serializeRich(M.current);

  const emit = rt => {
    own.current = textNow();
    let left = null;
    if (rt && !rt.hasAttribute('data-title')) { const r = caretIn(rt); if (r) { const a = document.createRange(); a.selectNodeContents(rt); a.setEnd(r.startContainer, r.startOffset); left = a.toString().replace(/\u00a0/g, ' '); } }
    onText(blockId, own.current, left);
  };
  const struct = pend => { pending.current = pend || null; own.current = textNow(); onApply(blockId, own.current); bump(x => x + 1); };

  const sync = rt => { if (rt.hasAttribute('data-title')) m.quote.title = domToInline(rt); else { const l = lineOf(rt); if (l) l.md = domToInline(rt); } };

  /* what you do with the caret goes through these */
  useLayoutEffect(() => {
    lock(root.current);
    const p = pending.current; if (!p) return; pending.current = null;
    const el = p.id ? root.current.querySelector('.rt[data-lid="' + p.id + '"]') : p.title ? root.current.querySelector('.rt[data-title]') : null;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (p.chars != null) placeChars([el], p.chars); else if (p.at === 'end') placeEnd(el); else if (p.at === 'keep') { /* the caret is already right */ } else placeStart(el);
  });
  useLayoutEffect(() => {
    if (!focusReq || focusReq.id !== blockId) return;
    const all = rts(); if (!all.length) return;
    const body = all.filter(e => !e.hasAttribute('data-title'));
    if (focusReq.keep) { /* a menu choice: the caret was placed by the choice */ }
    else {
      const first = focusReq.caret === 'start' ? (all[0]) : null;
      const target = first || all[all.length - 1];
      target.focus({ preventScroll: true });
      if (focusReq.chars != null) placeChars(all, focusReq.chars);
      else if (focusReq.back != null) { const total = all.reduce((n, e) => n + plainChars(e), 0); placeChars(all, Math.max(0, total - focusReq.back), true); }
      else if (focusReq.caret === 'start') placeStart(target);
      else placeEnd(body.length ? body[body.length - 1] : target);
    }
    onFocusDone();
  }, [focusReq]);
  useLayoutEffect(() => {
    api.current[blockId] = {
      /* take the typed "/word" or "@word" out and give back the block's Markdown */
      cut(trigger) {
        const r = caretIn(root.current);
        if (r && r.collapsed && r.startContainer.nodeType === 3 && r.startContainer.data.slice(0, r.startOffset).endsWith(trigger)) r.startContainer.deleteData(r.startOffset - trigger.length, trigger.length);
        const at = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer);
        const cur = at && at.closest && at.closest('.rt'); if (cur) sync(cur);
        own.current = textNow(); return own.current;
      },
      /* is the line the caret is in empty once the typed trigger is taken out? */
      lineEmpty(_, trigger) {
        const r = caretIn(root.current); if (!r) return false;
        const at = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer, cur = at && at.closest && at.closest('.rt');
        return !!cur && !cur.hasAttribute('data-title') && !cur.textContent.replace(/\u00a0/g, ' ').replace(trigger, '').trim();
      },
      lineCount: () => M.current.lines.length,
      dropLine() {
        const r = caretIn(root.current); const at = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer), cur = at && at.closest && at.closest('.rt');
        const l = cur && !cur.hasAttribute('data-title') && lineOf(cur); if (l) M.current.lines = M.current.lines.filter(x => x !== l);
        return M.current.lines.length || M.current.quote ? serializeRich(M.current) : '';
      },
      link(name, trigger) {
        api.current[blockId].cut(trigger);
        const r = caretIn(root.current); if (!r) return textNow();
        const a = document.createElement('a'); a.className = 'wl'; a.dataset.wl = name; a.dataset.md = '[[' + name + ']]'; a.textContent = name; a.setAttribute('contenteditable', 'false');
        const sp = document.createTextNode('\u00a0');
        r.insertNode(sp); r.insertNode(a);
        const c = document.createRange(); c.setStart(sp, 1); c.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(c);
        const cur = sp.parentElement.closest('.rt'); sync(cur); own.current = textNow(); return own.current;
      },
    };
    return () => { if (api.current[blockId]) delete api.current[blockId]; };
  }, [blockId]);

  /* ---- typing ---- */
  const blockShortcut = (l, rt) => {
    const t = rt.textContent.replace(/\u00a0/g, ' ');
    let mm;
    if (l.k === 'li' && l.task == null && /^\[ ?\] $/.test(t)) { l.task = ' '; l.md = ''; fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    if (l.k !== 'p') return false;
    if (m.quote && /^> $/.test(t) && (l.qd || 0) < 3) { l.qd = (l.qd || 0) + 1; l.md = ''; fresh(l); struct({ id: l.id, at: 'start' }); return true; }          // "> " at the start of a line inside a quote: one level deeper
    if ((mm = /^(#{1,6}) $/.exec(t)) && m.lines.length === 1 && !m.quote) { Object.assign(l, { k: 'h', lvl: mm[1].length, md: '' }); fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    if (/^[-*+] $/.test(t)) { Object.assign(l, { k: 'li', mk: '-', ind: '', task: null, md: '' }); fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    if ((mm = /^(\d+)([.)]) $/.exec(t))) { Object.assign(l, { k: 'li', mk: mm[1] + mm[2], ind: '', task: null, md: '' }); fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    if (/^\[ ?\] $/.test(t)) { Object.assign(l, { k: 'li', mk: '-', ind: '', task: ' ', md: '' }); fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    if (/^> $/.test(t) && m.lines.length === 1 && !m.quote) { m.quote = { mark: '', title: '', th: '', trev: 1 }; l.md = ''; fresh(l); struct({ id: l.id, at: 'start' }); return true; }
    return false;
  };
  const onInput = e => {
    const rt = e.target.closest && e.target.closest('.rt'); if (!rt) return;
    const isTitle = rt.hasAttribute('data-title'), l = isTitle ? null : lineOf(rt);
    if (e.inputType === 'insertText' && e.data && !isTitle) {
      if (e.data === ' ' && blockShortcut(l, rt)) return;
      if (/[*`~]/.test(e.data)) inlineShortcut(rt);
    }
    sync(rt); emit(rt);
  };

  /* ---- Enter, Backspace, arrows ---- */
  const insertAfter = (l, nl) => { const i = m.lines.indexOf(l); m.lines.splice(i + 1, 0, nl); };
  const toParagraph = l => { Object.assign(l, { k: 'p', lvl: undefined, mk: undefined, ind: undefined, task: undefined, label: undefined }); l.synth = false; };
  const enter = (rt, shift) => {
    if (rt.hasAttribute('data-title')) {
      let first = m.lines[0]; if (!first) { first = line('p', ''); fresh(first); m.lines.push(first); }
      m.quote.title = domToInline(rt); struct({ id: first.id, at: 'start' }); return;
    }
    const l = lineOf(rt), idx = m.lines.indexOf(l), sp = splitAtCaret(rt), before = sp.before.replace(/\s+$/, ''), after = sp.after.replace(/^\s+/, ''), whole = domToInline(rt).trim(), q = m.quote;
    if (l.k === 'li') {
      if (!whole) {
        if (q) { toParagraph(l); l.md = ''; fresh(l); struct({ id: l.id, at: 'start' }); return; }
        const keep = m.lines.filter(x => x !== l); onOp({ t: 'leave', id: blockId, keep: keep.length ? serializeRich({ quote: null, lines: keep }) : '' }); return;
      }
      l.md = before; fresh(l);
      const nl = line('li', after, { ind: l.ind, mk: nextMarker(l.mk), task: l.task != null ? ' ' : null, qd: l.qd }); fresh(nl); insertAfter(l, nl);
      struct({ id: nl.id, at: 'start' }); return;
    }
    if (l.k === 'h' || l.k === 'fn') {
      l.md = before; const keep = serializeRich({ quote: null, lines: [l] });
      onOp({ t: 'split', id: blockId, before: keep, after: serializeRich({ quote: null, lines: [line('p', after)] }) }); return;
    }
    if (q) {
      if (!whole && !shift && l.qd) { l.qd--; struct({ id: l.id, at: 'start' }); return; }                   // an empty line inside a nested quote: back out one level
      if (!whole && !shift) {
        const keep = m.lines.slice(0, idx), rest = m.lines.slice(idx + 1);
        onOp({ t: 'leave', id: blockId, keep: keep.length || q.mark ? serializeRich({ quote: q, lines: keep.length ? keep : [line('p', '', { synth: true })] }) : '', rest: rest.length ? serializeRich({ quote: null, lines: rest }) : '' }); return;
      }
      l.md = before; fresh(l); const nl = line('p', after, { qd: l.qd }); fresh(nl); insertAfter(l, nl); struct({ id: nl.id, at: 'start' }); return;
    }
    if (shift) { l.md = before; fresh(l); const nl = line('p', after); fresh(nl); insertAfter(l, nl); struct({ id: nl.id, at: 'start' }); return; }
    if (l.k === 'p' && !shift && m.lines.length === 1 && /^```[\w+#.-]{0,20}$/.test(rt.textContent.replace(/\u00a0/g, ' ').trim())) { onOp({ t: 'code', id: blockId, info: rt.textContent.trim().slice(3) }); return; }      // typing ``` and Enter opens a code box
    const head = [...m.lines.slice(0, idx), { ...l, md: before }], tail = [line('p', after), ...m.lines.slice(idx + 1)];
    onOp({ t: 'split', id: blockId, before: serializeRich({ quote: null, lines: head }), after: serializeRich({ quote: null, lines: tail }) });
  };
  const backspace = rt => {
    if (rt.hasAttribute('data-title')) return;
    const l = lineOf(rt), idx = m.lines.indexOf(l);
    if (l.qd && l.k === 'p') { l.qd--; struct({ id: l.id, at: 'keep' }); return; }
    if (l.k === 'li' && l.ind) { indentLess(l); struct({ id: l.id, at: 'keep' }); return; }
    if (l.k === 'li' || l.k === 'h' || l.k === 'fn') { toParagraph(l); struct({ id: l.id, at: 'keep' }); return; }
    if (idx > 0) {
      const prev = m.lines[idx - 1], n = plainChars(root.current.querySelector('.rt[data-lid="' + prev.id + '"]'));
      prev.md += l.md; fresh(prev); m.lines.splice(idx, 1); struct({ id: prev.id, chars: n }); return;
    }
    if (m.quote) { if (m.quote.mark) { struct({ title: true, at: 'end' }); return; } m.quote = null; struct({ id: l.id, at: 'start' }); return; }
    onOp({ t: 'back', id: blockId, empty: !domToInline(rt) && m.lines.length === 1, simple: m.lines.length === 1 && l.k === 'p', chars: plainChars(rt) });
  };
  const del = rt => {
    if (rt.hasAttribute('data-title')) return;
    const l = lineOf(rt), idx = m.lines.indexOf(l); if (idx >= m.lines.length - 1) return;
    const n = plainChars(rt); l.md += m.lines[idx + 1].md; fresh(l); m.lines.splice(idx + 1, 1); struct({ id: l.id, chars: n });
  };
  const onKeyDown = e => {
    const rt = e.target.closest && e.target.closest('.rt'); if (!rt) return;
    const mod = e.metaKey || e.ctrlKey, key = e.key;
    if (menuKey(e, blockId)) return;
    if (mod && key.toLowerCase() === 'z') { e.preventDefault(); onOp({ t: e.shiftKey ? 'redo' : 'undo' }); return; }
    if (mod && key.toLowerCase() === 'y') { e.preventDefault(); onOp({ t: 'redo' }); return; }
    if (mod && (key === 'b' || key === 'i') && !e.shiftKey) { e.preventDefault(); document.execCommand(key === 'b' ? 'bold' : 'italic'); return; }
    if (key === 'Escape') { onOp({ t: 'escape' }); return; }
    if (e.isComposing) return;
    const all = rts(), idx = all.indexOf(rt), sel = caretIn(rt), collapsed = !sel || sel.collapsed;
    if (key === 'Enter' && !mod) { e.preventDefault(); enter(rt, e.shiftKey); return; }
    if (key === 'Backspace' && collapsed && atStart(rt)) { e.preventDefault(); backspace(rt); return; }
    if (key === 'Delete' && collapsed && atEnd(rt)) { e.preventDefault(); del(rt); return; }
    if (key === 'Tab' && !mod && !rt.hasAttribute('data-title')) { const l = lineOf(rt); if (l.k === 'li') { e.preventDefault(); if (e.shiftKey) indentLess(l); else indentMore(l); struct({ id: l.id, at: 'keep' }); } else if (m.quote && l.k === 'p') { e.preventDefault(); l.qd = Math.max(0, Math.min(3, (l.qd || 0) + (e.shiftKey ? -1 : 1))); struct({ id: l.id, at: 'keep' }); } return; }
    if (e.shiftKey || mod || e.altKey) return;
    if (key === 'ArrowUp' && onEdge(rt, 'top')) { e.preventDefault(); if (idx > 0) placeChars([all[idx - 1]], charsBefore(rt, sel.startContainer, sel.startOffset)); else onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); return; }
    if (key === 'ArrowDown' && onEdge(rt, 'bottom')) { e.preventDefault(); if (idx < all.length - 1) placeChars([all[idx + 1]], charsBefore(rt, sel.startContainer, sel.startOffset)); else onOp({ t: 'move', id: blockId, d: 1, caret: 'start' }); return; }
    if (key === 'ArrowLeft' && collapsed && atStart(rt)) { e.preventDefault(); if (idx > 0) { all[idx - 1].focus(); placeEnd(all[idx - 1]); } else onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); return; }
    if (key === 'ArrowRight' && collapsed && atEnd(rt)) { e.preventDefault(); if (idx < all.length - 1) { all[idx + 1].focus(); placeStart(all[idx + 1]); } else onOp({ t: 'move', id: blockId, d: 1, caret: 'start' }); }
  };
  const onPaste = e => {
    const rt = e.target.closest && e.target.closest('.rt'); if (!rt) return;
    e.preventDefault();
    const t = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''); if (!t) return;
    if (!t.includes('\n')) { document.execCommand('insertText', false, t); return; }
    const parts = t.split('\n'), pre = q => (q ? s => (s ? '> ' + s : '>') : s => s);
    const q = m.quote, wrap = pre(q);
    if (rt.hasAttribute('data-title')) { document.execCommand('insertText', false, parts.join(' ')); return; }
    const l = lineOf(rt), idx = m.lines.indexOf(l), { before, after } = splitAtCaret(rt);
    const rows = [...m.lines.slice(0, idx).map(quoted), quoted({ ...l, md: before + parts[0] }), ...parts.slice(1, -1), parts[parts.length - 1] + after, ...m.lines.slice(idx + 1).map(quoted)];
    const head = q ? ['> ' + (q.mark ? q.mark + (q.title ? ' ' + q.title : '') : '')].filter(x => x.trim() !== '>') : [];
    onOp({ t: 'paste', id: blockId, text: head.concat(rows.map(wrap)).join('\n') });
  };
  const onClick = e => {
    const link = e.target.closest && e.target.closest('a'); if (link) e.preventDefault();       // a link in text you are editing never takes the app away
    const tk = e.target.closest && e.target.closest('.rm.tk'); if (!tk) return;
    const l = byId(tk.getAttribute('data-lid')); if (!l) return;
    l.task = l.task === ' ' ? 'x' : ' '; struct({ id: l.id, at: 'keep' });
  };

  const q = m.quote, type = q && q.mark ? q.mark.replace(/^\[!|\][+-]?$/g, '').toLowerCase() : '';
  const rows = m.lines.map(l => (
    <div key={l.id} class={'rl k-' + l.k + (l.k === 'h' ? ' h' + l.lvl : '') + (l.task && l.task !== ' ' ? ' done' : '') + (l.qd ? ' qn' : '')} style={{ '--ind': (l.ind || '').length, '--qd': l.qd || 0 }}>
      {l.k === 'fn' && <span class="rm fnm" contentEditable={false} onMouseDown={e => e.preventDefault()}>{l.label}</span>}
      {l.k === 'li' && <span class={'rm' + (l.task != null ? ' tk' : '')} data-lid={l.id} contentEditable={false} onMouseDown={e => e.preventDefault()}>{l.task != null ? <svg class="tkc" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.6" /></svg> : markerOf(l)}</span>}
      <div key={l.id + ':' + l.rev} class="rt" data-lid={l.id} contentEditable spellcheck dangerouslySetInnerHTML={{ __html: l.html }} />
    </div>
  ));
  return (
    <div class="md rich" ref={root} role="group" aria-label="Edit this block" onInput={onInput} onKeyDown={onKeyDown} onPaste={onPaste} onClick={onClick}>
      {q ? <blockquote class={q.mark ? 'callout c-' + type : ''}>
        {q.mark && <div class="rl ctitle-row"><div key={'t' + q.trev} class="rt ctitle" data-title="1" data-ph={type} contentEditable spellcheck dangerouslySetInnerHTML={{ __html: q.th }} /></div>}
        {rows}
      </blockquote> : rows}
    </div>
  );
}
