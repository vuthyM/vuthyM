import { useState } from 'preact/hooks';
import { Editor } from './editor.jsx';
import { CombatPanel } from './combat.jsx';
import { carrySummary } from '../lib/carry.js';
import { GeneratePanel } from './generate.jsx';
import { markRan } from '../../../dmforge-v2/src/core/encounters.js';
import { PartyPanel, DicePanel, CompendiumPanel, playersOf } from './panels.jsx';
import { SessionMap } from './beside.jsx';
import { ClocksPanel } from './clocks.jsx';
import { ItemFinder, campaignItem } from './items.jsx';
import { SpellFinder } from './spells.jsx';
import { itemFileName, typeLineOf } from '../../../dmforge-v2/src/core/itemlib.js';

/* The Planner: your session written on the left, a bench of tools on the right (a bento of glass panels). */
function Panel({ id, title, wide, tall, children, tools }) {
  return (
    <section class={'panel' + (wide ? ' wide' : '') + (tall ? ' tall' : '')} data-panel={id} aria-label={title}>
      <header><h3>{title}</h3>{tools}</header>
      <div class="panel-b">{children}</div>
    </section>
  );
}

export function Planner({ store, combat, sessionPath, setSessionPath, toast, onOpen, onSort, start, onClocks, go }) {
  const [look, setLook] = useState('monsters');
  const sessions = store.byType('session');
  const note = store.note(sessionPath) || sessions[0];
  const players = playersOf(store);
  const [sel, setSel] = useState('');
  const need = () => { if (!store.editing) { toast('Turn editing on to write into the session.'); return false; } if (!note) { toast('Make a session note first.'); return false; } return true; };
  const newSession = async () => { if (!store.editing) { toast('Turn editing on to make a session.'); return; } try { const n = await store.createSession(); if (n) { setSessionPath(n.path); const c = store.lastCarry; toast('Made “' + n.name + '”' + (c ? ' and carried over ' + carrySummary(c) + '.' : '.')); } } catch (e) { toast('Could not make it: ' + e.message); } };
  const addGen = async (text, g) => { if (!need()) return; try { await store.addTo(note.path, { heading: 'Subjects', line: '- ' + text }); toast('Added to “Subjects” in ' + note.name + '.'); } catch (e) { toast('Could not save: ' + e.message); } };
  const haveItem = it => store.byName(itemFileName(it));
  const itemNote = async it => { if (!store.editing) { toast('Turn editing on to make a note.'); return null; } try { return await store.create('item', itemFileName(it), campaignItem(it)); } catch (e) { toast('Could not make it: ' + e.message); return null; } };
  const makeItem = async it => { const had = haveItem(it), n = await itemNote(it); if (n) toast('“' + n.name + (had ? '” is a note already.' : '” is a note now.'), { label: 'Open', run: () => go('notes', n.path) }); };
  const giveItem = async it => { if (!need()) return; const n = await itemNote(it); if (!n) return; try { await store.addTo(note.path, { heading: 'Subjects', line: '- [[' + n.name + ']], ' + typeLineOf(it).toLowerCase() }); toast('“' + n.name + '” is a note, and named in ' + note.name + '.'); } catch (e) { toast('Could not save: ' + e.message); } };
  const recap = async (md, old) => { if (!need()) return false; try { await store.addOnce(note.path, md, old); toast((old ? 'The recap in ' : 'Saved the fight to ') + note.name + (old ? ' says it as it is now.' : '.')); return true; } catch (e) { toast('Could not save: ' + e.message); return false; } };
  const ran = async enc => { if (!store.editing || !note) return; try { await store.writeBody(note.path, markRan(note.body, enc, new Date().toISOString().slice(0, 10)), { base: note.body }); } catch (e) { /* the fight still runs */ } };
  return (
    <div class="planner">
      <section class="pad" aria-label="Session notes">
        {note && <div class="pad-bar">
          <label class="pick-l" for="sessPick">Session</label>
          <select id="sessPick" class="sess-pick" aria-label="Which session you are planning" value={note.path} onChange={e => setSessionPath(e.currentTarget.value)}>
            {sessions.map(s => <option key={s.path} value={s.path}>{s.name}</option>)}
          </select>
          <button class="chipb" id="plannerNew" title="Start the next session" onClick={newSession}>＋ New session</button>
          {start && <><SessionMap store={store} note={note} toast={toast} /><button class="chipb go" id="plannerStart" title="Opens the map, with the fight, your party and these notes beside it" onClick={() => start(note)}>Start</button></>}
        </div>}
        {note ? <article class="sheet in-pad" key={note.path}><h1>{note.name}</h1><Editor key={note.path} note={note} store={store} toast={toast} onOpen={onOpen} /></article> : (
          <div class="pad-empty" id="plannerNoSessions">
            <h3>No sessions found</h3>
            <p>The Planner is for the session you are about to run. vdm could not find any session notes in “{store.name}”.</p>
            <p class="muted">If your sessions are in a folder with another name (Episodes, Chapters, Game notes…), tell vdm which folder holds them.</p>
            <div class="pe-act"><button class="chipb go" id="plannerSort" onClick={onSort}>Sort folders…</button>{store.editing && <button class="chipb" id="plannerNewSession" onClick={newSession}>Start “{store.nextSession().name}”</button>}</div>
          </div>
        )}
      </section>
      <div class="bench">
        <Panel id="combat" title="Combat" wide><CombatPanel combat={combat} players={players} openStat={k => { setLook('monsters'); setSel(k); }} session={note} onRan={ran} onRecap={recap} say={toast} /></Panel>
        <Panel id="party" title="Party"><PartyPanel players={players} combat={combat} /></Panel>
        <Panel id="dice" title="Dice"><DicePanel /></Panel>
        <Panel id="generate" title="Generate" wide><GeneratePanel onAdd={addGen} /></Panel>
        <Panel id="clocks" title="Clocks" wide><ClocksPanel store={store} toast={toast} all={onClocks} /></Panel>
        <Panel id="compendium" title="Compendium" wide tools={<span class="kinds comp-t" role="tablist">{[['monsters', 'Monsters'], ['items', 'Magic items'], ['spells', 'Spells']].map(([k, l]) => <button key={k} role="tab" aria-selected={look === k} class={'cap' + (look === k ? ' on' : '')} data-look={k} onClick={() => setLook(k)}>{l}</button>)}</span>}>
          {look === 'monsters' && <CompendiumPanel combat={combat} selected={sel} setSelected={setSel} />}
          {look === 'items' && <ItemFinder use={[{ label: 'Add to the session', go: true, run: giveItem }, { label: 'Just make a note', run: makeItem }]} />}
          {look === 'spells' && <SpellFinder />}</Panel>
      </div>
    </div>
  );
}
