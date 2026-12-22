import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { demoFiles } from '../src/core/demo.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* V3: the whole app running against the hosted server (SQLite), signed in the way a browser would. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmfmon-'));
const vault = path.join(tmp, 'vault'); const data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) {
  const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer()));
}
const imp = spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
check('import into the database', imp.status === 0 && /New: \d+/.test(imp.stdout), imp.stdout + imp.stderr);

const PORT = 8794, TOKEN = 'hosted-test-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'My Hosted Vault', '--app', path.join(root, 'dist', 'DM-Forge.html')],
  { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 50 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
if (!/listening/.test(out)) { console.log('server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
const api = (op, p, init = {}) => fetch(base + '/api/' + op + '?path=' + encodeURIComponent(p), { ...init, headers: { 'X-DMF-Token': TOKEN, ...(init.headers || {}) } });

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const pg = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
pg.on('console', mm => { if (mm.type() === 'error' && !/Failed to load resource|ERR_/.test(mm.text())) errs.push(mm.text()); });
await pg.goto(base + '/');
check('signed out: the page asks for the token and has no app in it', (await pg.locator('input[name=token]').count()) === 1 && (await pg.locator('.sidebar, .ck-top').count()) === 0);
await pg.fill('input[name=token]', 'wrong'); await pg.click('button[type=submit]'); await pg.waitForSelector('.err');
check('a wrong token is refused', (await pg.textContent('body')).includes('not right'));
await pg.goto(base + '/'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]');
await pg.waitForSelector('.dir-list');
const html = await pg.content();
check('signed in: the app loads connected to the server, and the token is not in the page', (await pg.textContent('.crumbs')).includes('My Hosted Vault') && !html.includes(TOKEN));
const cookies = await pg.context().cookies();
check('the session cookie is HttpOnly and SameSite=Strict', cookies.some(c => c.name === 'dmf_session' && c.httpOnly && c.sameSite === 'Strict'));

await pg.click('.dir-row:has-text("Ashfall")');
await pg.click('text=Use “Ashfall” as the campaign');
await pg.waitForSelector('text=What is in'); await pg.click('text=Looks good'); await pg.waitForSelector('.sidebar, .ck-top');
check('the campaign loads from the database', (await pg.textContent('.nav-btn:has-text("NPCs")')).includes('4'));

/* ---- monster pictures live on the server's monster-art shelf */
const lib = async () => { await pg.click('.nav-group-btn:has-text("Reference")').catch(() => {}); await pg.click('#navMonsters'); await pg.waitForSelector('#mlList li'); await pg.fill('#mlSearch', 'goblin'); await sleep(250); await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForSelector('#monArt'); };
await lib();
check('on the server it starts with a silhouette', await pg.getAttribute('#monArt', 'data-has') === '0');
const png = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#a52'; g.fillRect(0, 0, 1200, 800); return c.toDataURL('image/png').split(',')[1]; });
await pg.setInputFiles('#monArt input[type=file]', { name: 'g.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await pg.waitForSelector('#monArt img', { timeout: 8000 });
const list = await (await api('mon-list', '')).json();
check('the picture is on the server, shrunk', list.length === 1 && /^srd-.*\.webp$/.test(list[0].name) && list[0].size < 200000, JSON.stringify(list));
await pg.reload(); await pg.waitForSelector('.sidebar, .ck-top');
await lib();
await pg.waitForSelector('#monArt img', { timeout: 8000 });
check('after a reload the picture comes back from the server', await pg.getAttribute('#monArt', 'data-has') === '1');
await pg.click('#monArtDel'); await pg.waitForSelector('#monArt .mon-sil', { timeout: 8000 });
check('Remove deletes it from the server', (await (await api('mon-list', '')).json()).length === 0);
check('no page errors', errs.length === 0, errs.join('\n'));
await b.close(); proc.kill();
fs.rmSync(tmp, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log('\n' + (results.length - failed) + '/' + results.length + ' checks passed');
process.exit(failed ? 1 : 0);
