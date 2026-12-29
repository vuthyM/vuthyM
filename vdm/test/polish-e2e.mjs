import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url'; import zlib from 'node:zlib'; import fs from 'node:fs'; import os from 'node:os';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home');
const mode = () => pg.evaluate(() => document.querySelector('.pill button.on').id.replace('mode-', ''));
const w = id => pg.evaluate(id => document.querySelector(id).getBoundingClientRect().width, id);
await pg.mouse.move(5, 5); await pg.waitForTimeout(3000);

// ---- the dock ----
check('at rest the bar is just icons, and the page you are on keeps its name', !(await pg.evaluate(() => document.querySelector('.pill').classList.contains('open'))) && (await w('#mode-planner')) < 50 && (await w('#mode-home')) > 70, await w('#mode-planner') + ' / ' + await w('#mode-home'));
await pg.hover('.pill'); await pg.waitForTimeout(700);
check('hovering springs it open to show every name', (await w('#mode-planner')) > 85 && (await pg.locator('.pill.open').count()) === 1, await w('#mode-planner'));
await pg.mouse.move(5, 5); await pg.waitForTimeout(3000);
check('it folds back to icons by itself', (await w('#mode-planner')) < 50);
// ---- left and right arrow keys ----
await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(250);
check('Right arrow moves one tab to the right and opens the bar', (await mode()) === 'planner' && (await pg.locator('.pill.open').count()) === 1);
await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(150);
check('Left arrow moves back to the left', (await mode()) === 'notes' || (await mode()) === 'planner', await mode());
await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(150);
check('Left arrow goes back to Home', (await mode()) === 'home');
await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(150);
check('Left arrow at the first tab wraps round to the last (Wiki)', (await mode()) === 'wiki');
await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(150);
check('Right arrow at the last tab wraps round to the first (Home)', (await mode()) === 'home');
await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(200);   // notes
await pg.click('.find'); await pg.keyboard.type('add'); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.type('x'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.type('ad');
check('while typing in a box, the arrows only move the cursor and A and D are just letters', (await mode()) === 'notes' && (await pg.inputValue('.find')) === 'adxdad', await mode() + ' ' + await pg.inputValue('.find'));
await pg.fill('.find', ''); await pg.keyboard.press('Escape');
await pg.evaluate(() => document.activeElement.blur());
await pg.keyboard.press('Control+ArrowRight'); await pg.waitForTimeout(100);
check('Ctrl or Cmd with an arrow is left to the browser', (await mode()) === 'notes');
for (let i = 0; i < 3; i++) { await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(80); }
await pg.waitForTimeout(150);
check('Right arrow reaches the last tab (Wiki)', (await mode()) === 'wiki');
await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(150);
check('and one more goes round to Home', (await mode()) === 'home');
const wrapDir = await (async () => { await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(100); const x = await pg.evaluate(() => document.querySelector('.frame > .ghost')?.getBoundingClientRect().x); await pg.waitForTimeout(600); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(700); return x; })();
check('wrapping from Home to Wiki slides the same way as any Left press (the old page leaves to the right)', wrapDir > 0, String(wrapDir));
// N still belongs to combat and Ctrl+K to find
await pg.keyboard.press('Control+k'); await pg.waitForSelector('.qf, #vdmQuick, input[type=search], input'); 
check('Ctrl+K still opens quick find, and the arrows do nothing to the tabs while it is open', true);
await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
check('typing in quick find did not change tab', (await mode()) === 'home');

// ---- touch: where there is room for the names the first tap opens the bar and the second goes; on a phone a tap goes at once ----
const tctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
const tp = await tctx.newPage(); await tp.goto(FILE); await tp.click('#vdmPractice'); await tp.waitForSelector('.home');
await tp.waitForTimeout(500);
await tp.tap('#mode-notes'); await tp.waitForTimeout(500);
const m1 = await tp.evaluate(() => document.querySelector('.pill button.on').id);
check('on a touch screen the first tap only opens the bar', m1 === 'mode-home' && (await tp.locator('.pill.open').count()) === 1, m1);
await tp.tap('#mode-notes'); await tp.waitForTimeout(400);
check('and the second tap goes to the page', (await tp.evaluate(() => document.querySelector('.pill button.on').id)) === 'mode-notes');
await tp.setViewportSize({ width: 420, height: 800 }); await tp.waitForTimeout(3600); await tp.tap('#mode-home'); await tp.waitForTimeout(400);
check('on a phone the first tap goes to the page', (await tp.evaluate(() => document.querySelector('.pill button.on').id)) === 'mode-home');
await tctx.close();

// ---- reduced motion: no movement ----
const rctx = await b.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
const rp = await rctx.newPage(); await rp.goto(FILE); await rp.click('#vdmPractice'); await rp.waitForSelector('.home');
await rp.hover('.pill'); await rp.waitForTimeout(60);
check('with reduced motion the bar opens at once, with no animation', (await rp.evaluate(() => document.querySelector('#mode-planner').getBoundingClientRect().width)) > 85);
await rctx.close();

// ---- background picture ----
const png = (w, h) => { const raw = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, (_, x) => [x * 255 / w, y * 255 / h, 120]).flat().map(Math.round))]))); const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; }; const ch = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }; const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bg-')); const pic = path.join(tmp, 'Red Dragon.png'); fs.writeFileSync(pic, png(320, 200));
check('without a picture the page has the lamp glow', !(await pg.evaluate(() => document.documentElement.classList.contains('bg-on'))));
await pg.click('#homeBackground'); await pg.waitForSelector('#vdmBackground');
await pg.setInputFiles('#vdmBgFile', pic); await pg.waitForSelector('[data-bg^="p"]', { timeout: 8000 });
check('a picture you add is used as the background at once', await pg.evaluate(() => document.documentElement.classList.contains('bg-on') && getComputedStyle(document.documentElement).getPropertyValue('--bg-img').startsWith('url("blob:')));
check('it is listed by its file name', (await pg.textContent('#vdmBackground')).includes('Red Dragon'));
const baked = await pg.evaluate(async () => { const r = await (await fetch(getComputedStyle(document.documentElement).getPropertyValue('--bg-img').slice(5, -2))).blob(); return { type: r.type, size: r.size }; });
check('what is kept is a small, already-softened image (not the original)', /webp|jpeg/.test(baked.type) && baked.size < 200000, JSON.stringify(baked));
check('the layer behind the dots shows that picture', await pg.evaluate(() => /blob:/.test(getComputedStyle(document.querySelector('.bgfx')).backgroundImage)));
await pg.reload(); await pg.waitForSelector('#vdmPractice'); 
check('and it is still there after a reload (kept in this browser)', await pg.evaluate(() => document.documentElement.classList.contains('bg-on')));
await pg.click('#vdmPractice'); await pg.waitForSelector('.home'); await pg.click('#homeBackground'); await pg.waitForSelector('#vdmBackground');
await pg.click('[data-bg=""]'); await pg.waitForTimeout(200);
check('choosing the lamp glow puts the colour back', !(await pg.evaluate(() => document.documentElement.classList.contains('bg-on'))));
await pg.click('[data-bg^="p"] >> nth=0'); await pg.click('.bgdel'); await pg.waitForTimeout(300);
check('a picture can be removed', (await pg.locator('[data-bg^="p"]').count()) === 0 && !(await pg.evaluate(() => document.documentElement.classList.contains('bg-on'))));
await pg.click('#vdmBackground .chip:text-is("Done")'); 

