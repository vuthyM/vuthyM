import { createRequire as __pwRequire } from 'node:module';
const { chromium } = __pwRequire(import.meta.url)('playwright');
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import url from 'node:url';
import { demoFiles } from '../src/core/demo.js';

/* The DMAtlas import with NOTHING pretended: the real DMAtlas server and its own publish code (picture rendered in a browser),
   the real DM Forge server, and the real app. A two-level dungeon with a secret room and a secret door is made in DMAtlas,
   published, imported, and checked. atlas58.mjs does the detailed import behaviour against a stand-in; this one proves the two
   real apps agree with each other.
   Needs the DMAtlas repo checked out: DMATLAS_DIR=/path/to/dmatlas (default /home/user/dmatlas). Skipped (exit 0) when it is missing.
   Not in chain.sh for that reason; run it by hand: node test/atlas-real.mjs */
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const ATLAS_DIR = process.env.DMATLAS_DIR || '/home/user/dmatlas';
if (!fs.existsSync(path.join(ATLAS_DIR, 'server', 'server.js'))) { console.log('SKIP: DMAtlas is not at ' + ATLAS_DIR + ' (set DMATLAS_DIR)'); process.exit(0); }
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmf-atlas-real-'));
const procs = [];
const stopAll = () => { for (const p of procs) { try { p.kill('SIGKILL'); } catch (e) { /* gone */ } } };
process.on('exit', stopAll);

