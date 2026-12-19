import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { demoFiles } from '../src/core/demo.js';

/* The apps have names in their addresses: DM Forge at /dmforge (and still at /), vdm at /vdm. Signing in sends you back to the one you asked for. */
const here = path.dirname(url.fileURLToPath(import.meta.url)); const root = path.join(here, '..');
const results = []; const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmf-paths-')); const vault = path.join(tmp, 'vault'), data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) { const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer())); }
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const PORT = 8798, TOKEN = 'paths-test-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Paths Test', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(root, 'server', 'vdm.html')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 50 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
if (!/listening/.test(out)) { console.log('server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const fresh = async () => { const pg = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage(); pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); return pg; };
const signIn = async pg => { await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); };

let pg = await fresh();
await pg.goto(base + '/dmforge');
check('/dmforge signed out asks for the token, named DM Forge', (await pg.locator('input[name=token]').count()) === 1 && (await pg.title()) === 'DM Forge' && (await pg.locator('.sidebar, .ck-top').count()) === 0);
await signIn(pg); await pg.waitForSelector('.dir-list');
check('after signing in you are still at /dmforge, and DM Forge is open', new URL(pg.url()).pathname === '/dmforge' && (await pg.textContent('.crumbs')).includes('Paths Test'));
await pg.reload(); await pg.waitForSelector('.dir-list');
check('reloading /dmforge works', new URL(pg.url()).pathname === '/dmforge');
await pg.goto(base + '/'); await pg.waitForSelector('.dir-list');
check('/ is still DM Forge', true);
await pg.goto(base + '/vdm'); await pg.waitForSelector('.home, [data-camp], #vdmPractice', { timeout: 15000 });
check('the same sign-in opens /vdm', new URL(pg.url()).pathname === '/vdm' && (await pg.title()) === 'vdm');
check('no page errors', pg.errs.length === 0, pg.errs.join(' | '));

pg = await fresh();
await pg.goto(base + '/vdm');
check('/vdm signed out is named vdm', (await pg.title()) === 'vdm' && (await pg.textContent('h1')) === 'vdm');
await signIn(pg); await pg.waitForSelector('.home, [data-camp], #vdmPractice', { timeout: 15000 });
check('signing in at /vdm lands on /vdm (not on DM Forge)', new URL(pg.url()).pathname === '/vdm');
await b.close(); proc.kill();
const ok = results.every(Boolean); console.log(`${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(ok ? 0 : 1);
