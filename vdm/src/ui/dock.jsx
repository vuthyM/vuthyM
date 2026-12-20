import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';

/* The bar along the bottom. At rest it shrinks to the icons (the page you are on keeps its name); it springs open when the mouse is over it, when a key moves you
   between pages (the left and right arrow keys), or when you tap it on a touch screen. Reduced motion: it opens and closes with no movement. */
const typing = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!(t.closest && t.closest('[role=slider],[role=tab],[role=listbox],[role=menu],[role=radiogroup],[role=tree]')));   // places where the arrows already mean something
const REST_MS = 2200;

export function Dock({ modes, mode, go }) {
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState('');
  const t = useRef(0), over = useRef(false), last = useRef({ mode, go, modes }), kind = useRef('mouse');
  last.current = { mode, go, modes };
  const rest = (ms = REST_MS) => { clearTimeout(t.current); t.current = setTimeout(() => { if (!over.current && !(root.current && root.current.contains(document.activeElement) && document.activeElement.matches(':focus-visible'))) setOpen(false); }, ms); };
  const wake = ms => { setOpen(true); rest(ms); };
  const root = useRef();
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
  return (
    <nav ref={root} class={'pill' + (open ? ' open' : '') + (bump ? ' bump-' + bump : '')} aria-label="Where to work"
      onPointerDown={e => { kind.current = e.pointerType || 'mouse'; }}
      onClickCapture={e => { if (!open && kind.current === 'touch') { e.preventDefault(); e.stopPropagation(); wake(3200); } }}
      onPointerEnter={e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { over.current = true; setOpen(true); clearTimeout(t.current); } }}
      onPointerLeave={e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { over.current = false; rest(450); } }}
      onFocusIn={e => { if (e.target.matches && e.target.matches(':focus-visible')) setOpen(true); }}
      onFocusOut={() => rest(900)}>
      {modes.map(([m, l, ico]) => (
        <button key={m} id={'mode-' + m} class={mode === m ? 'on' : ''} aria-current={mode === m ? 'page' : undefined} aria-label={l} title={l} onClick={() => { go(m); if (kind.current === 'touch') wake(1400); }}>
          <Icon name={ico} /><span class="lw"><span class="lt">{l}</span></span>
        </button>
      ))}
    </nav>
  );
}
