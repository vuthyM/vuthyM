// The fight here and the tokens on a DMAtlas map, both servers and both pages running: changes go both ways, live and after a break. Needs a DMAtlas checkout.
import url from 'node:url'; import { createRequire } from 'node:module'; import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..'); const { chromium } = createRequire(import.meta.url)('playwright');
const ATLAS = process.env.DMATLAS_DIR || [path.resolve(root, '../../dmatlas'), '/home/user/dmatlas'].find((d) => fs.existsSync(path.join(d, 'server/play.js')));
if (!ATLAS) { console.log('skipped: no DMAtlas checkout (set DMATLAS_DIR)'); process.exit(0); }
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'link-shots-')); const { demoFiles } = await import(root + '/src/core/demo.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'link-')), vault = tmp + '/vault', data = tmp + '/data', A = 9141, F = 9142, TOKEN = 'link-test-token-0123456789';
for (const [p, v] of Object.entries(demoFiles())) { const f = path.join(vault, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer())); }
spawnSync('python3', ['-I', root + '/server/dmforge_io.py', 'import', '--data', data, vault]);
const at = spawn('node', [path.join(ATLAS, 'server/server.js')], { env: { ...process.env, PORT: A, HOST: '127.0.0.1', DATA_DIR: tmp + '/atlas', SEED_FILE: path.join(ATLAS, 'seed/sample-dungeon.json') }, stdio: 'ignore' });
const df = spawn('python3', ['-I', root + '/server/dmforge_hosted.py', '--data', data, '--bind', '127.0.0.1', '--port', String(F), '--name', 'V', '--app', root + '/dist/DM-Forge.html'], { env: { ...process.env, DMFORGE_TOKEN: TOKEN, DMFORGE_DMATLAS_URL: `http://127.0.0.1:${A}` }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; df.stdout.on('data', (d) => out += d); df.stderr.on('data', (d) => out += d);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x))); };
const until = async (f, ms = 6000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f(); if (v) return v; await wait(80); } return v; };
const b = await chromium.launch({ args: ['--no-sandbox'] });
try {
  for (let i = 0; i < 60 && !/listening/.test(out); i++) await wait(100); if (!/listening/.test(out)) throw new Error(out);
  const base = `http://127.0.0.1:${F}`, cx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), f = await cx.newPage(), errs = []; cx.setDefaultTimeout(7000);
  cx.on('page', (p) => p.on('pageerror', (e) => errs.push(e.message))); f.on('pageerror', (e) => errs.push(e.message));
  await f.goto(base + '/'); await f.fill('input[name=token]', TOKEN); await f.click('button[type=submit]'); await f.waitForSelector('.dir-list');
  await f.click('.dir-row:has-text("Ashfall")'); await f.click('text=Use “Ashfall” as the campaign'); await f.waitForSelector('text=What is in'); await f.click('text=Looks good'); await f.waitForSelector('.sidebar, .ck-top');
  await f.evaluate(() => __dmforge.A.setSection('combat')); await f.evaluate(() => { const A = __dmforge.A; A.addMonstersToCombat([{ m: { n: 'Goblin', hp: 7, ac: 15, ini: 2, key: 'goblin' }, qty: 2 }, { m: { n: 'Bandit Captain', hp: 65, ac: 15, ini: 3, key: 'x' }, qty: 1 }]); const S = __dmforge.S; for (const [n, hp] of [['Mira', 24], ['Tobin', 31]]) S.combat.combatants.push({ ...structuredClone(S.combat.combatants[0]), id: 'pc' + hp, name: n, pc: true, hp, maxHp: hp, mon: '' }); A.saveCombat(); }); await f.waitForSelector('.c-row');
  const F_ = () => f.evaluate(() => __dmforge.S.combat.combatants.map((c) => ({ id: c.id, n: c.name, hp: c.hp, max: c.maxHp, t: c.temp, c: c.conds, tok: c.token || '', ac: c.ac })));
  let c = await F_(); console.log(c.map((x) => `${x.n} ${x.hp}/${x.max}`).join(', '));
  const m = await cx.newPage(); await m.goto(base + '/dmatlas/'); await m.waitForTimeout(500);
  const id = await m.evaluate(async () => (await (await fetch('api/maps')).json())[0].id);
  await m.goto(`${base}/dmatlas/editor.html?id=${id}&debug=1`); await m.waitForFunction(() => window.__dm && __dm.doc && __dm.play.fight && __dm.play.fight.list.length);
  ok('the map knows who is in the fight', (await m.evaluate(() => __dm.play.fight.list.length)) === c.length);
  await m.keyboard.press('k'); await m.click('#alltok'); await m.waitForSelector('.toklist h4:has-text("In the fight")'); await m.waitForTimeout(500); await m.screenshot({ path: S('l-list') });
  const pos = (i) => m.evaluate((i) => { const b = __dm.doc.box, v = __dm.view; return [v.ox + (Math.floor((b.x0 + b.x1) / 2) - 3 + i * 1.5 + .5) * v.scale, v.oy + (Math.floor((b.y0 + b.y1) / 2) + .5) * v.scale]; }, i);
  const placed = []; for (let i = 0; i < 4; i++) { if (i) await m.click('#alltok'); await m.waitForSelector('.toklist h4:has-text("In the fight")'); const n = await m.locator('.toklist .toks').first().locator('.tokb').first(); placed.push(await n.getAttribute('title')); await n.click(); await m.mouse.click(...await pos(i)); await m.waitForTimeout(150); }
  const M_ = () => m.evaluate(() => [...__dm.play.tokens.values()].map((t) => ({ id: t.id, n: t.name, hp: t.hp, max: t.max, c: t.conds, f: t.fight, art: t.art })));
  console.log((await M_()).map((t) => `${t.n} ${t.hp}/${t.max} ${t.art}`).join(', '));
  // map -> forge
  const foe = (await M_())[0]; await m.keyboard.press('v'); await m.mouse.click(...await pos(0)); await m.fill('#thp', '-3'); await m.keyboard.press('Enter'); await m.click('#tcondb'); await m.click('.pop .names button:has-text("Prone")'); await m.keyboard.press('Escape');
  let r = await until(async () => (await F_()).find((x) => x.id === foe.f && x.hp === foe.hp - 3 && x.c.includes('Prone'))); ok('damage and Prone on the token reach the tracker', r, await F_());
  // forge -> map
  const t0 = Date.now(); await f.evaluate((id) => { const c = __dmforge.S.combat.combatants.find((x) => x.id === id); c.hp = 2; __dmforge.A.saveCombat(); }, foe.f);
  r = await until(async () => (await M_()).find((x) => x.f === foe.f && x.hp === 2)); ok('damage in the tracker reaches the token', r, await M_()); console.log('took', Date.now() - t0, 'ms');
  await f.bringToFront(); await f.click('#nextTurn'); r = await until(() => m.evaluate(() => { const e = document.querySelector('.tok.turn'); return e && 1; })); const cur = await f.evaluate(() => __dmforge.S.combat.combatants[__dmforge.S.combat.turn].id);
  ok('whose turn it is', (await until(() => m.evaluate((cur) => __dm.play.fight.turn === cur, cur))));
  // undo in the tracker
  // join
  await m.bringToFront(); await m.keyboard.press('k'); await m.click('#alltok'); await m.fill('#pop input[type=search]', 'ogre'); await m.waitForTimeout(200); await m.click('.toklist .tokb[title=Ogre]'); await m.mouse.click(...await pos(5)); await m.click('#tfight');
  r = await until(async () => (await F_()).find((x) => x.n === 'Ogre' && x.tok)); ok('an ogre joins from the map with its stats', r && r.hp > 40 && r.ac === 11, r);
  r = await until(async () => (await M_()).find((x) => x.n === 'Ogre' && x.f && x.max > 40)); ok('and its token knows', r, await M_());
  await m.waitForTimeout(500); await m.screenshot({ path: S('l-map') }); await f.bringToFront(); await f.waitForTimeout(400); await f.screenshot({ path: S('l-forge') });
  // changes while DM Forge is closed
  await f.goto('about:blank'); await m.bringToFront(); await m.fill('#thp', '-9'); await m.keyboard.press('Enter'); await m.waitForTimeout(500);
  await f.goto(base + '/'); await f.waitForFunction(() => window.__dmforge && __dmforge.S.combat, null, { timeout: 15000 }).catch(() => {}); r = await until(async () => (await F_().catch(() => [])).find((x) => x.n === 'Ogre' && x.hp === x.max - 9), 9000); ok('damage dealt while DM Forge was closed is there when it opens', r, await F_().catch((e) => e.message));
  // the stream stays up through the proxy
  const n0 = await m.evaluate(() => __dm.play.loads); await m.waitForTimeout(23000); ok('the live line does not drop every 20 seconds', (await m.evaluate(() => __dm.play.loads)) === n0);
  await f.evaluate(() => { __dmforge.S.combat = null; __dmforge.A.saveCombat(); }); r = await until(async () => (await M_()).every((t) => !t.f)); ok('the end of the fight lets the tokens go', r, await M_());
  ok('no errors', !errs.length, errs);
} catch (e) { bad++; console.log('FAIL', e.stack.slice(0, 700)); for (const [i, p] of b.contexts()[0].pages().entries()) await p.screenshot({ path: S('l-fail' + i) }).catch(() => {}); }
await b.close(); at.kill(); df.kill(); console.log(bad ? 'BAD ' + bad : 'ALL GOOD'); process.exit(bad ? 1 : 0);
function S(n) { return path.join(SHOTS, n + ".png"); }
