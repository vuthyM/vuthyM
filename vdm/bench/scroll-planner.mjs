/* frame times while the Planner's scrolling areas are scrolled (the session page and the bench of tools). Prints numbers; changes nothing. */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const extra = process.argv[2] || '';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 920 } }); await ctx.addInitScript(() => { try { localStorage.setItem('vdm:mode', 'planner'); } catch (e) { /* off */ } });
const pg = await ctx.newPage(); await pg.goto('file://' + path.join(here, '..', 'dist', 'vdm.html')); await pg.click('#vdmPractice'); await pg.waitForSelector('.pad');
await pg.evaluate(async () => { const s = window.__vdm.store; const n = s.byType('session')[0]; let add = ''; for (let i = 0; i < 250; i++) add += (i % 3 ? 'Paragraph ' + i + ' lorem ipsum dolor sit amet, consectetur adipiscing elit with [[Old Tam]].' : '- item ' + i + '\n- more ' + i) + '\n\n'; await s.addTo(n.path, { markdown: add }); });
if (extra) await pg.addStyleTag({ content: extra }); await pg.waitForTimeout(600);
const run = sel => pg.evaluate(sel => new Promise(res => { const el = document.querySelector(sel); if (!el) return res(null); const f = []; let last = performance.now(), n = 0; const step = now => { f.push(now - last); last = now; el.scrollTop += 38; if (++n < 70) requestAnimationFrame(step); else { f.shift(); f.sort((a, b) => a - b); res({ med: f[f.length >> 1], worst: f[f.length - 1], over20: f.filter(x => x > 20).length, max: el.scrollHeight - el.clientHeight }); } }; requestAnimationFrame(step); }), sel);
for (const sel of ['.sheet.in-pad', '.bench']) { const r = await run(sel); console.log(sel.padEnd(14), r ? 'median ' + r.med.toFixed(1) + ' ms, worst ' + r.worst.toFixed(1) + ', frames over 20 ms: ' + r.over20 + '/68 (scrollable ' + r.max + ' px)' : 'not found'); }
await b.close();
