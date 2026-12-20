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


// ---- a table is a grid ----
await showing('Intro.\n\n| Name | HP |\n| --- | --: |\n| Old Tam | 4 |\n\nAfter.');
check('a table shows as a table when you are not editing it', (await pg.locator('.blk-view table').count()) === 1);
await pg.click('.blk-view td >> text=Old Tam'); await pg.waitForSelector('.tbl-edit');
check('clicking a cell opens the table as a grid with that cell ready', (await pg.locator('.tbl-edit .tc').count()) === 4 && (await pg.evaluate(() => document.activeElement.textContent)) === 'Old Tam', await pg.evaluate(() => document.activeElement.className + document.activeElement.textContent));
check('no pipes or dashes show while editing', !/[|]|---/.test(await pg.textContent('.tbl-edit table')));
await pg.keyboard.press('End'); await pg.keyboard.type(' Jr'); await settle();
check('typing in a cell saves the Markdown table', (await file()).includes('| Old Tam Jr | 4  |') || /\| Old Tam Jr\s+\| 4\s+\|/.test(await file()), JSON.stringify(await file()));
await pg.keyboard.press('Tab'); await pg.keyboard.press('Control+a').catch(() => {}); await pg.keyboard.type('9'); await pg.keyboard.press('Tab'); await pg.keyboard.type('Bram'); await pg.keyboard.press('Tab'); await pg.keyboard.type('44'); await settle();
check('Tab moves along, and past the last cell it makes a new row', /\| Bram\s+\| 44\s+\|/.test(await file()) && (await pg.locator('.tbl-edit tbody tr').count()) === 2, JSON.stringify(await file()));
check('the right-hand column keeps its alignment', /--:\s*\|/.test((await file()).split('\n').find(l => l.includes('---')) || ''), JSON.stringify(await file()));
await pg.click('#tblAddCol'); await settle();
check('the Column button adds a column', (await pg.locator('.tbl-edit thead th').count()) === 3 && /\|\s*\|\s*$/m.test(await file()), JSON.stringify(await file()));
await pg.click('#tblDelCol'); await pg.click('#tblDelRow'); await settle();
check('and the minus buttons take a column and a row away again', (await pg.locator('.tbl-edit thead th').count()) === 2 && (await pg.locator('.tbl-edit tbody tr').count()) === 1, await file());
await pg.keyboard.press('Escape'); await settle();
check('leaving it shows the table again, the rest of the note untouched', (await file()).startsWith('Intro.\n\n| Name') && (await file()).trim().endsWith('After.'), JSON.stringify(await file()));
await pg.click('.blk-view td >> nth=0'); await pg.waitForSelector('.tbl-edit'); await pg.click('#tblDrop'); await settle();
check('Delete table removes it', !(await file()).includes('|') && (await file()).includes('Intro.') && (await file()).includes('After.'), JSON.stringify(await file()));

