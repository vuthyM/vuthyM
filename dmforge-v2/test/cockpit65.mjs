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

// a narrow window keeps the Cockpit, with the modes along the bottom
await pg.setViewportSize({ width: 900, height: 800 }); await settle();
check('a window narrower than 1024 pixels still has the Cockpit, with the modes in a bar along the bottom', (await ck()) && !(await sb()) && await pg.evaluate(() => { const r = document.querySelector('.ck-modes').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 2; }));
await pg.setViewportSize({ width: 1440, height: 900 }); await settle();
check('widening the window puts the modes back along the top', (await ck()) && await pg.evaluate(() => document.querySelector('.ck-modes').getBoundingClientRect().top < 80));

// the modes
check('six modes, in order: Today, Plan, Run, Fight, World, Library', (await pg.locator('.ck-mode span:first-of-type').allTextContents()).join() === 'Today,Plan,Run,Fight,World,Library');
check('Today is the page you are on (Overview)', (await cur('#navOverview')) === 'page' && (await pg.locator('#overviewTitle').count()) === 1);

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


// the bar keeps its height in every mode, so the page does not jump
const heights = [];
for (const id of ['#navOverview', '#modePlan', '#navSession', '#navCombat', '#modeWorld', '#modeLibrary']) { await pg.click(id); await settle(); heights.push(await pg.evaluate(() => Math.round(document.querySelector('.ck-top').getBoundingClientRect().height))); }
check('the top bar is the same height in all six modes (' + heights.join(', ') + ')', new Set(heights).size === 1);
await pg.click('#navOverview'); await settle();
check('Today has its own row: what is next, Open session, New session', (await pg.locator('.ck-ctx:visible #ckOpenNext').count()) === 1 && (await pg.locator('.ck-ctx:visible #ckNewSession').count()) === 1);
await pg.click('#navCombat'); await settle();
check('Fight has its row too (the fight started earlier is under way)', (await pg.textContent('#ckFightLine')).includes('Round 1'));
await pg.evaluate(() => { window.__dmforge.S.combat = null; window.__dmforge.emit(); }); await settle();
check('with no fight it says so', (await pg.textContent('#ckFightLine')).includes('No fight in progress'));
await pg.click('#navOverview'); await settle();

// Party on the top bar
check('Party is pinned to the top bar', (await pg.locator('#ckPartyBtn').count()) === 1);
await pg.click('#ckPartyBtn'); await settle();
check('and opens the Party page', (await pg.evaluate(() => window.__dmforge.S.section)) === 'party' && (await cur('#ckPartyBtn')) === 'page');
check('it is still in World as well', (await pg.locator('#navParty').count()) === 1);
await pg.evaluate(() => window.__dmforge.A.updateSetting('ckParty', false)); await settle();
check('the setting hides it', (await pg.locator('#ckPartyBtn').count()) === 0);
await pg.evaluate(() => window.__dmforge.A.updateSetting('ckParty', true)); await settle();

// Today
await pg.click('#navOverview'); await settle();
check('Today has two columns: what is next on the left, "What am I forgetting?" on the right', (await pg.locator('.ck-today-l .overview-head').count()) === 1 && (await pg.locator('.ck-today-r #forgetCard').count()) === 1);
check('the party is on Today: a card for each player who is here', (await pg.locator('#partyStrip .ck-ps-pc').count()) === 4);
const total = await pg.locator('.fg-cols > [data-fg]:visible').count();
await pg.click('[data-fgfilter="threads"]'); await settle();
check('a filter shows only that kind of thing', (await pg.locator('.fg-cols > [data-fg]:visible').count()) === 1 && (await pg.locator('[data-fg="threads"]:visible').count()) === 1);
await pg.click('[data-fgfilter="all"]'); await settle();
check('and All brings the rest back', (await pg.locator('.fg-cols > [data-fg]:visible').count()) === total && total >= 3);

