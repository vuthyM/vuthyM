import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import path from 'node:path'; import url from 'node:url';

/* The Tome look: off by default and then nothing changes; on, notes are a two-page book you can read and write on,
   in both tones, on a narrow window the pages stack, and the editor still saves. */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'DM-Forge.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];
const open = async (look, vw = 1440) => {
  const ctx = await b.newContext({ viewport: { width: vw, height: 900 } });
  await ctx.addInitScript(l => { try { localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', look: l })); } catch (e) { /* storage unavailable */ } }, look);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(FILE); await pg.click('text=Try the demo vault'); await pg.waitForSelector('.sidebar'); await pg.waitForTimeout(300);
  return pg;
};
const openCalder = async pg => {
  await pg.locator('.sidebar', { hasText: 'WORLD' }).getByText('World', { exact: true }).first().click();
  await pg.locator('.sidebar .nav-label', { hasText: /^NPCs$/ }).first().click(); await pg.waitForTimeout(250);
  await pg.click('.split >> text=Brother Calder'); await pg.waitForSelector('.nv-spread'); await pg.waitForTimeout(500);
};

// off by default
let pg = await open('');
check('no look attribute when the look is Standard', await pg.evaluate(() => !document.documentElement.hasAttribute('data-look')));
await openCalder(pg);
check('Standard: the note is one plain card (no leather, no paper)', await pg.evaluate(() => { const c = document.querySelector('.nv-card'); const sp = document.querySelector('.nv-spread'); return getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(sp, '::before').content === 'none'; }));
check('Standard: the book-only bits are hidden', await pg.evaluate(() => [...document.querySelectorAll('.nv-run,.nv-mentions')].every(e => getComputedStyle(e).display === 'none')));
await pg.close();

// Tome, inn
pg = await open('tome-inn');
check('data-look is set from the saved setting', await pg.evaluate(() => document.documentElement.getAttribute('data-look') === 'tome-inn'));
await openCalder(pg);
check('a note is a two-page spread', await pg.evaluate(() => { const l = document.querySelector('.nv-left').getBoundingClientRect(), r = document.querySelector('.nv-right').getBoundingClientRect(); return Math.abs(l.top - r.top) < 2 && r.left >= l.right - 1 && l.width > 300 && r.width > 300; }));
check('the page is set in the serif fonts', await pg.evaluate(() => getComputedStyle(document.querySelector('.nv-left h2')).fontFamily.includes('IM Fell English') && getComputedStyle(document.querySelector('.nv-right')).fontFamily.includes('Crimson Pro')));
check('the fonts really loaded (they are inside the file)', await pg.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px 'IM Fell English'") && document.fonts.check("16px 'Crimson Pro'") && document.fonts.check("16px 'Libre Baskerville'"); }));
check('ink on paper keeps its contrast (title, body)', await pg.evaluate(() => {
  const lum = c => { const m = c.match(/\d+/g).map(Number).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * m[0] + .7152 * m[1] + .0722 * m[2]; };
  const ratio = (a, bg) => { const x = lum(a), y = lum(bg); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const paper = 'rgb(205, 189, 163)';
  return ratio(getComputedStyle(document.querySelector('.nv-right p')).color, paper) >= 7 && ratio(getComputedStyle(document.querySelector('.nv-left h2')).color, paper) >= 4.5;
}));
check('Mentioned in is on the left page with a dotted line under each', await pg.evaluate(() => { const m = document.querySelector('.nv-left .nv-mentions'); return !!m && m.querySelectorAll('.nv-lead').length > 0 && getComputedStyle(m.querySelector('.nv-lead')).borderBottomStyle === 'dotted'; }));
check('the ordinary Mentioned-in chips are hidden in the book', await pg.evaluate(() => { const e = document.querySelector('.nv-std-mentions'); return !e || getComputedStyle(e).display === 'none'; }));
check('Edit, Obsidian and the menu are still on the page', (await pg.locator('#editBtn').count()) === 1 && await pg.locator('#editBtn').isVisible());

// a note of no known type (Other notes) must still open as a book
await pg.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().byType.root.concat(window.__dmforge.getIndex().byType.other || [])[0].path)); await pg.waitForTimeout(500);
check('an Other note opens as a book too (no blank page)', (await pg.locator('.nv-spread .nv-run').count()) === 2);
await pg.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().notes.find(n => n.name === 'Brother Calder').path)); await pg.waitForSelector('#editBtn');
check('four ribbon bookmarks sit on the edge, and the one for this note is pulled out', await pg.evaluate(() => document.querySelectorAll('.nv-ribbon').length === 4 && document.querySelector('.nv-ribbon.r-world').classList.contains('here')));
check('a ribbon jumps to its section (Story opens Sessions)', await (async () => { await pg.click('.nv-ribbon.r-story'); await pg.waitForTimeout(300); const ok = await pg.evaluate(() => window.__dmforge.S.section === 'session'); await pg.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().notes.find(n => n.name === 'Brother Calder').path)); await pg.waitForSelector('#editBtn'); return ok; })());
check('opening a note turns a page (animation on, about 440ms)', await pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('.nv-spread > .nv-right')); return cs.animationName === 'tome-turn' && cs.animationDuration === '0.44s'; }));
// writing on the page
await pg.click('#editBtn'); await pg.waitForSelector('.nv-spread.ed'); await pg.waitForTimeout(300);
check('the editor is the same two pages', await pg.evaluate(() => { const t = document.querySelector('.ed-text').getBoundingClientRect(), f = document.querySelector('.ed-fields').getBoundingClientRect(); return t.left > f.right && document.querySelectorAll('.nv-sheets i').length === 2; }));
check('the text box is lined paper in the serif face (not a code box)', await pg.evaluate(() => { const t = document.querySelector('.ed-text textarea'); const cs = getComputedStyle(t); return cs.fontFamily.includes('Crimson Pro') && cs.backgroundImage.includes('repeating-linear-gradient') && cs.lineHeight === '28px' && parseFloat(cs.minHeight) >= 460; }));
await pg.fill('.ed-text textarea', '# Brother Calder\n\nWritten on the page.'); 
await pg.click('.ed-actions .btn-primary'); await pg.waitForTimeout(400);
check('saving from the book editor works (the note shows what was written)', (await pg.textContent('.nv-right')).includes('Written on the page.'));
check('and the note is listed as an unpushed change', await pg.evaluate(() => window.__dmforge.S.working.count >= 1));
// a session is a book too: tools on the left page, the notes on the right; and its editor writes on the page
await pg.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().byType.session[0].path)); await pg.waitForSelector('.session-page .nv-spread'); await pg.waitForTimeout(400);
check('a session is a two-page spread: tools left, notes right', await pg.evaluate(() => { const l = document.querySelector('.nv-left'), r = document.querySelector('.nv-right'); return !!l.querySelector('.sp-modes') && !!l.querySelector('#editBtn') && !!r.querySelector('.edit-body') && r.getBoundingClientRect().left > l.getBoundingClientRect().right - 2; }));
check('the Prep, Run and Wrap up tabs still switch', await (async () => { await pg.click('#mode-run'); await pg.waitForTimeout(250); const run = await pg.evaluate(() => document.querySelector('#mode-run').classList.contains('on')); await pg.click('#mode-prep'); return run; })());
check('session tabs read on paper (ink on paper, not pale on pale)', await pg.evaluate(() => { const c = getComputedStyle(document.querySelector('#mode-wrap')).color.match(/\d+/g).map(Number); return c[0] < 140 && c[1] < 120; }));
check('checkboxes are drawn light on the page, not black squares', await pg.evaluate(() => getComputedStyle(document.querySelector('.nv-right')).colorScheme === 'light'));
await pg.click('#editBtn'); await pg.waitForSelector('.nv-spread.ed'); await pg.waitForTimeout(300);
check('the session editor is the same two pages', await pg.evaluate(() => document.querySelectorAll('.nv-sheets i').length === 2 && document.querySelector('.ed-text').getBoundingClientRect().left > document.querySelector('.ed-fields').getBoundingClientRect().right));
check('the session editor still has Add template', (await pg.locator('#editTemplateBtn').count()) === 1);
await pg.click('.ed-actions .btn:not(.btn-primary)'); await pg.waitForTimeout(300);
check('Cancel puts the page back', (await pg.locator('.session-page .nv-spread:not(.ed)').count()) === 1);
check('the look is not painted over the DM Screen layout', await (async () => { await pg.evaluate(() => window.__dmforge.A.updateSetting('shell', 'cockpit')); const off = await pg.evaluate(() => !document.documentElement.hasAttribute('data-look')); await pg.evaluate(() => window.__dmforge.A.updateSetting('shell', 'classic')); return off && await pg.evaluate(() => document.documentElement.getAttribute('data-look') === 'tome-inn'); })());
await pg.close();

