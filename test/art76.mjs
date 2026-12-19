import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { demoFiles } from '../src/core/demo.js';

/* vdm's shared background pictures: kept on the server's shelf (not in the app, not in the code repository), and offered on every device that signs in. */
const here = path.dirname(url.fileURLToPath(import.meta.url)); const root = path.join(here, '..');
const results = []; const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmf-art-')); const vault = path.join(tmp, 'vault'), data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) { const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer())); }
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const PORT = 8799, TOKEN = 'art-test-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Art Test', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(root, 'server', 'vdm.html')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 50 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
if (!/listening/.test(out)) { console.log('server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const fresh = async () => { const pg = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage(); pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); return pg; };
const signIn = async pg => { await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); };

import zlib from 'node:zlib';
const crc = buf => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of buf) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); };
const png = (w, h) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = x * 4; raw[i + 1] = y * 4; raw[i + 2] = 120; } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const picFile = path.join(tmp, 'Test Dragon.png'); fs.writeFileSync(picFile, png(64, 64));
const open = async pg => { await pg.goto(base + '/vdm'); if (await pg.locator('input[name=token]').count()) await signIn(pg); await pg.waitForSelector('.home, [data-camp], #vdmPractice', { timeout: 15000 }); if (!(await pg.locator('.home').count())) { await pg.click((await pg.locator('[data-camp]').count()) ? '[data-camp]' : '#vdmPractice'); await pg.waitForSelector('.home', { timeout: 15000 }); } await pg.click('text=Background picture'); await pg.waitForSelector('#vdmBackground'); };

let pg = await fresh(); pg.on('dialog', d => d.accept());
await open(pg);
check('on the server the dialog has a shared shelf', (await pg.locator('#vdmShared').count()) === 1 && (await pg.locator('#vdmBgShare').isChecked()));
check('the shelf starts empty', (await pg.locator('[data-shared]').count()) === 0);
await pg.setInputFiles('#vdmBgFile', picFile); await pg.waitForSelector('[data-shared]', { timeout: 15000 });
check('a picture added with Share ticked lands on the shelf', (await pg.locator('[data-shared]').count()) === 1 && (await pg.locator('[data-shared]').getAttribute('title')) === 'Test Dragon');
const files = fs.readdirSync(path.join(data, 'vdm-art'));
check('it is a small file in the server data folder', files.length === 1 && files[0] === 'Test Dragon.webp' && fs.statSync(path.join(data, 'vdm-art', files[0])).size < 200000, files.join(','));

const pg2 = await fresh(); pg2.on('dialog', d => d.accept());
await open(pg2);
await pg2.waitForSelector('[data-shared]', { timeout: 15000 });
check('another device that signs in sees it straight away', (await pg2.locator('[data-shared]').count()) === 1);
await pg2.click('[data-shared]'); await pg2.waitForFunction(() => document.documentElement.classList.contains('bg-on'), null, { timeout: 8000 });
check('picking it makes it the background there', await pg2.evaluate(() => /^url\("blob:/.test(document.documentElement.style.getPropertyValue('--bg-img'))));
await pg2.click('#vdmBackground .chip:text-is("Done")'); await pg2.reload(); await pg2.waitForSelector('.home, [data-camp], #vdmPractice'); if (!(await pg2.locator('.home').count())) { await pg2.click((await pg2.locator('[data-camp]').count()) ? '[data-camp]' : '#vdmPractice'); await pg2.waitForSelector('.home'); }
check('and it is still the background after a reload', await pg2.evaluate(() => document.documentElement.classList.contains('bg-on')));

const un = await fetch(base + '/api/art-list'); check('the shelf is not open to someone who is not signed in', un.status === 401);
await pg.click('.bgdel[aria-label^="Take Test Dragon"]'); await pg.waitForTimeout(600);
check('taking it off the shelf removes the file', fs.readdirSync(path.join(data, 'vdm-art')).length === 0 && (await pg.locator('[data-shared]').count()) === 0);
check('no page errors', pg.errs.length === 0 && pg2.errs.length === 0, pg.errs.concat(pg2.errs).join(' | '));
const repoPics = spawnSync('git', ['-C', root, 'ls-files', '--', '*.jpg', '*.jpeg', '*.webp'], { encoding: 'utf8' }).stdout.trim();
check('no artwork is part of the code repository', repoPics === '' || !/vdm/i.test(repoPics), repoPics);
await b.close(); proc.kill();
const ok = results.every(Boolean); console.log(`${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(ok ? 0 : 1);
