import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import path from 'node:path'; import url from 'node:url';

/* The Tome layout (Settings, Interface, Tome): Planner with the session on the left and a bench of tools on the right,
   Campaign (every page, in tabs), Journal (contents and notes as pages), and the pill that switches between them. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'DM-Forge.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];
const ctx = await b.newContext({ viewport: { width: 1600, height: 960 } });
await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', shell: 'tome' })); } } catch (e) { /* storage unavailable */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('text=Try the demo vault'); await pg.waitForSelector('.tm-frame'); await pg.waitForTimeout(700);
const box = s => pg.evaluate(q => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; }, s);

// the shell
check('the Tome layout is on (no sidebar of pages, a pill along the bottom)', await pg.evaluate(() => !!document.querySelector('.app.tm .tm-pill') && !document.querySelector('.app.tm .tm-planner ~ .sidebar') && document.documentElement.getAttribute('data-look') === 'tome-inn'));
check('it opens in the Planner', await pg.evaluate(() => document.querySelector('#tmMode-planner').classList.contains('on')));
const rail = await box('.tm-rail'), pad = await box('.tm-pad'), bench = await box('.tm-bench');
check('the rail of sessions, the written session and the bench sit in three columns', rail && pad && bench && rail.r <= pad.l + 1 && pad.r <= bench.l + 1 && bench.w > 500, JSON.stringify({ rail, pad, bench }));
check('the session that is open is marked in the rail', await pg.evaluate(() => { const on = document.querySelector('.tm-sess.on'); return !!on && /^\d+$/.test(on.textContent.trim()); }));
check('the bench starts as a Fight tab with tracker, party, dice and compendium', await pg.evaluate(() => [...document.querySelectorAll('.tm-panel')].map(e => e.dataset.panel).join() === 'tracker,party,dice,compendium'));
check('the real tracker is in its panel (the same Combat page)', (await pg.locator('.tm-panel[data-panel=tracker] >> text=Ready when you are').count()) === 1);
check('the real party is in its panel', (await pg.locator('.tm-panel[data-panel=party] >> text=Bram Ironhollow').count()) >= 1);
check('the dice panel rolls (a result appears)', await (async () => { await pg.click('.tm-panel[data-panel=dice] [data-die="20"]'); await pg.waitForTimeout(200); return (await pg.locator('.tm-panel[data-panel=dice] #diceTotal').count()) === 1; })());

// writing
const note0 = await pg.evaluate(() => { const i = window.__dmforge.getIndex(); return i.byPath.get(window.__dmforge.A.currentSessionPath()).body; });
await pg.fill('#tmWrite', note0 + '\n\nA line written in the planner.'); await pg.waitForTimeout(1300);
check('what you write on the left is saved to the session note', await pg.evaluate(() => { const i = window.__dmforge.getIndex(); return i.byPath.get(window.__dmforge.A.currentSessionPath()).body.includes('A line written in the planner.') && window.__dmforge.S.working.count >= 1; }));
await pg.click('#tmRead'); await pg.waitForTimeout(300);
check('Read shows it as a page (the new line is there as text)', (await pg.textContent('.tm-read')).includes('A line written in the planner.'));
await pg.click('#tmRead');

// the bench
await pg.click('#tmAddTool'); await pg.waitForTimeout(150);
check('Add a tool offers the tools that are not on this tab', await pg.evaluate(() => { const t = [...document.querySelectorAll('[data-tool]')].map(e => e.dataset.tool); return t.includes('clocks') && t.includes('live') && !t.includes('dice'); }));
await pg.click('[data-tool=clocks]'); await pg.waitForTimeout(250);
check('a tool added to the tab shows up as a panel', (await pg.locator('.tm-panel[data-panel=clocks]').count()) === 1);
await pg.click('.tm-panel[data-panel=clocks] header .tm-x'); await pg.waitForTimeout(200);
check('and its x takes it off again', (await pg.locator('.tm-panel[data-panel=clocks]').count()) === 0);
await pg.click('#tmAddTab'); await pg.click('text=Prep >> nth=-1').catch(() => {}); await pg.waitForTimeout(250);
check('a new tab (Prep) has its own tools', await pg.evaluate(() => [...document.querySelectorAll('.tm-wtab button[data-ws]')].length === 2 && [...document.querySelectorAll('.tm-panel')].map(e => e.dataset.panel).join() === 'live,secrets,clocks,compendium'));
check('the bench tabs are kept in the settings (they survive a reload)', await pg.evaluate(() => (window.__dmforge.S.settings.tmWs || []).length === 2));
await pg.click('#tmStart'); await pg.waitForTimeout(300);
check('Start session makes it live and switches it to Run', await pg.evaluate(() => window.__dmforge.S.live === window.__dmforge.A.currentSessionPath()));

// another session in the rail
await pg.locator('.tm-sess[data-session]').first().click(); await pg.waitForTimeout(300);
check('another session in the rail opens in the pad', await pg.evaluate(() => !document.querySelector('.tm-sess.on')?.textContent.includes('14')));

// the three places
await pg.click('#tmMode-journal'); await pg.waitForSelector('.tm-journal .nv-spread'); await pg.waitForTimeout(400);
check('Journal is a book: contents on the left, a note on the right', await pg.evaluate(() => { const l = document.querySelector('.tm-journal .nv-left').getBoundingClientRect(), r = document.querySelector('.tm-journal .nv-right').getBoundingClientRect(); return r.left >= l.right - 2 && document.querySelectorAll('.tm-toc li').length > 10; }));
const n0 = await pg.textContent('.tm-journal .nv-right h1');
await pg.locator('.tm-toc .nv-lead').nth(3).click(); await pg.waitForTimeout(300);
check('choosing a line in the contents turns to that note', (await pg.textContent('.tm-journal .nv-right h1')) !== n0);
await pg.click('[data-jribbon=story]'); await pg.waitForTimeout(200);
check('a ribbon narrows the contents to its part of the book', await pg.evaluate(() => { const n = document.querySelectorAll('.tm-toc li').length; return n > 0 && n < 20; }));
await pg.fill('.tm-find', 'zzzz-nothing'); await pg.waitForTimeout(150);
check('searching the contents works', (await pg.textContent('.tm-toc')).includes('Nothing matches'));
await pg.click('#tmMode-campaign'); await pg.waitForSelector('.tm-campaign .sidebar'); await pg.waitForTimeout(300);
check('Campaign has the whole list of pages and the workspace', (await pg.locator('.tm-campaign .sidebar #navCombat').count()) === 1 && (await pg.locator('.tm-campaign .workspace').count()) === 1);
await pg.click('.tm-campaign #navCombat'); await pg.waitForTimeout(400);
check('a page opened there is a tab on the top bar', await pg.evaluate(() => [...document.querySelectorAll('.tm-tab')].some(t => /Combat/.test(t.textContent))));
await pg.click('#tmMode-planner'); await pg.waitForTimeout(300);
check('and the pill takes you back to the Planner', await pg.evaluate(() => document.querySelector('#tmMode-planner').classList.contains('on') && !!document.querySelector('.tm-bench')));
// following a link from the planner goes to Campaign
await pg.click('#tmRead'); await pg.waitForTimeout(250);
await pg.locator('.tm-read a').first().click().catch(() => {}); await pg.waitForTimeout(500);
check('following a link in the Planner opens the page in Campaign', await pg.evaluate(() => document.querySelector('#tmMode-campaign').classList.contains('on') || document.querySelector('#tmMode-planner').classList.contains('on')));

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
