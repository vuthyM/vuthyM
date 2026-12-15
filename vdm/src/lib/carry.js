/* Starting the next session: what was left unfinished in the last one comes with it.
   Carried: the MUST HAPPEN items not ticked, the "Next time" tasks, the scenes not ticked, and the encounters that were never run. */
import { mustHappen, nextTime } from '../../../dmforge-v2/src/core/forgetting.js';
import { parseEncounters } from '../../../dmforge-v2/src/core/encounters.js';
import { parseBlocks } from './blocks.js';

const SCENE = /^\s*[-*]\s+\[ \]\s+(.+?)\s*$/;
function unticked(body, heading) {
  const lines = String(body || '').split(/\r?\n/);
  const i = lines.findIndex(l => new RegExp('^##\\s+' + heading + '\\s*$', 'i').test(l));
  if (i < 0) return [];
  const out = [];
  for (let j = i + 1; j < lines.length; j++) { if (/^#{1,2}\s/.test(lines[j])) break; const m = SCENE.exec(lines[j]); if (m) out.push(m[1]); }
  return out;
}
export function carryOver(prevBody, prevName) {
  const must = mustHappen(prevBody).map(x => x.text);
  const nxt = nextTime(prevBody).map(x => x.text);
  const scenes = unticked(prevBody, 'Scenes');
  const encs = parseEncounters(prevBody).filter(e => !e.ran && e.items.length);
  const items = [...must, ...nxt.filter(t => !must.includes(t))];
  const from = prevName ? ' (from ' + prevName + ')' : '';
  const blocks = [];
  if (items.length) blocks.push('> [!warning] MUST HAPPEN\n' + items.map(t => '> - [ ] ' + t + (must.includes(t) ? '' : ' (next time)')).join('\n'));
  if (scenes.length) blocks.push('## Scenes\n\n' + scenes.map(t => '- [ ] ' + t).join('\n'));
  for (const e of encs) blocks.push(e.text);
  const count = items.length + scenes.length + encs.length;
  return { markdown: blocks.join('\n\n'), count, parts: { must: must.length, nextTime: nxt.length, scenes: scenes.length, encounters: encs.length }, from };
}
export const carrySummary = c => [c.parts.must && c.parts.must + ' must-happen', c.parts.nextTime && c.parts.nextTime + ' for next time', c.parts.scenes && c.parts.scenes + ' unfinished scene' + (c.parts.scenes === 1 ? '' : 's'), c.parts.encounters && c.parts.encounters + ' unrun encounter' + (c.parts.encounters === 1 ? '' : 's')].filter(Boolean).join(', ');
void parseBlocks;
