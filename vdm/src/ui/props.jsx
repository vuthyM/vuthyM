import { resistOfPeople } from '../lib/heroes.js';
import { bodyOfNote, eyesOfNote } from '../lib/eyes.js';
import { fieldDefs, getField, toStored } from '../../../dmforge-v2/src/core/schema.js';

/* The properties of a note, written on the page like a ledger. Each is kept in the properties at the top of the file. */
export function Props({ note, store, defs: given }) {
  const defs = given || fieldDefs(note.type);
  if (!defs.length) return null;
  const ro = !store.editing;
  const names = t => store.all().filter(n => t.includes(n.type)).map(n => n.name).sort((a, b) => a.localeCompare(b));
  const set = (f, v) => {
    const g = getField(note, f);
    store.setProps(note.path, { [g.source === 'fm' ? g.key : f.key]: toStored(f, v) }).catch(() => {});
  };
  return (
    <dl class="ledger" aria-label="Properties">
      {defs.map(f => {
        const g = getField(note, f);
        const id = 'pf-' + f.key;
        const common = { id, 'data-prop': f.key, disabled: ro, 'aria-label': f.label };
        let input;
        if (f.kind === 'select') input = <select {...common} value={g.value} onChange={e => set(f, e.currentTarget.value)}><option value="">—</option>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>;
        else if (f.kind === 'link' || f.kind === 'links') input = <><input {...common} list={id + '-l'} defaultValue={g.value} placeholder={f.kind === 'links' ? 'Names, separated by commas' : ''} onBlur={e => { if (e.currentTarget.value !== g.value) set(f, e.currentTarget.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{f.kind === 'link' && <datalist id={id + '-l'}>{names(f.linkTypes || []).map(n => <option key={n} value={n} />)}</datalist>}</>;
        else input = <input {...common} placeholder={f.key === 'darkvision' && !g.value && eyesOfNote(note.fm).dark ? eyesOfNote(note.fm).dark + ', from the race' : f.key === 'sight' && !g.value ? 'as the map says' : f.key === 'speed' && !g.value && note.type === 'player' ? bodyOfNote(note.fm).speed + ', or 9, fly 15' : f.key === 'senses' && !g.value ? 'blindsight 3 m' : f.key === 'resistances' && !g.value ? (resistOfPeople(note.fm.race || note.fm.species || note.fm.ancestry) ? resistOfPeople(note.fm.race || note.fm.species || note.fm.ancestry) + ', from the race' : 'fire, cold') : ''} type={f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text'} defaultValue={g.value} onBlur={e => { if (e.currentTarget.value !== g.value) set(f, e.currentTarget.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
        return <div class="lrow" key={f.key + ':' + g.value}><dt><label for={id}>{f.label}</label></dt><dd>{input}</dd></div>;
      })}
    </dl>
  );
}
