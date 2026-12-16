/* Hostile text in a note (a pasted web page, a shared note, a player's handout) must never run anything when it is shown. */
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import path from 'node:path'; import url from 'node:url';
const { chromium } = createRequire('/home/user/vuthyM/dmforge-v2/test/x.js')('playwright');
const here = path.dirname(url.fileURLToPath(import.meta.url));
const res = await build({ stdin: { contents: "import { renderBlock } from './src/lib/render.js'; window.renderBlock = renderBlock;", resolveDir: path.join(here, '..'), loader: 'js' }, bundle: true, write: false, format: 'iife', nodePaths: [path.join(here, '../../dmforge-v2/node_modules')], logLevel: 'silent' });
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d ? '  -> ' + d : '')); };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => { errs.push('DIALOG ' + d.message()); d.dismiss(); });
await pg.setContent('<body><div id="o"></div></body>'); await pg.addScriptTag({ content: res.outputFiles[0].text });
const EVIL = [
  '<script>window.__x=1</script>', '<img src=x onerror="window.__x=1">', '<svg onload="window.__x=1"></svg>', '<a href="javascript:window.__x=1">click</a>', '[click](javascript:window.__x=1)',
  '[click](JaVaScRiPt:window.__x=1)', '[click](&#106;avascript:window.__x=1)', '<iframe src="javascript:window.__x=1"></iframe>', '<iframe srcdoc="<script>parent.__x=1</script>"></iframe>',
  '<object data="javascript:window.__x=1"></object>', '<embed src="javascript:window.__x=1">', '<form action="javascript:window.__x=1"><button>x</button></form>', '<math><mtext><style><img src=x onerror=window.__x=1></style></mtext></math>',
  '[[Name" onmouseover="window.__x=1]]', '[[<img src=x onerror=window.__x=1>]]', '[[a|<img src=x onerror=window.__x=1>]]', '> [!danger]- <img src=x onerror=window.__x=1>\n> body', '> [!<script>window.__x=1</script>]\n> x',
  '- [ ] <img src=x onerror=window.__x=1>', '<input type="checkbox" onclick="window.__x=1">', '<style>body{display:none}</style>', '<meta http-equiv="refresh" content="0;url=javascript:window.__x=1">',
  '<base href="//evil.example/">', '<link rel="stylesheet" href="//evil.example/x.css">', '![x](javascript:window.__x=1)', '![x](x" onerror="window.__x=1)', '<details open ontoggle="window.__x=1">x</details>',
  '<a href="data:text/html;base64,PHNjcmlwdD53aW5kb3cuX194PTE8L3NjcmlwdD4=">x</a>', '`<script>`', '```html\n<script>window.__x=1</script>\n```', '<div style="background:url(javascript:window.__x=1)">x</div>', '\u0000<script>window.__x=1</script>',
];
for (const e of EVIL) {
  const r = await pg.evaluate(t => { window.__x = 0; const o = document.getElementById('o'); o.innerHTML = window.renderBlock(t, n => n === 'Old Tam'); const bad = [...o.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => /^on/i.test(a.name) || (/^(href|src|action|data|formaction|srcdoc)$/i.test(a.name) && /^\s*(javascript|data):/i.test(a.value))).map(a => el.tagName + '[' + a.name + ']')); const tags = [...o.querySelectorAll('script,iframe,object,embed,form,style,meta,base,link,svg,math')].map(x => x.tagName); return { bad, tags, x: window.__x, html: o.innerHTML.slice(0, 200) }; }, e);
  check('nothing runs: ' + JSON.stringify(e).slice(0, 70), r.x === 0 && !r.bad.length && !r.tags.length, JSON.stringify(r));
  await pg.waitForTimeout(5);
}
check('after all of it, nothing ever ran', (await pg.evaluate(() => window.__x)) === 0 && !errs.length, errs.join(' | '));
// ordinary notes still look right
const ok = await pg.evaluate(() => { const r = t => { const o = document.createElement('div'); o.innerHTML = window.renderBlock(t, n => n === 'Old Tam'); return o; };
  const a = r('Met [[Old Tam]] and [[Nobody|someone]].'); const l = [...a.querySelectorAll('a.wl')]; const c = r('- [ ] one\n- [x] two'); const co = r('> [!danger]- Encounter: Goblins\n> 4 goblins');
  return { links: l.map(x => x.dataset.wl + ':' + x.className + ':' + x.textContent), boxes: [...c.querySelectorAll('input[type=checkbox]')].map(x => x.checked + ':' + x.dataset.ti + ':' + x.disabled), callout: co.querySelector('blockquote.callout.c-danger .ctitle')?.textContent, ext: r('[x](https://example.com)').innerHTML }; });
check('a web link opens in its own tab', /target="_blank"/.test(ok.ext) && /noopener/.test(ok.ext), ok.ext);
check('wiki links, tick boxes and callouts still work', ok.links.length === 2 && ok.links[0] === 'Old Tam:wl:Old Tam' && ok.links[1] === 'Nobody:wl miss:someone' && ok.boxes.join() === 'false:0:false,true:1:false' && /Encounter: Goblins/.test(ok.callout || ''), JSON.stringify(ok));
await b.close();
const all = results.every(Boolean); console.log(all ? 'ALL PASS ' : 'FAILURES ', results.filter(Boolean).length + '/' + results.length); process.exit(all ? 0 : 1);
