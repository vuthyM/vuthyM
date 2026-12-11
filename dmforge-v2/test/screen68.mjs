import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import path from 'node:path'; import url from 'node:url';

/* The DM Screen look and what came with it: the d6 "Where to start" table, Turn the screen around (the players' side of a note),
   and Table mode as soft floating cards on the Cockpit (Classic keeps its three panes). Run without the nav preload. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'DM-Forge.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];
const open = async shell => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(s => { try { localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', shell: s })); } catch (e) { /* storage unavailable */ } }, shell);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(FILE); await pg.click('text=Try the demo vault'); await pg.waitForSelector(shell === 'cockpit' ? '.ck-top' : '.sidebar'); await pg.waitForTimeout(300);
  return pg;
};

/* ---------- Cockpit ---------- */
let pg = await open('cockpit');
const settle = () => pg.waitForTimeout(250);
check('the Screen colours are on the Cockpit (black frame, bone screen)', await pg.evaluate(() => getComputedStyle(document.querySelector('.app.ck .workspace')).backgroundColor === 'rgb(239, 236, 226)' && getComputedStyle(document.querySelector('.app.ck')).backgroundColor === 'rgb(22, 23, 26)'));
check('nothing is round in the top bar (squared corners)', await pg.evaluate(() => ['.ck-mode', '.ck-party', '.ck-camp'].every(s => parseFloat(getComputedStyle(document.querySelector(s)).borderTopLeftRadius) === 0)));
check('Today prints the session number big', (await pg.locator('.ck-bignum').count()) === 1 && /^\d+$/.test((await pg.textContent('.ck-bignum')).trim()));

// the d6 table
check('Where to start: six numbered rows', (await pg.locator('#forgetD6 li[data-d6]').count()) === 6);
check('nothing is picked before you roll', (await pg.locator('#forgetD6 li.hit').count()) === 0);
await pg.evaluate(() => { Math.random = () => 0.5; });
await pg.click('#forgetRoll'); await settle();
check('Roll the table picks one row and says which', (await pg.locator('#forgetD6 li.hit').count()) === 1 && /Rolled a 4/.test(await pg.textContent('#forgetRolled')), await pg.textContent('#forgetRolled'));
check('a row links to its note', (await pg.locator('#forgetD6 li a').count()) === 6);

