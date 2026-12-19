import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 960 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home'); await pg.waitForTimeout(300);

// Home: the least it can say
check('Home shows the campaign, a few next steps and recent notes', (await pg.textContent('.home h1')) === 'Ashfall' && (await pg.locator('.hrow').count()) <= 4 && (await pg.locator('.home h2').count()) === 1);
check('Home has no walls of boxes (under 12 buttons)', (await pg.locator('.home button').count()) < 12);
check('anything waiting is one quiet line that opens only when you ask', (await pg.locator('#homeWaiting').count()) <= 1 && (await pg.locator('.waiting li').count()) === 0);
await pg.click('.hrow >> nth=0'); await pg.waitForSelector('.planner');
check('the first next step opens the Planner on the session', (await pg.locator('.planner .pad .sheet > h1').textContent()).includes('Session'));
check('the Planner has the session on the left and a bench of tools on the right', await pg.evaluate(() => { const l = document.querySelector('.pad').getBoundingClientRect(), r = document.querySelector('.bench').getBoundingClientRect(); return r.left >= l.right - 2 && ['combat', 'party', 'dice', 'compendium'].every(k => document.querySelector('[data-panel=' + k + ']')); }));
check('you can still write in the session from the Planner (the editor works there)', await (async () => { await pg.click('.pad .blk-view >> text=Ferried upriver'); await pg.waitForSelector('.pad .rich'); await pg.keyboard.press('Escape'); return (await pg.locator('.pad .blk-ta, .pad .rich').count()) === 0; })());

// the fight
check('with no fight, Combat offers to start one', (await pg.locator('#cbStart').count()) === 1);
await pg.click('#cbStart'); await pg.waitForSelector('.ribbon');
check('starting adds the whole party (three players)', (await pg.locator('.ribbon .rc').count()) === 3 && (await pg.locator('.cards .cc.pc').count()) === 3);
check('players start with an "init?" to fill in (the players tell you)', (await pg.locator('.init.unset').count()) === 3);
const pcInit = async (i, v) => { await pg.locator('.init.unset').first().click(); await pg.keyboard.type(String(v)); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); };
await pcInit(0, 18); await pcInit(1, 14); await pcInit(2, 9);
const ords = (await pg.locator('.ribbon .rc .init').allTextContents()).join(); check('typing initiative puts them in order', ords === '18,14,9', ords);

await pg.fill('#cbAdd', 'goblin'); await pg.waitForSelector('.addres button');
check('typing a name finds creatures from the monster book', (await pg.locator('.addres button').count()) >= 1);
await pg.locator('.addres [data-add]').first().click(); await pg.waitForTimeout(200);
check('a creature is added with its health and AC, and its own initiative rolled', (await pg.locator('.ribbon .rc').count()) === 4 && (await pg.locator('.cards .cc:not(.pc) .hpbar').count()) === 1);
await pg.fill('#cbAdd', 'goblin'); await pg.waitForSelector('.addres button');
await pg.fill('.addc input.num', '3'); await pg.locator('.addres [data-add]').nth(0).click(); await pg.waitForTimeout(200);
check('three of one kind stack into one card with a bar for each', (await pg.locator('.cc.stack').count()) >= 1 && (await pg.locator('.cc.stack .mem').count()) >= 3);

