import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const pg = await (await b.newContext({ viewport: { width: 1700, height: 1000 } })).newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.home');
await pg.click('#mode-planner'); await pg.waitForSelector('.planner'); await pg.waitForTimeout(300);
const sess = () => pg.evaluate(() => { const s = window.__vdm.store; return s.byType('session')[0].body; });

// Generate
await pg.click('[data-gen=npc]'); await pg.waitForSelector('.gen-out');
check('Generate shows a rolled NPC, one line per trait', (await pg.locator('.gen-out .gen-row').count()) >= 5);
const before = await pg.locator('.gen-out .gv').first().textContent();
let changed = false; for (let i = 0; i < 6 && !changed; i++) { await pg.click('#genRoll'); await pg.waitForTimeout(60); changed = (await pg.locator('.gen-out .gv').first().textContent()) !== before; }
check('Roll again gives a new result', changed);
await pg.locator('.gen-out .gv >> nth=2').click();
await pg.click('#genAdd'); await pg.waitForTimeout(900);
const body = await sess();
check('Add to the session files it under Subjects', /## Subjects\n\n- \*\*.+\*\* \(NPC\) — /.test(body), body.slice(0, 400));
check('and the editor beside it shows it at once', (await pg.textContent('.pad')).includes('(NPC)'));

// encounters from the session note load into the fight
await pg.evaluate(async () => { const s = window.__vdm.store; const n = s.byType('session')[0]; await s.addTo(n.path, { markdown: '> [!danger]- Encounter: Ambush at the weir\n> - 3× Goblin\n> - 1× Ogre' }); });
await pg.waitForTimeout(600);
check('an Encounter callout in the session shows as a button in Combat', (await pg.locator('[data-enc="Ambush at the weir"]').count()) === 1);
await pg.click('#cbStart'); await pg.waitForSelector('.ribbon');
await pg.click('[data-enc="Ambush at the weir"]'); await pg.waitForTimeout(600);
const fight = await pg.evaluate(() => JSON.stringify(window.__vdm && 1)); const names = await pg.locator('.ribbon .rn').allTextContents(); check('one click loads its creatures into the fight (a stack of 3 goblins and an ogre)', (await pg.locator('.cc.stack .mem').count()) === 3 && (await pg.locator('.cc .who', { hasText: 'Ogre' }).count()) >= 1, names.join() + ' stacks=' + (await pg.locator('.cc.stack').count()) + ' mem=' + (await pg.locator('.cc.stack .mem').count()));
check('and the encounter is marked as run in the note', (await sess()).includes('Ran in combat'));

// recap
await pg.locator('.init.unset').first().click().catch(() => {});
await pg.keyboard.press('Escape');
await pg.click('#cbRecap'); await pg.waitForTimeout(800);
check('Save recap writes who is up and who fell into the session note', /### Combat — \d{4}-\d{2}-\d{2}/.test(await sess()));

// the quick finder
await pg.keyboard.press('Control+k'); await pg.waitForSelector('#vdmFind');
await pg.keyboard.type('calder'); await pg.waitForTimeout(150);
check('Ctrl/Cmd+K finds a note by a few letters', (await pg.textContent('.qf-list')).includes('Brother Calder'));
await pg.keyboard.press('Enter'); await pg.waitForSelector('#vdmTitle');
check('and Enter opens it', (await pg.textContent('#vdmTitle')) === 'Brother Calder');
await pg.keyboard.press('Control+k'); await pg.keyboard.type('plan'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.planner');
check('it also jumps to places in the app', (await pg.locator('.planner').count()) === 1);

// the compendium stays inside its box however long the list is
await pg.locator('[data-panel=compendium]').scrollIntoViewIfNeeded();
const box = await pg.evaluate(() => { const c = document.querySelector('.comp'), l = document.querySelector('.comp-list'), p = document.querySelector('[data-panel=compendium]'); const cr = c.getBoundingClientRect(), pr = p.getBoundingClientRect(); return { cH: cr.height, listScroll: l.scrollHeight, listClient: l.clientHeight, inside: cr.bottom <= pr.bottom + 1 }; });
check('the compendium keeps to its box (the list scrolls inside it, not past the panel)', box.cH <= 530 && box.listScroll > box.listClient && box.inside, JSON.stringify(box));

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
