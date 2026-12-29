import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { parseMap } from './mapblock.js';

/* a block of Markdown to safe HTML: [[links]] become soft links, tick boxes are real boxes you can click, [!callouts] are boxed */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a link to a web page opens in its own tab, so clicking one never takes you out of the app (and the page cannot reach back into it)
DOMPurify.addHook('afterSanitizeAttributes', node => { if (node.tagName === 'A' && node.hasAttribute('href')) { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); } });
/* a block's HTML only depends on its text and on which [[links]] exist, so it is kept (the last 600): coming back to a note, or typing elsewhere, does not redo the work */
const memo = new Map();
export function renderBlock(text, byName) {
  const t = String(text); let sig = '';
  t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, n) => { sig += byName ? (byName(n.split('#')[0].trim()) ? '1' : '0') : '1'; return m; });
  const key = sig + '|' + t, hit = memo.get(key);
  if (hit !== undefined) return hit;
  const out = renderBlockNow(t, byName);
  if (memo.size >= 600) memo.delete(memo.keys().next().value);
  memo.set(key, out); return out;
}
function renderBlockNow(text, byName) {
  let src = String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, a) => {
    const name = t.split('#')[0].trim();
    const ok = byName ? !!byName(name) : true;
    return '<a class="wl' + (ok ? '' : ' miss') + '" data-wl="' + esc(name) + '">' + esc(a || t) + '</a>';
  });
  // footnotes: a mark [^1] is a small raised number, and a line "[^1]: words" is the note itself (shown small, with its number in front)
  src = src.replace(/^\[\^([^\]\s]+)\]:[ \t]?(.*)$/gm, (m, id, t) => '<sup class="fnref">' + esc(id) + '</sup> ' + t).replace(/\[\^([^\]\s]+)\]/g, (m, id) => '<sup class="fnref">' + esc(id) + '</sup>');
  src = src.replace(/^(`{3,}|~{3,})[ \t]*map[ \t]*\n[\s\S]*?\n?\1[ \t]*$/gim, f => { const m = parseMap(f); return m ? '\n<figure class="mapfig bare" data-map="' + esc(m.id) + '"><figcaption>Map: <b>' + esc(m.name || 'none chosen') + '</b></figcaption></figure>\n' : f; });   // a map: its picture is put in by ui/mapcard.jsx
  let html = marked.parse(src, { gfm: true, breaks: true, async: false });
  let k = 0;
  html = html.replace(/<input ([^>]*?)type="checkbox"([^>]*)>/g, (m, a, b) => '<input ' + a.replace(/disabled(="")?/, '') + 'type="checkbox" data-ti="' + (k++) + '"' + b.replace(/disabled(="")?/, '') + '>');
  html = html.replace(/<blockquote>\s*<p>\[!(\w+)\][+-]?[ \t]*(.*?)(?:<br\s*\/?>|<\/p>)/s, (m, type, title) => '<blockquote class="callout c-' + type.toLowerCase() + '"><p class="ctitle">' + (title || type) + '</p><p>');
  html = html.replace(/<p><\/p>/g, '');
  // A note can hold text pasted from anywhere. Anything that could restyle the app, submit a form, or load something from outside is left out.
  return DOMPurify.sanitize(html, { ADD_ATTR: ['data-wl', 'data-ti', 'data-map'], ADD_TAGS: ['input'], FORBID_TAGS: ['style', 'form', 'svg', 'math', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'script'], FORBID_ATTR: ['style', 'srcdoc', 'formaction'] });
}
export const isRenderedEmpty = t => !String(t).trim();
