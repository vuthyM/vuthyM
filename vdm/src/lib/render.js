import { marked } from 'marked';
import DOMPurify from 'dompurify';

/* a block of Markdown to safe HTML: [[links]] become soft links, tick boxes are real boxes you can click, [!callouts] are boxed */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function renderBlock(text, byName) {
  let src = String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, a) => {
    const name = t.split('#')[0].trim();
    const ok = byName ? !!byName(name) : true;
    return '<a class="wl' + (ok ? '' : ' miss') + '" data-wl="' + esc(name) + '">' + esc(a || t) + '</a>';
  });
  let html = marked.parse(src, { gfm: true, breaks: true, async: false });
  let k = 0;
  html = html.replace(/<input ([^>]*?)type="checkbox"([^>]*)>/g, (m, a, b) => '<input ' + a.replace(/disabled(="")?/, '') + 'type="checkbox" data-ti="' + (k++) + '"' + b.replace(/disabled(="")?/, '') + '>');
  html = html.replace(/<blockquote>\s*<p>\[!(\w+)\][ \t]*(.*?)(?:<br\s*\/?>|<\/p>)/s, (m, type, title) => '<blockquote class="callout c-' + type.toLowerCase() + '"><p class="ctitle">' + (title || type) + '</p><p>');
  html = html.replace(/<p><\/p>/g, '');
  return DOMPurify.sanitize(html, { ADD_ATTR: ['data-wl', 'data-ti'], ADD_TAGS: ['input'] });
}
export const isRenderedEmpty = t => !String(t).trim();
