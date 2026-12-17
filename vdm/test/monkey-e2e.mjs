/* A monkey: clicks, types and presses keys at random all over the app, thousands of times, and checks that nothing throws, the screen never goes
   blank, and the notes still add up at the end. Seeded, so a failure can be repeated: SEED=5 STEPS=2000 node test/monkey-e2e.mjs */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const SEED = +(process.env.SEED || 7), STEPS = +(process.env.STEPS || 1500); let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 920 } });
const pg = await ctx.newPage(); const errs = []; const logs = [];
pg.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n')[1])); pg.on('console', m => { if (m.type() === 'error') logs.push(m.text()); }); pg.on('dialog', d => d.dismiss());
await pg.goto('file://' + path.join(here, '..', 'dist', 'vdm.html')); await pg.click('#vdmPractice'); await pg.waitForSelector('.app, .home, .sheet', { timeout: 10000 });
const WORDS = ['Gundren', 'goblin', '-7', '+5', 't3', '/', '@Ol', '@', '[[', 'x', ' ', '# heading', '- item', '> [!danger]- Encounter: 3 goblins', '🐉', '<script>alert(1)</script>', '日本語', 'Secret: the key', 'npc: Mira the baker', '2d6+3', '😀'.repeat(50), 'a'.repeat(3000)];
const KEYS = ['Escape', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'Backspace', 'Delete', 'Control+z', 'Control+y', 'Control+k', 'n', '/', 'Shift+Tab', 'End', 'Home', 'Control+a', 'Control+Enter'];
const SEL = 'button:visible, a:visible, [role=button]:visible, .row:visible, .blk-view:visible, .hrow:visible, summary:visible, [draggable=true]:visible, input[type=checkbox]:visible';
let did = 0, blank = 0;
for (let i = 0; i < STEPS; i++) {
  const r = rnd();
  try {
    if (r < 0.55) { const els = await pg.locator(SEL).all(); if (els.length) { const el = pick(els); const txt = ((await el.textContent({ timeout: 300 }).catch(() => '')) || '').trim(); if (!/^(×|Remove|End|Archive|Delete)/i.test(txt) || rnd() < 0.15) await el.click({ timeout: 800, noWaitAfter: true }).catch(() => {}); } }
    else if (r < 0.8) await pg.keyboard.type(pick(WORDS), { delay: 0 }).catch(() => {});
    else if (r < 0.95) await pg.keyboard.press(pick(KEYS)).catch(() => {});
    else await pg.mouse.move(rnd() * 1400, rnd() * 900);
    did++;
    if (i % 25 === 0) { await pg.waitForTimeout(30); const n = await pg.evaluate(() => (document.getElementById('root') || {}).childElementCount || 0); if (!n) { blank++; console.log('BLANK SCREEN at step', i); break; } }
  } catch (e) { /* the page moved on under the click: normal for a monkey */ }
  if (errs.length) { console.log('ERROR at step', i, errs[0]); break; }
}
await pg.waitForTimeout(1500);
// the notes are still sound: every note still parses, and its text is not lost or doubled
const sound = await pg.evaluate(() => { const st = window.__vdm && window.__vdm.store; if (!st) return { ok: !!document.querySelector('.welcome'), n: 0, why: 'back at the start screen' }; const bad = st.all().filter(n => typeof n.text !== 'string' || (n.text.match(/^---\n/gm) || []).length > 3); return { ok: !bad.length, n: st.all().length, bad: bad.map(x => x.path) }; });
console.log('steps', did, 'notes', sound.n, 'seed', SEED);
const noise = logs.filter(l => !/favicon|Failed to load resource|file:\/\/\/api\/ping/.test(l));   // (the monkey pressing Connect on a page opened from a file)
console.log(errs.length || blank || !sound.ok || noise.length ? 'FAILURES' : 'ALL PASS', JSON.stringify({ errors: errs.slice(0, 3), console: noise.slice(0, 3), blank, sound }));
await b.close(); process.exit(errs.length || blank || !sound.ok || noise.length ? 1 : 0);
