/* How many requests does opening the campaign make, cold and warm? (run after browser-bench's setup; this builds its own small server) */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
import { bigVault } from './gen.mjs';
const here = path.dirname(url.fileURLToPath(import.meta.url)); const root = path.join(here, '..', '..', 'dmforge-v2');
const N = +(process.argv[2] || 100);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmr-')); const vault = path.join(tmp, 'vault'), data = path.join(tmp, 'data');
for (const [p, t] of Object.entries(bigVault(N).files)) { const f = path.join(vault, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault]);
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', '8798', '--name', 'B', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { stdio: 'ignore', env: { ...process.env, DMFORGE_TOKEN: 'tok-0123456789abcdef' } });
await new Promise(r => setTimeout(r, 1500));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const pg = await (await b.newContext()).newPage();
await pg.goto('http://127.0.0.1:8798/vdm'); await pg.fill('input[name=token]', 'tok-0123456789abcdef'); await pg.click('button[type=submit]');
for (const label of ['first open', 'second open (saved copy)']) {
  const reqs = []; const h = r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) reqs.push(u.pathname.slice(5)); }; pg.on('request', h);
  await pg.goto('http://127.0.0.1:8798/vdm'); await pg.waitForSelector('.home', { timeout: 120000 }); await pg.waitForTimeout(500); pg.off('request', h);
  const c = {}; for (const r of reqs) c[r] = (c[r] || 0) + 1;
  console.log(label.padEnd(26), reqs.length, 'requests to the server', JSON.stringify(c));
}
await b.close(); proc.kill();
