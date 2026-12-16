/* typing and opening in one very long note (a campaign log that has grown for years). Prints the numbers; changes nothing. */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const B = +(process.argv[2] || 1000);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 920 } }); await ctx.addInitScript(() => { try { localStorage.setItem('vdm:mode', 'notes'); } catch (e) { /* off */ } });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto('file://' + path.join(here, '..', 'dist', 'vdm.html')); await pg.click('#vdmPractice'); await pg.waitForSelector('.sheet');
const made = await pg.evaluate(async B => { const s = window.__vdm.store; let body = '# Long log\n\n'; for (let i = 0; i < B; i++) body += (i % 25 === 0 ? '## Part ' + i / 25 + '\n\n' : '') + (i % 3 === 0 ? '- [ ] item ' + i + ' with [[Old Tam]] and **bold**\n- second ' + i : 'Paragraph ' + i + ' lorem ipsum dolor sit amet, consectetur adipiscing elit, with a [[Link]] and `code`.') + '\n\n'; const n = await s.create('npc', 'Long log', body); return n && n.path; }, B);
if (!made) { console.log('could not make the long note'); process.exit(1); }
await pg.waitForTimeout(300); let t = Date.now();
await pg.click('.row >> text=Long log'); await pg.waitForSelector('.blk-view'); console.log(B + ' blocks: open the note ' + (Date.now() - t) + ' ms, ' + await pg.locator('.blk').count() + ' blocks on the page');
await pg.click('.blk-view >> nth=5'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.press('End');
const lat = []; for (let i = 0; i < 40; i++) { const t0 = Date.now(); await pg.keyboard.type('a'); await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); lat.push(Date.now() - t0); }
lat.sort((x, y) => x - y); console.log('typing in it: median ' + lat[20] + ' ms, slowest ' + lat[38] + ' ms (a blank screen needs ~33)');
console.log(errs.length ? 'ERRORS ' + errs.join('|') : 'no page errors'); await b.close();
