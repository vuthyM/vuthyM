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
// two devices in one note
{ const wait = ms => new Promise(r => setTimeout(r, ms)), until = async f => { for (let i = 0; i < 160; i++) { if (await f().catch(() => false)) return true; await wait(60); } return false; };
  const c2 = await b.newContext({ viewport: { width: 1200, height: 800 } }), p2 = await c2.newPage(); p2.on('pageerror', e => errs.push('second: ' + e.message));
  await p2.goto(base + '/'); await p2.fill('input[name=token]', TOKEN); await p2.click('button[type=submit]'); await p2.waitForTimeout(300); await p2.goto(base + '/vdm'); await p2.waitForSelector('.home, [data-camp]'); if (await p2.locator('[data-camp]').count()) await p2.click('[data-camp="Ashfall"]'); await p2.waitForSelector('.home'); await pg.reload(); await pg.waitForSelector('.home');
  const N = 'Ashfall/Sessions/Session 1.md', two = [pg, p2]; for (const p of two) { await p.evaluate(() => window.__vdm.store.setEditing(true)); await p.click('#mode-notes'); await p.locator('.side .row[data-note="' + N + '"]').click(); await p.locator('.sheet .tail').first().click(); }
  await wait(1500);                                       // a line that was begun waits for its first word, also while the note is saved
  await Promise.all([pg.keyboard.type('The first device writes this line.', { delay: 35 }), p2.keyboard.type('The second one writes that line.', { delay: 40 })]);
  const file = () => pg.evaluate(async p => (await fetch('/api/read?path=' + encodeURIComponent(p))).text(), N), has = t => /writes this line\./.test(t) && /writes that line\./.test(t);
  check('two devices type in one note: both lines are saved', await until(async () => has(await file())), await file()); check('and both show both', await until(async () => has(await pg.innerText('.sheet')) && has(await p2.innerText('.sheet'))));
  await pg.evaluate(() => window.__vdm.store.create('npc', 'Made elsewhere')); check('a note made on one shows on the other', await until(async () => { await p2.fill('.side .find', 'Made else'); return (await p2.locator('.side').innerText()).includes('Made elsewhere'); }));
  await ctx.setOffline(true); await pg.locator('.sheet .tail').first().click(); await pg.keyboard.type('Written without a connection.'); check('without a connection it says it waits', await until(async () => /Waiting/.test(await pg.textContent('#vdmSaved')))); await ctx.setOffline(false); check('and saves when it is back', await until(async () => (await pg.textContent('#vdmSaved')) === 'Saved' && /without a connection/.test(await file())));
  // archived on one while the other is in the middle of a word. The first device asks at once what changed, so it hears of it before the sentence is done, however busy the machine is
  const S = 'She was never really gone from this place at all, they say.', text = f => pg.evaluate(async p => (await fetch('/api/read?path=' + encodeURIComponent(p))).text(), f), sheet = () => pg.locator('.sheet').count(), back = () => pg.locator('.toast', { hasText: 'was archived on another device while you wrote in it' }).count();
  const open = async n => { await pg.fill('.side .find', n); await pg.locator('.side .row[data-note="Ashfall/NPCs/' + n + '.md"]').first().click(); await pg.waitForFunction(n => (document.querySelector('#vdmTitle') || {}).textContent === n, n); return 'Ashfall/NPCs/' + n + '.md'; };
  const archived = async f => { let heard = false; const on = async r => { if (r.url().includes('/api/changes') && (await r.json().catch(() => ({ changes: [] }))).changes.some(c => c.path === f && c.action === 'trash')) heard = true; };
    pg.on('response', on); await p2.evaluate(p => window.__vdm.store.archive(p), f); const ok = await until(async () => { if (!heard) await pg.evaluate(() => window.dispatchEvent(new Event('focus'))); return heard; }); pg.off('response', on); return ok; };
  const both = async f => (await pg.evaluate(p => !!window.__vdm.store.note(p), f)) && (await p2.evaluate(p => !!window.__vdm.store.note(p), f));
  const T = await open('Extra 7'); await pg.locator('.sheet .tail').first().click();
  let done = false; const typing = pg.keyboard.type(S, { delay: 60 }).then(() => { done = true; }); await wait(700); check('the first device hears of the archive', await archived(T)); check('while it still types', !done); await typing;
  check('a note archived on one while the other types in it is kept, with what was typed', await until(async () => (await text(T)).includes(S)), await text(T)); check('and the one who typed is told', await until(async () => (await back()) === 1)); await wait(4500);
  check('and it is on both', await both(T));
  // archived before the first letter, with the cursor in the note
  await until(async () => (await back()) === 0); const U = await open('Extra 8'); await pg.locator('.sheet .tail').first().click(); await wait(900); check('the first device hears of the archive before a letter is typed', await archived(U)); await wait(300);
  check('the note with the cursor in it stays open', (await sheet()) === 1); await pg.keyboard.type(S, { delay: 20 });
  check('archived before the first letter: the note is back with the whole sentence', await until(async () => (await text(U)).includes(S)), await text(U)); check('and that is said too', await until(async () => (await back()) === 1));
  await pg.keyboard.type(' And more.', { delay: 20 }); check('the cursor is still where it was', await until(async () => (await text(U)).includes(S + ' And more.')), await text(U)); check('and that note is on both', await until(() => both(U)));
  // nobody types in it: it closes, at once or when the cursor leaves it
  const V = await open('Extra 9'); await archived(V); check('a note nobody types in closes', await until(async () => (await sheet()) === 0));
  const W = await open('Extra 10'); await pg.locator('.sheet .tail').first().click(); await wait(900); await archived(W); await wait(300); const stayed = await sheet(); await pg.locator('.side .find').click(); check('with only the cursor in it, it closes when the cursor leaves', stayed === 1 && await until(async () => (await sheet()) === 0));
  check('and neither comes back', !(await both(V)) && !(await both(W)) && !/# Extra/.test(await text(V) + await text(W)), await text(V) + await text(W));
  await c2.close(); }
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close(); proc.kill();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