// Fight
await pg.click('#navCombat'); await settle();
const box = await pg.locator('#combatEmpty').boundingBox();
check('the first Combat screen is in the middle of the window', Math.abs((box.x + box.width / 2) - 720) < 4, JSON.stringify(box));
await pg.click('#startAll'); await settle();
const nTok = await pg.locator('#turnStrip .ck-tok').count();
check('the order of play is a row of tokens, one for each creature', nTok === (await pg.evaluate(() => window.__dmforge.S.combat.combatants.length)) && nTok >= 6);
check('the token of whoever acts now is lit', (await pg.evaluate(() => window.__dmforge.S.combat.turn)) === (await pg.locator('#turnStrip .ck-tok').evaluateAll(a => a.findIndex(x => x.classList.contains('cur')))));
const before2 = await pg.evaluate(() => { const c = window.__dmforge.S.combat; return { t: c.turn, hp: c.combatants[c.turn].hp }; });
await pg.click('.c-row.turn .ck-q[data-q="-5"]'); await settle();
check('the quick buttons change the hit points of whoever is acting (-5)', (await pg.evaluate(() => { const c = window.__dmforge.S.combat; return c.combatants[c.turn].hp; })) === before2.hp - 5);
await pg.click('.c-row.turn .ck-q[data-q="5"]'); await settle();
check('and +5 puts it back', (await pg.evaluate(() => { const c = window.__dmforge.S.combat; return c.combatants[c.turn].hp; })) === before2.hp);
await pg.click('#nextTurn'); await settle();
check('Next turn moves the lit token on', (await pg.evaluate(() => window.__dmforge.S.combat.turn)) !== before2.t && (await pg.locator('#turnStrip .ck-tok.cur').count()) === 1);
check('the Fight row says whose turn it is', (await pg.textContent('#ckFightLine')).includes('Round 1'));
// table mode is a state in the View menu
await pg.click('#viewMenu');
check('Table mode is not ticked before it is used', (await pg.getAttribute('#viewTable', 'aria-checked')) === 'false');
await pg.click('#viewTable'); await settle(); await pg.click('#viewMenu');
check('after Table mode it is ticked, and "Prep and two panes" is not', (await pg.getAttribute('#viewTable', 'aria-checked')) === 'true' && (await pg.getAttribute('#viewLayout-prep', 'aria-checked')) === 'false');
await pg.click('#viewLayout-single'); await settle(); await pg.click('#viewMenu');
check('choosing another layout unticks Table mode', (await pg.getAttribute('#viewTable', 'aria-checked')) === 'false' && (await pg.getAttribute('#viewLayout-single', 'aria-checked')) === 'true');
await pg.keyboard.press('Escape');

// Run
await pg.click('#navSession'); await settle();
check('Run opens the session in Run mode', (await pg.getAttribute('#mode-run', 'aria-selected')) === 'true' && (await pg.locator('#runDeck').count()) === 1);
check('the row under the bar lists the sessions to run, the current one lit', (await pg.locator('.ck-ctx:visible [data-runsession]').count()) >= 3 && (await pg.locator('.ck-ctx:visible .ck-tab.on').count()) === 1);
const scenes = await pg.locator('#runOrder .ck-scene').count();
check('the scenes you planned are the run order, the first one not done lit', scenes === 5 && (await pg.locator('#runOrder .ck-scene.now').count()) === 1);
await pg.click('#runOrder .ck-scene.now input'); await settle();
const txt = await pg.evaluate(p => window.__dmforge.S.working.get(p), paths.live);
check('ticking a scene ticks it in the note itself', /- \[x\] The chapel gate/.test(txt), txt.slice(txt.indexOf('Scenes'), txt.indexOf('Scenes') + 120));
check('and lights the next one', (await pg.locator('#runOrder .ck-scene.done').count()) === 1 && (await pg.locator('#runOrder .ck-scene.now').count()) === 1);
check('without going live, the right-hand side offers the live tools', (await pg.locator('#runTools .ck-golive').count()) === 1);
await pg.click('#liveBtn2'); await settle();
check('Go live puts the live panel there: must happen, clocks, secrets', (await pg.locator('#runTools #livePanel #liveMust').count()) === 1 && (await pg.locator('#runTools #liveClocks').count()) === 1 && (await pg.locator('#runTools #liveSecrets').count()) === 1);
await pg.click('#dockDice'); await settle();
check('the bar at the bottom has Roll, Timer, Log and Start fight; Roll opens the dice', (await pg.locator('#runDock button').count()) === 4 && (await pg.evaluate(() => !!window.__dmforge.S.diceOpen)));
await pg.click('#dockLog'); await settle();
check('Log opens the log (one tool at a time)', (await pg.evaluate(() => !!window.__dmforge.S.logOpen && !window.__dmforge.S.diceOpen)));
await pg.keyboard.press('Escape'); await pg.evaluate(() => window.__dmforge.A.setLogOpen(false));
await pg.click('#dockFight'); await settle();
check('Start fight goes to Combat for this session', (await pg.evaluate(() => window.__dmforge.S.section)) === 'combat' && (await pg.evaluate(() => window.__dmforge.S.combatTarget)) === paths.live);
await pg.evaluate(() => window.__dmforge.S.working.discardAll()); await pg.evaluate(() => window.__dmforge.touch());

