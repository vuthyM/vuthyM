import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadSpells, spellsLoaded, searchSpells, spellMarkdown, levelName, SPELL_CLASSES, SRD_CREDIT } from '../../../dmforge-v2/src/core/spells.js';
import { renderBlock } from '../lib/render.js';

/* The spells of the free rules, to look one up at the table. */
export function SpellFinder() {
  const [, tick] = useState(0), all = spellsLoaded(), [q, setQ] = useState(''), [cls, setCls] = useState(''), [level, setLevel] = useState(''), [sel, setSel] = useState('');
  useEffect(() => { if (!spellsLoaded()) loadSpells().then(() => tick(x => x + 1)).catch(() => {}); }, []);
  const list = useMemo(() => (all ? searchSpells(all, { q, cls, level }) : []), [all, q, cls, level]), sp = sel && all ? all.find(s => s.key === sel) : null;
  const html = useMemo(() => (sp ? renderBlock(spellMarkdown(sp), null) : ''), [sp]);
  return (
    <div class="comp">
      <div class="comp-l">
        <input type="search" value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Search spells" aria-label="Search spells" />
        <div class="it-f"><select class="sess-pick" aria-label="Class" value={cls} onChange={e => setCls(e.currentTarget.value)}><option value="">Any class</option>{SPELL_CLASSES.map(c => <option key={c}>{c}</option>)}</select>
          <select class="sess-pick" aria-label="Level" value={level} onChange={e => setLevel(e.currentTarget.value)}><option value="">Any level</option>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => <option key={l} value={l}>{levelName(l)}</option>)}</select></div>
        <div class="comp-list">{!all && <p class="muted">Loading…</p>}{list.slice(0, 400).map(s => <button key={s.key} class={s.key === sel ? 'on' : ''} data-spell={s.n} onClick={() => setSel(s.key)}><span>{s.n}</span><small>{s.lv || 'C'}</small></button>)}{all && !list.length && <p class="muted">Nothing by that name.</p>}</div>
      </div>
      <div class="comp-r">{sp ? <><h4 class="it-n">{sp.n}</h4><div class="statcard" dangerouslySetInnerHTML={{ __html: html }} /><p class="credit">{SRD_CREDIT}</p></> : <p class="muted">Pick a spell to read it.</p>}</div>
    </div>
  );
}
