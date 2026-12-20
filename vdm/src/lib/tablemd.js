/* A Markdown table as a grid you can edit: parseTable(text) -> { head, rows, align } (or null when the block is not a plain table),
   serializeTable() writes it back with the columns lined up. Cells keep their Markdown (bold, [[links]]...) as text. Plain functions, no browser. */
const RULE_CELL = /^:?-+:?$/;

function splitRow(s) {
  let t = s.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const cells = []; let cur = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\' && t[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

export function parseTable(text) {
  const raw = String(text == null ? '' : text);
  if (/[\t\r]/.test(raw)) return null;
  const lines = raw.replace(/\n+$/, '').split('\n');
  if (lines.length < 2 || lines.length > 200) return null;
  if (!lines.every(l => l.includes('|') && l.trim())) return null;
  const head = splitRow(lines[0]), rule = splitRow(lines[1]);
  if (head.length < 1 || head.length > 24 || head.length !== rule.length || !rule.every(c => RULE_CELL.test(c))) return null;
  const align = rule.map(c => (c.startsWith(':') && c.endsWith(':') ? 'c' : c.endsWith(':') ? 'r' : c.startsWith(':') ? 'l' : ''));
  const rows = [];
  for (const l of lines.slice(2)) {
    const cells = splitRow(l);
    if (cells.length > head.length) return null;                    // extra cells would be lost: leave it to the plain editor
    while (cells.length < head.length) cells.push('');
    rows.push(cells);
  }
  return { head, rows, align };
}

const clean = s => String(s == null ? '' : s).replace(/\s*\n\s*/g, ' ').replace(/\\?\|/g, '\\|').trim();
export function serializeTable(t) {
  const head = t.head.map(clean), rows = t.rows.map(r => r.map(clean));
  const w = head.map((h, c) => Math.max(3, h.length, ...rows.map(r => (r[c] || '').length)));
  const pad = (s, c) => s + ' '.repeat(Math.max(0, w[c] - s.length));
  const row = cells => '| ' + cells.map((s, c) => pad(s, c)).join(' | ') + ' |';
  const rule = t.align.map((a, c) => { const d = '-'.repeat(w[c]); return a === 'c' ? ':' + d.slice(2) + ':' : a === 'r' ? d.slice(1) + ':' : a === 'l' ? ':' + d.slice(1) : d; });
  return [row(head), '| ' + rule.join(' | ') + ' |', ...rows.map(row)].join('\n');
}

/* a new table: columns wide, rows tall (not counting the header row) */
export const blankTable = (cols = 3, rows = 2) => serializeTable({ head: Array(cols).fill(''), rows: Array.from({ length: rows }, () => Array(cols).fill('')), align: Array(cols).fill('') });