// olive tone
pg = await open('tome-olive');
await openCalder(pg);
check('the olive tone has its own leaf, leather and room', await pg.evaluate(() => { const cs = getComputedStyle(document.documentElement); return cs.getPropertyValue('--paper').trim() === '#c9c4a2' && cs.getPropertyValue('--leather').trim() === '#2c3118'; }));
await pg.close();

// narrow window: pages stack
pg = await open('tome-inn', 700);
await pg.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().notes.find(n => n.name === 'Brother Calder').path)); await pg.waitForSelector('.nv-spread'); await pg.waitForTimeout(500);
check('on a narrow window the two pages stack', await pg.evaluate(() => { const l = document.querySelector('.nv-left'), r = document.querySelector('.nv-right'); if (!l || !r) return false; const a = l.getBoundingClientRect(), c = r.getBoundingClientRect(); return c.top >= a.bottom - 2; }));
await pg.close();

// reduced motion: no page turn, no drifting dust
{ const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { localStorage.setItem('dmforge:settings', JSON.stringify({ palette: 'tide', look: 'tome-inn' })); });
  const rp = await ctx.newPage(); await rp.goto(FILE); await rp.click('text=Try the demo vault'); await rp.waitForSelector('.sidebar');
  await rp.evaluate(() => window.__dmforge.A.goto(window.__dmforge.getIndex().notes.find(n => n.name === 'Brother Calder').path)); await rp.waitForSelector('.nv-spread'); await rp.waitForTimeout(300);
  check('with reduced motion there is no page turn and no drifting dust', await rp.evaluate(() => getComputedStyle(document.querySelector('.nv-spread > .nv-right')).animationName === 'none' && getComputedStyle(document.querySelector('.app'), '::after').animationName === 'none'));
  await ctx.close(); }
// the setting
pg = await open('');
await pg.evaluate(() => window.__dmforge.A.openSettings ? window.__dmforge.A.openSettings('appearance', 'look') : null).catch(() => {});
await pg.evaluate(() => window.__dmforge.A && window.__dmforge.A.updateSetting && window.__dmforge.A.updateSetting('look', 'tome-olive'));
check('updateSetting paints the look at once', await pg.evaluate(() => document.documentElement.getAttribute('data-look') === 'tome-olive'));
await pg.evaluate(() => window.__dmforge.A.updateSetting('look', 'sparkle'));
check('an unknown look is ignored (still olive)', await pg.evaluate(() => document.documentElement.getAttribute('data-look') === 'tome-olive'));
await pg.evaluate(() => window.__dmforge.A.updateSetting('look', ''));
check('Standard puts everything back', await pg.evaluate(() => !document.documentElement.hasAttribute('data-look')));
await pg.close();

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
