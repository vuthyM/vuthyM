/* Builds vdm into one HTML file (dist/vdm.html). The same file is what the desktop apps (Mac, Windows) and the hosted site serve.
   Until vdm has its own package list it borrows DM Forge's installed packages and its note-reading code. */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { CHANGELOG } from '../dmforge-v2/src/core/changelog.js';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const out = path.join(here, 'dist'); fs.mkdirSync(out, { recursive: true });
const version = fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim();
const result = await build({
  entryPoints: [path.join(here, 'src/ui/main.jsx')], bundle: true, write: false, outdir: out, format: 'iife',
  jsx: 'automatic', jsxImportSource: 'preact', minify: !process.env.NOMIN, target: ['chrome110', 'safari16'],
  nodePaths: [path.join(here, '../dmforge-v2/node_modules')],
  loader: { '.css': 'css', '.woff2': 'dataurl' }, legalComments: 'none', define: { __VDM_VERSION__: JSON.stringify(version), __VDM_NEWS__: JSON.stringify(CHANGELOG.slice(0, 4)) }, logLevel: 'warning',
});
let js = '', css = '';
for (const f of result.outputFiles) { if (f.path.endsWith('.js')) js = f.text; else if (f.path.endsWith('.css')) css = f.text; }
/* the tab icon (pwa/favicon.svg: a gold hexagon with a v, transparent around it), inlined so the single file stays single and works signed out, offline and from a file */
const icon = 'data:image/svg+xml,' + encodeURIComponent(fs.readFileSync(path.join(here, 'pwa/favicon.svg'), 'utf8').replace(/\s*\n\s*/g, ''));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="vdm-version" content="${version}"><title>vdm</title>
<link rel="icon" type="image/svg+xml" href="${icon}">
<!--DMF_SERVER-->
<style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>
`;
fs.writeFileSync(path.join(out, 'vdm.html'), html);
console.log('Built dist/vdm.html (' + Math.round(html.length / 1024) + ' KB)');
