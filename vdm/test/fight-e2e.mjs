/* One fight, by the rules, on two devices: the server keeps it, one window runs it (S6, I5, I6), and what the cards say of death, exhaustion and concentration. */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url)), root = path.join(here, '..', '..', 'dmforge-v2');
const { chromium } = createRequire(path.join(root, 'test', 'x.js'))('playwright');
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d !== undefined ? '  -> ' + JSON.stringify(d) : '')); };
const F = 9186, TOKEN = 'vdm-fight-token-0123456789', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdmf-'));
const put = (p, t) => { const f = path.join(tmp, 'vault', p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
put('Ashfall/Sessions/Session 1.md', '---\nnumber: 1\n---\n# Session 1\n\nThe crypt opens.\n'); put('Ashfall/Players/Hana.md', '---\nhp: 12\nac: 16\nclass: Fighter\n---\n# Hana\n'); put('Ashfall/Players/Brok.md', '---\nhp: 10\nac: 18\nclass: Cleric\n---\n# Brok\n');
for (const n of ['Ada', 'Bo', 'Cass', 'Dov', 'Esk', 'Fay', 'Gus', 'Ivo', 'Jun', 'Kit']) put('Ashfall/Players/' + n + '.md', '---\nhp: 9\nac: 12\n---\n# ' + n + '\n');
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', path.join(tmp, 'data'), path.join(tmp, 'vault')]);
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', path.join(tmp, 'data'), '--bind', '127.0.0.1', '--port', String(F), '--name', 'T', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; }); for (let i = 0; i < 80 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }), errs = [];
const soon = async (f, ms = 8000) => { const t = Date.now(); let v; do { v = await f().catch(() => null); if (v) return v; await new Promise(r => setTimeout(r, 60)); } while (Date.now() - t < ms); return v; };
try {
  const device = async () => {
    const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); pg.setDefaultTimeout(8000); pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('http://127.0.0.1:' + F + '/vdm'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]'); await pg.waitForSelector('.home, [data-camp]'); if (await pg.locator('[data-camp]').count()) await pg.click('[data-camp]');
    await pg.click('#mode-planner'); return pg;
  };
  const card = (pg, n) => pg.locator('.cards .cc', { hasText: n }).first(), hp = async (pg, n, t) => { const i = card(pg, n).locator('input[data-hp-in]'); await i.fill(t); await i.press('Enter'); await pg.waitForTimeout(80); }, says = async (pg, n) => (await card(pg, n).innerText()).replace(/\s+/g, ' ');
  const cond = async (pg, n, k) => { const c = card(pg, n); await c.locator('.cond.add').click(); await c.locator('.condpop button', { hasText: new RegExp('^' + k) }).first().click(); await pg.keyboard.press('Escape'); };
  const a = await device(); await a.click('#cbStart'); await a.waitForSelector('.ribbon');
  await a.setViewportSize({ width: 820, height: 900 }); // narrow, as beside a map: the row is longer than the window
  const init = async (n, x) => { await a.locator('.ribbon .rc', { hasText: n }).locator('.init').click(); await a.fill('.init-in', String(x)); await a.keyboard.press('Enter'); await a.waitForTimeout(60); };
  let x = 1; for (const n of ['Ada', 'Bo', 'Cass', 'Dov', 'Esk', 'Fay', 'Gus', 'Ivo', 'Jun', 'Kit', 'Hana', 'Brok']) await init(n, x++);
  const row = () => a.evaluate(() => { const r = document.querySelector('.ribbon'), b = r.getBoundingClientRect(), e = r.querySelector('.rc').getBoundingClientRect(); return { long: r.scrollWidth > r.clientWidth + 100, name: r.querySelector('.rc').innerText, seen: e.left >= b.left - 4 && e.right <= b.right + 4 }; });
  await a.evaluate(() => { const r = document.querySelector('.ribbon'); r.scrollLeft = r.scrollWidth; }); await init('Ada', 6); check('typing initiative in a narrow window: the first one is seen afterwards', await soon(async () => { const r = await row(); return r.long && /Brok/.test(r.name) && r.seen; }), await row());
  await a.setViewportSize({ width: 1440, height: 900 }); await a.click('#cbNext');

  await hp(a, 'Hana', '-6'); check('Bloodied is said at half the hit points', /Bloodied/.test(await says(a, 'Hana'))); await hp(a, 'Hana', '-6');
  check('at 0 a hero is dying, Unconscious and Prone', /Dying.*Unconscious.*Prone/.test(await says(a, 'Hana')), await says(a, 'Hana'));
  await card(a, 'Hana').locator('.death button', { hasText: /^1$/ }).click(); await hp(a, 'Hana', '-1'); check('a natural 1 is two failed, damage at 0 the third', /Dead/.test(await says(a, 'Hana')), await says(a, 'Hana'));
  await a.keyboard.press('Escape'); await a.evaluate(() => document.activeElement.blur()); await a.keyboard.press('Control+z'); await hp(a, 'Hana', '+4'); check('healing wakes, and one gets up by oneself', !/Dying|Unconscious|Incapacitated/.test(await says(a, 'Hana')) && /Prone/.test(await says(a, 'Hana')), await says(a, 'Hana'));

  await cond(a, 'Brok', 'Concentrating'); await hp(a, 'Brok', '-3'); check('damage asks for a save to concentrate, with its DC', /DC 10/.test(await says(a, 'Brok')), await says(a, 'Brok'));
  await card(a, 'Brok').locator('.death.hold button', { hasText: 'Kept' }).click(); check('kept: it goes on, and nothing is asked any more', /Concentrating/.test(await says(a, 'Brok')) && !/DC 10/.test(await says(a, 'Brok')));
  await hp(a, 'Brok', '-1'); await card(a, 'Brok').locator('.death.hold button', { hasText: 'Lost' }).click(); check('lost: it ends', !/Concentrating/.test(await says(a, 'Brok')));
  await cond(a, 'Brok', 'Exhaustion'); await card(a, 'Brok').locator('button[aria-label="One level of Exhaustion more"]').click(); check('Exhaustion has a level', /Exhaustion 2/.test((await says(a, 'Brok')).replace(/[−+]/g, ' ').replace(/ +/g, ' ')), await says(a, 'Brok'));

  const c = await device(); await c.waitForSelector('#cbTake'); check('on another device the fight stands there, and it says who runs it', /The fight is run from/.test(await c.innerText('body')));
  await hp(a, 'Brok', '-2'); await a.waitForTimeout(500); await c.click('#cbTake'); await c.waitForSelector('.cards .cc'); check('Carry on here: with all that has happened, also a moment ago', await soon(async () => /\b4\s*\/\s*10|4 \/ 10/.test(await says(c, 'Brok')) || (await says(c, 'Brok')).includes('4 / 10')), await says(c, 'Brok'));
  check('the first one lets go by itself', await soon(async () => (await a.locator('#cbTake').count()) === 1)); await hp(c, 'Brok', '+1'); await a.reload(); await a.waitForSelector('#cbTake', { timeout: 10000 }).catch(async () => { await a.click('#mode-planner'); await a.waitForSelector('#cbTake'); }); check('and does not take it back by being opened anew', (await c.locator('#cbTake').count()) === 0);

  await c.locator('button', { hasText: 'Turn editing on' }).click(); await c.click('#cbRecap'); await c.waitForTimeout(500); await hp(c, 'Brok', '+1'); if (await c.locator('#cbRecap').isEnabled()) await c.click('#cbRecap'); let note = '';
  await soon(async () => { fs.rmSync(path.join(tmp, 'out'), { recursive: true, force: true }); spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'export', '--data', path.join(tmp, 'data'), path.join(tmp, 'out')]); note = fs.readFileSync(path.join(tmp, 'out', 'Ashfall', 'Sessions', 'Session 1.md'), 'utf8'); return /Brok 6\/10/.test(note); });
  check('the recap is in the session once, as it is now', (note.match(/\*\*Party:/g) || []).length === 1 && /Brok 6\/10/.test(note), note.slice(-300)); check('no errors', !errs.length, errs);
} catch (e) { check('ran to the end', false, e.message.slice(0, 400)); }
await b.close(); proc.kill(); fs.rmSync(tmp, { recursive: true, force: true }); console.log((results.every(Boolean) ? 'ALL PASS  ' : 'FAILED  ') + results.filter(Boolean).length + '/' + results.length); process.exit(results.every(Boolean) ? 0 : 1);
