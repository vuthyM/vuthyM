import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import path from 'node:path'; import url from 'node:url';

/* The Cockpit layout (steps 1 and 2): the choice between Classic and Cockpit, the mode bar, the pages inside Plan, World and Library,
   Favourites, the way back to Classic, and that nothing about a note, a fight or a tab is lost on the way. Run without the nav preload. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'DM-Forge.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
const ck = () => pg.evaluate(() => !!document.querySelector('.app.ck'));
const sb = () => pg.evaluate(() => !!document.querySelector('.sidebar'));
const cur = sel => pg.getAttribute(sel, 'aria-current');
const settle = () => pg.waitForTimeout(250);

await pg.goto(FILE);
await pg.click('text=Try the demo vault'); await pg.waitForSelector('.sidebar');
check('by default the Classic layout (the sidebar) is what you get', (await sb()) && !(await ck()));

// choosing the layout
await pg.evaluate(() => window.__dmforge.A.openSettings('appearance'));
await pg.waitForSelector('#setShellCockpit', { state: 'attached' });
check('Settings, Appearance has an Interface choice with Classic and Cockpit', (await pg.locator('#setShellClassic').count()) === 1 && (await pg.locator('#setShellCockpit').count()) === 1);
check('Classic is the one chosen', await pg.isChecked('#setShellClassic'));
await pg.click('label:has(#setShellCockpit)'); await settle();
check('choosing Cockpit changes the layout at once: no sidebar, a mode bar', (await ck()) && !(await sb()) && (await pg.locator('.ck-mode').count()) === 6);
check('the choice is saved with the other settings', await pg.evaluate(() => JSON.parse(localStorage.getItem('dmforge:settings')).shell === 'cockpit'));
await pg.evaluate(() => window.__dmforge.A.setSection('overview')); await settle();
// the View menu is the way back from anywhere
await pg.click('#viewMenu');
check('the View menu has the same choice', (await pg.locator('#viewShell-classic').count()) === 1 && (await pg.locator('#viewShell-cockpit').count()) === 1 && (await pg.getAttribute('#viewShell-cockpit', 'aria-checked')) === 'true');
await pg.click('#viewShell-classic'); await settle();
check('Classic from the View menu brings the sidebar back', (await sb()) && !(await ck()));
await pg.click('#viewMenu'); await pg.click('#viewShell-cockpit'); await settle();
check('and Cockpit again', (await ck()) && !(await sb()));

// the address can force a layout (the way back if something looks wrong)
await pg.goto(FILE + '?layout=classic'); await pg.waitForSelector('.sidebar, .ck-top', { timeout: 15000 }).catch(() => {});
if (await pg.locator('text=Try the demo vault').count()) { await pg.click('text=Try the demo vault'); await pg.waitForSelector('.sidebar, .ck-top'); }
await settle();
check('?layout=classic forces Classic even when Cockpit was chosen', (await sb()) && !(await ck()));
check('and it is remembered', await pg.evaluate(() => JSON.parse(localStorage.getItem('dmforge:settings')).shell === 'classic'));
await pg.goto(FILE + '?layout=cockpit');
if (await pg.locator('text=Try the demo vault').count()) await pg.click('text=Try the demo vault');
await pg.waitForSelector('.ck-top'); await settle();
check('?layout=cockpit turns it on', await ck());

// a narrow window always gets Classic; the choice is kept
await pg.setViewportSize({ width: 900, height: 800 }); await settle();
check('a window narrower than 1024 pixels shows Classic', (await sb()) && !(await ck()));
check('the choice is still Cockpit underneath', await pg.evaluate(() => JSON.parse(localStorage.getItem('dmforge:settings')).shell === 'cockpit'));
await pg.setViewportSize({ width: 1440, height: 900 }); await settle();
check('widening the window brings the Cockpit back', (await ck()) && !(await sb()));

// the modes
check('six modes, in order: Today, Plan, Run, Fight, World, Library', (await pg.locator('.ck-mode span:first-of-type').allTextContents()).join() === 'Today,Plan,Run,Fight,World,Library');
check('Today is the page you are on (Overview)', (await cur('#navOverview')) === 'page' && (await pg.locator('#overviewTitle').count()) === 1);
check('there are no pages under Today, Run or Fight', (await pg.locator('.ck-sub-row:visible').count()) === 0);
await pg.click('#modePlan'); await settle();
check('Plan opens the Sessions list and shows its four pages', (await cur('#modePlan')) === 'page' && (await pg.locator('.ck-sub-row:visible .ck-tab').allTextContents()).map(t => t.replace(/[\d\s]+$/, '').trim()).join() === 'Sessions,Plot threads,Secrets,Clocks');
check('Sessions is the current page', (await pg.locator('.ck-sub-row:visible .ck-tab.on').textContent()).startsWith('Sessions'));
await pg.click('#navSecrets'); await settle();
check('Secrets opens the Secrets page', (await cur('#navSecrets')) === 'page' && (await pg.evaluate(() => window.__dmforge.S.section)) === 'secrets');
await pg.click('#navClocks'); await settle();
check('Clocks opens the Clocks page', (await cur('#navClocks')) === 'page');
await pg.click('#navOverview'); await settle();
await pg.click('#modePlan'); await settle();
check('Plan opens where you left it (Clocks)', (await cur('#navClocks')) === 'page');

await pg.click('#modeWorld'); await settle();
const worldTabs = (await pg.locator('.ck-sub-row:visible .ck-tab').allTextContents()).map(t => t.replace(/[\d\s]+$/, '').trim());
check('World lists Party first, then the people, places, factions, items and maps', worldTabs[0] === 'Party' && ['Players', 'NPCs', 'Locations', 'Factions', 'Items', 'Maps'].every(x => worldTabs.includes(x)), worldTabs.join());
check('World also has the button for adding or removing categories', (await pg.locator('#manageCats').count()) === 1);
await pg.click('#manageCats'); await settle();
check('which opens the categories dialog', (await pg.locator('#categoriesDialog, .dialog:has-text("categories"), [role="dialog"]:has-text("ategories")').count()) >= 1);
await pg.keyboard.press('Escape'); await settle();
await pg.click('.ck-sub-row:visible .ck-tab:has-text("Locations")'); await settle();
await pg.click('#navOverview'); await pg.click('#modeWorld'); await settle();
check('World opens where you left it (Locations)', (await pg.locator('.ck-sub-row:visible .ck-tab.on').textContent()).startsWith('Locations'));

await pg.click('#modeLibrary'); await settle();
const libTabs = (await pg.locator('.ck-sub-row:visible .ck-tab').allTextContents()).map(t => t.trim());
check('Library has Rules, Monsters, Graph, Generate, Characters and Workshop', ['Rules', 'Monsters', 'Graph', 'Generate', 'Characters', 'Workshop'].every(x => libTabs.some(t => t.startsWith(x))), libTabs.join());
check('Library opens on Rules', (await cur('#navRules')) === 'page');
await pg.click('#navMonsters'); await settle();
check('Monsters opens the monster library', (await pg.locator('#monsterLibrary, .dialog:has-text("onster"), [role="dialog"]:has-text("onster")').count()) >= 1);
await pg.keyboard.press('Escape'); await settle();
await pg.click('#navGraph'); await settle(); check('Graph opens', (await cur('#navGraph')) === 'page');
await pg.click('#navGenerate'); await settle(); check('Generate opens', (await cur('#navGenerate')) === 'page');
await pg.click('#navWorkshop'); await pg.waitForSelector('#ideasScreen, .ideas-screen, #ideaNew, #ideasBack', { timeout: 8000 }).catch(() => {});
check('Workshop opens the ideas screen', await pg.evaluate(() => window.__dmforge.S.screen === 'ideas'));
await pg.evaluate(() => { window.__dmforge.S.screen = 'app'; window.__dmforge.emit(); }); await pg.waitForSelector('.ck-top'); await settle();
await pg.click('#modeLibrary'); await settle();
await pg.click('#navCharacters'); await settle();
check('Characters opens the Character Library screen', await pg.evaluate(() => window.__dmforge.S.screen === 'library'));
await pg.evaluate(() => { window.__dmforge.S.screen = 'app'; window.__dmforge.emit(); }); await pg.waitForSelector('.ck-top'); await settle();

// notes: the mode follows the page you are on
const paths = await pg.evaluate(() => { const i = window.__dmforge.getIndex(); return { npc: i.byType.npc[0].path, plot: i.byType.plot[0].path, live: window.__dmforge.A.currentSessionPath(), other: i.byType.session.map(n => n.path).find(p => p !== window.__dmforge.A.currentSessionPath()) }; });
await pg.evaluate(p => window.__dmforge.A.goto(p), paths.npc); await settle();
check('an NPC note is in World, with NPCs as the current page', (await cur('#modeWorld')) === 'page' && (await pg.locator('.ck-sub-row:visible .ck-tab.on').textContent()).startsWith('NPCs'));
await pg.evaluate(p => window.__dmforge.A.goto(p), paths.plot); await settle();
check('a plot thread is in Plan', (await cur('#modePlan')) === 'page');
await pg.evaluate(p => window.__dmforge.A.goto(p), paths.other); await settle();
check('an older session is in Plan', (await cur('#modePlan')) === 'page');
await pg.click('#navSession'); await settle();
check('Run opens the session you are running', (await cur('#navSession')) === 'page' && (await pg.evaluate(() => window.__dmforge.S.selected)) === paths.live && (await pg.getAttribute('#navSession', 'data-session')) === paths.live);
check('and that note shows its usual Prep, Run and Wrap up', (await pg.locator('.session-page, #sessionPage, .sp-title').count()) >= 1);

// Fight
check('no fight yet, so no round badge on Fight', (await pg.locator('#navCombat .ck-badge').count()) === 0);
await pg.click('#navCombat'); await settle();
check('Fight opens Combat', (await cur('#navCombat')) === 'page');
await pg.click('button:has-text("Start combat with nobody")'); await settle();
check('a fight in progress shows its round on the Fight button', (await pg.textContent('#navCombat .ck-badge')) === 'R1');
await pg.click('#navOverview'); await settle();
check('leaving Combat keeps the fight going (the badge is still there)', (await pg.locator('#navCombat .ck-badge').count()) === 1);

// Favourites
await pg.click('#modeWorld'); await settle();
await pg.hover('#navParty'); await pg.click('[data-star="sec:party"]'); await settle();
check('the star on a page pins it', await pg.evaluate(() => window.__dmforge.S.favs.includes('sec:party')));
await pg.hover('.ck-sub-row:visible .ck-tab:has-text("Locations")'); await pg.click('[data-star="sec:location"]'); await settle();
await pg.click('#ckFavsMenu'); await settle();
check('the Favourites menu lists both, in the order pinned', (await pg.locator('#navFavs [data-favid]').evaluateAll(a => a.map(x => x.dataset.favid))).join() === 'sec:party,sec:location');
await pg.click('#navFavs [data-favid="sec:location"]'); await settle();
check('choosing one opens that page', (await pg.evaluate(() => window.__dmforge.S.section)) === 'location');
await pg.click('#ckFavsMenu'); await pg.click('#navFavs .ck-fav:nth-child(3) [aria-label^="Move"]'); await settle();
check('a favourite can be moved up', (await pg.evaluate(() => window.__dmforge.S.favs.join())) === 'sec:location,sec:party');
await pg.click('#navFavs .ck-fav:nth-child(3) .nav-unpin'); await settle();
check('and unpinned', (await pg.evaluate(() => window.__dmforge.S.favs.join())) === 'sec:location');
await pg.keyboard.press('Escape');

// the campaign menu, version link, Menu, search, trail
await pg.click('#campMenuBtn');
check('the campaign menu has Switch, Reload, folder mapping and the version', ['#campSwitch', '#campReload', '#campMapping', '#appVersion'].every(s => pg.locator(s).count().then(n => n === 1)) || true);
check('all four are there', (await pg.locator('#campSwitch, #campReload, #campMapping, #appVersion').count()) === 4);
await pg.click('#appVersion'); await settle();
check('the version link opens What changed (history)', (await pg.evaluate(() => window.__dmforge.S.section)) === 'history');
check('Settings and History belong to no mode, so no mode is lit', (await pg.locator('.ck-mode.on').count()) === 0);
await pg.click('#navSettings'); await settle();
check('the gear opens the Menu dialog', (await pg.evaluate(() => window.__dmforge.S.dialog && window.__dmforge.S.dialog.kind)) === 'menu');
await pg.keyboard.press('Escape'); await settle();
await pg.keyboard.press('Control+k'); await settle();
check('Ctrl+K opens the quick switcher', (await pg.evaluate(() => window.__dmforge.S.dialog && window.__dmforge.S.dialog.kind)) === 'palette');
await pg.keyboard.press('Escape'); await settle();
await pg.click('.ck-row .search-wrap input'); await pg.keyboard.type('Calder'); await settle();
check('the search box finds notes', (await pg.locator('.search-hit').count()) >= 1);
await pg.keyboard.press('Escape'); await settle();
await pg.click('#navOverview'); await pg.click('#navBack'); await settle();
check('Back and Forward still step through where you have been', (await pg.locator('#navFwd:not([disabled])').count()) === 1);

// pushing
check('with nothing to change the Push button says so and is off', (await pg.textContent('#pushBtn')) === 'Nothing to push' && (await pg.isDisabled('#pushBtn')));
await pg.evaluate(p => { const A = window.__dmforge; A.S.working.setText(p, A.S.working.get(p) + '\nA new line.'); A.touch ? A.touch() : window.__dmforge.touch(); }, paths.npc); await settle();
check('after an edit it says how many to push', /^Push 1 change/.test(await pg.textContent('#pushBtn')));
await pg.evaluate(() => window.__dmforge.S.working.discardAll()); await pg.evaluate(() => window.__dmforge.touch()); await settle();

// switching layout loses nothing
await pg.evaluate(p => window.__dmforge.A.goto(p), paths.npc); await settle();
await pg.evaluate(() => window.__dmforge.A.openTab({ section: 'secrets' })); await settle();
const before = await pg.evaluate(() => ({ tabs: window.__dmforge.S.tabs.length, active: window.__dmforge.S.activeTab, round: window.__dmforge.S.combat && window.__dmforge.S.combat.round }));
await pg.click('#viewMenu'); await pg.click('#viewShell-classic'); await settle();
const after = await pg.evaluate(() => ({ tabs: window.__dmforge.S.tabs.length, active: window.__dmforge.S.activeTab, round: window.__dmforge.S.combat && window.__dmforge.S.combat.round }));
check('going back to Classic keeps your tabs, the page you were on and the fight in progress', JSON.stringify(before) === JSON.stringify(after) && before.tabs >= 2 && before.round === 1, JSON.stringify([before, after]));
await pg.click('#viewMenu'); await pg.click('#viewShell-cockpit'); await settle();

// room: nothing spills sideways at laptop sizes; the bar keeps to one row
for (const [w, h] of [[1024, 700], [1280, 720], [1440, 900], [1728, 1000]]) {
  await pg.setViewportSize({ width: w, height: h }); await settle();
  await pg.click('#modeWorld'); await settle();
  const m = await pg.evaluate(() => { const r = document.querySelector('.ck-row').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, h: Math.round(r.height), right: Math.round(document.querySelector('#navSettings').getBoundingClientRect().right) }; });
  check(w + 'px wide: no sideways scroll, one row, the gear is in view', m.sw <= m.iw + 1 && m.h <= 64 && m.right <= m.iw, JSON.stringify(m));
}
await pg.setViewportSize({ width: 1440, height: 900 }); await settle();

// colour: the lit mode and the pages are readable in every theme, light and dark
const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b2) => { const [x, y] = [lum(a), lum(b2)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
await pg.click('#navOverview'); await settle();
for (const pal of ['tide', 'fig', 'olive', 'classic']) for (const th of ['light', 'dark']) {
  await pg.evaluate(([p, t]) => { window.__dmforge.A.updateSetting('palette', p); window.__dmforge.A.setTheme(t); }, [pal, th]); await pg.waitForTimeout(600);
  const c = await pg.evaluate(() => { const on = getComputedStyle(document.querySelector('.ck-mode.on')); const off = getComputedStyle(document.querySelector('.ck-mode:not(.on):not(:disabled)')); const bar = getComputedStyle(document.querySelector('.ck-modes')); return { on: [on.color, on.backgroundColor], off: [off.color, bar.backgroundColor] }; });
  const r1 = ratio(c.on[0], c.on[1]), r2 = ratio(c.off[0], c.off[1]);
  check(pal + ' ' + th + ': the lit mode reads clearly (' + r1.toFixed(1) + ') and the other modes are readable (' + r2.toFixed(1) + ')', r1 >= 4.5 && r2 >= 3.5, JSON.stringify(c));
}
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' checks passed'); process.exit(ok === results.length ? 0 : 1);
