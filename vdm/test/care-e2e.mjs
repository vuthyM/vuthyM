import { createRequire } from 'node:module'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
import { blankCharacter, characterMarkdown } from '../../dmforge-v2/src/core/character.js'; import { loadChars } from '../../dmforge-v2/src/core/chardata.js';
const FILE = 'file://' + path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..', 'dist', 'vdm.html');
const results = [], check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }), pg = await (await b.newContext({ viewport: { width: 1500, height: 940 } })).newPage(), errs = [];
pg.setDefaultTimeout(8000); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home');
const file = p => pg.evaluate(p => window.__vdm.store.vault.readText(p).catch(() => ''), p), camp = await pg.evaluate(() => window.__vdm.store.name), wait = ms => pg.waitForTimeout(ms), toast = () => pg.textContent('.toast'), nav = async m => { await pg.mouse.move(750, 8); await pg.click('#mode-' + m); await wait(300); };
const until = async f => { for (let i = 0; i < 60; i++) { if (await f()) return true; await wait(50); } return false; };

check('without a server there is no server window, no earlier versions and no trash to open', !(await pg.locator('#homeServer, #vdmVersion, #vdmArchivedOpen, #vdmOlderOpen').count()));
// clocks
await nav('notes'); await pg.click('#vdmSpecClocks'); await pg.waitForSelector('#vdmClocks'); const n0 = await pg.locator('.ck').count();
await pg.fill('#clockAdd input', 'The long dark'); await pg.selectOption('#clockAdd select', '4'); await pg.click('#clockAdd button'); await pg.waitForSelector('[data-clock="The long dark"]'); const ck = '[data-clock="The long dark"] ';
for (let i = 0; i < 4; i++) await pg.click(ck + '[aria-label^="Fill"]'); check('a full clock says so', (await toast()).includes('is full') && await pg.isDisabled(ck + '[aria-label^="Fill"]'), await toast());
check('it is in the campaign\'s own note', await until(async () => (await file(camp + '/Clocks and Standing.md')).includes('**The long dark** — 4/4')), await file(camp + '/Clocks and Standing.md'));
await pg.selectOption(ck + 'select', '8'); await until(async () => (await pg.textContent(ck + '[data-filled]')) === '4/8'); check('more slices keep what is filled', (await pg.textContent(ck + '[data-filled]')) === '4/8');
await pg.fill(ck + '[aria-label="The note it belongs to"]', 'Nobody by this name'); await pg.keyboard.press('Tab'); check('a note that is not there is refused', (await toast()).includes('no note called') && (await pg.inputValue(ck + '[aria-label="The note it belongs to"]')) === '');
await pg.click('[aria-label="Remove the clock The long dark"]'); await until(async () => (await pg.locator('.ck').count()) === n0); await pg.click('.toast button'); check('removing one can be undone', await until(async () => (await pg.locator('.ck').count()) === n0 + 1));
await nav('planner'); check('the Planner shows the same clocks', (await pg.textContent('.ck-list')).includes('The long dark'));
// compendium
await pg.click('[data-look=items]'); await pg.fill('[aria-label="Search magic items"]', 'bag of hold'); await pg.click('[data-item="Bag of Holding"]'); check('an item can be read, in metric', /kg/.test(await pg.textContent('.items .statcard')));
await pg.click('[data-use="Add to the session"]'); await wait(500); const sess = await pg.evaluate(() => window.__vdm.store.byType('session').map(n => n.text).join('\n'));
check('one press makes the note and names it in the session', sess.includes('[[Bag of Holding]]') && !!(await pg.evaluate(() => window.__vdm.store.byName('Bag of Holding'))));
check('no hidden library data ends up in the campaign', !(await pg.evaluate(() => window.__vdm.store.byName('Bag of Holding').text)).includes('dmforge:'));
await pg.selectOption('.items [aria-label=Rarity]', 'Legendary'); await pg.click('#itemRoll'); check('a made-up item keeps to the rarity asked for', /legendary/i.test(await pg.textContent('.items .statcard')), await pg.textContent('.items .statcard'));
await pg.click('[data-look=spells]'); await pg.fill('[aria-label="Search spells"]', 'fireball'); await pg.click('[data-spell="Fireball"]'); check('a spell can be looked up', (await pg.textContent('.comp-r')).includes('Dexterity'));
// library
const d = await loadChars(), c = blankCharacter(d, 'pc'); Object.assign(c, { name: 'Mira', cls: 'Fighter', level: 3 });
await pg.evaluate(t => window.__vdm.store.vault.writeText('Character Library/Characters/Mira.md', t), characterMarkdown(d, c));
await nav('library'); await pg.waitForSelector('#vdmLevel'); await pg.click('#vdmLevel'); await pg.waitForSelector('#lvlTo'); check('a level with choices waits for them', await pg.isDisabled('#lvlGo') && (await pg.textContent('#lvlWrong')).includes('level 4'));
const hp0 = await pg.textContent('#lvlHp'); await pg.fill('[data-hp="4"] input', '10'); check('hit points follow what was rolled', +(await pg.textContent('#lvlHp')) > +hp0);
await pg.fill('[data-hp="4"] input', '99'); check('a roll the die cannot make is refused', await pg.isDisabled('#lvlGo')); await pg.click('[data-hp="4"] button');
await pg.click('button:text-is("Ability scores")'); await pg.click('[aria-label="More Con"]'); await pg.click('[aria-label="More Con"]'); check('two points and no more', await pg.isDisabled('[aria-label="More Str"]')); await pg.click('#lvlGo');
const me = () => file('Character Library/Characters/Mira.md'); check('level 4 is saved', await until(async () => (await me()).includes('level: 4'))); await pg.click('.toast button'); check('and can be undone', await until(async () => (await me()).includes('level: 3')));
await pg.click('#vdmCopyIn'); check('copied into the campaign as a player', await until(async () => pg.evaluate(() => { const n = window.__vdm.store.byName('Mira'); return !!n && n.type === 'player' && !n.text.includes('dmforge:'); }))); await pg.click('#vdmCopyIn'); check('a second time says it is there', (await toast()).includes('already'));
await pg.click('#shelf-items'); await pg.click('#vdmFindItem'); await pg.waitForSelector('.modal.finder [data-item]'); await pg.click('[data-item="Amulet of Health"]'); const box = await pg.locator('.modal.finder').boundingBox(); check('the item window holds what is in it', box.height > 400 && (await pg.locator('[data-use]').boundingBox()).y < box.y + box.height, box);
await pg.click('[data-use]'); check('kept in the library', await until(async () => (await file('Character Library/Items/Amulet of Health.md')).includes('# Amulet of Health')));
// a message does not go before its time because an older one's is up
await pg.click('#vdmCopyIn'); await wait(5200); await pg.click('#vdmCopyIn'); await wait(4500); check('a newer message outlives the older one\'s time', (await pg.locator('.toast').count()) === 1);
// finder
await pg.keyboard.press('Control+k'); await pg.waitForSelector('.qf-list'); await pg.keyboard.type('clocks'); await wait(250); await pg.keyboard.press('Enter'); await wait(400); check('the finder goes to the clocks', await pg.locator('#vdmClocks').count() === 1);
// narrow screens: every name in the bar can be read, nothing lies over anything, and the lists can be reached
await pg.locator('.side .row[data-note]').first().click();
for (const [w, h] of [[390, 780], [810, 1080], [1024, 640]]) {
  await pg.setViewportSize({ width: w, height: h }); await pg.mouse.move(w / 2, h - 40); await wait(300); await pg.click('#mode-notes'); await pg.waitForSelector('#vdmTitle'); await wait(900);
  const bar = await pg.evaluate(() => { const P = document.querySelector('.top>.pill').getBoundingClientRect(); return { cut: [...document.querySelectorAll('.pill .lw')].filter(e => +getComputedStyle(e).opacity > .9 && e.firstChild.scrollWidth > e.getBoundingClientRect().width + 1).map(e => e.textContent), out: P.left < 0 || P.right > innerWidth, over: innerWidth <= 1000 ? [...document.querySelectorAll('.topl .chip')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > P.left + 1 && r.left < P.right && r.bottom > P.top + 1 && r.top < P.bottom; }).map(e => e.id) : [] }; });
  check(w + ' wide: the bar can be read and covers nothing', !bar.cut.length && !bar.out && !bar.over.length, bar);
  if (w <= 1000) { await pg.click('#vdmList'); const row = pg.locator('.side .row[data-note]:not(.on)').first(), name = await row.textContent(); await row.click(); check(w + ' wide: another note from the list', await until(async () => (await pg.textContent('#vdmTitle')) === name) && !(await pg.locator('.side').isVisible())); }
  else check(w + ' wide: the list stands beside', await pg.locator('.side').isVisible());
}
check('no errors', !errs.length, errs); await b.close(); console.log(results.every(Boolean) ? 'ALL PASS ' + results.length : 'SOME FAILED'); process.exit(results.every(Boolean) ? 0 : 1);
