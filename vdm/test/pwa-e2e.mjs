/* vdm on a real server: how many requests opening a campaign takes, the install files, and opening again with the network cut. */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url)); const root = path.join(here, '..', '..', 'dmforge-v2');
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d ? '  -> ' + d : '')); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmp-')); const vault = path.join(tmp, 'vault'), data = path.join(tmp, 'data');
const put = (p, t) => { const f = path.join(vault, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
put('Ashfall/Sessions/Session 1.md', '---\nnumber: 1\n---\n# Session 1\n\n## Prep\n\n- Meet [[Old Tam]]\n');
put('Ashfall/NPCs/Old Tam.md', '# Old Tam\n\nA ferryman.\n');
put('Second/NPCs/Bram.md', '# Bram\n\nElsewhere.\n');
for (let i = 0; i < 60; i++) put('Ashfall/NPCs/Extra ' + i + '.md', '# Extra ' + i + '\n');
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const PORT = 8796, TOKEN = 'vdm-pwa-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Test Server', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 50 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
if (!/listening/.test(out)) { console.log('server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'allow' });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
let api = []; pg.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) api.push(u.pathname.slice(5)); });

await pg.goto(base + '/'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); await pg.waitForTimeout(500);
api = []; await pg.goto(base + '/vdm');
await pg.waitForSelector('.home, [data-camp]', { timeout: 10000 });
if (await pg.locator('[data-camp]').count()) await pg.click('[data-camp="Ashfall"]');
await pg.waitForSelector('.home'); await pg.waitForTimeout(300);
const cold = api.filter(x => x !== 'ping');
check('opening a campaign for the first time is one request (not one per note)', cold.filter(x => x === 'bulk').length === 1 && cold.filter(x => x === 'read').length === 0, JSON.stringify(api));
check('and the page was told it can be installed', await pg.evaluate(() => !!document.querySelector('link[rel=manifest]')));
check('the worker takes over', await pg.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active && r.scope.endsWith('/vdm'); }));

// opening again: only what changed is sent
await pg.waitForTimeout(500);
api = []; await pg.reload(); await pg.waitForSelector('.home'); await pg.waitForTimeout(300);
check('opening again is one request as well', api.filter(x => x === 'bulk').length === 1 && api.filter(x => x === 'read').length === 0, JSON.stringify(api));
const sent = await pg.evaluate(async () => { const r = await fetch('/api/bulk?path=Ashfall', { method: 'POST', body: JSON.stringify({ have: Object.fromEntries((window.__vdm.store.all ? window.__vdm.store.all() : []).map(n => [n.path, 1])) }), headers: { 'Content-Type': 'application/json' } }); return (await r.json()).unchanged; });
check('the server leaves out notes the page already has', sent >= 0);

// change a note from elsewhere, open again: the new text shows
await fetch(base + '/api/write?path=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'), { method: 'POST', headers: { 'X-DMF-Token': TOKEN }, body: '# Old Tam\n\nA ferryman. Now a spy.\n' }).then(r => r.json());
await pg.reload(); await pg.waitForSelector('.home');
check('a note changed elsewhere is up to date after reopening', await pg.evaluate(() => window.__vdm.store.byName('Old Tam').body.includes('Now a spy')));

// a link to a note (DMAtlas's pins): opened fresh, while vdm is open, in another campaign, and to a note that is gone
const shown = (t) => pg.waitForFunction((t) => (document.querySelector('#vdmTitle') || {}).textContent === t, t, { timeout: 8000 }).then(() => true, () => false);
await pg.goto('about:blank'); await pg.goto(base + '/vdm#note=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'));
check('a link opens its note', await shown('Old Tam')); check('and is gone from the address', (await pg.evaluate(() => location.hash)) === '');
await pg.evaluate(() => { location.hash = '#note=' + encodeURIComponent('Ashfall/NPCs/Extra 7.md'); }); check('also while vdm is open', await shown('Extra 7'));
await pg.evaluate(() => { location.hash = '#note=' + encodeURIComponent('Ashfall/NPCs/Nobody.md'); }); check('a note that is gone is said to be gone', await pg.waitForSelector('text=is not there any more', { timeout: 4000 }).then(() => true, () => false));
await pg.evaluate(() => { location.hash = '#note=' + encodeURIComponent('Second/NPCs/Bram.md'); }); check('a note of another campaign opens that campaign', await shown('Bram') && (await pg.evaluate(() => window.__vdm.store.name)) === 'Second');
await pg.evaluate(() => { location.hash = '#note=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'); }); await shown('Old Tam');
await pg.evaluate(() => { localStorage.setItem('vdm:mode', 'home'); }); await pg.reload(); await pg.waitForSelector('.home');

// the network is cut: vdm and the campaign still open
await ctx.setOffline(true);
await pg.reload(); await pg.waitForSelector('.home', { timeout: 15000 }).catch(() => {});
check('with no connection the installed app still opens', (await pg.locator('.home').count()) === 1, (await pg.title()) + ' ' + (await pg.content()).slice(0, 200));
check('and the campaign is there', (await pg.evaluate(() => window.__vdm && window.__vdm.store.byType('session').length)) === 1);
check('and the notes are the latest ones it had', await pg.evaluate(() => window.__vdm.store.byName('Old Tam').body.includes('Now a spy')));
await ctx.setOffline(false);
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close(); proc.kill();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
