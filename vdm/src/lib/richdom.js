import { marked } from 'marked';
import DOMPurify from 'dompurify';

/* The browser side of the page-style editor: one line's Markdown <-> the formatted text you see and type into, and where the caret is. */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CFG = { ADD_ATTR: ['data-wl', 'data-md'], FORBID_TAGS: ['style', 'form', 'svg', 'math', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'script', 'input'], FORBID_ATTR: ['style', 'srcdoc', 'formaction'] };

/* one line of Markdown as HTML. A [[link]] becomes a chip that is one unit (not editable inside); data-md keeps its exact source. */
export function inlineToHtml(md, byName) {
  const src = String(md || '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, a) => {
    const name = t.split('#')[0].trim();
    const ok = byName ? !!byName(name) : true;
    return '<a class="wl' + (ok ? '' : ' miss') + '" data-wl="' + esc(name) + '" data-md="' + esc(m) + '">' + esc(a || t) + '</a>';
  });
  const withNotes = src.replace(/\[\^([^\]\s]+)\]/g, (m, id) => '<sup class="fnref" data-md="' + esc(m) + '">' + esc(id) + '</sup>');   // a footnote mark is a small raised number, one unit like a link
  const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(withNotes);       // spaces at the ends are kept (they are the gap before the next word you type)
  const html = marked.parseInline(core, { gfm: true, breaks: false, async: false });
  let out = DOMPurify.sanitize(html, CFG).replace(/<a href=/g, '<a target="_blank" rel="noopener noreferrer" href=');
  if (/<\/sup>$|<\/a>$/.test(out.trimEnd()) && !tail) out += '\u200b';      // a mark or link at the very end of a line: an invisible stop after it so you can keep typing there
  return lead + out + tail;
}
/* after the HTML is in the page: the chips cannot be typed into */
export const lock = root => root.querySelectorAll('a.wl, sup.fnref').forEach(a => a.setAttribute('contenteditable', 'false'));

const escText = s => s
  .replace(/\\/g, '\\\\').replace(/\*/g, '\\*').replace(/`/g, '\\`').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
  .replace(/<(?=[A-Za-z/!])/g, '\\<').replace(/~~/g, '\\~\\~')
  .replace(/(^|[\s(])_|_(?=$|[\s).,;:!?])/g, m => m.replace('_', '\\_'));

/* the formatted text back to one line of Markdown */
export function domToInline(root) {
  const merge = el => {                         // the browser may split one stretch of bold into two neighbours: they are one again
    for (const tag of ['STRONG', 'B', 'EM', 'I', 'CODE', 'S', 'DEL']) {
      for (const e of [...el.querySelectorAll(tag.toLowerCase())]) { const p = e.previousSibling; if (p && p.nodeType === 1 && p.tagName === tag) { while (e.firstChild) p.appendChild(e.firstChild); e.remove(); } }
    }
  };
  const c = root.cloneNode(true); merge(c);
  const walk = node => {
    let out = '';
    for (const k of node.childNodes) {
      if (k.nodeType === 3) { out += escText(k.data.replace(/[\u00a0]/g, ' ').replace(/[\u200b\u2063]/g, '')); continue; }
      if (k.nodeType !== 1) continue;
      const t = k.tagName;
      if (t === 'BR') continue;
      if (t === 'SUP' && k.classList.contains('fnref')) { out += k.getAttribute('data-md') || '[^' + k.textContent + ']'; continue; }
      if (t === 'A' && k.classList.contains('wl')) { out += k.getAttribute('data-md') || '[[' + k.textContent + ']]'; continue; }
      const inner = walk(k);
      if (!inner && t !== 'IMG') continue;
      if (t === 'STRONG' || t === 'B') out += '**' + inner + '**';
      else if (t === 'EM' || t === 'I') out += '*' + inner + '*';
      else if (t === 'S' || t === 'DEL' || t === 'STRIKE') out += '~~' + inner + '~~';
      else if (t === 'CODE') { const raw = k.textContent; out += (raw.includes('`') ? '`` ' + raw + ' ``' : '`' + raw + '`'); }
      else if (t === 'A') out += '[' + inner + '](' + (k.getAttribute('href') || '') + ')';
      else if (t === 'IMG') out += '![' + (k.getAttribute('alt') || '') + '](' + (k.getAttribute('src') || '') + ')';
      else out += inner;                         // anything else the browser adds (a span, a font tag) is just its words
    }
    return out;
  };
  return walk(c);
}

/* ---- the caret ---- */
const textNodes = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const a = []; let n; while ((n = w.nextNode())) a.push(n); return a; };
const nonWs = s => s.replace(/\s/g, '').length;

