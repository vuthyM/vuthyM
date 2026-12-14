import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { playerSafe, removedSummary } from '../../../dmforge-v2/src/core/playersafe.js';
import { renderBlock } from '../lib/render.js';

/* The players' side: a note as the table may see it, large and calm, with the DM's secrets taken out (sections headed Secrets or "DM only",
   DM callouts, "Secret:" lines, comments, secret map pins). Nothing in the vault changes. A session note is never shown: it is your plan. */
export function PlayersSide({ note, store, onClose }) {
  const isSession = note.type === 'session';
  const safe = useMemo(() => (isSession ? null : playerSafe(note.text, note.name)), [note.path, note.text]);
  const html = useMemo(() => (safe ? renderBlock(safe.text, null) : ''), [safe]);
  const [bar, setBar] = useState(true);
  const root = useRef();
  const t = useRef(0);
  const wake = () => { setBar(true); clearTimeout(t.current); t.current = setTimeout(() => setBar(false), 3000); };
  useEffect(() => { wake(); const k = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => { window.removeEventListener('keydown', k); clearTimeout(t.current); }; }, []);
  const full = () => { const el = root.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); };
  return (
    <div class="ps" id="vdmPlayers" ref={root} onMouseMove={wake} role="dialog" aria-label="Players' side">
      <div class={'ps-bar' + (bar ? '' : ' hide')}>
        <button class="chip" id="psClose" onClick={onClose}>← Back</button>
        <span class="muted">{isSession ? 'Session notes are your private plan, so they are not shown.' : safe.total ? 'Hidden from the table: ' + removedSummary(safe.removed) : 'Nothing is hidden in this note.'}</span>
        <span class="spacer" />
        <button class="chip" id="psFull" onClick={full}>Full screen</button>
      </div>
      <div class="ps-page">
        {isSession ? <p class="ps-none">This is a session note, so it is not shown to players.</p> : <article class="ps-body" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  );
}
