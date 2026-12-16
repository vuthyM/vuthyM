/* What you would feel: vdm in a real browser against a real server with a big campaign, with the network slowed to something like Tailscale
   from a laptop (40 ms each way). Prints the numbers; changes nothing. */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
import { bigVault } from './gen.mjs';
const here = path.dirname(url.fileURLToPath(import.meta.url)); const root = path.join(here, '..', '..', 'dmforge-v2');
const N = +(process.argv[2] || 1500), LAT = +(process.argv[3] || 40);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmb-')); const vault = path.join(tmp, 'vault'), data = path.join(tmp, 'data');
const { files } = bigVault(N);
for (const [p, t] of Object.entries(files)) { const f = path.join(vault, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const PORT = 8797, TOKEN = 'bench-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Bench', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 80 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
const base = 'http://127.0.0.1:' + PORT;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 960 } });
const pg = await ctx.newPage();
const cdp = await ctx.newCDPSession(pg);
await cdp.send('Network.enable');
const throttle = on => cdp.send('Network.emulateNetworkConditions', { offline: false, latency: on ? LAT : 0, downloadThroughput: on ? 6e6 : -1, uploadThroughput: on ? 2e6 : -1 });
const R = []; const say = (k, v, note = '') => { R.push([k, v]); console.log(k.padEnd(62) + (typeof v === 'number' ? v.toFixed(0).padStart(7) + ' ms' : String(v).padStart(10)) + (note ? '  ' + note : '')); };
const t0 = () => Date.now();
console.log('\n=== ' + N + ' notes, network +' + LAT + ' ms latency');
await pg.goto(base + '/'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); await pg.waitForSelector('.dir-list', { timeout: 60000 }).catch(() => {});
await throttle(true);

// 1. the file itself, then opening the campaign (a vault with one campaign opens straight into it)
let t = t0(); await pg.goto(base + '/vdm'); await pg.waitForSelector('#root > *', { timeout: 60000 });
const nav = await pg.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const p = performance.getEntriesByType('paint').find(x => x.name === 'first-contentful-paint'); return { fcp: p ? p.startTime : 0, enc: n.encodedBodySize, dec: n.decodedBodySize }; });
say('page: first paint after the address is entered', nav.fcp, '(' + (nav.enc / 1024 | 0) + ' KB sent, ' + (nav.dec / 1024 | 0) + ' KB of code)');
await pg.waitForSelector('.home', { timeout: 180000 }); say('open the campaign, first time (nothing saved on this computer)', t0() - t);
t = t0(); await pg.reload(); await pg.waitForSelector('.home', { timeout: 180000 }); say('open the campaign again (saved copy on this computer)', t0() - t);
await throttle(false);
const frames = () => pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
let base2 = 0; { const a = t0(); for (let i = 0; i < 20; i++) await frames(); base2 = (t0() - a) / 20; }
say('(a blank screen takes this long to show anything: two frames)', base2);
const heap = () => pg.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0));
say('memory after opening (MB)', await heap());
// 3. moving around
/* timed inside the page (a click, then the second frame after it), so the test tool's own delays are not counted */
const inPage = (sel, pre = '') => pg.evaluate(async ([sel, pre]) => { const el = document.querySelector(sel); const t = performance.now(); el.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }, [sel, pre]);
const sw = async (id, sel, label) => { const d = await inPage(id); await pg.waitForSelector(sel, { timeout: 30000 }); say(label, d); };
await sw('#mode-notes', '.list .row', 'switch to Notes (list of every note)');
console.log('  (rows in the Notes list: ' + await pg.locator('.list .row').count() + ')');
await sw('#mode-planner', '.planner', 'switch to Planner');
await pg.waitForSelector('#cbStart'); 
await sw('#mode-home', '.home', 'switch to Home');
await sw('#mode-notes', '.list .row', 'switch back to Notes');
// 4. open a note, and type in it
say('open a note from the list', await pg.evaluate(async () => { const t = performance.now(); document.querySelectorAll('.list .row')[5].click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }));
await pg.evaluate(() => window.__vdm.store.setEditing(true));
await pg.locator('.blk-view').nth(2).click(); await pg.waitForSelector('.blk-ta');
const lat = await pg.evaluate(async () => {
  const ta = document.querySelector('.blk-ta'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const times = [];
  for (let i = 0; i < 40; i++) {
    const t = performance.now();
    document.execCommand('insertText', false, 'x');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b); return { p50: times[20], p95: times[38], max: times[39] };
});
say('typing: one keystroke until it is on screen (median)', lat.p50); say('typing: slowest 1 in 20', lat.p95);
// 5. the finder and a search
await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5);
let s2 = t0(); await pg.keyboard.press('Control+k'); await pg.waitForSelector('#vdmFind'); say('Ctrl+K: open the finder', t0() - s2);
s2 = t0(); await pg.keyboard.type('note 4'); await pg.waitForFunction(() => document.querySelectorAll('.qf-i').length > 0); say('finder: typing a search until results show', t0() - s2);
await pg.keyboard.press('Escape');
// 6. combat
await pg.click('#mode-planner'); await pg.waitForSelector('#cbStart'); await pg.click('#cbStart'); await pg.waitForSelector('.ribbon', { timeout: 10000 }).catch(() => {});
await pg.evaluate(() => document.querySelectorAll('.cc.pc .x').forEach(b => b.click()));  // drop the party so the fight is just the 25 goblins
await pg.evaluate(() => { const s = window.__vdm.store; });
s2 = t0(); await pg.fill('#cbAdd', 'goblin'); await pg.waitForSelector('.addres button', { timeout: 20000 }); say('combat: first search of the monster book (unpacks it)', t0() - s2);
await pg.fill('.addc input.num', '25'); await pg.locator('.addres [data-add]').first().click(); await pg.waitForSelector('.cc.stack .mem', { timeout: 10000 });
console.log('  (combatants in the fight: ' + await pg.locator('.ribbon .rc').count() + ', players in this vault count as party)');
say('combat: Next turn (25 goblins on the table)', await inPage('#cbNext'));
await pg.locator('input[data-hp-in]').first().fill('-3');
say('combat: press Enter after typing -3 on one goblin', await pg.evaluate(async () => { const f = document.querySelector('input[data-hp-in]').closest('form'); const t = performance.now(); f.requestSubmit(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }));
say('memory at the end (MB)', await heap());
await b.close(); proc.kill();
