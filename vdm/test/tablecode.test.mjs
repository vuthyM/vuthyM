import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTable, serializeTable, blankTable } from '../src/lib/tablemd.js';
import { parseCode, serializeCode, blankCode } from '../src/lib/codemd.js';

test('a table is read into a grid and written back lined up', () => {
  const t = parseTable('| Name | HP |\n| :-- | --: |\n| Old Tam | 4 |\n| Brother Calder |');
  assert.deepEqual(t.head, ['Name', 'HP']); assert.deepEqual(t.align, ['l', 'r']); assert.deepEqual(t.rows, [['Old Tam', '4'], ['Brother Calder', '']]);
  const s = serializeTable(t);
  assert.equal(s, '| Name           | HP  |\n| :------------- | --: |\n| Old Tam        | 4   |\n| Brother Calder |     |');
  assert.deepEqual(parseTable(s), t);
});
test('tables without outer pipes, pipes inside cells and centred columns', () => {
  const t = parseTable('a | b\n:-:|---\nx \\| y | z');
  assert.deepEqual(t.rows, [['x \\| y', 'z']]); assert.deepEqual(t.align, ['c', '']);
  const u = { head: ['a'], rows: [['has | pipe', 'ignored?'].slice(0, 1)], align: [''] };
  assert.ok(serializeTable(u).includes('has \\| pipe'));
  assert.equal(parseTable(serializeTable(t)).rows[0][0], 'x \\| y');
});
test('what is not a plain table is left alone', () => {
  for (const x of ['just text', '| a |', 'a | b\nno rule here', '| a | b |\n| - |', '| a |\n| - |\n| 1 | 2 |', '| a |\n| x |']) assert.equal(parseTable(x), null, x);
});
test('a new table is a table', () => { const t = parseTable(blankTable(3, 2)); assert.equal(t.head.length, 3); assert.equal(t.rows.length, 2); });

test('a fenced block is a code box', () => {
  assert.deepEqual(parseCode('```js\nlet a = 1;\n\nlet b;\n```'), { fence: '```', sp: '', info: 'js', code: 'let a = 1;\n\nlet b;', closed: true });
  assert.equal(parseCode('~~~\nx\n~~~').fence, '~~~');
  assert.equal(parseCode('```\nnever closed').closed, false);
  assert.equal(serializeCode(parseCode('```js\nlet a = 1;\n```')), '```js\nlet a = 1;\n```');
  assert.equal(serializeCode(parseCode('~~~\nx\n~~~')), '~~~\nx\n~~~');
});
test('code that contains a fence gets a longer one', () => {
  const s = serializeCode({ fence: '```', info: 'md', code: 'a\n```\nb' });
  assert.equal(s, '````md\na\n```\nb\n````'); assert.equal(parseCode(s).code, 'a\n```\nb');
});
test('not exactly one fenced block means not a code box', () => {
  for (const x of ['text', '```\na\n```\nmore\n```\nb\n```', '    indented', 'a\n```\nb\n```']) assert.equal(parseCode(x), null, x);
  const b = parseCode(blankCode('py')); assert.equal(b.info, 'py'); assert.equal(b.code, '');
});
