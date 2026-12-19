// DMAtlas served at /dmatlas/ by the DM Forge server, driven in a real browser: sign-in, library, editor, saving, live stream, service worker, manifest.
// Needs a checkout of DMAtlas (DMATLAS_DIR, default ../../dmatlas or /home/user/dmatlas); skips with a note when there is none.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FORGE = path.resolve(HERE, '..');
const ATLAS = process.env.DMATLAS_DIR || [path.resolve(FORGE, '../../dmatlas'), '/home/user/dmatlas'].find((d) => fs.existsSync(path.join(d, 'server/server.js')));
if (!ATLAS) { console.log('skipped: no DMAtlas checkout (set DMATLAS_DIR)'); process.exit(0); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AT = 8771, DF = 8772, TOKEN = 'e2e-token-0123456789abcdef';
const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'atl-')), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'dfd-'));
const procs = [];
const start = (cmd, args, env) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore' }); procs.push(p); return p; };
start('node', [path.join(ATLAS, 'server/server.js')], { PORT: String(AT), HOST: '127.0.0.1', DATA_DIR: d1, SEED_FILE: path.join(ATLAS, 'seed/sample-dungeon.json'), ALLOWED_HOSTS: '127.0.0.1,localhost' });
start('python3', [path.join(FORGE, 'server/dmforge_hosted.py'), '--data', d2, '--app', path.join(FORGE, 'dist/DM-Forge.html'), '--port', String(DF), '--bind', '127.0.0.1', '--dmatlas-url', `http://127.0.0.1:${AT}`], { DMFORGE_TOKEN: TOKEN });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${DF}/healthz`)).ok && (await fetch(`http://127.0.0.1:${AT}/api/health`)).ok) break; } catch {} await sleep(150); }
  const br = await chromium.launch(); const ctx = await br.newContext(); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const bad = []; page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await page.goto(`http://127.0.0.1:${DF}/dmatlas`);
  ok(/\/dmatlas\/?$/.test(page.url()) , 'signed out lands on sign-in at ' + page.url());
  ok(await page.locator('input[name=token]').count() === 1, 'sign-in page shown');
  await page.fill('input[name=token]', TOKEN); await page.click('button[type=submit]');
  await page.waitForURL(/\/dmatlas\/$/); 
  await page.waitForSelector('.title, .card, a.btn.primary', { timeout: 8000 }).catch(() => {});
  ok(page.url().endsWith('/dmatlas/'), 'after sign-in: ' + page.url());
  const link = await page.locator('a.btn.primary').first().getAttribute('href').catch(() => null);
  ok(!!link && !link.startsWith('/'), 'map link is relative: ' + link);
  ok(await page.locator('a.title').count() >= 1, 'library lists the sample dungeon');
  // css + font actually loaded
  const fonts = await page.evaluate(async () => { await Promise.all([document.fonts.load('16px "IM Fell English"'), document.fonts.load('16px Caveat')]); return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family); });
  ok(fonts.length >= 1, 'fonts loaded: ' + fonts.join(','));
  // open editor
  await page.locator('a.btn.primary').first().click();
  await page.waitForURL(/\/dmatlas\/editor\.html\?id=/);
  await page.waitForSelector('canvas', { timeout: 8000 });
  ok(true, 'editor opened at ' + page.url());
  // back link
  await page.click('a[title="Back to maps"]'); await page.waitForURL(/\/dmatlas\/$/); ok(true, 'back to maps returns to /dmatlas/');
  // create a map (POST) and rename/save (PUT) via the app's api
  const made = await page.evaluate(async () => { const m = await import('./js/api.js'); const r = await m.api.create({ name: 'Proxy test map' }); const g = await m.api.get(r.id); return { id: r.id, name: g.name }; });
  ok(made.name === 'Proxy test map', 'create + read through the path: ' + JSON.stringify(made));
  const saved = await page.evaluate(async (id) => { const m = await import('./js/api.js'); const g = await m.api.get(id); g.name = 'Renamed'; await m.api.save(id, g); const h = await m.api.get(id); await m.api.remove(id); return h.name; }, made.id);
  ok(saved === 'Renamed', 'save (PUT) + delete through the path');
  // live stream through the path
  const sse = await page.evaluate((id) => new Promise((res) => { const es = new EventSource('api/maps/'+id+'/events'); es.onopen = () => { es.close(); res('open'); }; es.onerror = () => { es.close(); res('error'); }; setTimeout(() => res('timeout'), 4000); }), (await (await fetch(`http://127.0.0.1:${AT}/api/maps`)).json())[0].id);
  ok(sse === 'open', 'event stream answers: ' + sse);
  // service worker scope
  const sw = await page.evaluate(async () => { await navigator.serviceWorker.ready; const r = await navigator.serviceWorker.getRegistration(); return r && r.scope; }).catch(() => null);
  ok(sw && sw.endsWith('/dmatlas/'), 'service worker scope: ' + sw);
  const man = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const j = await (await fetch(l.href)).json(); return { href: l.href, start: new URL(j.start_url, l.href).href, icon: new URL(j.icons[0].src, l.href).href }; });
  ok(man.start.endsWith('/dmatlas/') && man.icon.includes('/dmatlas/icons/'), 'manifest: ' + JSON.stringify(man));
  // present page
  const id = (await (await fetch(`http://127.0.0.1:${AT}/api/maps`)).json())[0].id;
  await page.goto(`http://127.0.0.1:${DF}/dmatlas/present.html?id=${id}`); await sleep(800);
  ok(await page.evaluate(() => document.body.innerText.length > 0), 'present page renders');
  ok(!bad.some((b) => /\/(css|js|fonts|icons)\//.test(b)), 'no failed asset loads: ' + JSON.stringify(bad.filter(b=>!/events/.test(b))));
  ok(errs.filter(e => !/EventSource|events|favicon/.test(e)).length === 0, 'no page errors: ' + JSON.stringify(errs) + ' bad=' + JSON.stringify(bad));
  // the original address still works at the root
  const p2 = await ctx.newPage(); await p2.goto(`http://127.0.0.1:${AT}/`); await p2.waitForSelector('a.title', { timeout: 8000 }); ok(true, 'DMAtlas directly at its own port still works');
  await br.close();
} catch (e) { console.log('ERROR', e); fails++; }
finally { for (const p of procs) p.kill('SIGKILL'); }
console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