// ---- a new table from the slash menu ----
await showing('First.\n\n/');
await pg.click('.blk-view >> text=/'); await pg.waitForSelector('.rich'); await pg.keyboard.press('End');
await pg.keyboard.type('tab'); await pg.waitForSelector('.menu'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.tbl-edit');
check('/table makes a table and puts you in its first cell', (await pg.locator('.tbl-edit .tc').count()) === 9 && (await pg.evaluate(() => document.activeElement.className)) === 'tc', await pg.evaluate(() => document.activeElement.className));
await pg.keyboard.type('Item'); await pg.keyboard.press('Enter'); await pg.keyboard.type('sword'); await settle();
check('Enter moves down a row', /\| Item\s+\|/.test(await file()) && /\| sword\s+\|/.test(await file()), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- a code box ----
await showing('Before.\n\n```js\nlet a = 1;\n\nlet b = 2;\n```\n\nAfter.');
check('a code block shows as code', (await pg.locator('.blk-view pre code').count()) === 1);
await pg.click('.blk-view pre'); await pg.waitForSelector('.code-edit');
check('editing it shows a code box with the language beside it and no fences', (await pg.inputValue('.code-lang')) === 'js' && !(await pg.inputValue('.code-ta')).includes('```') && (await pg.inputValue('.code-ta')) === 'let a = 1;\n\nlet b = 2;');
await pg.click('.code-ta'); await pg.keyboard.press('Control+End'); await pg.keyboard.press('Enter'); await pg.keyboard.press('Tab'); await pg.keyboard.type('x();'); await settle();
check('typing in the box (Tab is two spaces) saves the fenced block', (await file()).includes('```js\nlet a = 1;\n\nlet b = 2;\n  x();\n```'), JSON.stringify(await file()));
await pg.fill('.code-lang', 'python'); await settle();
check('changing the language changes the fence line', (await file()).includes('```python\n'), JSON.stringify(await file()));
await pg.fill('.code-ta', 'a\n```\nb'); await settle();
check('code that contains a fence gets a longer one', (await file()).includes('````python\na\n```\nb\n````'), JSON.stringify(await file()));
await pg.keyboard.press('Escape');
await showing('Start.');
await pg.click('.blk-view'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+End'); await pg.keyboard.press('Enter'); await pg.keyboard.type('```py'); await pg.keyboard.press('Enter');
await pg.waitForSelector('.code-edit', { timeout: 3000 }).catch(() => {});
check('typing ``` and Enter opens a code box', (await pg.locator('.code-edit').count()) === 1 && (await pg.inputValue('.code-lang')) === 'py', await file());
await pg.keyboard.type('print(1)'); await settle();
check('and what you type goes in it', (await file()).includes('```py\nprint(1)\n```'), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- a quote inside a quote ----
await showing('> outer line\n> > inner line\n> back out');
await pg.click('.blk-view blockquote'); await pg.waitForSelector('.rich');
check('a nested quote edits as a page, the inner line set in a step', (await pg.locator('.rich .rl.qn').count()) === 1 && noSymbols(await richText()), await richText());
await pg.click('.rich .rt >> nth=2'); await pg.keyboard.press('Home'); await pg.keyboard.press('Tab'); await settle();
check('Tab on a line in a quote puts it one level deeper', (await file()).includes('> > back out'), JSON.stringify(await file()));
await pg.keyboard.press('Shift+Tab'); await settle();
check('and Shift+Tab brings it back', (await file()).includes('> back out') && !(await file()).includes('> > back out'), JSON.stringify(await file()));
await pg.keyboard.press('Escape');

// ---- footnotes ----
await showing('A claim.[^1] And another.[^note]\n\n[^1]: The first source.\n[^note]: **Bold** source.');
check('footnote marks show as small raised numbers', (await pg.locator('.blk-view sup.fnref').count()) >= 3, await pg.innerHTML('.doc'));
await pg.click('.blk-view >> nth=0'); await pg.waitForSelector('.rich'); await pg.keyboard.press('Control+End'); await pg.keyboard.type(' More.'); await settle();
check('editing a line with footnote marks keeps them as marks, not escaped text', (await file()).includes('A claim.[^1] And another.[^note] More.') && !(await file()).includes('\\['), JSON.stringify(await file()));
await pg.keyboard.press('Escape');
await pg.click('.blk-view >> nth=1'); await pg.waitForSelector('.rich');
check('footnote text edits as a page with its number in front', (await pg.locator('.rich .k-fn').count()) === 2 && (await pg.textContent('.rich .fnm >> nth=0')) === '1', await richText());
await pg.keyboard.press('Control+End'); await pg.keyboard.type(' Added'); await settle();
check('typing in a footnote saves it back in place', (await file()).includes('[^note]: **Bold** source. Added'), JSON.stringify(await file()));
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const all = results.every(Boolean); console.log(all ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length); process.exit(all ? 0 : 1);
