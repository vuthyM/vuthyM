/* How a creature moves and what it senses besides light, as the map wants it: metres. From a stat block, from a hero's note, or from what is typed there. */
import { entriesOf } from './powers.js';

const M = '(\\d+(?:[.,]\\d+)?)\\s*(ft|feet|foot|\')?';
const metres = (n, ft) => { const v = parseFloat(String(n).replace(',', '.')); return ft ? Math.round(v * 0.3 * 2) / 2 : v; };
const said = (text, word) => { const m = new RegExp('\\b' + word + '\\w*[^\\d,;]{0,12}' + M, 'i').exec(text); return m ? metres(m[1], m[2]) : 0; };
/* "40 ft., Climb 40 ft., Fly 80 ft." -> { speed: 12, fly: 24 }; "9 m" and "9" too */
export function speedOf(text) {
  const t = String(text ?? ''), w = new RegExp('^\\s*(?:walk\\w*\\s*)?' + M, 'i').exec(t);
  return { speed: w ? metres(w[1], w[2]) : said(t, 'walk'), fly: said(t, 'fly') };
}
/* "Blindsight 60 ft., Darkvision 120 ft." -> { dark: 36, blindsight: 18, truesight: 0, tremor: 0 } */
export const sensesOf = text => { const t = String(text ?? ''); return { dark: said(t, 'darkvision'), blindsight: said(t, 'blindsight'), truesight: said(t, 'truesight'), tremor: said(t, 'tremorsense') }; };
/* the farthest a melee attack of it reaches; 0 when nothing says more than the usual 1.5 m */
export function reachOf(m) {
  let best = 0;
  for (const [, text] of entriesOf(m)) if (/melee/i.test(text)) for (const r of text.matchAll(new RegExp('reach\\s+' + M, 'gi'))) best = Math.max(best, metres(r[1], r[2]));
  return best > 1.5 ? best : 0;
}
export const bodyOf = m => ({ ...speedOf(m.sp), ...sensesOf(m.se), reach: reachOf(m) });
