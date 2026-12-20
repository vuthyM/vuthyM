/* A fenced code block as a code box: parseCode(text) -> { fence, info, code } (or null when the block is not exactly one fenced block).
   serializeCode() writes it back, using a longer fence if the code itself contains one. Plain functions, no browser. */
export function parseCode(text) {
  const raw = String(text == null ? '' : text);
  if (/\r/.test(raw)) return null;
  const lines = raw.replace(/\n+$/, '').split('\n');
  const m = /^(`{3,}|~{3,})( ?)([^`\n]*)$/.exec(lines[0]);
  if (!m) return null;
  const fence = m[1];
  let body = lines.slice(1), closed = false;
  if (body.length && new RegExp('^' + (fence[0] === '`' ? '`' : '~') + '{' + fence.length + ',}\\s*$').test(body[body.length - 1])) { body = body.slice(0, -1); closed = true; }
  const shut = new RegExp('^' + (fence[0] === '`' ? '`' : '~') + '{' + fence.length + ',}\\s*$');
  if (body.some(l => shut.test(l))) return null;                       // a fence that closes the block in the middle: more than one block
  return { fence, sp: m[2], info: m[3].trim(), code: body.join('\n'), closed };
}
export function serializeCode(c) {
  const ch = c.fence && c.fence[0] === '~' ? '~' : '`';
  let n = Math.max(3, (c.fence || '').length);
  for (const l of String(c.code).split('\n')) { const m = new RegExp('^\\s*(' + (ch === '`' ? '`' : '~') + '{3,})').exec(l); if (m && m[1].length >= n) n = m[1].length + 1; }
  const f = ch.repeat(n);
  return f + (c.info ? (c.sp || '') + c.info : '') + '\n' + c.code + '\n' + f;
}
export const blankCode = (info = '') => serializeCode({ fence: '```', info, code: '' });