/* ---- the real DMAtlas, on its own throwaway data ---- */
const AP = 8791;
const atlasProc = spawn('node', [path.join(ATLAS_DIR, 'server', 'server.js')], { env: { ...process.env, PORT: String(AP), HOST: '127.0.0.1', DATA_DIR: path.join(tmp, 'atlas-data'), ALLOWED_HOSTS: '*' }, stdio: 'ignore' });
procs.push(atlasProc);
const ABASE = 'http://127.0.0.1:' + AP;
for (let i = 0; i < 60; i++) { try { if ((await fetch(ABASE + '/api/health')).ok) break; } catch (e) { /* not up */ } await sleep(100); }
const aj = async (m, p, body) => { const r = await fetch(ABASE + p, { method: m, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null }; };

/* a dungeon of two levels. Level 1: Gate (1), Hall (2), a secret Vault (3) behind a secret door. Level 2: the Pit. */
const DUN = { id: 'rift-e2e', name: 'Rift Keep E2E' };
const rows = (n, w) => Object.fromEntries(Array.from({ length: n }, (_, y) => [y, [[0, w]]]));
const lvl1 = { schema: 1, name: 'Keep, ground floor', floor: rows(6, 12), edges: [{ o: 'h', x: 9, y: 0, t: 'secret' }, { o: 'v', x: 4, y: 2, t: 'door' }],
  settings: { dungeon: { ...DUN, level: 'Ground floor', order: 1 } },
  rooms: [
    { id: 'gate', n: '1', name: 'Gate', notes: 'A rusted portcullis, half raised.', secret: false, x: 1.5, y: 3 },
    { id: 'hall', n: '2', name: 'Great Hall', notes: 'Long tables, cold hearth.', secret: false, x: 6, y: 3 },
    { id: 'vault', n: '3', name: 'Hidden Vault', notes: 'THE VAULT HOLDS THE CROWN.', secret: true, x: 10, y: 1 },
  ] };
const lvl2 = { schema: 1, name: 'Keep, cellar', floor: rows(4, 8), edges: [],
  settings: { dungeon: { ...DUN, level: 'Cellar', order: 2 } },
  rooms: [{ id: 'pit', n: '4', name: 'The Pit', notes: 'A drop into darkness.', secret: false, x: 3, y: 2 }] };
const made = [];
for (const m of [lvl1, lvl2]) { const r = await aj('POST', '/api/maps', { map: m }); made.push(r); }
check('DMAtlas accepted both levels', made.every(r => r.status === 201 || r.status === 200), JSON.stringify(made.map(r => r.status)));
const ids = made.map(r => (r.data.map || r.data).id);

/* publish them the way the editor does: the real publish.js renders the picture in a browser */
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const apg = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
const aerrs = []; apg.on('pageerror', e => aerrs.push(e.message));
await apg.goto(ABASE + '/');
const pub = await apg.evaluate(async ids => {
  const { api } = await import('/js/api.js'); const { MapDoc } = await import('/js/model.js'); const { publishDoc } = await import('/js/publish.js');
  const out = [];
  for (const id of ids) { const m = await api.get(id); const doc = new MapDoc(m); out.push((await publishDoc(doc)).meta); }
  return out;
}, ids);
check('both levels published with no errors', pub.length === 2 && aerrs.length === 0, JSON.stringify(aerrs));
const list = await (await fetch(ABASE + '/api/forge/dungeons')).json();
const dgn = await (await fetch(ABASE + '/api/forge/dungeons/' + DUN.id)).json();
check('DMAtlas lists one dungeon with two levels and four rooms', list.length === 1 && list[0].levels === 2 && list[0].rooms === 4, JSON.stringify(list));
check('the format is the one DM Forge expects', dgn.format === 'dmatlas-forge/1');
check('the secret room is flagged, and the others are not', dgn.levels[0].rooms.find(r => r.id === 'vault').secret === true && dgn.levels.flatMap(l => l.rooms).filter(r => r.secret).length === 1);
check('every room has a position as a percentage of its picture', dgn.levels.flatMap(l => l.rooms).every(r => r.x >= 0 && r.x <= 100 && r.y >= 0 && r.y <= 100));

/* ---- DM Forge: a server with a campaign in it, pointed at the REAL DMAtlas ---- */
const vault = path.join(tmp, 'vault'); const data = path.join(tmp, 'data');
for (const [p, v] of Object.entries(demoFiles())) { const full = path.join(vault, p); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer())); }
spawnSync('python3', ['-I', path.join(root, 'server', 'dmforge_io.py'), 'import', '--data', data, vault], { encoding: 'utf8' });
const TOKEN = 'atlas-real-token-0123456789', PORT = 8790;
const proc = spawn('python3', ['-I', path.join(root, 'server', 'dmforge_hosted.py'), '--data', data, '--bind', '127.0.0.1', '--port', String(PORT), '--name', 'Hosted', '--app', path.join(root, 'dist', 'DM-Forge.html'), '--dmatlas-url', ABASE], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DMFORGE_TOKEN: TOKEN } });
procs.push(proc);
let out = ''; proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
for (let i = 0; i < 60 && !/listening/.test(out); i++) await sleep(100);
if (!/listening/.test(out)) { console.log('DM Forge server did not start:\n' + out); process.exit(1); }
const base = 'http://127.0.0.1:' + PORT;
const api = (op, p, init = {}) => fetch(base + '/api/' + op + '?path=' + encodeURIComponent(p), { ...init, headers: { 'X-DMF-Token': TOKEN, ...(init.headers || {}) } });

const pg = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errs.push(m.text()); });
await pg.goto(base + '/'); await pg.fill('input[name=token]', TOKEN); await pg.click('button[type=submit]');
await pg.waitForSelector('.dir-list');
await pg.click('.dir-row:has-text("Ashfall")'); await pg.click('text=Use “Ashfall” as the campaign');
await pg.waitForSelector('text=What is in'); await pg.click('text=Looks good'); await pg.waitForSelector('.sidebar, .ck-top');