// Turn the screen around
await pg.click('#navOverview'); await pg.click('#overviewOpen'); await settle();
const title = await pg.evaluate(() => window.__dmforge.S.selected);
await pg.click('#viewMenu'); await pg.click('#viewTurn'); await settle();
check('Turn the screen around covers the window with the players’ side', (await pg.locator('#playersSide').count()) === 1 && (await pg.evaluate(() => { const r = document.querySelector('#playersSide').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; })));
check('a session note is never put on the players’ side (it is all prep)', (await pg.locator('#psideNone').count()) === 1 && !/MUST HAPPEN|Calder's confession/i.test(await pg.textContent('#playersSide')), await pg.textContent('#playersSide'));
await pg.keyboard.press('Escape'); await settle();
// the players' side of an NPC note: its DM secrets are left out
await pg.evaluate(() => { const n = window.__dmforge.getIndex().byType.npc[0]; window.__dmforge.A.goto(n.path); }); await settle();
await pg.click('#viewMenu'); await pg.click('#viewTurn'); await settle();
const txt = await pg.textContent('.pside-page');
check('the players’ side of an NPC has a title and text', (await pg.locator('#psideTitle').count()) === 1 && txt.length > 20, txt.slice(0, 200));
check('it says what was taken out (or that nothing needed to be)', /taken out|Nothing needed/i.test(await pg.textContent('#psideNote')));
check('nothing in the vault changed', await pg.evaluate(() => window.__dmforge.S.working.list().length === 0));
await pg.keyboard.press('Escape'); await settle();
check('Escape turns it back', (await pg.locator('#playersSide').count()) === 0);
await pg.click('#viewMenu'); await pg.click('#viewTurn'); await settle();
await pg.click('#psideBack'); await settle();
check('Turn it back closes it', (await pg.locator('#playersSide').count()) === 0);

// Table mode: soft cards
await pg.click('#viewMenu'); await pg.click('#viewTable'); await settle();
check('Table mode puts a Party card and an NPC card over the session', (await pg.locator('#tableCards .tc').count()) === 2 && (await pg.locator('#tc-party').count()) === 1 && (await pg.locator('#tc-npc').count()) === 1);
check('the cards are soft and rounded', await pg.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#tc-party')).borderTopLeftRadius) >= 16));
check('the session stays in one big pane', await pg.evaluate(() => window.__dmforge.S.layout === 'single' && window.__dmforge.S.section === 'session'));
check('the Party card lists name, HP, AC, PP and level for each player', await pg.evaluate(() => [...document.querySelectorAll('#tcPartyList .tc-row')].length === 4 && [...document.querySelectorAll('#tcPartyList .tc-row')].every(r => r.querySelectorAll('input.tc-num').length === 4)));
check('the NPC card shows tonight’s cast', (await pg.locator('#tcNpcList .tc-npc').count()) >= 1);
await pg.fill('#tcNpcSearch', 'pell'); await settle();
check('searching finds NPCs who are not in tonight’s cast', (await pg.locator('#tcNpcList .tc-npc').count()) >= 1 && /pell/i.test(await pg.textContent('#tcNpcList')));
await pg.click('#tcNpcList .tc-npc-b'); await settle();
check('a click on an NPC opens a short summary without leaving the session', (await pg.locator('.tc-npc-d').count()) === 1 && (await pg.evaluate(() => window.__dmforge.S.section)) === 'session');
await pg.fill('#tcNpcSearch', '');
// edit HP: a pending change, same as the Party page
await pg.fill('#tcPartyList li.tc-row:nth-child(2) input[data-pt="hp"]', '50'); await pg.keyboard.press('Tab'); await settle();
check('editing a hit point total in the card is a pending change', await pg.evaluate(() => window.__dmforge.S.working.list().length >= 1));
// untick someone: saved on the session like the Party page
await pg.click('#tcPartyList li.tc-row:nth-child(3) input[type=checkbox]'); await settle();
check('the tick marks someone away', (await pg.locator('#tcPartyList li.tc-row.away').count()) === 1);
// drag
const before = await pg.evaluate(() => { const r = document.querySelector('#tc-party').getBoundingClientRect(); return { x: r.left, y: r.top }; });
await pg.mouse.move(before.x + 120, before.y + 20); await pg.mouse.down(); await pg.mouse.move(before.x - 80, before.y + 60, { steps: 6 }); await pg.mouse.up(); await settle();
const after = await pg.evaluate(() => { const r = document.querySelector('#tc-party').getBoundingClientRect(); return { x: r.left, y: r.top }; });
check('a card can be dragged by its top', Math.abs(after.x - (before.x - 200)) < 6 && Math.abs(after.y - (before.y + 40)) < 6, JSON.stringify([before, after]));
check('where you put it is remembered', await pg.evaluate(() => JSON.parse(localStorage.getItem('dmforge:tablecards')).party.x > 0));
check('the cards are fixed to the window, so they stay while the notes scroll', await pg.evaluate(() => getComputedStyle(document.querySelector('#tc-party')).position === 'fixed'));
await pg.click('#tc-npc .tc-x'); await settle();
check('a card can be hidden and brought back', (await pg.locator('#tc-npc').count()) === 0 && (await pg.locator('#tcShow').count()) === 1);
await pg.click('#tcShow'); await settle();
check('Show the cards brings both back', (await pg.locator('#tableCards .tc').count()) === 2);
await pg.click('#viewMenu');
check('the View menu marks Table mode as on', (await pg.getAttribute('#viewTable', 'aria-checked')) === 'true');
await pg.click('#viewTable'); await settle();
check('Table mode again turns the cards off', (await pg.locator('#tableCards').count()) === 0);
await pg.click('#viewMenu'); await pg.click('#viewTable'); await settle();
await pg.click('#viewMenu'); await pg.click('#viewLayout-prep').catch(() => {}); await settle();
check('choosing a layout leaves Table mode', (await pg.locator('#tableCards').count()) === 0);
await pg.context().close();

/* ---------- Classic keeps its panes ---------- */
pg = await open('classic');
await pg.click('#viewMenu'); await pg.click('#viewTable'); await pg.waitForTimeout(300);
check('Classic: Table mode is still the three panes, no cards', (await pg.locator('#tableCards').count()) === 0 && (await pg.evaluate(() => window.__dmforge.S.layout === 'prep')));
await pg.click('#viewMenu'); await pg.click('#viewTurn'); await pg.waitForTimeout(300);
check('Classic: Turn the screen around works too', (await pg.locator('#playersSide').count()) === 1);
await pg.keyboard.press('Escape');
await pg.context().close();

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const bad = results.filter(x => !x).length;
console.log(bad ? bad + ' FAILED of ' + results.length : 'ALL ' + results.length + ' PASSED');
process.exit(bad ? 1 : 0);