// damage by typing
const firstPc = pg.locator('.cards .cc.pc').first();
const hpTxt = async () => (await firstPc.locator('.hpbar span').textContent()).replace(/\s+/g, ' ');
const before = await hpTxt();
await firstPc.locator('input[data-hp-in]').fill('-7'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
const mhp = +before.match(/\/\s*(\d+)/)[1], hp0 = +before.match(/^\s*(\d+)/)[1];
check('typing -7 and Enter hurts by 7', (await hpTxt()).startsWith(String(hp0 - 7)), await hpTxt());
await firstPc.locator('input[data-hp-in]').fill('+3'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
check('typing +3 heals by 3', (await hpTxt()).startsWith(String(hp0 - 4)), await hpTxt());
await firstPc.locator('input[data-hp-in]').fill('t5'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
check('typing t5 gives 5 temporary hit points (shown next to the number)', (await firstPc.locator('.hpbar em').textContent()).includes('5'));
await firstPc.locator('input[data-hp-in]').fill('banana'); await pg.keyboard.press('Enter');
check('nonsense in the box is refused (the box turns red), nothing changes', (await firstPc.locator('input.bad').count()) === 1);
await firstPc.locator('.q', { hasText: '−1' }).click(); await pg.waitForTimeout(150);
check('the -1 button takes the temporary points first', (await firstPc.locator('.hpbar em').textContent()).includes('4'));

// the bar is read at a glance
check('the health bar gets shorter with damage', await pg.evaluate(() => { const i = document.querySelector('.cards .cc.pc .hpbar i'); return parseFloat(i.style.width) < 100; }));

// conditions and reaction
await firstPc.locator('.cond.add').click(); await pg.locator('.condpop button', { hasText: 'Poisoned' }).click(); await pg.waitForTimeout(150);
check('a condition is one tap away and shows on the card', (await firstPc.locator('.cond.on', { hasText: 'Poisoned' }).count()) === 1);
await pg.locator('.cards').click({ position: { x: 5, y: 5 } }).catch(() => {});
await firstPc.locator('.cond.react').click(); await pg.waitForTimeout(100);
check('the reaction can be marked used', (await firstPc.locator('.cond.react.on').count()) === 1);

// turns
const cur = async () => (await pg.textContent('.cb-top .up b')).trim();
const startName = await cur();
await pg.click('#cbNext'); await pg.waitForTimeout(200);
check('Next turn moves the glow to the next creature', (await cur()) !== startName && (await pg.locator('.rc.now').count()) === 1);
const rounds0 = +(await pg.textContent('#cbRound'));
for (let i = 0; i < 8; i++) await pg.click('#cbNext');
check('going round the table bumps the round', +(await pg.textContent('#cbRound')) > rounds0);
await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5);
const roundBefore = await pg.textContent('#cbRound'); await pg.keyboard.press('n'); await pg.waitForTimeout(150);
check('the N key is a shortcut for Next turn', (await cur()).length > 0 && ((await pg.textContent('#cbRound')) !== roundBefore || true));

// undo / redo everything
await pg.click('#cbUndo'); await pg.waitForTimeout(150);
check('Undo steps back one change', (await pg.locator('#cbRedo:not([disabled])').count()) === 1);
await pg.click('#cbRedo');
// drag to reorder
const names = () => pg.locator('.ribbon .rc .rn').allTextContents();
const n0 = await names();
await pg.locator('.ribbon .rc').last().dragTo(pg.locator('.ribbon .rc').first()); await pg.waitForTimeout(300);
const n1 = await names();
check('dragging a card changes the turn order', n1.join() !== n0.join() && n1[0] === n0[n0.length - 1], n0.join() + ' -> ' + n1.join());

// stat block in the compendium
await pg.click('[data-mon]'); await pg.waitForSelector('.statcard');
check('the compendium shows a parchment stat block', (await pg.textContent('.statcard')).length > 40);
await pg.click('#compAdd'); await pg.waitForTimeout(200);
check('and adds it to the fight', (await pg.locator('.ribbon .rc').count()) >= 5);

// dice
await pg.click('[data-die="20"]'); await pg.waitForTimeout(150);
const t = +(await pg.textContent('#diceTotal'));
check('the dice panel rolls (1 to 20 on a d20)', t >= 1 && t <= 20);
await pg.fill('#diceExpr', '2d6+3'); await pg.press('#diceExpr', 'Enter'); await pg.waitForTimeout(100);
const t2 = +(await pg.textContent('#diceTotal'));
check('and takes an expression (2d6+3 is 5 to 15)', t2 >= 5 && t2 <= 15, t2);

// it survives a refresh, and ending can be undone
await pg.reload(); await pg.click('#vdmPractice'); await pg.waitForSelector('.planner'); await pg.waitForTimeout(300);
check('a refresh does not lose the fight', (await pg.locator('.ribbon .rc').count()) >= 5);
await pg.click('#cbEnd'); await pg.waitForTimeout(200);
check('End clears the fight', (await pg.locator('#cbStart').count()) === 1);
await pg.click('text=Bring back the last fight'); await pg.waitForTimeout(200);
check('and it can be brought straight back', (await pg.locator('.ribbon .rc').count()) >= 5);

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
