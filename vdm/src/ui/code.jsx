import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { parseCode, serializeCode } from '../lib/codemd.js';

/* A code block as a code box: the fence lines are hidden. Type the code in the box, the language (if any) in the small field above it.
   Tab types two spaces. Down at the end of the code goes on to the next block (Ctrl or Cmd + Enter makes a new one below). */
export function CodeEdit({ text, blockId, focusReq, onFocusDone, onText, onOp }) {
  const ta = useRef(), lang = useRef(), M = useRef(null), own = useRef(null);
  const [, bump] = useState(0);
  if (own.current === null || text !== own.current) { M.current = parseCode(text) || { fence: '```', sp: '', info: '', code: '', closed: true }; own.current = text; }
  const m = M.current;
  const grow = () => { const t = ta.current; if (t) { t.style.height = '0px'; t.style.height = t.scrollHeight + 'px'; } };
  const emit = () => { own.current = serializeCode(M.current); onText(blockId, own.current, null); };
  useLayoutEffect(grow, [m.code, text]);
  useLayoutEffect(() => {
    if (!focusReq || focusReq.id !== blockId) return;
    const t = ta.current; if (!t) return; t.focus({ preventScroll: true });
    const c = focusReq.caret === 'start' ? 0 : t.value.length; t.setSelectionRange(c, c); onFocusDone();
  }, [focusReq]);
  const key = e => {
    const t = ta.current, mod = e.metaKey || e.ctrlKey, k = e.key;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); onOp({ t: e.shiftKey ? 'redo' : 'undo' }); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); onOp({ t: 'redo' }); return; }
    if (k === 'Escape') { e.preventDefault(); onOp({ t: 'escape' }); return; }
    if (mod && k === 'Enter') { e.preventDefault(); onOp({ t: 'after', id: blockId }); return; }
    if (e.isComposing) return;
    if (k === 'Tab' && !mod) { e.preventDefault(); document.execCommand('insertText', false, '  '); return; }
    const a = t.selectionStart, z = t.selectionEnd;
    if (k === 'Backspace' && a === 0 && z === 0 && !m.code && !m.info) { e.preventDefault(); onOp({ t: 'set', id: blockId, text: '' }); return; }
    if (e.shiftKey || mod || e.altKey) return;
    if (k === 'ArrowUp' && a === z && t.value.lastIndexOf('\n', a - 1) === -1) { e.preventDefault(); onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); return; }
    if (k === 'ArrowDown' && a === z && t.value.indexOf('\n', a) === -1) { e.preventDefault(); onOp({ t: 'move', id: blockId, d: 1, caret: 'start' }); }
  };
  return (
    <div class="code-edit" role="group" aria-label="Edit this code">
      <input ref={lang} class="code-lang" type="text" value={m.info} placeholder="language" aria-label="Language of the code (optional)" spellcheck={false} maxLength={30}
        onInput={e => { m.info = e.currentTarget.value.replace(/[`\n]/g, ''); if (!m.sp) m.sp = ''; emit(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); ta.current.focus(); ta.current.setSelectionRange(0, 0); } else if (e.key === 'Escape') { e.preventDefault(); onOp({ t: 'escape' }); } else if (e.key === 'ArrowUp') { e.preventDefault(); onOp({ t: 'move', id: blockId, d: -1, caret: 'end' }); } }} />
      <textarea ref={ta} class="code-ta" rows={1} value={m.code} spellcheck={false} autocapitalize="off" autocomplete="off" aria-label="Code"
        onInput={e => { m.code = e.currentTarget.value; grow(); emit(); }} onKeyDown={key} />
    </div>
  );
}
