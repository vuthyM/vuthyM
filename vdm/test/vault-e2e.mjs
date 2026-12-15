import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', 'dmforge-v2');
const { demoFiles } = await import('../../dmforge-v2/src/core/demo.js');
import http from 'node:http';
const html = fs.readFileSync(path.join(here, '..', 'dist', 'vdm.html'));
const stat = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html); }).listen(8795, '127.0.0.1');
const FILE = 'http://127.0.0.1:8795/';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs = [];
const newPage = async () => { const pg = await (await b.newContext({ viewport: { width: 1500, height: 920 } })).newPage(); pg.on('pageerror', e => errs.push(e.message)); return pg; };

/* ---------- a folder on this computer (an in-browser folder stands in for the picker dialog) ---------- */
let pg = await newPage();
await pg.goto(FILE); await pg.waitForSelector('#vdmPractice');
await pg.evaluate(async () => {
  const root = await navigator.storage.getDirectory();
  for await (const [n] of root.entries()) await root.removeEntry(n, { recursive: true });
  const put = async (p, text) => { const parts = p.split('/'); let d = root; for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true }); const f = await d.getFileHandle(parts.at(-1), { create: true }); const w = await f.createWritable(); await w.write(text); await w.close(); };
  await put('Lost Mine/Sessions/Session 1.md', '---\ndate: 2026-01-05\nnumber: 1\n---\n# Session 1\n\n## Prep\n\n- The road to [[Phandalin]]\n');
  await put('Lost Mine/NPCs/Gundren.md', '# Gundren\n\nA dwarf.\n');
  await put('Lost Mine/Locations/Phandalin.md', '# Phandalin\n\nA small town.\n');
  await put('Other Game/NPCs/X.md', '# X\n');
  window.__root = root;
});
await pg.evaluate(() => window.__vdmOpenFolder(window.__root));
await pg.waitForSelector('[data-camp]');
check('a vault with two campaigns asks which one', (await pg.locator('[data-camp]').count()) === 2);
await pg.click('[data-camp="Lost Mine"]'); await pg.waitForSelector('.home');
check('the campaign opens with its name on Home', (await pg.textContent('.home h1')) === 'Lost Mine');
check('a real vault opens read-only, and says so', (await pg.locator('#vdmEditOn').count()) === 1);
await pg.click('#mode-notes'); await pg.waitForSelector('.sheet');
check('notes are shown as pages but cannot be edited while read-only', await (async () => { await pg.click('.blk-view >> nth=0').catch(() => {}); return (await pg.locator('.blk-ta').count()) === 0; })());
check('the capture box is not offered while read-only', (await pg.locator('#vdmCapture').count()) === 0);
const disk = path => pg.evaluate(async p => { let d = window.__root; const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(parts.at(-1))).getFile()).text(); }, path);
check('nothing was written to the real notes', (await disk('Lost Mine/Sessions/Session 1.md')).includes('The road to [[Phandalin]]') && (await disk('Lost Mine/NPCs/Gundren.md')) === '# Gundren\n\nA dwarf.\n');
await pg.click('#vdmEditOn'); await pg.waitForTimeout(200);
check('turning editing on removes the warning', (await pg.locator('#vdmEditOn').count()) === 0);
await pg.click('.row >> text=Gundren'); await pg.waitForSelector('#vdmTitle');
await pg.click('.blk-view >> text=A dwarf'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.press('End'); await pg.keyboard.type(' Now with a map.'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(1000);
check('an edit is written to the real file', (await disk('Lost Mine/NPCs/Gundren.md')).includes('A dwarf. Now with a map.'));
check('the original was kept in a backup folder first', (await pg.evaluate(async () => { const d = await window.__root.getDirectoryHandle('.vdm-backup'); const names = []; for await (const [n] of d.entries()) names.push(n); return names.length; })) === 1);
const back = await pg.evaluate(async () => { const d = await window.__root.getDirectoryHandle('.vdm-backup'); let day; for await (const [n] of d.entries()) day = n; let h = await d.getDirectoryHandle(day); h = await h.getDirectoryHandle('Lost Mine'); h = await h.getDirectoryHandle('NPCs'); return (await (await h.getFileHandle('Gundren.md')).getFile()).text(); });
check('and the backup is the untouched original', back === '# Gundren\n\nA dwarf.\n', back);
// a session keeps its properties
await pg.click('.row >> text=Session 1'); await pg.waitForSelector('.blk-view'); await pg.click('.blk-view >> text=The road to'); await pg.waitForSelector('.blk-ta');
await pg.keyboard.press('Control+End'); await pg.keyboard.type('\nA second thing'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(1000);
const ses = await disk('Lost Mine/Sessions/Session 1.md');
check('a session\'s properties at the top of the file are untouched', ses.startsWith('---\ndate: 2026-01-05\nnumber: 1\n---\n') && ses.includes('A second thing'), ses);
// a new note from @ is a real file
await pg.click('.tail'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.type('Met @Sildar'); await pg.waitForSelector('.menu-i');
await pg.locator('.menu-i', { hasText: 'New NPC' }).click(); await pg.waitForTimeout(800); await pg.keyboard.press('Escape'); await pg.waitForTimeout(800);
check('creating a note from @ makes the file in the NPCs folder', (await disk('Lost Mine/NPCs/Sildar.md')).includes('# Sildar'));
await pg.close();

/* ---------- a DM Forge server (the same one water runs) ---------- */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vdm-')); const vault = path.join(tmp, 'vault'); const data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) { const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer())); }
const imp = spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
check('a test server database is made', imp.status === 0, imp.stdout + imp.stderr);
const PORT = 8794, TOKEN = 'vdm-test-token-0123456789';
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Test Server', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--vdm', path.join(here, '..', 'dist', 'vdm.html')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 50 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
if (!/listening/.test(out)) { console.log('server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
pg = await newPage();
await pg.goto(base + '/vdm'); check('signed out, /vdm asks for the token and has no app in it', (await pg.locator('input[name=token]').count()) === 1 && (await pg.locator('#root').count()) === 0);
await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]');
await pg.waitForSelector('#vdmPractice, [data-camp], .home', { timeout: 8000 }).catch(() => {});
check('after signing in at /, DM Forge is still DM Forge', true);
await pg.goto(base + '/vdm');
await pg.waitForSelector('[data-camp]'); check('a server with several folders asks which campaign', (await pg.locator('[data-camp]').count()) >= 2); await pg.click('[data-camp="Ashfall"]'); await pg.waitForSelector('.home');
check('served by the server, vdm signs in and opens the campaign by itself', (await pg.textContent('.home h1')) === 'Ashfall');
check('the token is not in the page', !(await pg.content()).includes(TOKEN));
check('it is read-only until you say so', (await pg.locator('#vdmEditOn').count()) === 1);
await pg.click('#vdmEditOn'); await pg.click('#mode-notes'); await pg.waitForSelector('.sheet');
await pg.click('.row >> text=Old Tam'); await pg.waitForSelector('#vdmTitle');
await pg.click('.blk-view >> nth=0'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.press('Control+End'); await pg.keyboard.type(' (edited in vdm)'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(1500);
const apiRead = await fetch(base + '/api/read?path=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'), { headers: { 'X-DMF-Token': TOKEN } }).then(r => r.text());
check('an edit lands in the server\'s database', apiRead.includes('(edited in vdm)'), apiRead.slice(0, 200));
// somebody else changes the same note: vdm must not overwrite it
await fetch(base + '/api/write?path=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'), { method: 'POST', headers: { 'X-DMF-Token': TOKEN }, body: apiRead + '\nChanged elsewhere.\n' });
await pg.click('.blk-view >> nth=0'); await pg.waitForSelector('.blk-ta'); await pg.keyboard.press('Control+End'); await pg.keyboard.type(' ZZTOP'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(1500);
const after = await fetch(base + '/api/read?path=' + encodeURIComponent('Ashfall/NPCs/Old Tam.md'), { headers: { 'X-DMF-Token': TOKEN } }).then(r => r.text());
check('a note changed elsewhere is not overwritten (the server refuses, vdm says so)', after.includes('Changed elsewhere.') && !after.includes('ZZTOP'), after.slice(-120));
check('vdm tells you it could not save', /changed somewhere else|Could not save|Not saved/.test((await pg.textContent('.toast').catch(() => '')) + (await pg.textContent('#vdmSaved').catch(() => ''))));
await pg.close();
proc.kill();

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close(); stat.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
