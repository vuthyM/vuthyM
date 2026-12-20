import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const FILE = 'file://' + path.join(here, '..', 'dist', 'vdm.html');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + (extra ?? ''))); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 960 } });
await ctx.addInitScript(() => { try { localStorage.setItem('vdm:mode', 'notes'); } catch (e) { /* storage off */ } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(FILE); await pg.click('#vdmPractice'); await pg.waitForSelector('.sheet'); await pg.waitForTimeout(300);
const body = () => pg.evaluate(() => { const s = window.__vdm.store; const n = s.all().find(x => document.querySelector('#vdmTitle').textContent === x.name); return n.body; });
const settle = () => pg.waitForTimeout(800);
const setBody = async text => { await pg.evaluate(async t => { const s = window.__vdm.store; const n = s.all().find(x => document.querySelector('#vdmTitle').textContent === x.name); await s.writeBody(n.path, t); }, text); await pg.reload(); await pg.waitForSelector('#vdmPractice').catch(() => {}); };
// a scratch note we control completely
await pg.evaluate(async () => { const s = window.__vdm.store; const n = await s.create('npc', 'Scratch Pad'); window.__scratch = n.path; });
await pg.click('.row >> text=Scratch Pad'); await pg.waitForSelector('#vdmTitle');
const put = async text => { await pg.evaluate(async t => { const s = window.__vdm.store; await s.writeBody(window.__scratch, t); }, text); await pg.evaluate(() => window.__vdm.store.byName('Scratch Pad')); };
const reopen = async () => { await pg.click('.row >> text=Notes').catch(() => {}); await pg.click('.row >> text=Scratch Pad').catch(() => {}); };
const file = () => pg.evaluate(() => window.__vdm.store.note(window.__scratch).body);
const showing = async text => { await put(text); await pg.click('#mode-home'); await pg.click('#mode-notes'); await pg.click('.row >> text=Scratch Pad'); await pg.waitForSelector('.doc'); };
const richText = () => pg.textContent('.rich');
const noSymbols = t => !/(\[!|^>|\*\*|^- |^## |\[\[|\]\])/m.test(t);

// ---- a callout, edited without ever seeing its symbols ----
await showing('Intro line.\n\n> [!quote] Read aloud\n> hey son\n\nAfter.');
await pg.click('.blk-view blockquote'); await pg.waitForSelector('.rich');
check('a callout in edit mode shows its title and words, no symbols', (await pg.textContent('.rich .ctitle')) === 'Read aloud' && (await richText()).includes('hey son') && noSymbols(await richText()), await richText());
check('and it still looks like a callout while you edit', (await pg.locator('.rich blockquote.callout').count()) === 1);
await pg.keyboard.press('Control+End'); await pg.keyboard.type(' again'); await settle();
check('typing in it saves ordinary Markdown', (await file()).includes('> [!quote] Read aloud\n> hey son again'), JSON.stringify(await file()));
await pg.keyboard.press('Enter'); await pg.keyboard.type('second line'); await settle();
check('Enter in a callout starts a new line inside it', (await file()).includes('> hey son again\n> second line'), JSON.stringify(await file()));
await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); await pg.keyboard.type('outside'); await settle();
check('Enter on an empty line leaves the callout', (await file()).includes('> second line\n\noutside') || (await file()).includes('> second line\n\noutside'), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- typing the Markdown habits still works, and the symbols vanish ----
await showing('Plain');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace');
await pg.keyboard.type('- first'); await pg.keyboard.press('Enter'); await pg.keyboard.type('second'); await settle();
check('typing "- " turns the line into a bullet list', (await file()).trim() === '- first\n- second' && (await pg.locator('.rich .k-li').count()) === 2 && noSymbols(await richText()), JSON.stringify(await file()));
await pg.keyboard.press('Tab'); await settle();
check('Tab indents an item', (await file()).trim() === '- first\n  - second', JSON.stringify(await file()));
await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Home'); await pg.keyboard.press('Backspace'); await settle();
check('Backspace at the start of an item turns it back into a paragraph', (await file()).trim() === '- first\nsecond', JSON.stringify(await file()));
await pg.keyboard.press('Escape');
await showing('x');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace');
await pg.keyboard.type('[] buy lamp oil'); await settle();
check('typing "[] " makes a tick box', (await file()).trim() === '- [ ] buy lamp oil' && (await pg.locator('.rich .rm.tk').count()) === 1, JSON.stringify(await file()));
await pg.click('.rich .rm.tk'); await settle();
check('the box can be ticked while editing', (await file()).trim() === '- [x] buy lamp oil', JSON.stringify(await file()));
await pg.keyboard.press('Escape');
await showing('x');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace');
await pg.keyboard.type('## The Chapel'); await settle();
check('typing "## " makes a heading', (await file()).trim() === '## The Chapel' && (await pg.locator('.rich .k-h.h2').count()) === 1 && noSymbols(await richText()), JSON.stringify(await file()));
await pg.keyboard.press('Enter'); await pg.keyboard.type('Cold and dry.'); await settle();
check('Enter at the end of a heading starts a paragraph below it', (await file()).trim() === '## The Chapel\n\nCold and dry.', JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- inline formatting ----
await showing('word');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace');
await pg.keyboard.type('make **this** bold and *this* italic and `that` code'); await settle();
check('typing **bold**, *italic* and `code` formats them, no symbols left on screen', (await file()).trim() === 'make **this** bold and *this* italic and `that` code' && (await pg.locator('.rich strong').count()) === 1 && (await pg.locator('.rich em').count()) === 1 && (await pg.locator('.rich code').count()) === 1 && !(await richText()).includes('*'), JSON.stringify(await file()) + ' | ' + await richText());
await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace'); await pg.keyboard.type('plain words here');
await pg.keyboard.press('Home'); await pg.keyboard.down('Shift'); for (let i = 0; i < 5; i++) await pg.keyboard.press('ArrowRight'); await pg.keyboard.up('Shift');
await pg.keyboard.press(mod() + '+b'); await settle();
check('Ctrl/Cmd+B makes the selection bold', (await file()).trim() === '**plain** words here', JSON.stringify(await file()));
await pg.keyboard.press('Escape');
function mod() { return process.platform === 'darwin' ? 'Meta' : 'Control'; }

// ---- splitting and joining blocks ----
await showing('Alpha beta\n\nGamma');
await pg.click('.blk-view >> text=Alpha beta'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Home'); for (let i = 0; i < 5; i++) await pg.keyboard.press('ArrowRight');
await pg.keyboard.press('Enter'); await settle();
check('Enter in the middle of a paragraph splits it into two', (await file()).trim() === 'Alpha\n\nbeta\n\nGamma', JSON.stringify(await file()));
await pg.keyboard.press('Backspace'); await settle();
check('Backspace at the start of a paragraph joins it to the one above', (await file()).trim() === 'Alpha beta\n\nGamma', JSON.stringify(await file()));
await pg.keyboard.type('X'); await settle();
check('and the caret is where the join was', (await file()).trim() === 'Alpha Xbeta\n\nGamma', JSON.stringify(await file()));
await pg.keyboard.press('ArrowDown'); await pg.keyboard.type('Y'); await settle();
check('the arrow keys move from block to block', (await file()).includes('YGamma') || (await file()).includes('GammaY') || /Y/.test((await file()).split('\n\n')[1] || ''), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- links ----
await showing('Met ');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+End'); await pg.keyboard.type('@cal'); await pg.waitForSelector('.menu-i'); await pg.keyboard.press('Enter'); await pg.keyboard.type('today.'); await settle();
check('a link is a single chip on the page and [[...]] in the file', (await pg.locator('.rich a.wl').count()) === 1 && (await file()).includes('Met [[Brother Calder]] today.') && noSymbols(await richText()), JSON.stringify(await file()));
for (let i = 0; i < 7; i++) await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('Backspace'); await settle();
check('one Backspace removes the whole link', !(await file()).includes('[['), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- code and tables have their own editors; what is left (raw HTML and the like) stays plain text ----
await showing('```\ncode here\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n<div class="x">raw html</div>');
await pg.click('.blk-view pre'); await pg.waitForSelector('.code-edit');
check('a code block is edited in a code box (nothing is lost)', (await pg.inputValue('.code-ta')) === 'code here');
await pg.keyboard.press('Escape'); await pg.click('.blk-view table'); await pg.waitForSelector('.tbl-edit');
check('a table is edited as a grid', (await pg.locator('.tbl-edit .tc').count()) === 4);
await pg.keyboard.press('Escape'); await pg.click('.blk-view >> text=raw html'); await pg.waitForSelector('.blk-ta');
check('raw HTML is still edited as plain text', (await pg.inputValue('.blk-ta')).includes('<div class="x">'));
await pg.keyboard.press('Escape');
check('opening a code box and a table and leaving them changes nothing in the file', (await file()).includes('```\ncode here\n```') && (await file()).includes('| a | b |\n| - | - |'), JSON.stringify(await file()));

// ---- an untouched block is saved exactly as it was ----
const original = '# Title\n\n- **Secret:** the key is under the mat\n  - [ ] nested [[Old Tam]]\n\n> [!warning] MUST HAPPEN\n> - [ ] the bell rings\n\nTrailing paragraph with a [link](https://example.com).';
await showing(original);
await pg.click('.blk-view >> text=Trailing paragraph'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+End'); await pg.keyboard.type(' More.'); await settle();
check('editing one block leaves every other block exactly as written', (await file()).trim() === original + ' More.', JSON.stringify(await file()));
await pg.keyboard.press('Escape');
await pg.click('.blk-view blockquote'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Escape'); await settle();
check('opening a block and leaving it without typing changes nothing', (await file()).trim() === original + ' More.');

// ---- paste ----
await showing('Start');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+End');
await pg.evaluate(() => { const rt = document.querySelector('.rich .rt'); const dt = new DataTransfer(); dt.setData('text/plain', ' one\n\n## Two\n\n- a\n- b'); rt.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
await settle();
check('pasting several paragraphs makes real blocks, formatting and all', (await file()).trim() === 'Start one\n\n## Two\n\n- a\n- b', JSON.stringify(await file()));

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const ok = results.every(Boolean); console.log(ok ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length);
process.exit(ok ? 0 : 1);
