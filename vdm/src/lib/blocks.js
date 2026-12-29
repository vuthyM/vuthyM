/* The editor's model: a note's text is a list of blocks (a paragraph, a heading, a list, a callout, a fenced block...).
   The text stays Markdown all the way through, so the file is always an ordinary note Obsidian can open.
   Everything here is plain functions on arrays, so it can be tested without a browser. */

import { blankTable } from './tablemd.js';
import { blankCode } from './codemd.js';
import { writeMap } from './mapblock.js';

let n = 0;
export const uid = () => 'b' + (++n).toString(36) + Math.random().toString(36).slice(2, 5);
const mk = text => ({ id: uid(), text });

/* ---------- text <-> blocks ---------- */
/* A block is the lines up to the next blank line. A heading is always a block of its own and a fenced block keeps its blank lines. */
export function parseBlocks(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = []; let cur = []; let fence = null;
  const flush = () => { if (cur.length) { out.push(cur.join('\n')); cur = []; } };
  for (const line of lines) {
    if (fence) { cur.push(line); if (line.trim().startsWith(fence)) { fence = null; flush(); } continue; }
    const f = /^\s*(```+|~~~+)/.exec(line);
    if (f) { flush(); fence = f[1]; cur.push(line); continue; }
    if (!line.trim()) { flush(); continue; }
    if (/^#{1,6}\s/.test(line)) { flush(); out.push(line); continue; }
    cur.push(line);
  }
  if (fence) while (cur.length && !cur[cur.length - 1].trim()) cur.pop();   // a code block never closed: its trailing blank lines are the end of the file, not part of it (else each save adds one)
  flush();
  return out.map(mk);
}
export const serializeBlocks = blocks => blocks.map(b => b.text).join('\n\n') + '\n';

/* ---------- headings ---------- */
export const headingOf = text => { const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(String(text).split('\n')[0]); return m && !String(text).includes('\n') ? { level: m[1].length, title: m[2].trim() } : null; };
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* The sections of a session note. Anything you jot under one of these goes under its heading, in this order. */
export const SESSION_SECTIONS = ['Subjects', 'Plot points', 'NPCs', 'Players', 'Locations', 'Secrets', 'Scenes'];
const ALIASES = {
  'subjects': ['subjects', 'subject', 'topics'],
  'plot points': ['plot points', 'plot point', 'plot', 'plot threads'],
  'npcs': ['npcs', 'npc', 'non player characters', 'characters'],
  'players': ['players', 'player', 'player characters', 'pcs', 'party'],
  'locations': ['locations', 'location', 'places'],
  'secrets': ['secrets', 'secret', 'secrets and clues', 'clues'],
  'scenes': ['scenes', 'scene', 'encounters'],
};
export const sameHeading = (a, b) => {
  const x = norm(a), y = norm(b);
  if (x === y) return true;
  for (const k of Object.keys(ALIASES)) if (ALIASES[k].includes(x) && ALIASES[k].includes(y)) return true;
  return false;
};
const canonIndex = (title, canon = SESSION_SECTIONS) => canon.findIndex(s => sameHeading(s, title));
/* the sections of a Workshop idea, in page order */
export const IDEA_SECTIONS = ['The idea', 'Hook', 'Cast', 'Places', 'Scenes and plot points', 'Stakes, goals and the clock', 'Twists and secrets', 'Endings', 'Monsters and encounters', 'Rewards', 'Props, handouts and music', 'Maps', 'Other notes'];
export const sectionsFor = type => (type === 'session' ? SESSION_SECTIONS : type === 'idea' ? IDEA_SECTIONS : null);
/* what an item looks like under each heading */
export const itemPrefix = heading => (sameHeading(heading, 'Scenes') || sameHeading(heading, 'Secrets') ? '- [ ] ' : '- ');   // scenes and secrets are things to tick off

/* where a section sits: [heading block index, one past its last block]; -1 when there is none */
export function sectionRange(blocks, title, level = 2) {
  const i = blocks.findIndex(b => { const h = headingOf(b.text); return h && h.level === level && sameHeading(h.title, title); });
  if (i < 0) return [-1, -1];
  let end = blocks.length;
  for (let j = i + 1; j < blocks.length; j++) { const h = headingOf(blocks[j].text); if (h && h.level <= level) { end = j; break; } }
  return [i, end];
}

const isList = t => /^\s*([-*+]|\d+[.)])\s/.test(t);

/* Put one line of text under a heading, making the heading (in its place in the order) if the note has none yet.
   Returns the new blocks and the id of the block the text landed in, so the caller can show where it went. */
export function fileUnder(blocks, heading, line, { level = 2, asNew = false, canon = SESSION_SECTIONS } = {}) {
  const title = canon.find(s => sameHeading(s, heading)) || heading;
  const text = line == null ? itemPrefix(title) : line;
  const next = blocks.slice();
  let [i, end] = sectionRange(next, title, level);
  let created = false;
  if (i < 0) {
    const want = canonIndex(title, canon);
    let at = next.length;
    if (want >= 0) {
      const j = next.findIndex(b => { const h = headingOf(b.text); return h && h.level === level && canonIndex(h.title, canon) > want; });
      if (j >= 0) at = j;
    }
    const head = mk('#'.repeat(level) + ' ' + title);
    next.splice(at, 0, head);
    i = at; end = at + 1; created = true;
  }
  // join the last list in the section when there is one, so a section stays one tidy list
  let at = -1;
  for (let j = end - 1; j > i; j--) { if (isList(next[j].text) && !/^\s*>/.test(next[j].text)) { at = j; break; } }
  if (!asNew && at >= 0 && isList(text)) {
    const merged = { id: next[at].id, text: next[at].text.replace(/\n+$/, '') + '\n' + text };
    next[at] = merged;
    return { blocks: next, id: merged.id, created, merged: true };
  }
  const item = mk(text);
  next.splice(end, 0, item);
  return { blocks: next, id: item.id, created, merged: false };
}

/* does a section already list this name (as [[Name]])? */
export function sectionHas(blocks, heading, name, level = 2) {
  const [i, end] = sectionRange(blocks, heading, level);
  if (i < 0) return false;
  const re = new RegExp('\\[\\[' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\|[^\\]]*)?\\]\\]', 'i');
  return blocks.slice(i + 1, end).some(b => re.test(b.text));
}

/* ---------- editing a block ---------- */
/* Enter pressed at a caret. Returns what to do: split the block, continue a list, or leave a list. */
export function enter(text, caret) {
  const before = text.slice(0, caret), after = text.slice(caret);
  const lineStart = before.lastIndexOf('\n') + 1;
  const line = before.slice(lineStart) + after.split('\n')[0];
  const lm = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/.exec(line);
  if (lm && !headingOf(text)) {
    const rest = line.slice(lm[0].length);
    if (!rest.trim()) {                                  // an empty item: leave the list
      const kept = (text.slice(0, lineStart).replace(/\n$/, '') + after.slice(line.length - before.slice(lineStart).length)).replace(/\n+$/, '');
      return { kind: 'leave', keep: kept };
    }
    const num = /^\d+/.exec(lm[2]);
    const marker = num ? (+num[0] + 1) + lm[2].slice(num[0].length) : lm[2];
    return { kind: 'continue', insert: '\n' + lm[1] + marker + lm[3] + (lm[4] ? '[ ] ' : '') };
  }
  const qm = /^(\s*>\s?)/.exec(line);
  if (qm && qm[0].trim() === '>' && /^>/.test(text)) {
    if (!line.slice(qm[0].length).trim()) return { kind: 'leave', keep: text.slice(0, lineStart).replace(/\n+$/, '') };
    return { kind: 'continue', insert: '\n' + qm[1] };
  }
  return { kind: 'split', before: before.replace(/\s+$/, ''), after: after.replace(/^\s+/, ''), headingBreak: !!headingOf(text) };
}

/* the checkbox boxes of a block's text, flipped one at a time (n counts from 0 in the order they appear) */
export function toggleCheck(text, n) {
  let i = -1;
  return text.replace(/(^|\n)(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/g, (m, a, b, c) => { i++; return i === n ? a + b + '[' + (c === ' ' ? 'x' : ' ') + ']' : m; });
}

/* ---------- slash menu: what each choice does ---------- */
export const SLASH = [
  { id: 'h2', label: 'Heading', hint: 'A big heading', keys: 'heading h2 title', kind: 'turn', prefix: '## ' },
  { id: 'h3', label: 'Subheading', hint: 'A smaller heading', keys: 'subheading h3', kind: 'turn', prefix: '### ' },
  { id: 'todo', label: 'To-do list', hint: 'Things to tick off', keys: 'todo task check list', kind: 'turn', prefix: '- [ ] ' },
  { id: 'bullet', label: 'Bullet list', hint: '', keys: 'bullet list ul', kind: 'turn', prefix: '- ' },
  { id: 'number', label: 'Numbered list', hint: '', keys: 'number numbered ol', kind: 'turn', prefix: '1. ' },
  { id: 'quote', label: 'Quote', hint: '', keys: 'quote', kind: 'turn', prefix: '> ' },
  { id: 'must', label: 'Must happen', hint: 'A callout for what has to happen', keys: 'must happen callout', kind: 'turn', prefix: '> [!warning] MUST HAPPEN\n> - [ ] ' },
  { id: 'read', label: 'Read aloud', hint: 'Boxed text to read to the table', keys: 'read aloud boxed text', kind: 'turn', prefix: '> [!quote] Read aloud\n> ' },
  { id: 'divider', label: 'Divider', hint: '', keys: 'divider line rule hr', kind: 'insert', text: '---' },
  { id: 'table', label: 'Table', hint: 'Rows and columns', keys: 'table grid rows columns', kind: 'insert', text: blankTable(3, 2), focus: true },
  { id: 'code', label: 'Code box', hint: 'Fixed-width text', keys: 'code block fence monospace', kind: 'insert', text: blankCode(), focus: true },
  { id: 'map', label: 'Map', hint: 'A picture of one of your maps', keys: 'map dungeon picture atlas', kind: 'insert', text: writeMap(null), focus: true },
];
/* these file the new line under a heading of the note (its sections) and take you there */
export const fileItems = sections => (sections || []).map(s => ({ id: 'sec-' + norm(s).replace(/ /g, '-'), label: s === 'NPCs' ? 'NPC' : s === 'Plot points' ? 'Plot point' : SESSION_SECTIONS.includes(s) ? s.replace(/s$/, '') : s, hint: 'Goes under “' + s + '”', keys: (s + ' ' + (ALIASES[norm(s)] || []).join(' ')).toLowerCase(), kind: 'file', section: s }));
export const filterSlash = (q, sections = SESSION_SECTIONS) => {
  const k = norm(q);
  return [...SLASH, ...fileItems(sections)].filter(i => !k || i.label.toLowerCase().includes(k) || i.keys.includes(k));
};
