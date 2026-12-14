import { useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { CombatPanel } from './combat.jsx';
import { PartyPanel, DicePanel, CompendiumPanel, playersOf, monsterByKey } from './panels.jsx';

/* The Planner: your session written on the left, a bench of tools on the right (a bento of glass panels). */
function Panel({ id, title, wide, tall, children, tools }) {
  return (
    <section class={'panel' + (wide ? ' wide' : '') + (tall ? ' tall' : '')} data-panel={id} aria-label={title}>
      <header><h3>{title}</h3>{tools}</header>
      <div class="panel-b">{children}</div>
    </section>
  );
}

export function Planner({ store, combat, sessionPath, setSessionPath, toast, onOpen }) {
  const sessions = store.all().filter(n => n.type === 'session').sort((a, b) => b.name.localeCompare(a.name));
  const note = store.notes.get(sessionPath) || sessions[0];
  const players = playersOf(store);
  const [sel, setSel] = useState('');
  return (
    <div class="planner">
      <section class="pad" aria-label="Session notes">
        <div class="pad-bar">
          <select class="sess-pick" aria-label="Session" value={note ? note.path : ''} onChange={e => setSessionPath(e.currentTarget.value)}>
            {sessions.map(s => <option key={s.path} value={s.path}>{s.name}</option>)}
          </select>
        </div>
        {note ? <article class="sheet in-pad" key={note.path}><h1>{note.name}</h1><Editor key={note.path} note={note} store={store} toast={toast} onOpen={onOpen} /></article> : <p class="muted">Make a session note to plan in.</p>}
      </section>
      <div class="bench">
        <Panel id="combat" title="Combat" wide><CombatPanel combat={combat} players={players} openStat={k => setSel(k)} /></Panel>
        <Panel id="party" title="Party"><PartyPanel players={players} combat={combat} /></Panel>
        <Panel id="dice" title="Dice"><DicePanel /></Panel>
        <Panel id="compendium" title="Compendium" wide><CompendiumPanel combat={combat} selected={sel} setSelected={setSel} /></Panel>
      </div>
    </div>
  );
}
export { monsterByKey };