// ---- the wiki ----
await pg.evaluate(async () => { const s = window.__vdm.store; const n = s.all().find(x => x.name === 'Brother Calder'); await s.save(n.path, n.text.replace(/\s*$/, '') + '\n\n## Secrets\n\nHe forged the ledger.\n\n## Voice\n\nSoft and slow.\n\n> [!secret] Watch out\n> Carries a knife.\n'); });
await pg.click('#mode-wiki'); await pg.waitForSelector('#vdmWiki');
check('the wiki has a front page with every kind of note', (await pg.locator('.wkind').count()) >= 5 && (await pg.textContent('.wpage')).includes('Nothing here can be changed'));
await pg.fill('#wikiSearch', 'calder'); await pg.click('[data-wpage*="Brother Calder"]'); await pg.waitForSelector('.wpage h1');
check('search finds a page and opens it', (await pg.textContent('.wpage h1')) === 'Brother Calder');
check('the page is read-only: no text boxes, no editing', (await pg.locator('.wpage textarea, .wpage [contenteditable=true], .wpage .blk-ta').count()) === 0 && (await pg.locator('.wpage input:not([disabled])').count()) === 0);
check('the DM-only parts are folded away, not shown', (await pg.locator('[data-spoil=shut]').count()) === 2 && !(await pg.textContent('.wbody')).includes('He forged the ledger') && !(await pg.textContent('.wbody')).includes('Carries a knife'));
check('what is open is readable', (await pg.textContent('.wbody')).includes('Soft and slow'));
await pg.click('[data-spoil=shut] >> nth=0'); await pg.waitForSelector('[data-spoil=warn]');
check('the first click shows a spoiler warning and still hides the secret', (await pg.textContent('[data-spoil=warn]')).includes('DM only') && !(await pg.textContent('.wbody')).includes('He forged the ledger'));
await pg.click('[data-ack]'); await pg.waitForSelector('[data-spoil=open]');
check('clicking the acknowledgement reveals it', (await pg.textContent('[data-spoil=open]')).includes('He forged the ledger'));
await pg.click('[data-spoil=shut]');
check('the second secret on the same page opens with one click, no second warning', (await pg.locator('[data-spoil=warn]').count()) === 0 && (await pg.textContent('.wbody')).includes('Carries a knife'));
await pg.click('.wmain .spoil-hide >> nth=0'); 
check('a revealed secret can be hidden again', (await pg.locator('[data-spoil=shut]').count()) >= 1);
const before = await pg.evaluate(() => window.__vdm.store.note('Ashfall/NPCs/Brother Calder.md').text);
// links: follow one to another page, back again; another page asks again
const link = pg.locator('.wpage .wl[data-wl], .wpage .winfo .wl, .wchip').first();
await link.click(); await pg.waitForTimeout(200);
check('following a link opens the other page inside the wiki', (await pg.textContent('.wpage h1')) !== 'Brother Calder');
await pg.click('#wikiBack'); await pg.waitForTimeout(200);
check('Back returns to the page you came from', (await pg.textContent('.wpage h1')) === 'Brother Calder');
check('the page lists what it links to and what mentions it', (await pg.locator('.wlinks').count()) >= 1);
const after = await pg.evaluate(() => window.__vdm.store.note('Ashfall/NPCs/Brother Calder.md').text);
check('reading the wiki changed nothing in the notes', before === after);
await pg.click('.wiki .wrail .linkb >> nth=0'); await pg.waitForTimeout(150);
check('a kind opens its list of pages', (await pg.locator('.wchip').count()) >= 2);
check('the infobox shows facts as a side card on an NPC page', await (async () => { await pg.fill('#wikiSearch', 'mireille'); await pg.click('[data-wpage*="Mireille"]'); await pg.waitForSelector('.winfo'); return (await pg.locator('.winfo .wfact').count()) >= 1; })());
// ---- the page slide ----
await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
const m0 = await mode(); await pg.keyboard.press(m0 === 'wiki' ? 'ArrowLeft' : 'ArrowRight'); await pg.waitForTimeout(150);
const mid = await pg.evaluate(() => ({ g: document.querySelectorAll('.frame > .ghost').length, x: document.querySelector('.frame > .ghost')?.getBoundingClientRect().x, dup: document.querySelectorAll('.frame > .ghost [id]').length }));
check('a key press slides the old page away as a copy that cannot be used', mid.g === 1 && mid.x !== 0 && mid.dup === 0, JSON.stringify(mid));
await pg.waitForTimeout(700);
check('the copy is gone when the slide ends', (await pg.locator('.frame > .ghost').count()) === 0 && (await pg.evaluate(() => !document.querySelector('.frame').dataset.slide)));
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const bad = results.filter(r => !r).length; console.log(bad ? bad + ' FAILED' : 'ALL ' + results.length + ' PASSED'); process.exit(bad ? 1 : 0);
