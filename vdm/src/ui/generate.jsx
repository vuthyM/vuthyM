import { useState } from 'preact/hooks';
import { GENERATORS, CATS, newGenState, rollAll, rerollField } from '../../../dmforge-v2/src/core/generators.js';

/* Generate: names, NPCs, taverns, treasure... roll, reroll one line, and drop the result into the session. */
const flat = v => (Array.isArray(v) ? v.join(', ') : String(v == null ? '' : v)).replace(/ \[(true|false)\]$/, '');
export const genText = (g, st) => {
  const name = st.vals.name ? flat(st.vals.name) : g.name;
  const rest = g.fields.filter(f => f.key !== 'name' && !f.hidden && st.vals[f.key] != null && flat(st.vals[f.key])).map(f => f.label + ': ' + flat(st.vals[f.key]));
  return '**' + name + '**' + (st.vals.name ? ' (' + g.name + ')' : '') + (rest.length ? ' — ' + rest.join('; ') : '');
};

export function GeneratePanel({ onAdd }) {
  const [cat, setCat] = useState('All');
  const [id, setId] = useState('npc');
  const [, force] = useState(0);
  const [states] = useState(() => new Map());
  const list = GENERATORS.filter(g => cat === 'All' || g.cat === cat);
  const g = GENERATORS.find(x => x.id === id) || list[0];
  if (!states.has(g.id)) states.set(g.id, newGenState(g));
  const st = states.get(g.id);
  return (
    <div class="gen">
      <div class="gen-cats" role="tablist">{CATS.map(c => <button key={c} role="tab" aria-selected={cat === c} class={'cap' + (cat === c ? ' on' : '')} onClick={() => { setCat(c); const first = GENERATORS.filter(x => c === 'All' || x.cat === c)[0]; if (first) setId(first.id); }}>{c}</button>)}</div>
      <div class="gen-pick">{list.map(x => <button key={x.id} data-gen={x.id} class={'chipb' + (x.id === g.id ? ' go' : '')} onClick={() => setId(x.id)}>{x.name}</button>)}</div>
      <div class="gen-out" data-gen-out={g.id}>
        {(g.opts || []).length > 0 && <div class="gen-opts">{g.opts.map(o => <label key={o.key}>{o.label}<select value={st.opts[o.key]} onChange={e => { st.opts[o.key] = e.currentTarget.value; rollAll(g, st); force(x => x + 1); }}>{o.values.map(v => <option key={v} value={v}>{v}</option>)}</select></label>)}</div>}
        {g.fields.filter(f => !f.hidden && st.vals[f.key] != null).map(f => (
          <div class="gen-row" key={f.key}><span class="gl">{f.label}</span><button class="gv" title="Roll this one again" onClick={() => { rerollField(g, st, f.key); force(x => x + 1); }}>{flat(st.vals[f.key])}</button></div>
        ))}
      </div>
      <div class="gen-act"><button class="chipb" id="genRoll" onClick={() => { rollAll(g, st); force(x => x + 1); }}>🎲 Roll again</button><button class="chipb go" id="genAdd" onClick={() => onAdd(genText(g, st), g)}>Add to the session</button></div>
    </div>
  );
}
