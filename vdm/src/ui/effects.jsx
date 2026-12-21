import { useEffect, useState } from 'preact/hooks';
import { fxLevel, setFx, onFx } from './fx.js';

/* Effects: how much vdm moves. Kept in this browser only. */
export const FX_NAMES = { full: 'Full', subtle: 'Subtle', off: 'Off' };
const OPTS = [
  ['full', 'Full', 'Drifting background, embers, a glow that follows the mouse, pages that slide and settle, dice that tumble, candle flicker.'],
  ['subtle', 'Subtle', 'Pages slide and settle, bars and ticks animate, a quiet glow and a few embers. No drifting, no leaning, shorter dice rolls.'],
  ['off', 'Off', 'Nothing moves except what you click. The first-time choice if your computer asks for less motion.'],
];

export function useFx() { const [v, set] = useState(fxLevel()); useEffect(() => onFx(set), []); return v; }

export function EffectsDialog({ onClose }) {
  const v = useFx();
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal" role="dialog" aria-label="Effects" id="vdmEffects">
        <h2>Effects</h2>
        <p class="muted">How much vdm moves. This is kept in this browser only.</p>
        <div class="fxopts" role="radiogroup" aria-label="Effects level">
          {OPTS.map(([k, n, d]) => <button key={k} role="radio" aria-checked={v === k} data-fx-opt={k} class={'fxopt' + (v === k ? ' on' : '')} onClick={() => setFx(k)}><i aria-hidden="true" /><b>{n}</b><small>{d}</small></button>)}
        </div>
        <div class="pe-act"><span class="spacer" /><button class="chip" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
