/* Draws the app icons (pwa/icon.svg -> PNG) with the browser that is already installed. Run when the icon changes: node pwa/make-icons.mjs */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const out = path.join(here, '..', '..', 'dmforge-v2', 'server', 'vdm-icons'); fs.mkdirSync(out, { recursive: true });
const svg = fs.readFileSync(path.join(here, 'icon.svg'), 'utf8');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
async function draw(size, name, inset) {
  const pg = await b.newPage({ viewport: { width: size, height: size } });
  // "inset" keeps the picture inside the middle 80% (the part a round or squircle mask never cuts), for the maskable icon
  const body = inset ? `<div style="position:absolute;inset:${size * 0.1}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>` : svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
  await pg.setContent(`<body style="margin:0;background:#11121f;position:relative;width:${size}px;height:${size}px;overflow:hidden">${body}</body>`);
  fs.writeFileSync(path.join(out, name), await pg.screenshot({ type: 'png' })); await pg.close();
}
await draw(192, 'icon-192.png'); await draw(512, 'icon-512.png'); await draw(512, 'icon-maskable-512.png', true); await draw(180, 'apple-touch-icon.png', true);
await b.close(); console.log('icons written to', out);
