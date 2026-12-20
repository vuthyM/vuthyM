import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRich, serializeRich, nextMarker } from '../src/lib/rich.js';

const same = t => { const m = parseRich(t); assert.ok(m, 'should be accepted: ' + JSON.stringify(t)); assert.equal(serializeRich(m), t); return m; };

test('what it accepts goes back exactly as it was', () => {
  for (const t of ['', 'Just a paragraph.', 'Two\nlines of one paragraph', '## A heading', '# Title with C#', '- one\n- two\n- three', '* star\n* list', '1. first\n2. second', '3) paren',
    '- [ ] tick me\n- [x] done\n- [X] shouting', '- a\n  - nested\n    - deeper', 'Intro:\n- a\n- b', '> a quote', '> line one\n> line two',
    '> [!quote] Read aloud\n> hey son', '> [!warning] MUST HAPPEN\n> - [ ] the bell rings\n> - [ ] they hear it', '> [!secret]\n> hidden', '> [!note]+ Folded\n> body',
    'with **bold** and *italics* and [[Old Tam]] and [a link](https://x.y) and `code`', '- **Secret:** the key\n- [[Mireille Vane]] — innkeeper', '> [!quote] Read aloud\n>', '- ', '- [ ] ', '2. ', 'one trailing space '])
    same(t);
});
test('what it cannot put back exactly is left to the plain editor', () => {
  for (const t of ['```js\ncode\n```', '| a | b |\n| - | - |\n| 1 | 2 |', '---', '<div>html</div>', 'Title\n===', '    indented code', '- a\n  continuation', '> a\nlazy', 'a\n> b', '> > [!note] callout in a quote', '>> no space', 'tab\there', '[ref]: http://x', '$$x$$', 'two spaces at the end  ']) assert.equal(parseRich(t), null, JSON.stringify(t));
});
test('the symbols are taken apart', () => {
  const m = parseRich('> [!quote] Read aloud\n> hey son');
  assert.deepEqual([m.quote.mark, m.quote.title, m.lines.length, m.lines[0].k, m.lines[0].md], ['[!quote]', 'Read aloud', 1, 'p', 'hey son']);
  const l = parseRich('- [x] done thing').lines[0];
  assert.deepEqual([l.k, l.mk, l.task, l.md], ['li', '-', 'x', 'done thing']);
  const h = parseRich('### Heading').lines[0];
  assert.deepEqual([h.k, h.lvl, h.md], ['h', 3, 'Heading']);
});
test('a paragraph that only looks like a heading or list stays a paragraph', () => {
  const m = parseRich('x'); m.lines[0].md = '# not a heading'; assert.equal(serializeRich(m), '\\# not a heading');
  assert.equal(parseRich('\\# not a heading').lines[0].k, 'p');
});
test('an empty block, an empty callout body and the marker after a number', () => {
  assert.equal(serializeRich(parseRich('')), '');
  assert.equal(serializeRich(parseRich('> [!quote] Read aloud')), '> [!quote] Read aloud');
  assert.equal(nextMarker('9.'), '10.'); assert.equal(nextMarker('-'), '-'); assert.equal(nextMarker('4)'), '5)');
});
test('random blocks of supported lines survive', () => {
  let s = 7; const r = n => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n;
  const words = ['bell', '**bold**', '[[Old Tam]]', 'a', '*it*', 'x y z', '`c`', 'ferry', ''];
  for (let i = 0; i < 400; i++) {
    const quote = r(4) === 0, n = 1 + r(4), ls = [];
    for (let j = 0; j < n; j++) { const w = words[r(words.length)] + ' ' + words[r(words.length)]; const t = w.trim(); ls.push([t, '- ' + t, '1. ' + t, '- [ ] ' + t, '  - ' + t][r(5)].replace(/^( *)(\d+\.|-)\s*$/, '$1$2 ')); }
    const text = quote ? (r(2) ? '> [!quote] Title\n' : '') + ls.map(l => '> ' + l).join('\n') : ls.join('\n');
    const m = parseRich(text); if (!m) continue;
    assert.equal(serializeRich(m), text.replace(/^> $/gm, '>'), JSON.stringify(text));
  }
});

test('a quote inside a quote, and footnotes, are accepted and go back exactly', () => {
  for (const t of ['> a\n> > inner\n> back', '> > only inner', '> [!note] Title\n> body\n> > deeper\n> > > deepest', '> a\n> >\n> b', '> > - item\n> > - item two', '[^1]: the note text', '[^note]:', '[^1]: one\n[^2]: two']) same(t);
  const m = parseRich('> a\n> > inner'); assert.equal(m.lines[0].qd, undefined); assert.equal(m.lines[1].qd, 1);
  const f = parseRich('[^2]: words **bold**'); assert.equal(f.lines[0].k, 'fn'); assert.equal(f.lines[0].label, '2'); assert.equal(f.lines[0].md, 'words **bold**');
  assert.equal(parseRich('Text with a ref[^1] in it.').lines[0].md, 'Text with a ref[^1] in it.');
});
