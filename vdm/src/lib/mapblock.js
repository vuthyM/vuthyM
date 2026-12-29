/* A map inside a note is a small fenced block, so the file stays an ordinary note:
   ```map
   The Crypt
   id: 3f2a...
   ```
   The id finds the map; the name is for people, and finds it when the map was made anew. */
export function parseMap(text) {
  const m = /^(`{3,}|~{3,})[ \t]*map[ \t]*\n([\s\S]*?)\n?\1[ \t]*$/i.exec(String(text || '').trim());
  if (!m) return null;
  let id = '', name = '';
  for (const l of m[2].split('\n').map(x => x.trim()).filter(Boolean)) { const k = /^id:\s*([\w-]+)$/i.exec(l); if (k) id = k[1]; else if (!name) name = l; }
  return { id, name };
}
export const writeMap = m => '```map\n' + (m ? m.name.replace(/[`\n]/g, '') + '\nid: ' + m.id + '\n' : '\n') + '```';
/* opens a map, at one of its rooms or pins if one is named; the app listens (ui/app.jsx) */
export const showMap = (id, at = '') => window.dispatchEvent(new CustomEvent('vdm:map', { detail: { id, at } }));
