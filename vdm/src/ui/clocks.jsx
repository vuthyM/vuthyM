import { useState } from 'preact/hooks';
import { clocksOf, changeClocks } from '../lib/clocks.js';
import { CLOCK_SIZES, STANDINGS, standingLabel } from '../../../dmforge-v2/src/core/clocks.js';

/* Clocks: something is coming (the ritual, the siege), slice by slice; and how each faction feels about the party. */
export function Pie({ filled, size, px = 64 }) {
  const at = a => (44 + 38 * Math.cos(a)).toFixed(2) + ',' + (44 + 38 * Math.sin(a)).toFixed(2), turn = i => (i / size) * 2 * Math.PI - Math.PI / 2;
  return (
    <svg class={'pie' + (filled >= size ? ' full' : '')} viewBox="0 0 88 88" width={px} height={px} role="img" aria-label={filled + ' of ' + size + ' filled'}>
      {Array.from({ length: size }, (_, i) => <path key={i} class={i < filled ? 'on' : ''} d={'M44,44 L' + at(turn(i)) + ' A38,38 0 0 1 ' + at(turn(i + 1)) + ' Z'} />)}<circle cx="44" cy="44" r="38" />
    </svg>
  );
}
const useChange = (store, toast) => {
  const change = async fn => {
    try { await changeClocks(store, fn); }
    catch (e) { if (e.readOnly) toast('vdm is read-only here, so clocks cannot be changed.', { label: 'Turn editing on', run: () => { store.setEditing(true); change(fn); } }); else toast('Could not save: ' + e.message); }
  };
  return change;
};
const Step = ({ c, i, tick }) => <span class="ck-step"><button class="chipb" aria-label={'Take a slice off ' + c.name} disabled={c.filled <= 0} onClick={() => tick(i, -1)}>−</button><b data-filled>{c.filled}/{c.size}</b><button class="chipb go" aria-label={'Fill a slice of ' + c.name} disabled={c.filled >= c.size} onClick={() => tick(i, 1)}>＋</button></span>;
const ticker = (change, toast) => (i, by) => change(l => { const c = l.clocks[i]; if (!c) return; const was = c.filled; c.filled = Math.max(0, Math.min(c.size, c.filled + by)); if (c.filled === c.size && was < c.size) toast('“' + c.name + '” is full.' + (c.note ? ' ' + c.note : '')); });

/* the short list, beside a map and in the Planner */
export function ClocksPanel({ store, toast, all }) {
  const { clocks } = clocksOf(store), change = useChange(store, toast), tick = ticker(change, toast), [name, setName] = useState('');
  const add = e => { e.preventDefault(); const n = name.trim(); if (!n) return; setName(''); change(l => { l.clocks.push({ name: n, filled: 0, size: 6, link: '', note: '' }); }); };
  return (
    <div class="ck-list">
      {clocks.map((c, i) => <div key={i} class={'ck-row' + (c.filled >= c.size ? ' full' : '')} data-clock={c.name}><Pie filled={c.filled} size={c.size} px={34} /><span class="ck-n"><b>{c.name}</b>{c.note && <small>{c.note}</small>}</span><Step c={c} i={i} tick={tick} /></div>)}
      <form class="ck-add" onSubmit={add}><input value={name} onInput={e => setName(e.currentTarget.value)} placeholder={clocks.length ? 'Another clock' : 'Something is coming: the ritual, the siege'} aria-label="New clock" /><button class="chipb" type="submit" disabled={!name.trim()}>Add</button></form>
      {all && (clocks.length > 0) && <button class="link" onClick={all}>All clocks and factions</button>}
    </div>
  );
}

