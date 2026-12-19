import test from 'node:test';
import assert from 'node:assert/strict';
import { segments } from '../src/lib/spoilers.js';

test('a plain note is one open part', () => {
  const s = segments('# Old Tam\n\nA ferryman.\n\n- one\n- two\n');
  assert.equal(s.length, 1); assert.equal(s[0].secret, false); assert.match(s[0].text, /A ferryman/);
});
test('a Secrets section is hidden up to the next heading of the same level', () => {
  const s = segments('# Tam\n\nHello.\n\n## Secrets\n\nHe is the thief.\n\n### Why\n\nDebt.\n\n## Home\n\nA hut.\n');
  assert.deepEqual(s.map(x => x.secret), [false, true, false]);
  assert.match(s[1].text, /He is the thief/); assert.match(s[1].text, /Debt/); assert.match(s[2].text, /A hut/);
});
test('a DM callout and a "Secret:" line are hidden, with what is indented under the line', () => {
  const s = segments('Visible.\n\n> [!secret] Careful\n> It is a trap.\n\nStill visible.\n\n- **Secret:** the key\n  is under the mat\n- ordinary\n');
  assert.deepEqual(s.map(x => x.secret), [false, true, false, true, false]);
  assert.match(s[1].text, /trap/); assert.match(s[3].text, /under the mat/); assert.match(s[4].text, /ordinary/);
});
test('nothing is lost: open and hidden parts together hold every line', () => {
  const body = 'a\n\n## For the DM\n\nb\n\n## Next\n\nc\n';
  const all = segments(body).map(x => x.text).join('\n');
  for (const w of ['a', 'b', 'c', '## For the DM', '## Next']) assert.ok(all.includes(w), w);
});
test('comments are dropped, a code fence is never cut', () => {
  const s = segments('x %%gm only%% y\n\n```\n## Secrets\n```\n');
  assert.equal(s.length, 1); assert.ok(!s[0].text.includes('gm only')); assert.equal(s[0].secret, false);
});
test('an empty note has no parts', () => { assert.deepEqual(segments(''), []); assert.deepEqual(segments(null), []); });
