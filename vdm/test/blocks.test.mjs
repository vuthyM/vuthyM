import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlocks, serializeBlocks, headingOf, sectionRange, fileUnder, sectionHas, enter, toggleCheck, sameHeading, filterSlash, SESSION_SECTIONS, IDEA_SECTIONS } from '../src/lib/blocks.js';

const body = `# Session 14

## Prep

> [!warning] MUST HAPPEN
> - [ ] Calder's confession
> - [ ] The party chooses

Thread: [[The Missing Bells]]. Run the cellar.

## Scenes

- [ ] The gate
- [ ] The stair

\`\`\`
a fenced

block
\`\`\`

## Secrets and clues

- The bells are in the vault
`;

test('text goes to blocks and back without losing anything', () => {
  const b = parseBlocks(body);
  assert.equal(serializeBlocks(b), body);
  assert.equal(b[0].text, '# Session 14');
  assert.ok(b.some(x => x.text.startsWith('> [!warning]') && x.text.includes('The party chooses')), 'a callout is one block');
  assert.ok(b.some(x => x.text.startsWith('```') && x.text.includes('a fenced\n\nblock')), 'a fenced block keeps its blank line');
});
test('a heading with its text right underneath gets a blank line between them', () => {
  assert.equal(serializeBlocks(parseBlocks('## A\n- x\n')), '## A\n\n- x\n');
});
test('extra blank lines are tidied to one, and nothing else changes', () => {
  assert.equal(serializeBlocks(parseBlocks('a\n\n\n\nb\n')), 'a\n\nb\n');
  assert.equal(serializeBlocks(parseBlocks('')), '\n');
});
test('windows line endings are read', () => {
  assert.deepEqual(parseBlocks('a\r\n\r\nb').map(x => x.text), ['a', 'b']);
});
test('headings', () => {
  assert.deepEqual(headingOf('## Plot points'), { level: 2, title: 'Plot points' });
  assert.equal(headingOf('not a heading'), null);
  assert.equal(headingOf('## two\nlines'), null);
});
test('headings match by meaning, not spelling', () => {
  assert.ok(sameHeading('Secrets and clues', 'Secrets'));
  assert.ok(sameHeading('NPC', 'NPCs'));
  assert.ok(!sameHeading('Prep', 'Scenes'));
});
test('a section runs to the next heading of the same level', () => {
  const b = parseBlocks(body);
  const [i, end] = sectionRange(b, 'Scenes');
  assert.equal(b[i].text, '## Scenes');
  assert.equal(b[end].text.startsWith('```'), false);   // the list is in, the fenced block after it is still in (no heading between)
  assert.equal(sectionRange(b, 'Subjects')[0], -1);
});
test('filing under an existing heading joins its list', () => {
  const b = parseBlocks(body);
  const r = fileUnder(b, 'Scenes', '- [ ] The vault');
  assert.equal(r.created, false);
  assert.ok(r.merged);
  const t = serializeBlocks(r.blocks);
  assert.ok(t.includes('- [ ] The stair\n- [ ] The vault'));
});
test('filing under an alias lands in the note\'s own section', () => {
  const r = fileUnder(parseBlocks(body), 'Secrets', '- The key is in the well');
  assert.ok(serializeBlocks(r.blocks).includes('## Secrets and clues\n\n- The bells are in the vault\n- The key is in the well'));
  assert.equal(r.created, false);
});
test('a missing heading is made in the right place in the order', () => {
  const b = parseBlocks('## Subjects\n\n- a\n\n## Scenes\n\n- [ ] x\n');
  const r = fileUnder(b, 'NPCs', '- [[Calder]]');
  const t = serializeBlocks(r.blocks);
  assert.ok(r.created);
  assert.ok(t.indexOf('## Subjects') < t.indexOf('## NPCs') && t.indexOf('## NPCs') < t.indexOf('## Scenes'), t);
});
test('a missing heading with nothing after it goes at the end', () => {
  const r = fileUnder(parseBlocks('hello\n'), 'Plot points', '- the bells');
  assert.equal(serializeBlocks(r.blocks), 'hello\n\n## Plot points\n\n- the bells\n');
});
test('filing without text starts an empty item with the right marker', () => {
  const r = fileUnder(parseBlocks('x\n'), 'Scenes', null);
  assert.ok(serializeBlocks(r.blocks).endsWith('## Scenes\n\n- [ ] \n'));
});
test('sectionHas finds a link already listed', () => {
  const b = fileUnder(parseBlocks('x\n'), 'NPCs', '- [[Brother Calder]]').blocks;
  assert.ok(sectionHas(b, 'NPCs', 'Brother Calder'));
  assert.ok(!sectionHas(b, 'NPCs', 'Mireille Vane'));
  assert.ok(!sectionHas(b, 'Locations', 'Brother Calder'));
});
test('Enter in a list carries on the list', () => {
  assert.deepEqual(enter('- one', 5), { kind: 'continue', insert: '\n- ' });
  assert.deepEqual(enter('- [ ] one', 9), { kind: 'continue', insert: '\n- [ ] ' });
  assert.deepEqual(enter('1. one', 6), { kind: 'continue', insert: '\n2. ' });
});
test('Enter on an empty item leaves the list', () => {
  assert.deepEqual(enter('- one\n- ', 8), { kind: 'leave', keep: '- one' });
  assert.deepEqual(enter('- ', 2), { kind: 'leave', keep: '' });
});
test('Enter in a paragraph splits it at the caret', () => {
  assert.deepEqual(enter('hello world', 5), { kind: 'split', before: 'hello', after: 'world', headingBreak: false });
  assert.equal(enter('## Title', 8).headingBreak, true);
});
test('Enter in a quote carries on the quote and leaves on an empty line', () => {
  assert.equal(enter('> hi', 4).insert, '\n> ');
  assert.equal(enter('> hi\n> ', 7).kind, 'leave');
});
test('ticking a box changes only that box', () => {
  const t = '- [ ] a\n- [x] b\n- [ ] c';
  assert.equal(toggleCheck(t, 0), '- [x] a\n- [x] b\n- [ ] c');
  assert.equal(toggleCheck(t, 1), '- [ ] a\n- [ ] b\n- [ ] c');
  assert.equal(toggleCheck('> - [ ] q', 0), '> - [ ] q');   // inside a callout it is the preview's job
});
test('the slash menu filters by name and by what you mean', () => {
  assert.ok(filterSlash('plot').some(i => i.section === 'Plot points'));
  assert.ok(filterSlash('clue').some(i => i.section === 'Secrets'));
  assert.ok(filterSlash('').length > 10);
  assert.ok(!filterSlash('plot', null).some(i => i.kind === 'file'));
  assert.ok(filterSlash('hook', IDEA_SECTIONS).some(i => i.section === 'Hook'), 'an idea has its own sections');
  assert.equal(SESSION_SECTIONS.length, 7);
});
