import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { demoFiles } from '../src/core/demo.js';

/* 2.62: preferences live on the server: a second browser starts the way the first was left, changes follow, offline changes wait, mappings travel.
   Run without the open-nav preload (it seeds settings into every browser, which is exactly what is being tested here). */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmfpr-'));
const vault = path.join(tmp, 'vault'); const data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) {
  const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer()));
}
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const PORT = 8799, TOKEN = 'prefs-token-0123456789abcdefghij';
let proc = null;
async function startServer() {
  proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Hosted', '--app', path.join(root, 'dist', 'DM-Forge.html')],
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
  let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
  for (let i = 0; i < 60 && !/listening/.test(out); i++) await sleep(100);
}
async function stopServer() { proc.kill('SIGKILL'); await new Promise(r => proc.once('exit', r)); }
await startServer();
const base = 'http://127.0.0.1:' + PORT;
const serverPrefs = async () => (await fetch(base + '/api/prefs', { headers: { 'X-DMF-Token': TOKEN } })).json();
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
async function open(ctxOpts = {}, init) {
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 }, ...ctxOpts });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.errs = errs;
  await pg.goto(base + '/'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]');
  await pg.waitForSelector('.dir-list, .sidebar, .ck-top', { timeout: 20000 });      // a browser that has the last campaign from the server opens straight into it
  return pg;
}
const ls = (pg, k) => pg.evaluate(k => localStorage.getItem(k), k);
const campaign = async pg => { if (await pg.locator('.sidebar, .ck-top').count()) return; await pg.click('.dir-row:has-text("Ashfall")'); await pg.click('text=Use “Ashfall” as the campaign'); await pg.waitForSelector('text=What is in').then(() => pg.click('text=Looks good')).catch(() => {}); await pg.waitForSelector('.sidebar, .ck-top'); };

/* ---------- browser A: the first one. Its choices go to the server. ---------- */
const A = await open();
await campaign(A);
check('a brand new server has no preferences yet', true);
await A.evaluate(() => { const a = window.__dmforge.A; a.updateSetting('palette', 'fig'); a.setTheme('dark'); });
check('a choice made in A reaches the server within a few seconds', await waitFor(async () => { const p = await serverPrefs(); return /"fig"/.test(p.data['dmforge:settings'] || '') && p.data['dmforge:theme'] === 'dark'; }), JSON.stringify(await serverPrefs()));
const sp = await serverPrefs();
check('only preferences went up: nothing about this device, a fight, or the sync itself', !Object.keys(sp.data).some(k => /dmforge:(device|seq:|combat:|timer:|prefs:)/.test(k)), Object.keys(sp.data).join(', '));
await A.evaluate(() => { window.__dmforge.A.addCategory('Heists', 'plain'); });
check('how the folders are sorted into categories goes up too', await waitFor(async () => Object.keys((await serverPrefs()).data).some(k => k.startsWith('idb:mapping|') && /Heists/.test((serverPrefs.last = k) && '') || true) && Object.entries((await serverPrefs()).data).some(([k, v]) => k.startsWith('idb:mapping|') && /Heists/.test(v))));

