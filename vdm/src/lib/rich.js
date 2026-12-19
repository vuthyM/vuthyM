/* The model behind the page-style editor. A block of Markdown is read into lines (a paragraph, a heading, a list item) with the symbols taken apart:
   the editor shows the words and the formatting, never the symbols, and this puts the symbols back when the block is saved.
   parseRich(text) -> null for anything it cannot put back exactly (code, tables, HTML...): those stay in the plain-text editor.
   serializeRich(parseRich(t)) === t for everything it accepts (tested). Plain functions only: no browser needed. */

let n = 0;
const lid = () => 'l' + (++n).toString(36);
export const line = (k, md = '', o = {}) => ({ id: lid(), rev: 0, k, md, ...o });

const LI = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const HEAD = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const HR = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;

export function parseRich(text) {
  const raw = String(text == null ? '' : text);
  if (/[\t\r]/.test(raw)) return null;
  let lines = raw.split('\n');
  if (lines.length === 1 && lines[0] === '') return { quote: null, lines: [line('p', '', { synth: true })] };
  if (lines.some(l => /^\s*(```|~~~)/.test(l) || /^\s*\|/.test(l) || HR.test(l) || TABLE_RULE.test(l) || /^\s*<[a-zA-Z/!]/.test(l) || /^\s*\[\^/.test(l) || /^\s*\[[^\]]+\]:\s/.test(l) || /\$\$/.test(l) || /^\s*=+\s*$/.test(l))) return null;
  let quote = null;
  const isQ = l => /^ {0,3}>/.test(l);
  if (isQ(lines[0])) {
    if (!lines.every(isQ)) return null;
    lines = lines.map(l => l.replace(/^ {0,3}>[ ]?/, ''));
    if (lines.some(l => /^\s*>/.test(l))) return null;                  // a quote inside a quote
    const m = /^(\[![A-Za-z0-9_-]+\][+-]?)[ ]?(.*)$/.exec(lines[0]);
    if (m) { quote = { mark: m[1], title: m[2] }; lines.shift(); } else quote = { mark: '', title: '' };
  } else if (lines.some(isQ)) return null;
  const out = [];
  for (const l of lines) {
    const h = !quote && HEAD.exec(l);
    if (h) { if (lines.length > 1) return null; out.push(line('h', h[2], { lvl: h[1].length })); continue; }
    const m = LI.exec(l);
    if (m) { out.push(line('li', m[4], { ind: m[1], mk: m[2], task: m[3] == null ? null : m[3] })); continue; }
    if (/^\s/.test(l) && l.trim()) return null;                          // indented text under a list item, or indented code
    if (/  $/.test(l) && l.trim()) return null;                          // two spaces at the end are a hard line break: leave it to the plain editor
    out.push(line('p', l.trim() ? l : ''));
  }
  if (!out.length) out.push(line('p', '', { synth: true }));
  return { quote, lines: out };
}

const lead = md => (/^(#{1,6}\s|>|[-+*]\s|\d+[.)]\s)/.test(md) ? '\\' + md : md);       // a paragraph that merely looks like a heading or list stays a paragraph
export function lineText(l) {
  if (l.k === 'h') return '#'.repeat(l.lvl || 2) + ' ' + l.md;
  if (l.k === 'li') return (l.ind || '') + l.mk + ' ' + (l.task != null ? '[' + l.task + '] ' : '') + l.md;
  return lead(l.md);
}
export function serializeRich(model) {
  const body = model.lines.filter(l => !(l.synth && !l.md));
  if (!model.quote) return (body.length ? body : model.lines.slice(0, 1)).map(lineText).join('\n');
  const q = model.quote;
  const head = q.mark ? ['> ' + q.mark + (q.title ? ' ' + q.title : '')] : [];
  const rows = body.map(l => { const t = lineText(l); return t ? '> ' + t : '>'; });
  return (head.concat(rows)).join('\n') || '>';
}

/* the marker for the item after this one: 1. -> 2.  - [x] -> - [ ] */
export const nextMarker = mk => { const m = /^(\d+)([.)])$/.exec(mk); return m ? (+m[1] + 1) + m[2] : mk; };
export const indentMore = l => { l.ind = (l.ind || '') + '  '; };
export const indentLess = l => { l.ind = (l.ind || '').slice(2); };
/* a model with only empty lines and nothing in the title */
export const isBlank = m => m.lines.every(l => !l.md) && !(m.quote && m.quote.title);
