/* How smooth scrolling is: frame times while the note page and the notes list are scrolled, for variants of the glass styling. Prints numbers; changes nothing.
   node bench/scroll.mjs [variant ...]   variants: base, nosheetblur, noblur, text */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const VARIANTS = { base: '', nosheetblur: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}', text: '.sheet{text-shadow:none!important}',
  noblur: '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}', both: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;text-shadow:none!important}' };
Object.assign(VARIANTS, {
  cv: '.blk{content-visibility:auto;contain-intrinsic-size:auto 48px}',
  contain: '.blk{contain:layout paint style}',
  noshadow: '*{box-shadow:none!important;text-shadow:none!important}',
  nogrip: '.grip{display:none!important}',
  notrans: '*{transition:none!important;animation:none!important}',
  nofilter: '.frame::before{filter:none!important}',
  noframe: '.frame::before,.frame::after{display:none!important}',
  opaque: '.sheet{background:#261d0e!important;backdrop-filter:none!important}.frame::before,.frame::after{display:none!important}',
});
Object.assign(VARIANTS, {
  c1: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.frame::before{filter:none!important}',
  c2: '.sheet{background:#261d0e!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
  c3: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.frame::before,.frame::after{display:none!important}',
  c4: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.frame::after{display:none!important}',
  c5: '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.frame::before{display:none!important}',
});
const NB = '.sheet{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';
Object.assign(VARIANTS, {
  d1: NB + '.frame::before{will-change:transform}',
  d2: NB + '.frame::before{will-change:transform}.frame::after{will-change:transform}',
  d3: '.frame::before{will-change:transform}',
  d4: NB + '.frame::before{filter:none!important}.frame::after{will-change:transform}',
});
const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VARIANTS);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
for (const v of which) {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 920 } }); await ctx.addInitScript(() => { try { localStorage.setItem('vdm:mode', 'notes'); } catch (e) { /* off */ } });
  const pg = await ctx.newPage(); await pg.goto('file://' + path.join(here, '..', 'dist', 'vdm.html')); await pg.click('#vdmPractice'); await pg.waitForSelector('.sheet');
  await pg.evaluate(async () => { const s = window.__vdm.store; let body = '# Long log\n\n'; for (let i = 0; i < 300; i++) body += (i % 20 === 0 ? '## Part ' + i / 20 + '\n\n' : '') + (i % 3 === 0 ? '- [ ] item ' + i + ' with [[Old Tam]] and **bold**\n- second ' + i : 'Paragraph ' + i + ' lorem ipsum dolor sit amet, consectetur adipiscing elit, with a [[Link]] and `code`.') + '\n\n'; for (let i = 0; i < 600; i++) await s.create('npc', 'Filler ' + i, '# Filler ' + i + '\n'); await s.create('npc', 'Long log', body); });
  await pg.waitForTimeout(500); if (VARIANTS[v]) await pg.addStyleTag({ content: VARIANTS[v] });
  await pg.click('.row >> text=Long log'); await pg.waitForSelector('.blk-view'); await pg.waitForTimeout(400);
  const run = sel => pg.evaluate(sel => new Promise(res => { const el = document.querySelector(sel); const f = []; let last = performance.now(), n = 0; const step = now => { f.push(now - last); last = now; el.scrollTop += 38; if (++n < 90) requestAnimationFrame(step); else { f.shift(); f.sort((a, b) => a - b); res({ med: f[f.length >> 1], p95: f[Math.floor(f.length * .95)], worst: f[f.length - 1], over20: f.filter(x => x > 20).length }); } }; requestAnimationFrame(step); }), sel);
  const a = await run('.stage'), l = await run('.list');
  const fmt = r => 'median ' + r.med.toFixed(1) + ' ms, slowest 1 in 20 ' + r.p95.toFixed(1) + ', worst ' + r.worst.toFixed(1) + ', frames over 20 ms: ' + r.over20 + '/89';
  console.log(v.padEnd(12) + ' note page: ' + fmt(a) + '\n' + ' '.repeat(12) + ' list:      ' + fmt(l));
  await ctx.close();
}
await b.close();
