import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 960 } });
await ctx.addInitScript(() => { try { localStorage.setItem('vdm:mode', 'notes'); } catch (e) { /* storage off */ } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.sheet'); await pg.waitForTimeout(300);
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const body = () => pg.evaluate(() => { const s = window.__vdm.store; const n = s.all().find(x => document.querySelector('#vdmTitle').textContent === x.name); return n.body; });
const file = () => pg.evaluate(() => { const s = window.__vdm.store; const n = s.all().find(x => document.querySelector('#vdmTitle').textContent === x.name); return n.text; });
const settle = () => pg.waitForTimeout(800);

check('a session opens as a clean page with its title and properties', (await pg.textContent('#vdmTitle')).includes('Session') && (await pg.locator('.ledger .lrow').count()) >= 1);
check('the notes read as a page, not as Markdown symbols', (await pg.locator('.blk-view h2').count()) >= 1 && !(await pg.textContent('.doc')).includes('## '));
const original = await file();

// typing into a block
await pg.click('.blk-view >> text=Ferried upriver'); await pg.waitForSelector('.rich');
check('clicking a block lets you type in it, still as a page (no symbols)', (await pg.textContent('.rich .rt')).startsWith('Ferried upriver') && !(await pg.textContent('.rich')).includes('[['));
await pg.keyboard.press('Control+End'); await pg.keyboard.type(' The ferry was late.');
await pg.keyboard.press('Escape'); await settle();
check('what you type is saved to the note', (await body()).includes('The ferry was late.'));
check('and the page shows it again when you click away', (await pg.textContent('.doc')).includes('The ferry was late.') && (await pg.locator('.blk-ta, .rich').count()) === 0);
check('the properties at the top of the file are untouched', (await file()).startsWith(original.slice(0, original.indexOf('# Session') > 0 ? original.indexOf('\n---', 4) + 5 : 20)));

// lists: Enter continues, Enter on an empty item leaves
await pg.click(".blk-view >> text=Captain Isolde's first interrogation"); await pg.waitForSelector('.rich');
await pg.keyboard.press('Control+End'); await pg.keyboard.press('Enter'); await pg.keyboard.type('A third thing');
check('Enter in a list starts the next item', (await pg.locator('.rich .k-li').count()) === 3 && (await pg.locator('.rich .k-li .rt').last().textContent()) === 'A third thing');
await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); await pg.keyboard.type('Back to a paragraph');
check('Enter on an empty item leaves the list for a new paragraph', await pg.evaluate(() => { const r = document.querySelector('.rich'); return r.querySelectorAll('.rl').length === 1 && r.textContent === 'Back to a paragraph' && !r.querySelector('.k-li'); }));
await pg.keyboard.press('Escape'); await settle();

// the / menu: file a plot point
await pg.click('.tail'); await pg.waitForSelector('.rich');
await pg.keyboard.type('/plot');
check('typing / opens the menu and narrows it as you type', (await pg.locator('.menu-i').count()) >= 1 && (await pg.textContent('.menu')).includes('Plot point'));
await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
await pg.keyboard.type('The bells were never stolen');
await pg.keyboard.press('Escape'); await settle();
let t = await body();
check('a plot point is filed under its own heading', /## Plot points\n\n- The bells were never stolen/.test(t), t);
check('the heading was made in the right place (after Recap, nothing lost)', t.includes('## Recap') && t.indexOf('## Plot points') > t.indexOf('## Recap'));
check('the stray / line is gone', !t.includes('/plot'));
check('it tells you where it went, with Undo', (await pg.textContent('.toast')).includes('Plot points'));

// @ mention files under NPCs
await pg.click('.tail'); await pg.waitForSelector('.rich');
await pg.keyboard.type('Spoke to @cal');
check('typing @ offers matching notes', (await pg.locator('.menu-i').count()) >= 1 && (await pg.textContent('.menu')).includes('Brother Calder'));
await pg.keyboard.press('Enter'); await pg.keyboard.type('about the well.'); await pg.keyboard.press('Escape'); await settle();
t = await body();
check('the mention becomes a [[link]] in the text', t.includes('Spoke to [[Brother Calder]] about the well.'), t);
check('and the person is listed under NPCs automatically', /## NPCs\n\n- \[\[Brother Calder\]\]/.test(t), t);
check('headings follow the usual order (Plot points before NPCs)', t.indexOf('## Plot points') < t.indexOf('## NPCs'));
await pg.evaluate(() => 0);
// undo the auto-listing from the toast
await pg.locator('.toast button', { hasText: 'Undo' }).click().catch(() => {}); await settle();
t = await body();
check('Undo takes the NPC listing back out', !/## NPCs/.test(t), t);

// a new note from @
await pg.click('.tail'); await pg.waitForSelector('.rich');
await pg.keyboard.type('Met @Hester Moon');
check('a name that does not exist offers to create it', (await pg.textContent('.menu')).includes('New NPC'));
await pg.locator('.menu-i', { hasText: 'New NPC' }).click(); await pg.waitForTimeout(300);
check('the new note exists, is linked, and is listed in the sidebar', await pg.evaluate(() => !!window.__vdm.store.byName('Hester Moon')) && (await pg.locator('.row', { hasText: 'Hester Moon' }).count()) === 1);
await pg.keyboard.press('Escape'); await settle();
check('it is listed under NPCs', /## NPCs\n\n- \[\[Hester Moon\]\]/.test(await body()));

// the jotting box files under a heading, and "word: text" picks the heading
await pg.fill('#vdmCapture', 'secret: the ferryman sold the key');
await pg.press('#vdmCapture', 'Enter'); await settle();
t = await body();
check('"secret: ..." in the jot box files under Secrets as a tick box', /## Secrets\n\n- \[ \] the ferryman sold the key/.test(t), t);
await pg.click('[data-cap="Scenes"]'); await pg.fill('#vdmCapture', 'The ferry crossing'); await pg.click('button.go'); await settle();
check('the heading chips choose where it goes (Scenes gets a to-do)', /## Scenes\n\n- \[ \] The ferry crossing/.test(await body()));
const order = (await body()).match(/^## .*$/gm);
check('headings stay in the usual order', order.indexOf('## Plot points') < order.indexOf('## NPCs') && order.indexOf('## NPCs') < order.indexOf('## Secrets') && order.indexOf('## Secrets') < order.indexOf('## Scenes'), order.join(' | '));

// ticking a box
await pg.click('.blk-view input[type=checkbox] >> nth=-1'); await settle();
check('a tick box in the page can be ticked without opening it', /- \[x\] The ferry crossing/.test(await body()));

// undo and redo
await pg.click('.tail'); await pg.waitForSelector('.rich'); await pg.keyboard.type('Temporary words'); await pg.keyboard.press('Escape'); await settle();
await pg.click('.blk-view >> text=Temporary words'); await pg.keyboard.press(mod + '+z'); await settle();
check('Ctrl/Cmd+Z undoes the last thing', !(await body()).includes('Temporary words'));
await pg.keyboard.press(mod + '+Shift+z'); await settle();
check('and Shift+Ctrl/Cmd+Z puts it back', (await body()).includes('Temporary words'));

// moving a block
const first = await pg.locator('.blk .blk-view').first().textContent();
await pg.locator('.blk').nth(0).hover();
const grips = pg.locator('.grip');
await grips.nth(0).dragTo(pg.locator('.blk').nth(4)); await settle();
check('dragging a block by its handle moves it', (await body()).indexOf(first.trim().slice(0, 14)) > 40, first);

// links
await pg.locator('.wl', { hasText: 'Brother Calder' }).first().hover().catch(() => {});
await pg.waitForTimeout(500);
check('hovering a link shows a preview card', (await pg.locator('.peek').count()) === 1);
await pg.locator('.wl', { hasText: 'Brother Calder' }).first().click().catch(() => {}); await pg.waitForTimeout(300);
check('clicking a link opens that note', (await pg.textContent('#vdmTitle')) === 'Brother Calder');

// source view
await pg.click('.row >> text=Brother Calder').catch(() => {});
await pg.click('#vdmSourceBtn'); await pg.waitForSelector('#vdmSource');
check('Source shows the note as plain Markdown', (await pg.inputValue('#vdmSource')).includes('# Brother Calder'));
await pg.click('text=Back to the page'); await pg.waitForSelector('.doc');
check('and back to the page again', (await pg.locator('.doc').count()) === 1);

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
