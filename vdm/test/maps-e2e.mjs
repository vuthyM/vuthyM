/* The Maps page: a stand-in for DMAtlas behind the real server (the real one lives in its own repository). */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', 'dmforge-v2');
const { chromium } = createRequire(path.join(root, 'test', 'x.js'))('playwright');
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d !== undefined ? '  -> ' + JSON.stringify(d) : '')); };
const A = 9181, F = 9182, TOKEN = 'vdm-maps-token-0123456789'; let old = false, there = true;
let loads = 0; const page = (at, body) => `<!doctype html><title>x</title><body data-at="${at}"><p style="height:120px"></p>${body}<script>const say = m => parent.postMessage({ dmatlas: m }, location.origin); say({ at: '${at}', url: location.pathname.split('/').pop() + location.search });
  addEventListener('keydown', e => { window.keys = (window.keys || '') + e.key; if (e.ctrlKey && e.key === 'k') { e.preventDefault(); say({ key: 'find' }); } else if ('${at}' === 'list' && /^Arrow/.test(e.key)) say({ key: e.key }); });</script>`;
const atlas = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (!there) { r.writeHead(500); return r.end('{}'); }
  if (p === '/api/fight/events') { r.writeHead(200, { 'content-type': 'text/event-stream' }); return void r.write(': hi\n\n'); }
  if (p === '/api/fight') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{"id":"","list":[]}'); }
  if (p === '/editor.html' && q.method === 'GET') loads++;
  r.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': old ? 'DENY' : 'SAMEORIGIN' });
  return r.end(p === '/editor.html' ? page('map', '<h1>A map</h1><input id="name">') : page('list', '<a href="editor.html?id=m1">Crypt</a>'));
}).listen(A, '127.0.0.1');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmm-')), put = (p, t) => { const f = path.join(tmp, 'vault', p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const CAMP = 'Ashfall and the Long Road to the Sunken Vale'; put(CAMP + '/Sessions/Session 1.md', '# Session 1\n'); put(CAMP + '/NPCs/Old Tam.md', '# Old Tam\n');
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', path.join(tmp, 'data'), path.join(tmp, 'vault')]);
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', path.join(tmp, 'data'), '--bind', '127.0.0.1', '--port', String(F), '--name', 'T', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { env: { ...process.env, DMFORGE_TOKEN: TOKEN, DMFORGE_DMATLAS_URL: 'http://127.0.0.1:' + A } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; }); for (let i = 0; i < 60 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(8000); pg.on('pageerror', e => errs.push(e.message));
  const mode = t => pg.waitForFunction(t => document.querySelector('.pill button.on').id === 'mode-' + t, t).then(() => true, () => false), onMap = v => pg.waitForFunction(v => document.querySelector('.frame').classList.contains('inmap') === v, v).then(() => true, () => false), fr = pg.frameLocator('#vdmAtlasFrame'), back = () => pg.evaluate(() => { history.back(); });
  await pg.goto('http://127.0.0.1:' + F + '/vdm'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); await pg.waitForSelector('.home, [data-camp]'); if (await pg.locator('[data-camp]').count()) await pg.click('[data-camp]');
  await pg.waitForSelector('#mode-maps'); check('Maps is in the bar once DMAtlas answers', (await pg.locator('.pill button').count()) === 7);
  old = true; await pg.click('#mode-maps'); await pg.waitForSelector('#vdmMapsNo'); check('an older DMAtlas: said in words, with its own window as the way out', (await pg.textContent('#vdmMapsNo')).includes('older version') && (await pg.locator('#vdmMapsNo a[target=dmatlas]').count()) === 1);
  there = false; await pg.click('#vdmMapsNo .go'); await pg.waitForFunction(() => /cannot be reached/.test(document.querySelector('#vdmMapsNo').textContent)); check('a server that has none just now', true);
  old = false; there = true; await pg.click('#vdmMapsNo .go'); await fr.locator('a').waitFor(); check('Try again opens the maps', true); check('the maps are told which campaign is open, and which there are', await pg.waitForFunction(c => { const m = window.__vdmMaps; return m && m.campaign === c && m.campaigns && m.campaigns.includes(c); }, CAMP).then(() => true, () => false)); check('Own window names the campaign', (await pg.getAttribute('#vdmAtlas', 'href')) === '/dmatlas/?campaign=' + encodeURIComponent(CAMP));
  await fr.locator('a').click(); check('on a map the bar folds into one button at the left', await onMap(true) && await pg.waitForTimeout(900).then(() => true) && await pg.evaluate(() => { const r = document.querySelector('.pill').getBoundingClientRect(); return r.left < 20 && r.right < 140; }), await pg.evaluate(() => document.querySelector('.pill').getBoundingClientRect().toJSON()));
  await fr.locator('h1').waitFor(); await pg.waitForTimeout(400); check('and the map is loaded once', loads === 1, loads); await pg.keyboard.press('b'); check('the map hears its keys without a click', (await pg.frames()[1].evaluate(() => window.keys)) === 'b');
  await pg.keyboard.press('Control+k'); await pg.waitForSelector('#vdmFind'); await pg.keyboard.type('tam'); check('Ctrl+K on a map opens the finder', (await pg.inputValue('#vdmFind')) === 'tam'); await pg.keyboard.press('Enter'); check('and it leads to a note', await mode('notes')); await pg.waitForTimeout(700); check('the map is out of sight, and still open', !(await pg.isVisible('#vdmAtlasFrame')) && (await pg.locator('#vdmAtlasFrame').count()) === 1);
  await back(); check('Back: the map', await mode('maps') && await onMap(true)); await back(); check('Back: all maps', await onMap(false) && await mode('maps')); await back(); check('Back: the page before', await mode('home'));
  await pg.evaluate(() => { history.forward(); }); await mode('maps'); await pg.evaluate(() => { history.forward(); }); check('Forward: the map again', await onMap(true)); await pg.reload(); check('it is there after a reload', await pg.waitForSelector('.frame.inmap').then(() => true, () => false));
  await pg.mouse.move(640, 500); await pg.waitForTimeout(700);
  { // the pointer goes to the folded button once and stays there: what lies under it must still be Maps when the menu has opened, and none of the map's own bar is covered
    const at = await pg.evaluate(() => { const r = document.querySelector('.pill').getBoundingClientRect(); return [r.right - 14, r.top + r.height / 2, r.right, r.top]; }); await pg.mouse.move(at[0], at[1], { steps: 8 }); await pg.waitForSelector('.pill.open'); await pg.waitForTimeout(500);
    const now = await pg.evaluate(([x, y]) => { const r = document.querySelector('.pill').getBoundingClientRect(), b = document.elementFromPoint(x, y).closest('button'); return [b && b.id, Math.round(r.right), r.top, document.querySelectorAll('.pill button').length, [...document.querySelectorAll('.pill button')].filter(e => e.offsetHeight).length]; }, at);
    check('pointing at Maps on a map opens the other pages under it', now[0] === 'mode-maps' && now[1] <= 130 && now[2] === at[3] && now[3] === now[4], [at, now]);
    await pg.mouse.down(); await pg.mouse.up(); } check('Maps, pressed on a map, shows all maps', await onMap(false) && await mode('maps')); await fr.locator('a').waitFor(); await pg.evaluate(() => document.querySelector('#vdmAtlasFrame').contentWindow.focus()); await pg.keyboard.press('ArrowRight'); check('the arrow keys go on to the next page', await mode('notes')); await pg.keyboard.press('ArrowLeft'); check('and back', await mode('maps'));
  await pg.evaluate(() => window.postMessage({ dmatlas: { at: 'map' } }, location.origin)); await pg.waitForTimeout(150); check('only the frame is listened to', !(await pg.evaluate(() => document.querySelector('.frame').classList.contains('inmap'))));
  for (const w of [1280, 1024, 900, 820]) { await pg.setViewportSize({ width: w, height: 800 }); await pg.click('#mode-notes'); await pg.mouse.move(5, 700); await pg.waitForTimeout(900); const o = await pg.evaluate(() => { const p = document.querySelector('.pill').getBoundingClientRect(); return [...document.querySelectorAll('.topl .chip, .topr .chip')].filter(e => e.offsetWidth && e.getBoundingClientRect().right > p.left && e.getBoundingClientRect().left < p.right).map(e => [e.textContent, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right), Math.round(p.left)]); }); check(w + ' wide: nothing runs under the bar', !o.length, o); }
  check('no errors', !errs.length, errs);
} catch (e) { check('ran to the end', false, e.message.slice(0, 300)); }
await b.close(); proc.kill(); atlas.closeAllConnections(); atlas.close(); console.log((results.every(Boolean) ? 'ALL PASS  ' : 'FAILED  ') + results.filter(Boolean).length + '/' + results.length); process.exit(results.every(Boolean) ? 0 : 1);
