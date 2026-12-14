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
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home');
const file = p => pg.evaluate(async p => window.__vdm.store.vault.readText(p), p);

// the pill has every place
check('the pill reaches Home, Planner, Notes, Journal, Workshop and Library', (await pg.locator('.pill button').count()) === 6);

// Journal
await pg.click('#mode-journal'); await pg.waitForSelector('#vdmJournal .jr-spread'); await pg.waitForTimeout(500);
check('Journal is a book: contents on the left page, a note on the right', await pg.evaluate(() => { const l = document.querySelector('.jr-page.l').getBoundingClientRect(), r = document.querySelector('.jr-page.r').getBoundingClientRect(); return r.left >= l.right - 2 && document.querySelectorAll('.jr-toc li').length > 10; }));
check('the contents have dotted leaders to the kind of note', (await pg.locator('.jr-toc i').count()) > 10);
const t0 = await pg.textContent('.jr-page.r h1');
await pg.locator('.jr-toc button').nth(4).click(); await pg.waitForTimeout(500);
check('choosing a line turns to that note', (await pg.textContent('.jr-page.r h1')) !== t0);
check('the page is turned (a page-turn animation runs)', await pg.evaluate(() => getComputedStyle(document.querySelector('.jr-page.r')).animationName === 'jr-turn'));
await pg.click('[data-jribbon=s]'); await pg.waitForTimeout(200);
check('a ribbon narrows the contents (Story: sessions and plot threads)', await pg.evaluate(() => { const em = [...document.querySelectorAll('.jr-toc em')].map(e => e.textContent); return em.length > 0 && em.every(x => /Session|Plot/.test(x)); }));
await pg.click('[data-jribbon=s]');
await pg.fill('.jr-find', 'zzzz'); check('searching the contents works', (await pg.textContent('.jr-toc')).includes('Nothing matches')); await pg.fill('.jr-find', '');
await pg.locator('.jr-toc button', { hasText: 'Brother Calder' }).first().click(); await pg.waitForTimeout(300);
await pg.locator('.jr-body .wl').first().click(); await pg.waitForTimeout(300);
check('a link on the page turns to the note it names', (await pg.textContent('.jr-page.r h1')) !== 'Brother Calder');
check('the book is for reading (no edit boxes), with a way into Notes to edit', (await pg.locator('.jr textarea').count()) === 0 && (await pg.locator('.jr-open button').count()) === 1);

// Workshop
await pg.click('#mode-workshop'); await pg.waitForSelector('[data-shelf-list]');
check('the Workshop starts empty and says what it is for', (await pg.textContent('.shelfhint')).includes('One-shots'));
await pg.click('#vdmShelfNew'); await pg.fill('#vdmShelfName', 'The Drowned Bell'); await pg.click('#vdmShelfGo'); await pg.waitForSelector('#vdmTitle'); await pg.waitForTimeout(600);
check('a new idea is made with all the sections of an idea', (await pg.textContent('.doc')).includes('The idea') && (await pg.textContent('.doc')).includes('Twists and secrets'));
check('and is a real file in the Ideas folder', (await file('Ideas/The Drowned Bell.md')).includes('# The Drowned Bell') && (await file('Ideas/The Drowned Bell.md')).includes('type: idea'));
check('it has a status, pitch and tone to fill in', (await pg.locator('[data-prop=status]').count()) === 1 && (await pg.locator('[data-prop=pitch]').count()) === 1);
await pg.selectOption('[data-prop=status]', 'developing'); await pg.fill('[data-prop=pitch]', 'A ferry that never docks'); await pg.press('[data-prop=pitch]', 'Enter'); await pg.waitForTimeout(600);
const idea = await file('Ideas/The Drowned Bell.md');
check('properties are saved at the top of the idea', idea.includes('status: developing') && idea.includes('pitch: A ferry that never docks'), idea.slice(0, 200));
// slash files under the idea's own headings
await pg.click('.tail'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.type('/hook'); await pg.waitForSelector('.menu-i');
check('in an idea, / offers the idea sections', (await pg.textContent('.menu')).includes('Goes under “Hook”'));
await pg.keyboard.press('Enter'); await pg.keyboard.type('The ferry stops short of the dock'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(900);
check('a line filed under Hook lands in that section, nothing else lost', /## Hook\n\n- The ferry stops short of the dock/.test(await file('Ideas/The Drowned Bell.md')) && (await file('Ideas/The Drowned Bell.md')).includes('## Endings'));
check('the jot box offers the idea sections as chips', (await pg.locator('.caps .cap').count()) >= 10);

// Library
await pg.click('#mode-library'); await pg.waitForSelector('[data-shelf-list]');
await pg.click('#vdmShelfNew'); await pg.fill('#vdmShelfName', 'Mira Voss'); await pg.click('#vdmShelfGo'); await pg.waitForSelector('#vdmTitle'); await pg.waitForTimeout(500);
check('the Library holds characters apart from any campaign', (await file('Character Library/Characters/Mira Voss.md')).includes('type: character'));
await pg.fill('[data-prop=class]', 'Rogue'); await pg.press('[data-prop=class]', 'Enter'); await pg.waitForTimeout(500);
check('and their class and level are properties', (await file('Character Library/Characters/Mira Voss.md')).includes('class: Rogue'));
await pg.click('#mode-workshop'); await pg.waitForSelector('[data-shelf-list]');
check('the Workshop still has its idea after switching around', (await pg.locator('[data-shelf-list] .row', { hasText: 'The Drowned Bell' }).count()) === 1);

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
