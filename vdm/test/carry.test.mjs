import test from 'node:test';
import assert from 'node:assert/strict';
import { carryOver, carrySummary } from '../src/lib/carry.js';

const prev = `# Session 4

> [!warning] MUST HAPPEN
> - [x] Calder confesses
> - [ ] The party chooses what to do with the clappers

## Scenes

- [x] The gate
- [ ] The cellar stair (30 min)
- [ ] The Choir answers

> [!danger]- Encounter: Ambush at the weir
> - 3× Goblin
> - 1× Ogre

> [!danger]- Encounter: Already fought
> - 2× Wolf
> Ran in combat: 2026-11-02

## Next time

- [ ] Ask Finch about the key
- [x] Pay the ferryman
`;
test('what was left undone comes with the next session', () => {
  const c = carryOver(prev, 'Session 4');
  assert.equal(c.count, 1 + 1 + 2 + 1);
  assert.ok(c.markdown.includes('> - [ ] The party chooses what to do with the clappers'));
  assert.ok(c.markdown.includes('> - [ ] Ask Finch about the key (next time)'));
  assert.ok(!c.markdown.includes('Calder confesses'), 'ticked items stay behind');
  assert.ok(c.markdown.includes('- [ ] The cellar stair (30 min)') && c.markdown.includes('- [ ] The Choir answers') && !c.markdown.includes('The gate'));
  assert.ok(c.markdown.includes('Encounter: Ambush at the weir') && c.markdown.includes('3× Goblin'));
  assert.ok(!c.markdown.includes('Already fought'), 'an encounter that was run stays behind');
});
test('it says what came across, in words', () => {
  assert.equal(carrySummary(carryOver(prev, 'Session 4')), '1 must-happen, 1 for next time, 2 unfinished scenes, 1 unrun encounter');
});
test('a finished session carries nothing', () => {
  const c = carryOver('# S\n\n> [!warning] MUST HAPPEN\n> - [x] done\n\n## Scenes\n\n- [x] done\n', 'S');
  assert.equal(c.count, 0); assert.equal(c.markdown, '');
});
test('a session with no structure carries nothing and does not fail', () => {
  assert.equal(carryOver('just words', 'S').count, 0);
  assert.equal(carryOver('', '').count, 0);
});
