import { DM_HEADING, DM_CALLOUT, DM_LINE, SECRET_PIN, MAP_FENCE, indentOf } from '../../../dmforge-v2/src/core/playersafe.js';

/* A note's text cut into the parts anyone may read and the parts that are for the DM only, using the same rules as the players' side
   (a section headed Secrets, Clues or For the DM; a DM or secret callout; a "Secret:" line; a secret map pin), so the two always agree.
   Comments are dropped. Nothing is changed in the note: this only decides what to hide behind a warning. */
export function segments(body) {
  const lines = String(body || '').replace(/\r\n?/g, '\n').replace(/%%[\s\S]*?%%/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const out = []; let cur = null;
  const put = (secret, line) => {
    if (!line.trim() && cur) { cur.lines.push(line); return; }          // a blank line stays with the part it is in
    if (!cur || cur.secret !== secret) { cur = { secret, lines: [] }; out.push(cur); }
    cur.lines.push(line);
  };
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!fence && MAP_FENCE.test(l)) { put(true, l); while (i + 1 < lines.length) { put(true, lines[++i]); if (/^\s*(```|~~~)/.test(lines[i])) break; } continue; }   // a map shows the whole place
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; put(false, l); continue; }
    if (fence) { put(false, l); continue; }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h && DM_HEADING.test(h[2].replace(/[*_`]/g, '').trim())) {
      const level = h[1].length;
      put(true, l); i++;
      let f = false;
      while (i < lines.length) {
        if (/^\s*(```|~~~)/.test(lines[i])) f = !f;
        const m = !f && /^(#{1,6})\s+\S/.exec(lines[i]);
        if (m && m[1].length <= level) break;
        put(true, lines[i]); i++;
      }
      i--;
      continue;
    }
    if (DM_CALLOUT.test(l)) { put(true, l); while (i + 1 < lines.length && /^>/.test(lines[i + 1])) put(true, lines[++i]); continue; }
    if (DM_LINE.test(l)) {
      put(true, l); const ind = indentOf(l);
      while (i + 1 < lines.length && lines[i + 1].trim() && indentOf(lines[i + 1]) > ind) put(true, lines[++i]);
      continue;
    }
    if (SECRET_PIN.test(l)) { put(true, l); continue; }
    put(false, l);
  }
  return out.map(s => ({ secret: s.secret, text: s.lines.join('\n').replace(/^\n+|\n+$/g, '') })).filter(s => s.text.trim());
}