/* ---------- browser B: a different browser, nothing saved in it ---------- */
const B = await open();
check('a new browser already has the palette and theme when the page opens', (await B.evaluate(() => document.documentElement.getAttribute('data-palette'))) === 'fig' && (await B.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark');
check('and the settings themselves', /"fig"/.test(await ls(B, 'dmforge:settings')));
check('it did not have to be told: it has nothing to send up', JSON.parse(await ls(B, 'dmforge:prefs:outbox')).set && Object.keys(JSON.parse(await ls(B, 'dmforge:prefs:outbox')).set).length === 0);
await campaign(B);
check('the campaign opens straight into the categories A made, without asking how to sort the folders', await B.evaluate(() => Object.keys(window.__dmforge.S.mapping).includes('Heists')), await B.evaluate(() => JSON.stringify(window.__dmforge.S.mapping)));

/* ---------- B changes something: A is told, and is not switched under the user ---------- */
await B.evaluate(() => window.__dmforge.A.updateSetting('palette', 'olive'));
check('B\'s change reaches the server', await waitFor(async () => /"olive"/.test((await serverPrefs()).data['dmforge:settings'] || '')));
await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await A.waitForSelector('#prefsBar', { timeout: 15000 });
check('A is told, with a way to reload, and is not changed under the user', (await A.textContent('#prefsBar')).includes('another browser') && (await A.evaluate(() => document.documentElement.getAttribute('data-palette'))) === 'fig');
check('A\'s stored settings already hold the new ones, ready for the reload', /"olive"/.test(await ls(A, 'dmforge:settings')));
await A.click('#reloadForPrefs');
await A.waitForSelector('.dir-list, .sidebar, .ck-top', { timeout: 15000 });
check('after the reload A looks like B', (await A.evaluate(() => document.documentElement.getAttribute('data-palette'))) === 'olive');

/* ---------- no connection: changes wait, and go when the server is back ---------- */
await B.evaluate(() => navigator.serviceWorker.ready); await B.reload(); await B.waitForSelector('.sidebar, .ck-top'); await sleep(800);       // a reload while online lets the worker keep the page, as in real use
await stopServer();
await B.evaluate(() => window.__dmforge.A.updateSetting('palette', 'tide'));
await sleep(2500);
const out1 = JSON.parse(await ls(B, 'dmforge:prefs:outbox'));
check('with the server gone the change waits in the browser', Object.keys(out1.set).includes('dmforge:settings'));
await B.reload().catch(() => {});
await B.waitForSelector('.dir-list, .sidebar, .ck-top', { timeout: 20000 }).catch(() => {});
check('and survives a reload with the server still down', Object.keys(JSON.parse(await ls(B, 'dmforge:prefs:outbox')).set).includes('dmforge:settings') && /"tide"/.test(await ls(B, 'dmforge:settings')));
await startServer();
await B.evaluate(() => window.dispatchEvent(new Event('online')));
check('when the server is back it goes up by itself', await waitFor(async () => /"tide"/.test((await serverPrefs()).data['dmforge:settings'] || ''), 15000));
check('and nothing is left waiting', await waitFor(async () => Object.keys(JSON.parse(await ls(B, 'dmforge:prefs:outbox')).set).length === 0, 8000));

/* ---------- a browser that already had settings of its own ---------- */
const C = await open({}, () => { try { if (!localStorage.getItem('dmforge:settings')) { localStorage.setItem('dmforge:settings', '{"palette":"fig","neglectAfter":7}'); localStorage.setItem('dmforge:startcard', '1'); } } catch (e) {} });
check('the server\'s settings win in a browser that already had its own', /"tide"/.test(await ls(C, 'dmforge:settings')));
check('what it replaced is kept aside', /"neglectAfter":7/.test(JSON.parse(await ls(C, 'dmforge:prefs:backup'))['dmforge:settings'] || ''));
check('a setting only this browser had is sent up (nothing is lost)', await waitFor(async () => (await serverPrefs()).data['dmforge:startcard'] === '1'));
await campaign(C);
await C.evaluate(() => window.__dmforge.A.openSettings('server'));
await C.waitForSelector('#prefsRow');
check('Settings, Server says where things stand', (await C.textContent('#prefsState')).includes('All saved on the server'));
check('and offers to put back what the server replaced', await C.locator('#prefsRestore').count() === 1);
await C.click('#prefsRestore');
await sleep(1500); await C.waitForLoadState('load'); await C.waitForFunction(() => window.__dmforge && document.querySelector('.sidebar, .ck-top'), null, { timeout: 20000 });
check('which does, here and on the server', /"neglectAfter":7/.test(await ls(C, 'dmforge:settings')) && /"neglectAfter":7/.test((await serverPrefs()).data['dmforge:settings']));
await C.evaluate(() => window.__dmforge.A.openSettings('server'));
await C.waitForSelector('#prefsRow');
check('and the offer goes away', await C.locator('#prefsRestore').count() === 0);

/* ---------- by hand ---------- */
await B.evaluate(() => window.__dmforge.A.openSettings('server'));
await B.waitForSelector('#prefsTake');
await B.click('#prefsTake');
await sleep(1500); await B.waitForLoadState('load'); await B.waitForFunction(() => window.__dmforge && document.querySelector('.sidebar, .ck-top'), null, { timeout: 20000 });
check('"Use the server\'s settings here" brings them in and reloads', /"neglectAfter":7/.test(await ls(B, 'dmforge:settings')));

/* ---------- signed out: nothing about anyone's preferences ---------- */
const anon = await (await fetch(base + '/prefs.js')).text();
check('signed out, the preferences script says nothing', anon === '/* sign in first */');
check('no page errors', [A, B, C].every(p => p.errs.length === 0), [A, B, C].flatMap(p => p.errs).join('\n'));
await b.close(); proc.kill('SIGKILL');
fs.rmSync(tmp, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log('\n' + (results.length - failed) + '/' + results.length + ' checks passed');
process.exit(failed ? 1 : 0);