/* the whole page, under Notes */
export function ClocksPage({ store, toast, onOpen }) {
  const { clocks, standings } = clocksOf(store), change = useChange(store, toast), tick = ticker(change, toast);
  const [name, setName] = useState(''), [size, setSize] = useState(6), [fac, setFac] = useState('');
  const known = new Set(standings.map(s => s.name.toLowerCase())), others = store.byType('faction').map(n => n.name).filter(n => !known.has(n.toLowerCase()));
  const set = (i, patch) => change(l => { if (l.clocks[i]) Object.assign(l.clocks[i], patch); });
  const link = (i, e) => { const v = e.currentTarget.value.trim(), n = v && store.byName(v); if (v && !n) { toast('There is no note called “' + v + '”.'); e.currentTarget.value = clocks[i].link; return; } set(i, { link: n ? n.name : '' }); };
  const drop = (i, c) => { change(l => { l.clocks.splice(i, 1); }); toast('Removed “' + c.name + '”.', { label: 'Undo', run: () => change(l => { l.clocks.splice(i, 0, c); }) }); };
  const add = e => { e.preventDefault(); const n = name.trim(); if (!n) return; setName(''); change(l => { l.clocks.push({ name: n, filled: 0, size: +size, link: '', note: '' }); }); };
  const track = e => { e.preventDefault(); const n = fac || others[0]; if (!n) return; setFac(''); change(l => { l.standings.push({ name: n, value: 0, note: '' }); }); };
  return (
    <article class="sheet" id="vdmClocks">
      <h1>Clocks</h1>
      <p class="muted">A clock is something that is coming, slice by slice: a ritual, a siege, a patrol. Fill a slice when it gets closer.</p>
      {clocks.map((c, i) => (
        <section key={i} class={'ck' + (c.filled >= c.size ? ' full' : '')} data-clock={c.name}>
          <Pie filled={c.filled} size={c.size} />
          <div class="ck-b">
            <input class="ck-name" aria-label="Name of the clock" value={c.name} onChange={e => { const v = e.currentTarget.value.trim(); if (v) set(i, { name: v }); else e.currentTarget.value = c.name; }} />
            <div class="ck-c"><Step c={c} i={i} tick={tick} />
              <select class="sess-pick" aria-label="Slices" value={c.size} onChange={e => { const n = +e.currentTarget.value; set(i, { size: n, filled: Math.min(c.filled, n) }); }}>{[...new Set([...CLOCK_SIZES, c.size])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n} slices</option>)}</select>
              <button class="link" aria-label={'Remove the clock ' + c.name} onClick={() => drop(i, c)}>Remove</button></div>
            <input aria-label="What happens when it is full" placeholder="What happens when it is full" value={c.note} onChange={e => set(i, { note: e.currentTarget.value.trim() })} />
            <div class="ck-c"><input list="ckNotes" aria-label="The note it belongs to" placeholder="Belongs to a plot thread or note" value={c.link} onChange={e => link(i, e)} />{c.link && <button class="link" data-clocknote onClick={() => onOpen(c.link)}>Open</button>}</div>
          </div>
        </section>
      ))}
      <datalist id="ckNotes">{[...store.byType('plot'), ...store.all().filter(n => n.type !== 'plot' && n.type !== 'root')].map(n => <option key={n.path} value={n.name} />)}</datalist>
      <form class="ck-add" id="clockAdd" onSubmit={add}><input value={name} onInput={e => setName(e.currentTarget.value)} placeholder="A new clock: the bells ring again" aria-label="New clock" /><select class="sess-pick" aria-label="Slices" value={size} onChange={e => setSize(+e.currentTarget.value)}>{CLOCK_SIZES.map(n => <option key={n} value={n}>{n} slices</option>)}</select><button class="chipb go" type="submit" disabled={!name.trim()}>Add</button></form>
      <h2>How the factions stand</h2>
      {standings.map((s, i) => (
        <div class="ck-fac" key={s.name} data-faction={s.name}><button class="linkb" onClick={() => onOpen(s.name)}>{s.name}</button>
          <input type="range" min="-3" max="3" step="1" value={s.value} aria-label={'How ' + s.name + ' feels about the party'} aria-valuetext={standingLabel(s.value)} onChange={e => { const v = +e.currentTarget.value; change(l => { if (l.standings[i]) l.standings[i].value = v; }); }} /><b class={'st' + Math.sign(s.value)}>{standingLabel(s.value)}</b>
          <input aria-label={'Why, for ' + s.name} placeholder="Why" value={s.note} onChange={e => { const v = e.currentTarget.value.trim(); change(l => { if (l.standings[i]) l.standings[i].note = v; }); }} /><button class="link" aria-label={'Stop tracking ' + s.name} onClick={() => { change(l => { l.standings.splice(i, 1); }); toast('“' + s.name + '” is not tracked any more.', { label: 'Undo', run: () => change(l => { l.standings.splice(i, 0, s); }) }); }}>Remove</button></div>
      ))}
      {others.length > 0 ? <form class="ck-add" id="facAdd" onSubmit={track}><select class="sess-pick" aria-label="Faction" value={fac || others[0]} onChange={e => setFac(e.currentTarget.value)}>{others.map(n => <option key={n}>{n}</option>)}</select><button class="chipb" type="submit">Track it</button></form> : !standings.length && <p class="muted">Make a Faction note, and you can say here how it feels about the party, from {STANDINGS[0][1].toLowerCase()} to {STANDINGS[6][1].toLowerCase()}.</p>}
    </article>
  );
}
