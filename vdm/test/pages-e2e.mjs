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
const note = name => pg.evaluate(n => { const x = window.__vdm.store.byName(n); return x ? { fm: x.fm, body: x.body, text: x.text, path: x.path } : null; }, name);

// properties as a ledger
await pg.click('.row >> text=Brother Calder'); await pg.waitForSelector('.ledger');
check('an NPC shows its properties as a ledger you can edit', (await pg.locator('.ledger .lrow').count()) >= 4 && (await pg.inputValue('[data-prop=race]')) === 'Human');
await pg.fill('[data-prop=race]', 'Half-elf'); await pg.press('[data-prop=race]', 'Enter'); await pg.waitForTimeout(500);
const c = await note('Brother Calder');
check('editing a property saves it in the properties at the top of the file', c.fm.race === 'Half-elf' && c.text.startsWith('---'), JSON.stringify(c.fm));
check('and the text below is untouched', c.body.includes('Gaunt, kind, and lying'));
await pg.selectOption('[data-prop=status]', 'Dead'); await pg.waitForTimeout(500);
check('a choice (status) is a list of the allowed values', (await note('Brother Calder')).fm.status === 'Dead');
await pg.fill('[data-prop=location]', 'Greenhold'); await pg.press('[data-prop=location]', 'Enter'); await pg.waitForTimeout(500);
check('a link property is stored as a [[link]]', JSON.stringify((await note('Brother Calder')).fm.location).includes('Greenhold'), JSON.stringify((await note('Brother Calder')).fm.location));

// mentioned in
check('a note lists where it is mentioned, with dotted leaders', (await pg.locator('.back .lead').count()) >= 1);
await pg.locator('.back .lead').first().click(); await pg.waitForTimeout(300);
check('and a line there opens that note', (await pg.textContent('#vdmTitle')) !== 'Brother Calder');

// new note
await pg.click('#vdmNew'); await pg.waitForSelector('#vdmNewName');
await pg.click('[data-kind=location]'); await pg.fill('#vdmNewName', 'The Drowned Bell'); await pg.click('#vdmNewGo'); await pg.waitForTimeout(500);
check('a new note is made and opened', (await pg.textContent('#vdmTitle')) === 'The Drowned Bell');
check('it is in the right folder as a real note', (await note('The Drowned Bell')).path === 'Ashfall/Locations/The Drowned Bell.md');
check('and it appears in the list', (await pg.locator('.row', { hasText: 'The Drowned Bell' }).count()) === 1);
await pg.click('.blk-view >> nth=0').catch(() => {}); 

// archive and undo
await pg.click('#vdmArchive'); await pg.waitForTimeout(400);
check('archiving removes the note from the list', (await pg.locator('.row', { hasText: 'The Drowned Bell' }).count()) === 0 && !(await note('The Drowned Bell')));
await pg.click('.toast button'); await pg.waitForTimeout(500);
check('Undo puts it straight back', (await pg.locator('.row', { hasText: 'The Drowned Bell' }).count()) === 1 && !!(await note('The Drowned Bell')));

// secrets
await pg.click('.row >> text=Session 12').catch(async () => { await pg.locator('.row').filter({ hasText: 'Session 12' }).first().click(); });
await pg.waitForSelector('#vdmCapture');
await pg.fill('#vdmCapture', 'secret: the ferryman sold the key — Old Tam\'s ledger; the missing rope'); await pg.press('#vdmCapture', 'Enter'); await pg.waitForTimeout(1100);
await pg.click('#vdmSpecSecrets'); await pg.waitForSelector('#vdmSecrets');
check('Secrets gathers them from the sessions, with their clues', (await pg.locator('[data-secret]').count()) >= 1 && (await pg.textContent('#vdmSecrets')).includes('the missing rope'));
check('and says when a secret has too few ways to find it', (await pg.textContent('#vdmSecrets')).includes('2/3 ways'));
await pg.locator('[data-secret] input[type=checkbox]').first().check(); await pg.waitForTimeout(500);
check('ticking a secret marks it revealed (and where) in the session', (await note('2026-10-12 Session 12')).body.includes('[x] the ferryman sold the key') && (await note('2026-10-12 Session 12')).body.includes('(revealed in [['));

// maps
await pg.click('#vdmSpecMaps'); await pg.waitForSelector('#vdmMaps');
check('Maps lists the pictures in the campaign', (await pg.locator('[data-map]').count()) >= 1);
await pg.waitForSelector('.mapview img'); 
check('and shows one, which can be zoomed', await (async () => { await pg.click('[aria-label="Zoom in"]'); return (await pg.locator('.mapview img').getAttribute('style')).includes('125%'); })());

// the players' side
await pg.click('.row >> text=Brother Calder'); await pg.waitForSelector('.ledger');
await pg.evaluate(async () => { const s = window.__vdm.store; const n = s.byName('Brother Calder'); await s.save(n.path, n.text + '\n## Secrets\n\n- He is guarding the bell clappers.\n\n## What he does\n\nSings in the chapel.\n\n> [!dm] Only for me\n> He lies.\n'); });
await pg.waitForTimeout(400);
await pg.click('#vdmPlayers'); await pg.waitForSelector('.ps-body');
const seen = await pg.textContent('.ps-body');
check('the players\' side shows the note large, with the DM\'s secrets taken out', seen.includes('Sings in the chapel') && !seen.includes('bell clappers') && !seen.includes('He lies') && !seen.includes('Only for me'), seen.slice(0, 200));
check('the DM can see what was hidden (in a bar that fades away)', (await pg.textContent('.ps-bar')).includes('Hidden from the table'));
await pg.waitForTimeout(3600);
check('the bar fades so the table sees only the page', (await pg.locator('.ps-bar.hide').count()) === 1);
await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
check('Esc brings you back, and the note itself still has its secrets', (await pg.locator('.ps').count()) === 0 && (await note('Brother Calder')).body.includes('bell clappers'));
await pg.click('.row >> text=Session 12').catch(async () => { await pg.locator('.row').filter({ hasText: 'Session 12' }).first().click(); });
await pg.click('#vdmPlayers'); await pg.waitForSelector('.ps-none');
check('a session note is never shown to players', (await pg.locator('.ps-body').count()) === 0);
await pg.keyboard.press('Escape');

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