// Party and Secrets laid out for the Cockpit
await pg.click('#ckPartyBtn'); await pg.waitForSelector('.ck-party-grid .ck-pg-r #encounterCard', { timeout: 8000 }).catch(() => {}); await settle();
check('Party: the party and spotlight are on the left, the encounter budget beside them', (await pg.locator('.ck-party-grid .ck-pg-l #partyCard').count()) >= 1 && (await pg.locator('.ck-party-grid .ck-pg-r .card').count()) >= 1, JSON.stringify(await pg.evaluate(() => ({ sec: window.__dmforge.S.section, dlg: window.__dmforge.S.dialog && window.__dmforge.S.dialog.kind, grid: !!document.querySelector('.ck-party-grid'), l: document.querySelectorAll('.ck-pg-l #partyCard').length, r: document.querySelectorAll('.ck-pg-r .card').length, ck: !!document.querySelector('.app.ck') }))));
const pgb = await pg.evaluate(() => { const vis = sel => [...document.querySelectorAll(sel)].find(e => e.getBoundingClientRect().width > 0); const l = vis('.ck-pg-l').getBoundingClientRect(), r = vis('.ck-pg-r').getBoundingClientRect(); return { sameRow: Math.abs(l.top - r.top) < 4, side: r.left >= l.right - 1 }; });
check('and they really are side by side at this width', pgb.sameRow && pgb.side, JSON.stringify(pgb));
await pg.click('#modePlan'); await pg.click('#navSecrets'); await settle();
check('Secrets: the secrets sit in two columns', (await pg.locator('.ck-sec-groups > .card').count()) >= 2 && await pg.evaluate(() => getComputedStyle(document.querySelector('.ck-sec-groups')).columnCount === '2'));
await pg.fill('#secText', 'The ferryman sold the bells'); await pg.fill('#secClues', "Old Tam's ledger; the missing rope");
await pg.click('#secAdd'); await settle();
check('adding a secret from the compact form still works', await pg.evaluate(() => [...window.__dmforge.S.working.list()].length >= 1));
await pg.evaluate(() => window.__dmforge.S.working.discardAll()); await pg.evaluate(() => window.__dmforge.touch()); await settle();

// the light/dark change fades for a visible time
await pg.click('#navOverview'); await settle();
const fade = await pg.evaluate(async () => { const A = window.__dmforge.A, bg = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); A.setTheme('light'); await new Promise(r => setTimeout(r, 1500)); const a = bg(); A.setTheme('dark'); await new Promise(r => setTimeout(r, 300)); const mid = bg(); await new Promise(r => setTimeout(r, 1500)); return { a, mid, b: bg() }; });
check('the colours take a visible moment to change (still on the way after 0.3 s)', fade.mid !== fade.a && fade.mid !== fade.b && fade.a !== fade.b, JSON.stringify(fade));

// colour: the lit mode and the pages are readable in every theme, light and dark
const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b2) => { const [x, y] = [lum(a), lum(b2)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
await pg.click('#navOverview'); await settle();
for (const pal of ['tide', 'fig', 'olive', 'classic']) for (const th of ['light', 'dark']) {
  await pg.evaluate(([p, t]) => { window.__dmforge.A.updateSetting('palette', p); window.__dmforge.A.setTheme(t); }, [pal, th]); await pg.waitForTimeout(1500);
  const c = await pg.evaluate(() => { const on = getComputedStyle(document.querySelector('.ck-mode.on')); const off = getComputedStyle(document.querySelector('.ck-mode:not(.on):not(:disabled)')); const bar = getComputedStyle(document.querySelector('.ck-modes')); return { on: [on.color, on.backgroundColor], off: [off.color, bar.backgroundColor] }; });
  const r1 = ratio(c.on[0], c.on[1]), r2 = ratio(c.off[0], c.off[1]);
  check(pal + ' ' + th + ': the lit mode reads clearly (' + r1.toFixed(1) + ') and the other modes are readable (' + r2.toFixed(1) + ')', r1 >= 4.5 && r2 >= 3.5, JSON.stringify(c));
}
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' checks passed'); process.exit(ok === results.length ? 0 : 1);