export function caretIn(el) {
  const s = getSelection(); if (!s || !s.rangeCount) return null;
  const r = s.getRangeAt(0); return el.contains(r.startContainer) ? r : null;
}
export function placeEnd(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
export function placeStart(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
/* how many letters (spaces not counted) lie before the caret, in one line or across several */
export function charsBefore(el, node, off) { const r = document.createRange(); r.setStart(el, 0); r.setEnd(node, off); return nonWs(r.toString()); }
export function placeChars(els, n, skipSpace) {
  let left = n;
  for (const el of els) {
    for (const t of textNodes(el)) {
      const k = nonWs(t.data);
      if (left <= k) {
        let i = 0, seen = 0; while (i < t.data.length && seen < left) { if (!/\s/.test(t.data[i])) seen++; i++; }
        if (skipSpace) while (i < t.data.length && /\s/.test(t.data[i])) i++;
        const r = document.createRange(); r.setStart(t, i); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true;
      }
      left -= k;
    }
  }
  const last = els[els.length - 1]; if (last) placeEnd(last); return false;
}
/* the Markdown of what is before and after the caret in a line */
export function splitAtCaret(el) {
  const r = caretIn(el); if (!r) return { before: domToInline(el), after: '' };
  const a = document.createRange(); a.selectNodeContents(el); a.setEnd(r.startContainer, r.startOffset);
  const b = document.createRange(); b.selectNodeContents(el); b.setStart(r.endContainer, r.endOffset);
  const wrap = rg => { const d = document.createElement('div'); d.appendChild(rg.cloneContents()); return domToInline(d); };
  return { before: wrap(a), after: wrap(b), collapsed: r.collapsed };
}
export const atStart = el => { const r = caretIn(el); if (!r || !r.collapsed) return false; const a = document.createRange(); a.selectNodeContents(el); a.setEnd(r.startContainer, r.startOffset); return !a.toString().replace(/[\u200b]/g, '') && !a.cloneContents().querySelector('a.wl'); };
export const atEnd = el => { const r = caretIn(el); if (!r || !r.collapsed) return false; const a = document.createRange(); a.selectNodeContents(el); a.setStart(r.endContainer, r.endOffset); return !a.toString().replace(/[\u200b]/g, '') && !a.cloneContents().querySelector('a.wl'); };
/* is the caret on the first (or last) row of the line as it is drawn? */
export function onEdge(el, which) {
  const r = caretIn(el); if (!r) return true;
  const c = r.cloneRange(); c.collapse(true);
  let rect = c.getClientRects()[0];
  if (!rect || !rect.height) { const e = el.getBoundingClientRect(); if (!el.textContent) return true; rect = c.getBoundingClientRect(); if (!rect.height) return which === 'top' ? atStart(el) : atEnd(el); void e; }
  const box = el.getBoundingClientRect(), h = rect.height || 20;
  return which === 'top' ? rect.top - box.top < h * 0.9 : box.bottom - rect.bottom < h * 0.9;
}

/* typing **bold**, *italic*, `code` or ~~strike~~ makes it so, the way it does in Obsidian. Returns true when it changed something. */
const RULES = [
  [/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'], [/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'],
  [/`([^`]+)`$/, 'code'], [/~~([^~]+)~~$/, 's'],
];
export function inlineShortcut(el) {
  const r = caretIn(el); if (!r || !r.collapsed || r.startContainer.nodeType !== 3) return false;
  const node = r.startContainer, left = node.data.slice(0, r.startOffset);
  if (node.parentElement && node.parentElement.closest('code')) return false;
  for (const [re, tag] of RULES) {
    const m = re.exec(left); if (!m) continue;
    const start = m.index, tail = node.data.slice(r.startOffset);
    const before = document.createTextNode(node.data.slice(0, start)), mid = document.createElement(tag), after = document.createTextNode(tail);
    mid.textContent = m[1];
    const p = node.parentNode; p.insertBefore(before, node); p.insertBefore(mid, node); p.insertBefore(after, node); p.removeChild(node);
    const gap = document.createTextNode('\u200b');                 // an invisible stop after the formatted words, so what you type next is not formatted too
    p.insertBefore(gap, after);
    const rg = document.createRange(); rg.setStart(gap, 1); rg.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
    return true;
  }
  return false;
}
