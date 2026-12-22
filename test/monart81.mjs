/* 2.81: pictures for monsters: a drawn silhouette by creature type until you attach your own, kept in this browser (or on your server). */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ args: ['--no-sandbox'] });
const pg = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const errors = []; pg.on('pageerror', e => errors.push(e.message));
await pg.goto('file://' + path.join(here, '..', 'dist', 'DM-Forge.html'));
await pg.click('text=Try the demo vault');
await pg.waitForSelector('.sidebar, .ck-top');
const sleep = ms => new Promise(r => setTimeout(r, ms));
await pg.click('.nav-group-btn:has-text("Reference")');
await pg.click('#navMonsters'); await pg.waitForSelector('#mlSearch'); await pg.waitForSelector('#mlList li');
await pg.fill('#mlSearch', 'goblin'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForSelector('#monArt');
check('a monster with no picture shows a drawn silhouette for its type', await pg.locator('#monArt .mon-sil svg path').count() >= 1 && await pg.getAttribute('#monArt', 'data-has') === '0');
check('and offers Add picture', (await pg.textContent('#monArtAdd')).includes('Add picture') && await pg.locator('#monArtDel').count() === 0);
const first = await pg.textContent('#mlTitle');
const svgA = await pg.innerHTML('#monArt .mon-sil');
await pg.fill('#mlSearch', 'dragon'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForFunction(t => document.querySelector('#mlTitle').textContent !== t, first);
check('a different type draws a different silhouette', (await pg.innerHTML('#monArt .mon-sil')) !== svgA);

/* ---- attach a picture to the goblin */
await pg.fill('#mlSearch', 'goblin'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForFunction(t => document.querySelector('#mlTitle').textContent === t, first);
const png = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 1600, 900); g.fillStyle = '#fc3'; g.fillRect(600, 200, 400, 500); return c.toDataURL('image/png').split(',')[1]; });
await pg.setInputFiles('#monArt input[type=file]', { name: 'gob.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await pg.waitForSelector('#monArt img', { timeout: 8000 });
check('your picture replaces the silhouette', await pg.getAttribute('#monArt', 'data-has') === '1' && await pg.locator('#monArt .mon-sil').count() === 0);
const dims = await pg.evaluate(async () => { const i = document.querySelector('#monArt img'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; });
check('it was shrunk to 640 px on the long side', dims[0] === 640 && dims[1] === 360, dims);
check('and now offers Change and Remove', (await pg.textContent('#monArtAdd')).includes('Change') && await pg.locator('#monArtDel').count() === 1);
check('a picture that is not a picture is refused', await (async () => {
  await pg.setInputFiles('#monArt input[type=file]', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await sleep(500); return await pg.locator('#monArt img').count() === 1;
})());

/* ---- it stays: close and reopen, and the other monsters are unaffected */
await pg.click('.modal .modal-actions .btn-primary'); await pg.waitForFunction(() => !document.querySelector('.modal'));
await pg.click('#navMonsters'); await pg.waitForSelector('#mlSearch'); await pg.fill('#mlSearch', 'goblin'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForSelector('#monArt img', { timeout: 8000 });
check('the picture is still there after closing the library', true);
const kept = await pg.evaluate(() => new Promise(ok => { const r = indexedDB.open('dmforge-monart'); r.onsuccess = () => { const q = r.result.transaction('pics').objectStore('pics').getAllKeys(); q.onsuccess = () => ok(q.result); }; }));
check('it is kept in this browser, named after the monster', kept.length === 1 && /^srd-/.test(kept[0]) && /\.webp$|\.jpg$/.test(kept[0]), kept);
await pg.fill('#mlSearch', 'dragon'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await sleep(300);
check('another monster still has its silhouette', await pg.getAttribute('#monArt', 'data-has') === '0');

/* ---- remove */
await pg.fill('#mlSearch', 'goblin'); await sleep(200);
await pg.click('#mlList .ml-item >> nth=0'); await pg.waitForSelector('#monArt img');
await pg.click('#monArtDel'); await pg.waitForSelector('#monArt .mon-sil', { timeout: 8000 });
check('Remove puts the silhouette back', await pg.getAttribute('#monArt', 'data-has') === '0');
check('and empties the shelf', (await pg.evaluate(() => new Promise(ok => { const r = indexedDB.open('dmforge-monart'); r.onsuccess = () => { const q = r.result.transaction('pics').objectStore('pics').getAllKeys(); q.onsuccess = () => ok(q.result.length); }; }))) === 0);
check('no page errors', errors.length === 0, errors.join(' | '));
await b.close();
const bad = results.filter(r => !r).length;
console.log(bad ? 'FAILED ' + bad + ' of ' + results.length : 'ALL PASS  ' + results.length + '/' + results.length);
process.exit(bad ? 1 : 0);
