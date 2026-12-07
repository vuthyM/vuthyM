/* Preload for the browser tests: --import this file. The sidebar folds its groups (one open at a time), so Playwright
   would find most nav buttons "not visible". Tests that are not about folding keep every group open. */
import { createRequire } from 'node:module';
import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
let other = null; try { other = createRequire(path.join(here, 'x.js'))('playwright').chromium; } catch {}
const CSS = '.nav-items[hidden]{display:block !important}';
/* DMF_SHELL=cockpit runs the same suites against the Cockpit layout (the mode bar instead of the sidebar). The only help given is what a
   person would do: a page that is inside Plan, World or Library is reached by opening that mode first. Suites about the sidebar itself
   (folding groups, dragging favourites, auto-hide) are Classic-only and are listed in test/chain.sh. */
const COCKPIT = process.env.DMF_SHELL === 'cockpit';
const NAVSEL = /(^|[ ,])(#nav[A-Za-z]+|#manageCats|#appVersion|\.nav-btn)/;
/* a sidebar button is, in the Cockpit, a mode button or a page tab; its labels differ in two places (Overview is Today, Combat is Fight) */
const LABEL = { Combat: 'Fight', Overview: 'Today' };
const tr = sel => (COCKPIT && typeof sel === 'string' && sel.includes('.nav-btn') && !sel.includes('.ck-tab')
  ? sel.replace(/\.nav-btn(?![-\w])/g, ':is(.nav-btn, .ck-mode, .ck-tab)').replace(/has-text\((['"])(Combat|Overview)\1\)/g, (m, q, w) => 'has-text(' + q + LABEL[w] + q + ')') : sel);
for (const cr of [other]) if (cr) { const launch = cr.launch.bind(cr);
 cr.launch = async (...a) => {
  const b = await launch(...a);
  const nc = b.newContext.bind(b);
  b.newContext = async (...x) => {
    const c = await nc(...x);
    await c.addInitScript(() => { try { localStorage.setItem('dmforge:sp-cast', '1'); localStorage.setItem('dmforge:combat-rows', 'all'); if (!localStorage.getItem('dmforge:settings')) localStorage.setItem('dmforge:settings', '{"palette":"classic"}'); } catch (e) { /* storage unavailable */ } });
    await c.addInitScript(css => { if (window.__keepNavOpen) return; window.__keepNavOpen = 1; const add = () => { const st = document.createElement('style'); st.textContent = css; document.documentElement.appendChild(st); }; document.documentElement ? add() : document.addEventListener('DOMContentLoaded', add); }, CSS);
    if (COCKPIT) await c.addInitScript(() => { window.__DMF_SHELL__ = 'cockpit'; });
    const np = c.newPage.bind(c);
    c.newPage = async (...y) => {
      const pg = await np(...y);
      if (COCKPIT) for (const m of ['locator', 'textContent', 'innerText', 'isVisible', 'isChecked', 'isEnabled', 'getAttribute', 'hover', 'waitForSelector', '$', '$$', '$eval', '$$eval']) { const f = pg[m].bind(pg); pg[m] = (sel, ...r) => f(tr(sel), ...r); }
      const click = pg.click.bind(pg);
      const wait = pg.waitForSelector.bind(pg);
      const MENU = /^#(suggestLinks|existingLinks|addLink|pinNote|renameBtn|reformatBtn|moveBtn|askClaudeBtn|graphBtn|newTabBtn|addTemplateBtn|editTemplateBtn|deleteBtn)$/;
      pg.waitForSelector = (sel, o) => (typeof sel === 'string' && MENU.test(sel) && !(o && o.state) ? wait(sel, { ...o, state: 'attached' }) : wait(sel, o));;
      // items of a closed menu are in the page but hidden: press them directly, as someone who has opened the menu would
      pg.click = async (sel, o) => {
        if (COCKPIT && typeof sel === 'string' && NAVSEL.test(sel) && await pg.evaluate(() => !!document.querySelector('.ck-top')).catch(() => false)) {
          sel = tr(sel);
          const seen = async () => { try { return await pg.locator(sel).first().isVisible({ timeout: 0 }); } catch (e) { return false; } };
          if (/^#appVersion/.test(sel) && !(await seen())) { await click('#campMenuBtn'); await pg.waitForTimeout(100); }      // the version is in the campaign menu
          else if (!(await seen())) {                                                       // a page inside Plan, World or Library: open its mode first, as a person would
            const mode = await pg.locator(sel).first().evaluate(e => { const r = e.closest('.ck-sub-row'); return r ? r.dataset.mode : ''; }, null, { timeout: 2000 }).catch(() => '');
            if (mode) { await click('#mode' + mode[0].toUpperCase() + mode.slice(1)); await pg.waitForTimeout(150); if (!(await seen())) return; }    // a prompt (leave an edit) can answer the first click: the person would deal with it before going on
          }
        }
        // a narrow window keeps the sidebar in a drawer: open it for someone reaching for a nav button
        if (typeof sel === 'string' && /^(\.nav-btn|#nav|#camp|#manageCats)/.test(sel)) {
          const need = await pg.evaluate(() => { const d = document.querySelector('#drawerBtn'); return !!d && d.offsetParent !== null && !document.querySelector('.drawer-open'); }).catch(() => false);
          if (need) { await click('#drawerBtn'); await pg.waitForTimeout(250); }
        }
        if (typeof sel === 'string' && !/^text=|>>/.test(sel)) {
          const hid = await pg.evaluate(q => { const e = document.querySelector(q); return !!e && e.offsetParent === null && !!e.closest('.popmenu-pop'); }, sel).catch(() => false);
          if (hid) return pg.evaluate(q => document.querySelector(q).click(), sel);
        }
        return click(sel, o);
      };
      return pg;
    };
    return c;
  };
  return b;
};
}
