import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { fxOn } from './fx.js';

/* The bar along the bottom. At rest it shrinks to the icons (the page you are on keeps its name); it springs open when the mouse is over it, when a key moves you
   between pages (the left and right arrow keys), or when you tap it on a touch screen. On a narrow screen there is no room for the names, so there a tap goes straight to the page. Reduced motion: it opens and closes with no movement. */
const typing = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!(t.closest && t.closest('[role=slider],[role=tab],[role=listbox],[role=menu],[role=radiogroup],[role=tree]')));   // places where the arrows already mean something
const REST_MS = 2200;

export function Dock({ modes, mode, go, hint }) {
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState('');
  const t = useRef(0), over = useRef(false), last = useRef({ mode, go, modes }), kind = useRef('mouse');
  last.current = { mode, go, modes };
  const rest = (ms = REST_MS) => { clearTimeout(t.current); t.current = setTimeout(() => { if (!over.current && !(root.current && root.current.contains(document.activeElement) && document.activeElement.matches(':focus-visible'))) setOpen(false); }, ms); };
  const wake = ms => { setOpen(true); rest(ms); };
  const root = useRef(), ind = useRef(), sp = useRef({ x: 0, w: 0, vx: 0, vw: 0, raf: 0, until: 0, last: 0, init: false, glue: true }), prevMode = useRef(mode);
  /* the highlight is a spring that chases the page you are on, also while the bar opens and closes under it */
  const tick = now => {
    const s = sp.current, nav = root.current, el = ind.current; s.raf = 0;
    const on = nav && nav.querySelector('button.on'); if (!on || !el) return;
    const dt = Math.min(.034, Math.max(.001, (now - (s.last || now)) / 1000)); s.last = now;
    const tx = on.offsetLeft, tw = on.offsetWidth;
    if (!fxOn() || !s.init || s.glue || s.small) { s.x = tx; s.w = tw; s.vx = s.vw = 0; s.init = true; }
    else { s.vx += (420 * (tx - s.x) - 34 * s.vx) * dt; s.x += s.vx * dt; s.vw += (520 * (tw - s.w) - 40 * s.vw) * dt; s.w += s.vw * dt; }   // a little under critical damping: it glides and settles, no wobble
    el.style.width = Math.max(0, s.w).toFixed(1) + 'px'; el.style.transform = 'translateX(' + s.x.toFixed(1) + 'px)';
    nav.setAttribute('data-ready', '1');
    if (now < s.until || Math.abs(tx - s.x) > .3 || Math.abs(tw - s.w) > .3 || Math.abs(s.vx) > 2 || Math.abs(s.vw) > 2) s.raf = requestAnimationFrame(tick);
  };
  const follow = (ms = 800) => { const s = sp.current; s.until = performance.now() + ms; s.last = 0; if (!s.raf) s.raf = requestAnimationFrame(tick); };
  useEffect(() => { const changed = prevMode.current !== mode; prevMode.current = mode; sp.current.glue = !changed; follow(650); }, [mode, open]);   // changing page: glide. Only the bar opening or folding: stay glued to the button (its labels are moving, so chasing them would lag)
  useLayoutEffect(() => {                                       // on a map the bar is only the Maps button: the highlight is on it from the first picture, and on its place again when the whole bar is back
    const s = sp.current, small = !!root.current.closest('.inmap'); if (!small && !s.small) return;
    if (small !== s.small) { s.small = small; s.glue = true; } cancelAnimationFrame(s.raf); s.raf = 0; s.last = 0; s.until = performance.now() + 650; tick(performance.now());
  });
  useEffect(() => { const r = () => follow(300); window.addEventListener('resize', r); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => follow(300)); return () => { window.removeEventListener('resize', r); cancelAnimationFrame(sp.current.raf); sp.current.raf = 0; }; }, []);
  useEffect(() => {
    const k = e => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat) return;
      const key = e.key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
      if (typing(e.target) || document.querySelector('.modal-bg, .ps, .qf')) return;
      const { mode: m, go: g, modes: ms } = last.current;
      const i = ms.findIndex(x => x[0] === m), step = key === 'ArrowLeft' ? -1 : 1, j = (i + step + ms.length) % ms.length;   // past either end it wraps round to the other
      e.preventDefault(); wake();
      if (j === i) { setBump(key === 'ArrowLeft' ? 'l' : 'r'); setTimeout(() => setBump(''), 260); return; }
      g(ms[j][0], undefined, step);
    };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); clearTimeout(t.current); };
  }, []);
  return (<>
    <div class="proom" aria-hidden="true">{modes.map(([m, l, ico]) => <b key={m}><Icon name={ico} /><span>{l}</span></b>)}<i>{modes.map(([m, l]) => <span key={m}>{l}</span>)}</i></div>
    <nav ref={root} class={'pill' + (open ? ' open' : '') + (bump ? ' bump-' + bump : '')} aria-label="Where to work"
      onPointerDown={e => { kind.current = e.pointerType || 'mouse'; }}
      onClickCapture={e => { if (!open && kind.current === 'touch' && (getComputedStyle(root.current).getPropertyValue('--names').trim() === '1' || root.current.closest('.inmap'))) { e.preventDefault(); e.stopPropagation(); wake(3200); } }}
      onPointerEnter={e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { over.current = true; setOpen(true); clearTimeout(t.current); } }}
      onPointerLeave={e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { over.current = false; rest(450); } }}
      onFocusIn={e => { if (e.target.matches && e.target.matches(':focus-visible')) setOpen(true); }}
      onFocusOut={() => rest(900)}>
      <span class="ind" ref={ind} aria-hidden="true" />
      {modes.map(([m, l, ico]) => (
        <button key={m} id={'mode-' + m} class={mode === m ? 'on' : ''} aria-current={mode === m ? 'page' : undefined} aria-label={l} title={m === mode && hint ? hint : l} onClick={() => { go(m); if (kind.current === 'touch') wake(1400); }}>
          <Icon name={ico} /><span class="lw"><span class="lt">{l}</span></span>
        </button>
      ))}
    </nav>
  </>);
}