await pg.evaluate(() => window.__dmforge.A.setSection('map')); await pg.click('#atlasBtn'); await pg.waitForSelector('#atlasList, #atlasError');
check('DM Forge lists the dungeon from the real DMAtlas', (await pg.locator('#atlasList [data-atlas]').count()) === 1 && (await pg.textContent('#atlasList')).includes('Rift Keep E2E'), await pg.textContent('.modal'));
await pg.click('[data-atlas-pick="' + DUN.id + '"]'); await pg.waitForSelector('#atlasPlan');
const plan = await pg.textContent('#atlasPlanText');
check('the preview describes four rooms on two levels', /4 rooms on 2 levels/.test(plan), plan);
await pg.click('#atlasGo'); await pg.waitForSelector('#atlasPlan', { state: 'detached' }).catch(() => {}); await sleep(600);
const note = await pg.evaluate(() => { const x = window.__dmforge.getIndex().notes.find(y => y.name === 'Rift Keep E2E'); return x ? { path: x.path, text: window.__dmforge.S.working.get(x.path) } : null; });
check('one dungeon note was made', !!note, 'no note');
const heads = note.text.split('\n').filter(l => /^#{1,2}\s/.test(l));
check('levels in order, one section per room with its marker', heads.join('|') === '# Rift Keep E2E|# Ground floor <!-- dmatlas:level:' + ids[0] + ' -->|## 1. Gate <!-- room:gate -->|## 2. Great Hall <!-- room:hall -->|## 3. Hidden Vault <!-- room:vault -->|# Cellar <!-- dmatlas:level:' + ids[1] + ' -->|## 4. The Pit <!-- room:pit -->', heads.join('|'));
check('the starter text came across, once', note.text.includes('A rusted portcullis, half raised.') && note.text.includes('A drop into darkness.'));
check('the secret room is recorded as secret in the note', /secret-rooms:\n {2}- vault/.test(note.text));
const maps = await pg.evaluate(() => window.__dmforge.getIndex().byType.map.filter(x => x.fm && x.fm.dmatlas === 'rift-e2e').map(m => ({ path: m.path, level: m.fm['dmatlas-level'], image: m.fm.image, text: window.__dmforge.S.working.get(m.path) })));
check('one map note per level, each with its picture', maps.length === 2 && maps.every(m => /\.png$/.test(m.image)), JSON.stringify(maps.map(m => m.image)));
const ground = maps.find(m => m.level === 'Ground floor');
check('pins link to the room sections, secret room included for the DM', ground && ground.text.includes('[[Rift Keep E2E#1. Gate]]') && ground.text.includes('Hidden Vault'));
// the stored picture is the exact bytes DMAtlas published, and is a real PNG
const pic = await api('read', path.posix.join(path.posix.dirname(ground.path), ground.image));
const buf = Buffer.from(await pic.arrayBuffer());
const sha = crypto.createHash('sha256').update(buf).digest('hex');
check('the picture stored on the DM Forge server is the PNG DMAtlas published', pic.status === 200 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && sha === dgn.levels[0].image.sha256, sha + ' vs ' + dgn.levels[0].image.sha256);

// the player-safe copy: no secret room, section, pin or marker
await pg.evaluate(p => { window.__dmforge.S.dialog = { kind: 'playersafe', path: p }; window.__dmforge.emit(); }, note.path);
await pg.waitForSelector('#psSummary');
const safe = await pg.inputValue('#psText');
check('the player-safe dungeon note has no secret room, no vault text, no markers', !safe.includes('Hidden Vault') && !safe.includes('CROWN') && !safe.includes('room:') && safe.includes('Great Hall'), safe);
await pg.evaluate(() => { window.__dmforge.S.dialog = null; window.__dmforge.emit(); });
await pg.evaluate(p => { window.__dmforge.S.dialog = { kind: 'playersafe', path: p }; window.__dmforge.emit(); }, ground.path);
await pg.waitForSelector('#psSummary');
const safeMap = await pg.inputValue('#psText');
check('the player-safe map note has no secret pin', !safeMap.includes('Hidden Vault') && safeMap.includes('Great Hall'), safeMap);
await pg.evaluate(() => { window.__dmforge.S.dialog = null; window.__dmforge.emit(); });

// importing again straight away changes nothing
await pg.evaluate(() => window.__dmforge.A.setSection('map')); await pg.click('#atlasBtn'); await pg.waitForSelector('#atlasList');
await pg.click('[data-atlas-pick="' + DUN.id + '"]'); await pg.waitForSelector('#atlasPlan');
check('a second import of the same snapshot says nothing changed', (await pg.textContent('#atlasPlanText')).includes('Nothing has changed') && (await pg.isDisabled('#atlasGo')));
check('no page errors in either app', errs.length === 0 && aerrs.length === 0, errs.concat(aerrs).join(' | '));

await b.close(); stopAll();
const bad = results.filter(x => !x).length;
console.log(bad ? bad + ' FAILED of ' + results.length : 'ALL ' + results.length + ' PASSED');
process.exit(bad ? 1 : 0);

