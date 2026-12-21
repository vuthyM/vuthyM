/* The motion layer: one switch (Effects: Full, Subtle or Off), and the pieces that are not plain CSS.
   - level: kept in this browser. First time: Off if the system asks for less motion, otherwise Full. The page carries it as <html data-fx="..."> and the stylesheet does the rest.
   - startEmbers: a faint layer of sparks drifting up behind the page (a canvas, a few dozen sprites, paused when the tab is hidden or Effects is Off)
   - startLight: a soft gold glow that follows the mouse (moved with a transform only)
   - startParallax: the background leans a few pixels away from the mouse
   - settle: the parts of a page rise into place one after another
   Nothing here touches your notes. */
const KEY = 'vdm:fx';
const LEVELS = ['full', 'subtle', 'off'];
const reduced = () => { try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const lsGet = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
const lsSet = v => { try { localStorage.setItem(KEY, v); } catch (e) { /* storage off */ } };

let level = LEVELS.includes(lsGet()) ? lsGet() : (reduced() ? 'off' : 'full');
const subs = new Set();
/* the page is moving: ambient motion (see the slide rules in styles.css) holds still, so the move gets every frame */
export const busy = () => {};
const apply = () => { if (typeof document !== 'undefined') document.documentElement.setAttribute('data-fx', level); };
apply();

export const fxLevel = () => level;
export const fxOn = () => level !== 'off';
export const fxFull = () => level === 'full';
export const fxChosen = () => LEVELS.includes(lsGet());
export function setFx(v) { if (!LEVELS.includes(v)) return; level = v; lsSet(v); apply(); subs.forEach(f => { try { f(v); } catch (e) { /* ignore */ } }); }
export const onFx = f => { subs.add(f); return () => subs.delete(f); };

/* ---------- embers ----------
   About thirty tiny glows, each one a plain element with one CSS animation (rise, sway and fade). The browser's compositor runs them on its own:
   no script runs per frame, nothing is redrawn, and they hold still while a page slides. Subtle shows fewer; Off hides them (see styles.css). */
export function startEmbers(box) {
  if (!box || box.childNodes.length) return () => {};
  const frag = document.createDocumentFragment(), N = 30;
  for (let i = 0; i < N; i++) {
    const e = document.createElement('i'), s = 8 + Math.random() * 14;
    e.className = 'ember sw' + (i % 3);
    e.style.cssText = '--x:' + (Math.random() * 100).toFixed(1) + '%;--s:' + s.toFixed(0) + 'px;--d:' + (10 + Math.random() * 10).toFixed(1) + 's;--dl:-' + (Math.random() * 20).toFixed(1) + 's;--h:' + (26 + Math.random() * 20).toFixed(0);
    frag.appendChild(e);
  }
  box.appendChild(frag);
  return () => { box.textContent = ''; };
}

/* ---------- cursor light and background lean ---------- */
export function startLight(el, bg) {
  let tx = 0, ty = 0, x = 0, y = 0, px = 0, py = 0, tpx = 0, tpy = 0, raf = 0, seen = false;
  const step = () => {
    raf = 0;
    x += (tx - x) * .32; y += (ty - y) * .32;
    if (level === 'full') { px += (tpx - px) * .06; py += (tpy - py) * .06; } else { px *= .9; py *= .9; }
    if (el) el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    if (bg) bg.style.translate = px.toFixed(2) + 'px ' + py.toFixed(2) + 'px';
    if (Math.abs(tx - x) > .4 || Math.abs(ty - y) > .4 || Math.abs(tpx - px) > .05 || Math.abs(tpy - py) > .05 || (level !== 'full' && (Math.abs(px) > .05 || Math.abs(py) > .05))) raf = requestAnimationFrame(step);
  };
  const move = e => {
    if (e.pointerType === 'touch' || level === 'off') return;
    tx = e.clientX; ty = e.clientY; tpx = -(e.clientX / innerWidth - .5) * 26; tpy = -(e.clientY / innerHeight - .5) * 18;
    if (!seen) { seen = true; x = tx; y = ty; if (el) el.dataset.on = '1'; }
    if (!raf) raf = requestAnimationFrame(step);
  };
  const out = () => { seen = false; if (el) delete el.dataset.on; tpx = tpy = 0; if (!raf) raf = requestAnimationFrame(step); };
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('mouseleave', out);
  const un = onFx(() => { if (level === 'off') out(); });
  return () => { window.removeEventListener('pointermove', move); document.documentElement.removeEventListener('mouseleave', out); un(); if (raf) cancelAnimationFrame(raf); };
}

/* ---------- a page settles in ---------- */
const PARTS = '.sheet > .titlerow, .sheet > h1, .sheet > .props, .sheet .doc > .blk, .sheet > .back, .home > *, .wpage > *, .wbody > *, .pad-bar, .bench > .panel';
let settleTimer = 0;
export function settle() {
  try {
    const frame = document.querySelector('.frame'); if (!frame) return;
    clearTimeout(settleTimer);
    if (level === 'off') { delete frame.dataset.settle; return; }
    let i = 0;
    for (const el of frame.querySelectorAll(PARTS)) { if (el.closest('.ghost')) continue; el.style.setProperty('--i', String(Math.min(i++, 12))); }
    frame.dataset.settle = frame.dataset.settle === '1' ? '2' : '1';   // two names for the same motion: switching names restarts it with no forced layout
    settleTimer = setTimeout(() => { delete frame.dataset.settle; }, 1700);
  } catch (e) { /* ignore */ }
}

/* a one-shot Web Animation on an element, skipped when Effects is Off */
export function pulse(el, frames, opts) {
  if (!el || level === 'off' || !el.animate) return null;
  try { return el.animate(frames, opts); } catch (e) { return null; }
}

/* a burst of gold sparks from the middle of an element (a natural 20) */
export function sparks(host, n = 14) {
  if (!host || level === 'off' || !host.animate) return;
  const k = level === 'subtle' ? Math.ceil(n / 3) : n, r = host.getBoundingClientRect();
  for (let i = 0; i < k; i++) {
    const s = document.createElement('span'); s.className = 'spark'; s.style.left = (r.width / 2 - 3) + 'px'; s.style.top = (r.height / 2 - 3) + 'px'; host.appendChild(s);
    const a = Math.random() * 6.283, d = 30 + Math.random() * 46;
    const an = s.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * d + 'px,' + (Math.sin(a) * d - 14) + 'px) scale(.2)', opacity: 0 }], { duration: 650 + Math.random() * 450, easing: 'cubic-bezier(.1,.7,.3,1)' });
    an.onfinish = () => s.remove();
  }
  const ring = document.createElement('span'); ring.className = 'ring'; host.appendChild(ring);
  ring.animate([{ opacity: .9, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(2.4)' }], { duration: 750, easing: 'ease-out' }).onfinish = () => ring.remove();
}

/* a hit or a heal on a combat card: a red (or green) flash, a number that floats up, and a shake when it is a big one */
export function hpFx(host, delta, max) {
  if (!host || !delta || level === 'off') return;
  const card = host.closest('.cc, .mem') || host, hurt = delta < 0;
  const col = hurt ? '238,100,70' : '111,196,161';
  pulse(card, [{ boxShadow: 'inset 0 0 0 2px rgba(' + col + ',.9), inset 0 0 30px rgba(' + col + ',.45)' }, { boxShadow: 'inset 0 0 0 0 rgba(' + col + ',0)' }], { duration: 600, easing: 'ease-out' });
  if (hurt && level === 'full' && max && -delta >= max * .25) pulse(card, [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }], { duration: 420 });
  if (!card.animate) return;
  const f = document.createElement('span'); f.className = 'hpfloat ' + (hurt ? 'dmg' : 'heal'); f.textContent = (hurt ? '\u2212' : '+') + Math.abs(delta); f.setAttribute('aria-hidden', 'true');
  card.appendChild(f);
  const a = f.animate([{ opacity: 0, transform: 'translateY(6px) scale(.8)' }, { opacity: 1, transform: 'translateY(0) scale(1.1)', offset: .15 }, { opacity: 0, transform: 'translateY(-26px) scale(1)' }], { duration: 1000, easing: 'ease-out' });
  a.onfinish = () => f.remove();
  setTimeout(() => { if (f.parentNode) f.remove(); }, 1300);
}
