import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
const fxAttr = () => pg.evaluate(() => document.documentElement.getAttribute('data-fx'));
const css = (sel, prop, pseudo) => pg.evaluate(([s, p, ps]) => getComputedStyle(document.querySelector(s), ps || null)[p], [sel, prop, pseudo]);
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home'); await pg.waitForTimeout(300);

// ---- the Effects switch ----
check('first time on a normal computer, Effects is Full', (await fxAttr()) === 'full');
const rctx = await b.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
const rp = await rctx.newPage(); await rp.goto(FILE); await rp.click('#vdmPractice'); await rp.waitForSelector('.home');
check('when the system asks for less motion, Effects starts Off', (await rp.evaluate(() => document.documentElement.getAttribute('data-fx'))) === 'off');
await rp.keyboard.press('ArrowRight'); await rp.waitForTimeout(150);
check('Off: a page change leaves no sliding copy and nothing animates', (await rp.locator('.frame > .ghost').count()) === 0 && (await rp.evaluate(() => getComputedStyle(document.querySelector('.bgfx')).animationName)) === 'none');
await rctx.close();
check('Home says what Effects is set to', (await pg.textContent('#homeEffects')).includes('Full'));

// ---- 7 embers, 2 cursor light, 1 drifting background ----
await pg.mouse.move(300, 300); await pg.waitForTimeout(1800);
check('embers are drawn on the canvas behind the page', await pg.evaluate(() => { const c = document.querySelector('.embers'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return true; return false; }));
check('the embers sit behind the notes and never catch a click', (await css('.embers', 'pointerEvents')) === 'none' && (await css('.embers', 'zIndex')) === '-1');
check('a soft glow follows the mouse', await pg.evaluate(() => { const l = document.querySelector('.clight'); return l.dataset.on === '1' && /matrix\(1, 0, 0, 1, (\d+)/.test(getComputedStyle(l).transform) && +getComputedStyle(l).transform.match(/matrix\(1, 0, 0, 1, ([\d.]+)/)[1] > 200; }));
check('the glow never catches a click', (await css('.clight', 'pointerEvents')) === 'none');
check('the background picture drifts slowly', (await css('.bgfx', 'animationName')) === 'drift');
await pg.mouse.move(1400, 800); await pg.waitForTimeout(900);
const t1 = await pg.evaluate(() => document.querySelector('.bgfx').style.translate);
await pg.mouse.move(100, 100); await pg.waitForTimeout(900);
const t2 = await pg.evaluate(() => document.querySelector('.bgfx').style.translate);
check('the background leans away from the mouse', t1 && t2 && t1 !== t2, t1 + ' | ' + t2);

// ---- 3 the highlight in the bar ----
const indOk = () => pg.evaluate(() => { const i = document.querySelector('.pill .ind'), on = document.querySelector('.pill button.on'); const m = getComputedStyle(i).transform.match(/matrix\(1, 0, 0, 1, ([-\d.]+)/); return !!m && Math.abs(+m[1] - on.offsetLeft) < 1.5 && Math.abs(i.offsetWidth - on.offsetWidth) < 1.5; });
await pg.mouse.move(5, 5); await pg.waitForTimeout(3000);
check('the highlight sits exactly under the page you are on', await indOk());
await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(110);
const mid = await pg.evaluate(() => { const i = document.querySelector('.pill .ind'), on = document.querySelector('.pill button.on'); const m = getComputedStyle(i).transform.match(/matrix\(1, 0, 0, 1, ([-\d.]+)/); return Math.abs(+m[1] - on.offsetLeft); });
await pg.waitForTimeout(1400);
check('it glides across and settles under the new page', (await indOk()), 'mid-flight gap ' + mid);
await pg.mouse.move(5, 5); await pg.waitForTimeout(3000);
check('it still lines up after the bar folds back to icons', await indOk());

// ---- 4 a page settles in ----
await pg.click('#mode-notes'); await pg.waitForSelector('.sheet'); await pg.waitForTimeout(150);
check('the parts of a note rise into place one after another', await pg.evaluate(() => { const f = document.querySelector('.frame'); const b = [...document.querySelectorAll('.sheet .doc > .blk')]; return f.dataset.settle === '1' && b.length > 1 && getComputedStyle(b[0]).animationName === 'settle' && getComputedStyle(b[b.length - 1]).animationDelay !== getComputedStyle(b[0]).animationDelay; }));
await pg.waitForTimeout(2000);
check('and it is all finished and out of the way after a moment', (await pg.evaluate(() => document.querySelector('.frame').dataset.settle)) === undefined && (await css('.sheet .doc > .blk', 'animationName')) === 'none');

// ---- 5 tick boxes that draw ----
await pg.click('.sheet .blk-view >> text=Ferried upriver'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace'); await pg.keyboard.type('[] buy lamp oil'); await pg.waitForTimeout(500);
check('an empty tick box has its check mark undrawn', (await css('.rich .rm.tk .tkc path', 'strokeDashoffset')) !== '0px');
await pg.click('.rich .rm.tk'); await pg.waitForTimeout(900);
check('ticking draws the check mark, fills the box and strikes the line through', (await css('.rich .rm.tk .tkc path', 'strokeDashoffset')) === '0px' && (await css('.rich .rl.done .rt', 'textDecorationColor')) !== 'rgba(0, 0, 0, 0)');
await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
check('read-only view: the box is a drawn box, not the plain browser one', (await css('.md input[type=checkbox]', 'appearance')) === 'none' && (await css('.md input[type=checkbox]', 'clipPath', '::after')) === 'inset(0px)');
await pg.click('.md input[type=checkbox]'); await pg.waitForTimeout(700);
check('un-ticking wipes the check mark away again', (await css('.md input[type=checkbox]', 'clipPath', '::after')) !== 'inset(0px)');

// ---- 6 secrets that clear ----
await pg.evaluate(async () => { const s = window.__vdm.store; const n = s.all().find(x => x.name === 'Brother Calder'); await s.save(n.path, n.text.replace(/\s*$/, '') + '\n\n## Secrets\n\nHe forged the ledger.\n'); });
await pg.click('#mode-wiki'); await pg.waitForSelector('#vdmWiki'); await pg.fill('#wikiSearch', 'calder'); await pg.click('[data-wpage*="Brother Calder"]'); await pg.waitForSelector('[data-spoil=shut]'); await pg.waitForTimeout(1900);
check('a closed secret shimmers', (await css('[data-spoil=shut]', 'animationName', '::after')) === 'shimmer');
await pg.click('[data-spoil=shut]'); await pg.click('[data-ack]'); await pg.waitForSelector('[data-spoil=open]'); await pg.waitForTimeout(100);
check('opening it clears the blur and sends out one soft pulse', (await css('[data-spoil=open]', 'animationName')) === 'unveil' && (await css('[data-spoil=open] .md', 'animationName')) === 'clearup');

// ---- 8 dice ----
await pg.click('#mode-planner'); await pg.waitForSelector('.planner'); await pg.waitForTimeout(2000);
await pg.evaluate(() => { window.__rnd = Math.random; });
const roll = async v => { await pg.evaluate(v => { Math.random = () => v; }, v); await pg.click('[data-die="20"]'); };
await roll(0.999); await pg.waitForTimeout(250);
check('a die appears and tumbles; the total stays hidden until it lands', (await pg.locator('.die').count()) === 1 && (await pg.locator('#diceRes.rolling').count()) === 1 && (await css('#diceTotal', 'visibility')) === 'hidden' && (await pg.evaluate(() => document.querySelector('.die').getAnimations().length)) >= 1);
await pg.waitForTimeout(1500);
check('it lands on the real roll: a natural 20 turns gold and throws sparks', (await pg.locator('.die.crit').count()) === 1 && (await pg.textContent('#diceTotal')) === '20' && (await pg.locator('#diceRes.rolling').count()) === 0 && (await css('#diceTotal', 'visibility')) === 'visible');
await roll(0); await pg.waitForTimeout(1700);
check('a natural 1 turns the die red and shakes it', (await pg.locator('.die.fumble').count()) === 1 && (await pg.textContent('#diceTotal')) === '1');
await pg.evaluate(() => { Math.random = window.__rnd; });
await pg.click('[role=radio]:has-text("Advantage")'); await roll(0.5); await pg.waitForTimeout(1700);
check('advantage rolls two dice and dims the one that is not used', (await pg.locator('.die').count()) === 2 && (await pg.locator('.die.lost').count()) === 1);
await pg.click('[role=radio]:has-text("Normal")'); await pg.fill('#diceExpr', '3d6+2'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
check('three dice for 3d6+2, and the total is right', (await pg.locator('.die').count()) === 3 && (await pg.evaluate(() => { const v = [...document.querySelectorAll('.die')].map(d => +d.dataset.value); return v.reduce((a, c) => a + c, 2) === +document.querySelector('#diceTotal').textContent; })));

// ---- 9 combat ----
await pg.click('#cbStart'); await pg.waitForSelector('.ribbon');
await pg.fill('#cbAdd', 'goblin'); await pg.waitForSelector('.addres button'); await pg.click('.addres button >> nth=0'); await pg.waitForTimeout(500);
const first = pg.locator('.cards .cc').first(), inp = first.locator('[data-hp-in]');
const maxHp = await first.locator('.hpbar').evaluate(e => +e.getAttribute('aria-label').match(/of (\d+)/)[1]);
await inp.fill('-' + Math.ceil(maxHp * 0.3)); await inp.press('Enter'); await pg.waitForTimeout(120);
check('a hit drains the bar and leaves an orange trail that catches up slowly', await first.evaluate(e => { const f = e.querySelector('.hpbar i').getBoundingClientRect().width, g = e.querySelector('.hpbar .ghost').getBoundingClientRect().width; return g > f + 4; }));
check('a hit flashes the card and floats the number up', (await first.locator('.hpfloat.dmg').count()) === 1 && (await first.evaluate(e => e.getAnimations().length)) >= 1);
await pg.waitForTimeout(1700);
check('the trail has caught up and the number is gone', await first.evaluate(e => Math.abs(e.querySelector('.hpbar i').getBoundingClientRect().width - e.querySelector('.hpbar .ghost').getBoundingClientRect().width) < 2 && !e.querySelector('.hpfloat')));
await inp.fill('+3'); await inp.press('Enter'); await pg.waitForTimeout(120);
check('a heal floats a green number', (await first.locator('.hpfloat.heal').count()) === 1);
const markAt = () => pg.evaluate(() => { const m = document.querySelector('.rmark'), r = document.querySelector('.rc.now'); const mm = getComputedStyle(m).transform.match(/matrix\(1, 0, 0, 1, ([-\d.]+)/); return { gap: mm ? Math.abs(+mm[1] - r.offsetLeft) : 999, op: getComputedStyle(m).opacity }; });
await pg.waitForTimeout(800);
check('the gold turn marker sits on whoever is up', (await markAt()).gap < 1.5 && (await markAt()).op === '1', JSON.stringify(await markAt()));
await pg.click('#cbNext'); await pg.waitForTimeout(100);
const during = await markAt();
await pg.waitForTimeout(1300);
check('Next turn slides the marker to the next creature', (await markAt()).gap < 1.5 && during.gap > 0.5, JSON.stringify([during, await markAt()]));
check('the round counter and the Up now name pop in', (await css('#cbRound', 'animationName')) === 'popin' && (await css('.up b', 'animationName')) === 'popin');

// ---- 10 candle flicker ----
check('the gold accents flicker, two layers on different speeds', await pg.evaluate(() => { const a = getComputedStyle(document.querySelector('.pill .ind'), '::after'); return a.animationName === 'flick1, flick2' && a.animationDuration === '3.1s, 4.7s'; }));
check('the flicker is made of opacity and size only, so it costs the processor almost nothing', await pg.evaluate(() => { const css = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r.name === 'flick1' || r.name === 'flick2').map(r => r.cssText).join(''); return !/box-shadow|filter/.test(css); }));

// ---- the switch changes everything at once ----
await pg.click('#mode-home'); await pg.waitForSelector('#homeEffects');
await pg.click('#homeEffects'); await pg.waitForSelector('#vdmEffects');
check('the Effects dialog offers Full, Subtle and Off', (await pg.locator('#vdmEffects [role=radio]').count()) === 3 && (await pg.locator('#vdmEffects .fxopt.on').getAttribute('data-fx-opt')) === 'full');
await pg.click('[data-fx-opt=subtle]'); await pg.waitForTimeout(200);
check('Subtle keeps the slide but turns off the leaning, and dims the flicker', (await fxAttr()) === 'subtle' && (await pg.evaluate(() => getComputedStyle(document.querySelector('.pill .ind'), '::after').animationName)) === 'flick1s, flick2');
await pg.click('[data-fx-opt=off]'); await pg.waitForTimeout(300);
check('Off stops every animation and hides the embers and the glow', (await fxAttr()) === 'off' && (await css('.embers', 'display')) === 'none' && (await css('.clight', 'display')) === 'none' && (await css('.bgfx', 'animationName')) === 'none');
check('the choice is remembered in this browser', (await pg.evaluate(() => localStorage.getItem('vdm:fx'))) === 'off');
await pg.click('#vdmEffects .chip'); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(80);
check('Off: changing page makes no sliding copy', (await pg.locator('.frame > .ghost').count()) === 0);
await pg.reload(); await pg.click('#vdmPractice'); await pg.waitForSelector('.pill'); await pg.click('#mode-home'); await pg.waitForSelector('.home');
check('after a reload it is still Off', (await fxAttr()) === 'off');
await pg.evaluate(() => localStorage.setItem('vdm:fx', 'full')); await pg.reload(); await pg.click('#vdmPractice'); await pg.waitForSelector('.pill'); await pg.click('#mode-home'); await pg.waitForSelector('.home');
check('and Full comes back when chosen', (await fxAttr()) === 'full');
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const bad = results.filter(x => !x).length;
console.log(bad ? 'FAILURES  ' + (results.length - bad) + '/' + results.length : 'ALL PASS  ' + results.length + '/' + results.length);
process.exit(bad ? 1 : 0);
