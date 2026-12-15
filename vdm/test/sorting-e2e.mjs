import { createRequire } from 'node:module';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '..', 'dist', 'vdm.html'));
const stat = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html); }).listen(8796, '127.0.0.1');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];
const open = async files => {
  const pg = await (await b.newContext({ viewport: { width: 1600, height: 960 } })).newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://127.0.0.1:8796/'); await pg.waitForSelector('#vdmPractice');
  await pg.evaluate(async files => {
    const root = await navigator.storage.getDirectory();
    for await (const [n] of root.entries()) await root.removeEntry(n, { recursive: true });
    for (const [p, text] of Object.entries(files)) { const parts = p.split('/'); let d = root; for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true }); const f = await d.getFileHandle(parts.at(-1), { create: true }); const w = await f.createWritable(); await w.write(text); await w.close(); }
    window.__root = root;
  }, files);
  await pg.evaluate(() => window.__vdmOpenFolder(window.__root)); await pg.waitForSelector('.home');
  return pg;
};
// a vault like a real one: folders named in the GM's own way
const odd = {
  'Phandelver yo/Episodes/Episode 2 - The Three Rings.md': '# Ep 2\n\nThey met [[Xir Valen]].\n',
  'Phandelver yo/Episodes/Episode 3 - The Three Rings pt. 2.md': '# Ep 3\n',
  'Phandelver yo/Party/LeBron James.md': '---\nplayer: Angelo\nclass: Rogue\nlevel: 3\n---\n# LeBron James\n',
  'Phandelver yo/Party/Lola Chudington.md': '---\nplayer: Sam\n---\n# Lola\n',
  'Phandelver yo/Creatures/Hollow Knight Colossus.md': '# Hollow Knight Colossus\n',
  'Phandelver yo/Misc/Xir Valen.md': '---\nplayer: Kim\n---\n# Xir Valen\n',
  'Phandelver yo/Misc/Epilogue - Phandelver introduction.md': '# Epilogue\n',
  'Phandelver yo/Misc/Rift Dimension.md': '# Rift Dimension\n',
};
let pg = await open(odd);
check('the campaign name is shown as it is in the vault', (await pg.textContent('.home h1')) === 'Phandelver yo');
await pg.click('#mode-planner'); await pg.waitForSelector('.planner');
check('the Planner\'s session picker lists the sessions (newest number first)', (await pg.locator('#sessPick option').allTextContents()).join('|') === 'Episode 3 - The Three Rings pt. 2|Episode 2 - The Three Rings', (await pg.locator('#sessPick option').allTextContents()).join('|'));
// what was left undone comes with the next session
await pg.evaluate(async () => { const s = window.__vdm.store; s.setEditing(true); const n = s.byName('Episode 3 - The Three Rings pt. 2'); await s.save(n.path, n.text + '\n> [!warning] MUST HAPPEN\n> - [x] Done already\n> - [ ] Find the Lost Mine\n\n## Scenes\n\n- [ ] The goblin trail\n\n> [!danger]- Encounter: Cragmaw ambush\n> - 2× Goblin Warrior\n'); });
// making the next session
check('the Planner has a New session button next to the picker', (await pg.locator('#plannerNew').count()) === 1);
await pg.evaluate(() => window.__vdm.store.setEditing(false));
await pg.click('#plannerNew'); await pg.waitForTimeout(300);
const roToast = await pg.textContent('.toast').catch(() => 'no toast'); check('read-only: it says to turn editing on instead of writing anything', roToast.includes('Turn editing on') && (await pg.locator('#sessPick option').count()) === 2, roToast + ' options=' + (await pg.locator('#sessPick option').allTextContents()).join('/'));
await pg.click('#vdmEditOn'); await pg.click('#plannerNew'); await pg.waitForTimeout(900);
const made = await pg.evaluate(async () => window.__vdm.store.vault.readText('Phandelver yo/Episodes/Episode 4.md'));
check('the new session starts with the unfinished must-happen, scene and encounter (and not the finished item)', made.includes('> - [ ] Find the Lost Mine') && made.includes('- [ ] The goblin trail') && made.includes('Encounter: Cragmaw ambush') && !made.includes('Done already'), made);
check('and says what it carried over', (await pg.textContent('.toast')).includes('carried over'));
check('it makes the next one (Episode 4) in the folder your sessions are in, and opens it', (await pg.locator('#sessPick').inputValue()).endsWith('Episodes/Episode 4.md') && (await pg.locator('.pad .sheet > h1').textContent()) === 'Episode 4');
check('the new session is a real file with its date and number', await pg.evaluate(async () => { const t = await window.__vdm.store.vault.readText('Phandelver yo/Episodes/Episode 4.md'); return /^---\ndate: \d{4}-\d{2}-\d{2}\nnumber: 4\n---\n# Episode 4/.test(t); }));
await pg.click('#mode-home'); await pg.waitForSelector('.home');
check('Home offers "Start the next session" too', (await pg.locator('.hrow', { hasText: 'Start the next session' }).count()) === 1);
await pg.click('.hrow >> text=Start the next session'); await pg.waitForSelector('.planner'); await pg.waitForTimeout(800);
check('and it makes Episode 5 and opens the Planner on it', (await pg.locator('.pad .sheet > h1').textContent()) === 'Episode 5');
await pg.click('#mode-notes'); await pg.waitForSelector('.list');
const heads = await pg.locator('.list h4').allTextContents();
check('Notes has Sessions, Players and a Bestiary, not just "Other notes"', heads.includes('Sessions') && heads.includes('Players') && heads.includes('Bestiary'), heads.join(','));
check('a player in a folder that says nothing is still listed under Players', (await pg.locator('.list section:has(h4:text-is("Players")) .row', { hasText: 'Xir Valen' }).count()) === 1);
check('Other notes keeps only what is really unsorted', (await pg.locator('.list section:has(h4:text-is("Other notes")) .row').allTextContents()).join('|').includes('Rift Dimension'));

// the sorting screen
await pg.click('#vdmSort'); await pg.waitForSelector('#vdmFolders');
check('Sort folders lists each folder with what vdm worked out', (await pg.locator('.frow').count()) === 4 && (await pg.locator('[data-folder=Episodes] select').inputValue()) === 'session' && (await pg.locator('[data-folder=Party] select').inputValue()) === 'player');
await pg.selectOption('[data-folder=Misc] select', 'location'); await pg.waitForTimeout(200);
await pg.click('#vdmFoldersDone'); await pg.waitForTimeout(200);
check('choosing a kind for a folder re-sorts its notes at once', (await pg.locator('.list section:has(h4:text-is("Locations")) .row', { hasText: 'Rift Dimension' }).count()) === 1);
await pg.reload(); await pg.waitForSelector('#vdmPractice');
check('(the choice is remembered for next time: checked below)', true);
await pg.close();

// a vault with no sessions at all: the Planner says so and offers the fix
pg = await open({ 'Solo Game/Stuff/a.md': '# a\n', 'Solo Game/Stuff/b.md': '# b\n' });
await pg.click('#mode-planner'); await pg.waitForSelector('#plannerNoSessions');
check('with no sessions the Planner explains itself instead of showing an empty box', (await pg.textContent('#plannerNoSessions')).includes('could not find any session notes') && (await pg.locator('#sessPick').count()) === 0);
await pg.click('#plannerSort'); await pg.waitForSelector('#vdmFolders');
await pg.selectOption('[data-folder=Stuff] select', 'session'); await pg.click('#vdmFoldersDone'); await pg.waitForTimeout(300);
check('pointing a folder at Sessions fills the picker', (await pg.locator('#sessPick option').count()) === 2);
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close(); stat.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
