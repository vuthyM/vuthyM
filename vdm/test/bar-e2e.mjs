/* The top row: the bar in the middle opens when the mouse is over it, and then it must not lie over anything beside it. This went wrong three times (0.7.1, 0.9.2, 3.0.0),
   each time because a width was guessed or another rule replaced the guess. So nothing is guessed here either: what can be seen in the row is measured, on every page, at
   every width from a phone to a big screen, with long names, while the bar opens and when it is open. */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', 'dmforge-v2');
const { chromium } = createRequire(path.join(root, 'test', 'x.js'))('playwright');
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d !== undefined ? '  -> ' + JSON.stringify(d).slice(0, 900) : '')); };
const A = 9191, F = 9192, TOKEN = 'vdm-bar-token-0123456789', json = (r, x) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
const atlas = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/api/fight/events') { r.writeHead(200, { 'content-type': 'text/event-stream' }); return void r.write(': hi\n\n'); }
  if (p === '/api/fight') return json(r, { id: '', list: [] });
  if (p.startsWith('/api/')) return json(r, []);
  r.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'SAMEORIGIN' }); return r.end('<!doctype html><title>x</title><script>parent.postMessage({ dmatlas: { at: "list", url: "" } }, location.origin)</script>');
}).listen(A, '127.0.0.1');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmbar-')), put = (p, t) => { const f = path.join(tmp, 'vault', p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const LONG = 'Episode 4 - More Than Meets The Eye and a good deal more', CAMP = 'Ashfall and the Long Road to the Sunken Vale';
put(CAMP + '/Sessions/' + LONG + '.md', '# ' + LONG + '\n\nThe crypt opens.\n'); put(CAMP + '/NPCs/Old Tam.md', '# Old Tam\n'); put('Second/NPCs/Bo.md', '# Bo\n');
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', path.join(tmp, 'data'), path.join(tmp, 'vault')]);
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', path.join(tmp, 'data'), '--bind', '127.0.0.1', '--port', String(F), '--name', 'T', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', process.env.VDM || path.join(here, '..', 'dist', 'vdm.html')], { env: { ...process.env, DMFORGE_TOKEN: TOKEN, DMFORGE_DMATLAS_URL: 'http://127.0.0.1:' + A } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; }); for (let i = 0; i < 60 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const WIDTHS = [360, 390, 430, 560, 640, 641, 700, 760, 761, 810, 900, 1000, 1001, 1024, 1100, 1160, 1161, 1180, 1240, 1280, 1366, 1400, 1401, 1440, 1512, 1600, 1728, 1920, 2560];
/* in the page: what of the row lies under the bar, and which buttons are cut off */
const look = () => {
  const P = document.querySelector('.top>.pill').getBoundingClientRect(), under = [], cut = [];
  for (const box of document.querySelectorAll('.top>.topl,.top>.topr')) { const B = box.getBoundingClientRect(); for (const e of box.children) {
    const r = e.getBoundingClientRect(); if (!r.width || !B.width) continue;
    const L = Math.max(r.left, B.left), R = Math.min(r.right, B.right); if (R - L > 1 && R > P.left + 1 && L < P.right - 1 && r.bottom > P.top + 1 && r.top < P.bottom - 1) under.push((e.id || e.textContent).slice(0, 20) + ' ' + Math.round(Math.min(R - P.left, P.right - L)));
    if (/^(BUTTON|A)$/.test(e.tagName) && (r.left < B.left - 1 || r.right > B.right + 1)) cut.push((e.id || e.textContent).slice(0, 20));
  } }
  return { under, cut, out: P.left < -1 || P.right > innerWidth + 1, mid: Math.abs((P.left + P.right) / 2 - innerWidth / 2) > 2, w: Math.round(P.width) };
};
try {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }), pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(8000); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:' + F + '/vdm'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); await pg.waitForSelector('.home, [data-camp]'); if (await pg.locator('[data-camp]').count()) await pg.locator('[data-camp]', { hasText: 'Ashfall' }).first().click();
  await pg.waitForSelector('#mode-maps'); check('the row is as full as it gets: two campaigns, maps, a server', (await pg.locator('#vdmSwitch').count()) === 1 && (await pg.locator('#vdmVersion').count()) === 1);
  const hover = () => pg.evaluate(() => { const r = document.querySelector('.pill button.on').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }).then(p => pg.mouse.move(...p));
  for (const [m, edit] of [['notes', true], ['notes', false], ['maps', true], ['planner', false], ['library', true], ['home', true]]) {
    await pg.setViewportSize({ width: 1500, height: 900 }); await pg.evaluate(e => window.__vdm.store.setEditing(e), edit); await hover(); await pg.click('#mode-' + m); if (m === 'notes') { await pg.locator('.side .row[data-note]', { hasText: 'Episode 4' }).click(); await pg.waitForSelector('#vdmTitle'); }
    const bad = [];
    for (const w of WIDTHS) {
      await pg.setViewportSize({ width: w, height: 900 }); await hover(); await pg.waitForTimeout(w === WIDTHS[0] || w === 1001 || w === 1161 ? 600 : 70); const x = await pg.evaluate(look);
      if (x.under.length || x.cut.length || x.out || x.mid) bad.push([w, ...x.under.map(s => 'under: ' + s), ...x.cut.map(s => 'cut: ' + s), ...(x.out ? ['off the screen'] : []), ...(x.mid ? ['not in the middle'] : [])]);
    }
    check(m + (edit ? '' : ', read-only') + ': the open bar covers nothing at any width, and no button is cut', !bad.length, bad);
  }
  // while it opens: every picture of the spring, and the moment it has the most
  await pg.evaluate(() => window.__vdm.store.setEditing(true)); await pg.setViewportSize({ width: 1500, height: 900 }); await hover(); await pg.click('#mode-notes'); await pg.waitForSelector('#vdmTitle');
  for (const w of [1024, 1240, 1440, 1728]) {
    await pg.setViewportSize({ width: w, height: 900 }); await pg.mouse.move(w / 2, 700); await pg.waitForFunction(() => !document.querySelector('.pill.open')); await pg.waitForTimeout(500);
    const run = pg.evaluate(src => new Promise(done => { const look = new Function('return (' + src + ')()'), seen = new Set(), t0 = performance.now(); let n = 0, wide = 0; const f = () => { const x = look(); x.under.forEach(s => seen.add(s)); wide = Math.max(wide, x.w); n++; if (performance.now() - t0 < 900) requestAnimationFrame(f); else done({ under: [...seen], n, wide }); }; f(); }), look.toString());
    await hover(); const r = await run; check(w + ' wide: nothing is covered while it opens', !r.under.length && r.n > 10, r);
  }
  // the names are what makes the room, so a bigger letter makes more of it
  await pg.setViewportSize({ width: 1728, height: 900 }); await pg.addStyleTag({ content: '.pill button,.proom b{font-size:17px!important}' }); await hover(); await pg.waitForTimeout(600); const big = await pg.evaluate(look); check('also with bigger letters', !big.under.length && big.w > 700, big);
  if (process.env.SHOT) { await pg.reload(); await pg.waitForSelector('.pill'); await pg.setViewportSize({ width: 1440, height: 900 }); await hover(); await pg.click('#mode-notes'); await pg.locator('.side .row[data-note]', { hasText: 'Episode 4' }).click(); for (const w of [1728, 1440, 1201, 1100, 700]) { await pg.setViewportSize({ width: w, height: 900 }); await hover(); await pg.waitForTimeout(700); await pg.screenshot({ path: process.env.SHOT + w + '.png', clip: { x: 0, y: 0, width: w, height: 170 } }); } }
  check('no errors', !errs.length, errs);
} catch (e) { check('ran to the end', false, e.message.slice(0, 500)); }
await b.close(); proc.kill(); atlas.closeAllConnections?.(); atlas.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log((results.every(Boolean) ? 'ALL PASS  ' : 'FAILED  ') + results.filter(Boolean).length + '/' + results.length); process.exit(results.every(Boolean) ? 0 : 1);
