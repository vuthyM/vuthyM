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
const apply = () => { if (typeof document !== 'undefined') document.documentElement.setAttribute('data-fx', level); };
apply();

export const fxLevel = () => level;
export const fxOn = () => level !== 'off';
export const fxFull = () => level === 'full';
export const fxChosen = () => LEVELS.includes(lsGet());
export function setFx(v) { if (!LEVELS.includes(v)) return; level = v; lsSet(v); apply(); subs.forEach(f => { try { f(v); } catch (e) { /* ignore */ } }); }
export const onFx = f => { subs.add(f); return () => subs.delete(f); };

/* ---------- embers ---------- */
function sprite(hue) {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'), r = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  r.addColorStop(0, 'hsla(' + hue + ',100%,78%,1)'); r.addColorStop(.22, 'hsla(' + hue + ',100%,62%,.55)'); r.addColorStop(.6, 'hsla(' + (hue - 8) + ',100%,50%,.12)'); r.addColorStop(1, 'hsla(20,100%,45%,0)');
  g.fillStyle = r; g.fillRect(0, 0, 48, 48);
  return c;
}

export function startEmbers(canvas) {
  if (!canvas || !canvas.getContext) return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const sprites = [26, 34, 44].map(sprite);
  let W = 0, H = 0, dpr = 1, ps = [], raf = 0, last = 0, alive = true;
  /* the sparks are soft glows, so the canvas is drawn at half size and stretched by the page: a quarter of the pixels to fill */
  const size = () => { dpr = .5; W = canvas.width = Math.max(1, Math.round(innerWidth * dpr)); H = canvas.height = Math.max(1, Math.round(innerHeight * dpr)); };
  const want = () => { if (level === 'off') return 0; const n = Math.max(14, Math.min(40, Math.round(innerWidth * innerHeight / 60000))); return level === 'subtle' ? Math.round(n * .45) : n; };
  const spawn = first => ({ x: Math.random() * W, y: first ? Math.random() * H : H + 12 * dpr, s: (3 + Math.random() * 7) * dpr, vy: (10 + Math.random() * 24) * dpr, sw: Math.random() * 6.28, sp: .35 + Math.random() * 1, amp: (5 + Math.random() * 14) * dpr, life: first ? Math.random() * 6 : 0, max: 6 + Math.random() * 8, k: (Math.random() * 3) | 0, ph: Math.random() * 6.28 });
  const frame = t => {
    raf = 0; if (!alive) return;
    const dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
    ctx.clearRect(0, 0, W, H);
    const n = want();
    while (ps.length < n) ps.push(spawn(ps.length < n * .8));
    ctx.globalCompositeOperation = 'lighter';
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.life += dt; p.y -= p.vy * dt; p.sw += p.sp * dt; p.x += Math.sin(p.sw) * p.amp * dt;
      const a = Math.sin(Math.PI * Math.min(1, p.life / p.max));
      if (p.life > p.max || p.y < -20 * dpr) { if (ps.length > n) { ps.splice(i, 1); continue; } ps[i] = spawn(false); continue; }
      if (ps.length > n && a < .03) { ps.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(.9, a * (.7 + .3 * Math.sin(p.life * 9 + p.ph)));
      ctx.drawImage(sprites[p.k], p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
    }
    ctx.globalAlpha = 1;
    if (level !== 'off' || ps.length) go();
  };
  function go() { if (!raf && alive && !document.hidden) raf = requestAnimationFrame(frame); }
  const stopFrame = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  const vis = () => { if (document.hidden) stopFrame(); else { last = performance.now(); go(); } };
  const lvl = () => { if (level === 'off') { ps = []; ctx.clearRect(0, 0, W, H); stopFrame(); } else go(); };
  size(); window.addEventListener('resize', size); document.addEventListener('visibilitychange', vis);
  const un = onFx(lvl);
  if (level !== 'off') go();
  return () => { alive = false; stopFrame(); window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); un(); };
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
    delete frame.dataset.settle;
    if (level === 'off') return;
    let i = 0;
    for (const el of frame.querySelectorAll(PARTS)) { if (el.closest('.ghost')) continue; el.style.setProperty('--i', String(Math.min(i++, 12))); }
    void frame.offsetWidth;
    frame.dataset.settle = '1';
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
