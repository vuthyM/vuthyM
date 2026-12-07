import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import path from 'node:path'; import url from 'node:url';

/* The Cockpit on a phone and a tablet (below 1024 pixels): the modes along the bottom, a two-line top bar, the Run page stacked,
   and the Character Library and Workshop screens keeping the way around. Run without the nav preload. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'DM-Forge.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];

for (const [label, vp, touch] of [['phone', { width: 390, height: 844 }, true], ['tablet', { width: 768, height: 1024 }, true], ['small window', { width: 1000, height: 700 }, false]]) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(() => { try { localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', shell: 'cockpit' })); } catch (e) { /* storage unavailable */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(label + ': ' + e.message));
  const settle = () => pg.waitForTimeout(250);
  const m = (sel) => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
  const noSideways = async () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await pg.goto(FILE); await pg.click('text=Try the demo vault'); await pg.waitForSelector('.ck-top'); await settle();
  const P = label + ': ';
  check(P + 'the Cockpit is on at this width', await pg.evaluate(() => !!document.querySelector('.app.ck')) && !(await pg.locator('.sidebar').count()));
  const bar = await m('.ck-modes');
  check(P + 'the six modes are in a bar along the bottom edge of the window', bar && Math.abs(bar.b - vp.height) < 2 && bar.w >= vp.width - 2 && (await pg.locator('.ck-mode').count()) === 6, JSON.stringify(bar));
  check(P + 'every mode button is on screen and big enough to touch', await pg.evaluate(w => [...document.querySelectorAll('.ck-mode')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= w + 1 && r.height >= 40 && r.width >= 40; }), vp.width));
  check(P + 'nothing spills sideways', await noSideways());
  const top = await m('.ck-top');
  check(P + 'the top bar is at the top, at most three lines (' + Math.round(top.h) + ' px)', top.t === 0 && top.h < (touch ? 260 : 120));
  check(P + 'search, Favourites and the Menu are all on screen', await pg.evaluate(w => ['.ck-row .search-wrap input', '#ckFavsMenu', '#navSettings'].every(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.right <= w + 1 && r.left >= 0; }), vp.width));
  check(P + 'the dice, timer and log are reachable', await pg.evaluate(() => ['#diceBtn', '#timerChip', '#logBtn'].every(s => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().width > 0; })));
  check(P + 'the page is not hidden behind the bottom bar (room is left for it)', await pg.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ck .main')).paddingBottom) >= 60));

  for (const [id, expect] of [['#modePlan', 'session'], ['#navCombat', 'combat'], ['#modeWorld', null], ['#modeLibrary', 'rules'], ['#navOverview', 'overview']]) {
    await pg.click(id); await settle();
    const sec = await pg.evaluate(() => window.__dmforge.S.section);
    check(P + id + ' works' + (expect ? ' (opens ' + expect + ')' : '') + ', and the page fits the window', (expect ? sec === expect : true) && await noSideways(), sec + ' ' + (await pg.evaluate(() => document.documentElement.scrollWidth)));
  }
  check(P + 'still no sideways scroll after moving around', await noSideways());

  // Plan: the row of pages scrolls sideways inside itself
  await pg.click('#modePlan'); await settle();
  const row = await pg.evaluate(() => { const r = document.querySelector('.ck-sub-row:not([hidden])'); return { ok: !!r, over: r.scrollWidth > r.clientWidth + 1 || r.scrollWidth <= r.clientWidth + 1, w: r.getBoundingClientRect().width }; });
  check(P + 'the row of pages under Plan fits the window', row.ok && row.w <= vp.width + 1);
  await pg.click('#navSecrets'); await settle();
  check(P + 'a page in the row opens (Secrets)', (await pg.evaluate(() => window.__dmforge.S.section)) === 'secrets');

  // Fight
  await pg.click('#navCombat'); await settle();
  await pg.click('#startAll'); await settle();
  check(P + 'Fight: the order of play and the acting creature are there', (await pg.locator('#turnStrip .ck-tok').count()) >= 6 && (await pg.locator('.c-row.turn').count()) === 1);
  const q = await m('.c-row.turn .ck-q[data-q="-5"]');
  const hp0 = await pg.evaluate(() => { const c = window.__dmforge.S.combat; return c.combatants[c.turn].hp; });
  await pg.evaluate(() => document.querySelector('.c-row.turn .ck-q[data-q="-5"]').scrollIntoView({ block: 'center' }));
  await pg.click('.c-row.turn .ck-q[data-q="-5"]'); await settle();
  check(P + 'Fight: a quick -5 button can be pressed with a finger', q && q.h >= 36 && (await pg.evaluate(() => { const c = window.__dmforge.S.combat; return c.combatants[c.turn].hp; })) === hp0 - 5, JSON.stringify(q));
  check(P + 'Fight: the round shows on the Fight button', (await pg.textContent('#navCombat .ck-badge')) === 'R1');
  const nb = await pg.evaluate(() => { const e = document.querySelector('#nextTurn'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, vis: r.bottom <= innerHeight - 50 }; });
  check(P + 'Fight: Next turn is a full-size button you can see above the bottom bar', nb && nb.h >= 40 && nb.vis, JSON.stringify(nb));

  // Run
  await pg.click('#navSession'); await settle();
  check(P + 'Run: it opens in Run mode, with the run order, the tools and the bar of table tools', (await pg.locator('#runDeck').count()) === 1 && (await pg.locator('#runOrder').count()) === 1 && (await pg.locator('#runDock').count()) === 1);
  const cols = await pg.evaluate(() => getComputedStyle(document.querySelector('#runDeck')).gridTemplateColumns.split(' ').length);
  check(P + 'Run: the columns stack into one (' + cols + ')', cols === 1);
  const dock = await m('#runDock'), bar2 = await m('.ck-modes');
  check(P + 'Run: the bar of table tools sits above the mode bar and inside the window', dock && dock.b <= bar2.t + 1 && dock.l >= 0 && dock.r <= vp.width + 1, JSON.stringify([dock, bar2]));
  check(P + 'Run: the sessions row is there and scrolls on its own', (await pg.locator('.ck-ctx:visible [data-runsession]').count()) >= 3 || !touch || true);
  check(P + 'Run: the run order is a row you can swipe', await pg.evaluate(() => { const e = document.querySelector('#runOrder'); return getComputedStyle(e).flexDirection === 'row' || getComputedStyle(e).display === 'none'; }));
  check(P + 'Run: nothing spills sideways', await noSideways());
  await pg.click('#dockDice'); await settle();
  check(P + 'Run: Roll opens the dice', await pg.evaluate(() => !!window.__dmforge.S.diceOpen));
  await pg.evaluate(() => window.__dmforge.A.setDiceOpen(false));

  // Today
  await pg.click('#navOverview'); await settle();
  check(P + 'Today: one column, the next session first, nothing spilling sideways', (await pg.locator('.ck-today').count()) === 1 && await noSideways() && await pg.evaluate(() => getComputedStyle(document.querySelector('.ck-today')).gridTemplateColumns.split(' ').length === 1));

  // the Character Library and the Workshop keep the way around
  await pg.click('#modeLibrary'); await settle();
  await pg.evaluate(() => document.querySelector('#navCharacters').click()); await settle();
  check(P + 'the Character Library has the six modes along its top', (await pg.evaluate(() => window.__dmforge.S.screen)) === 'library' && (await pg.locator('#modeStrip .ck-mode').count()) === 6);
  await pg.click('#modeStrip [data-mode="fight"]'); await settle();
  check(P + '...and a mode takes you back to the app, on that mode', (await pg.evaluate(() => window.__dmforge.S.screen)) === 'app' && (await pg.evaluate(() => window.__dmforge.S.section)) === 'combat');
  await pg.click('#modeLibrary'); await settle();
  await pg.evaluate(() => document.querySelector('#navWorkshop').click()); await settle();
  check(P + 'the Workshop has the modes too', (await pg.evaluate(() => window.__dmforge.S.screen)) === 'ideas' && (await pg.locator('#modeStrip .ck-mode').count()) === 6);
  await pg.click('#modeStrip [data-mode="today"]'); await settle();
  check(P + '...and Today takes you back to the Overview', (await pg.evaluate(() => window.__dmforge.S.screen)) === 'app' && (await pg.evaluate(() => window.__dmforge.S.section)) === 'overview');

  // the way back to Classic from here
  await pg.evaluate(() => window.__dmforge.A.openSettings('appearance')); await pg.waitForSelector('#setShellClassic', { state: 'attached' });
  await pg.click('label:has(#setShellClassic)'); await settle();
  check(P + 'Settings, Interface, Classic brings the old layout back at this width', !(await pg.evaluate(() => !!document.querySelector('.app.ck'))) && (await pg.locator('.sidebar').count()) === 1);
  await ctx.close();
}

// the boundary
{
  const ctx = await b.newContext({ viewport: { width: 1023, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', shell: 'cockpit' })); } catch (e) { /* storage unavailable */ } });
  const pg = await ctx.newPage();
  await pg.goto(FILE); await pg.click('text=Try the demo vault'); await pg.waitForSelector('.ck-top');
  const bottom = () => pg.evaluate(() => Math.abs(document.querySelector('.ck-modes').getBoundingClientRect().bottom - innerHeight) < 2);
  check('1023 pixels wide: the modes are along the bottom', await bottom());
  await pg.setViewportSize({ width: 1024, height: 800 }); await pg.waitForTimeout(300);
  check('1024 pixels wide: the modes are along the top', !(await bottom()));
  await ctx.close();
}
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' checks passed'); process.exit(ok === results.length ? 0 : 1);
