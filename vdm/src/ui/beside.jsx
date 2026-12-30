import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CombatPanel } from './combat.jsx';
import { ClocksPanel } from './clocks.jsx';
import { clocksOf } from '../lib/clocks.js';
import { Editor } from './editor.jsx';
import { useSrd, playersOf } from './panels.jsx';
import { renderBlock } from '../lib/render.js';
import { E } from '../lib/combatx.js';
import { caughtOf, KIND, refOf, fromMonster, fromNpc, fromPlayer, fromFighter, apart, whoIs } from '../lib/beside.js';
import { atlasMaps, mapsNow, mapsFor, mapOfNote } from '../lib/atlasmaps.js';
import { searchMonsters, statBlockMarkdown, combatSpec, crLabel, SRD_CREDIT } from '../../../dmforge-v2/src/core/monsters.js';
import { placeName, noteOf } from '../lib/mapnotes.js';
import { markRan } from '../../../dmforge-v2/src/core/encounters.js';

/* Beside the map: the fight, the party, creatures and the session's notes, so a session runs on one screen. Anything with a grip is dragged onto the map; Place puts it where you
   click next. Below lies what the picked token is: its stat block, or its note. The map's half of the talk is DMAtlas's js/session.js. */
const TABS = [['fight', 'Fight'], ['party', 'Party'], ['creatures', 'Creatures'], ['notes', 'Notes']];
const today = () => new Date().toISOString().slice(0, 10);

const Grip = () => <svg class="bs-grip" viewBox="0 0 8 14" aria-hidden="true">{[2, 7, 12].map(y => [2, 6].map(x => <circle key={x + ':' + y} cx={x} cy={y} r="1.1" />))}</svg>;
const carry = (send, make) => ({
  draggable: true,
  onDragStart: e => { const c = [].concat(make()); e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(KIND, JSON.stringify(c)); e.dataTransfer.setData('text/plain', c.map(x => x.name).join(', ')); send({ vdm: 'drag', size: c[0].size }); },
});

function Fight({ combat, players, store, note, toast, talk, look, picked }) {
  const { send, tokens } = talk, srd = useSrd(), [, tick] = useState(0);
  useEffect(() => combat.subscribe(() => tick(x => x + 1)), [combat]);
  const st = combat.get(), { missing, extra } = apart(st, tokens), can = tokens.length ? extra : [];
  const recap = async (md, old) => { if (!store.editing || !note) { toast(note ? 'Turn editing on to write into the session.' : 'Make a session note first.'); return false; } try { await store.addOnce(note.path, md, old); toast((old ? 'The recap in ' : 'Saved the fight to ') + note.name + (old ? ' says it as it is now.' : '.')); return true; } catch (e) { toast('Could not save: ' + e.message); return false; } };
  const ran = async enc => { if (!store.editing || !note) return; try { await store.writeBody(note.path, markRan(note.body, enc, today()), { base: note.body }); } catch (e) { /* the fight still runs */ } };
  const names = l => l.slice(0, 4).map(t => t.name || 'a token').join(', ') + (l.length > 4 ? ' and ' + (l.length - 4) + ' more' : '');
  const box = useRef(), cid = picked && ((st && st.combatants.find(c => c.id === picked.fight || c.token === picked.id)) || {}).id;
  useEffect(() => { const c = cid && box.current && box.current.querySelector('[data-cid="' + cid + '"]'); if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [cid]);
  return (
    <div class="bs-fight" ref={box}>
      {st && missing.length > 0 && <div class="bs-off" aria-label="In the fight, not on the map">
        <p>Not on this map yet. Drag them on, or <button class="link" id="bsPlaceAll" onClick={() => send({ vdm: 'place', creatures: missing.map(c => fromFighter(c, srd)) })}>place all</button></p>
        <div class="bs-chips">{missing.map(c => <button key={c.id} class="bs-chip" data-off={c.name} title="Drag it onto the map, or click it and then the map" {...carry(send, () => fromFighter(c, srd))} onClick={() => send({ vdm: 'arm', creature: fromFighter(c, srd) })}><Grip />{c.name}</button>)}</div>
      </div>}
      {can.length > 0 && <div class="bs-off">{st
        ? <p>On the map, not in the fight: {names(can)}. <button class="link" id="bsJoin" onClick={() => send({ vdm: 'join', tokens: can.map(t => t.id) })}>Add {can.length === 1 ? 'it' : 'them'}</button></p>
        : <p>{can.length === 1 ? 'One creature stands' : can.length + ' creatures stand'} on the map: {names(can)}. <button class="link" id="bsJoin" onClick={() => send({ vdm: 'join', tokens: can.map(t => t.id) })}>Start the fight with {can.length === 1 ? 'it' : 'them'}</button></p>}</div>}
      <CombatPanel combat={combat} players={players} session={note} onRan={ran} onRecap={recap} say={toast} picked={cid || ''} hit={talk.hit && { ...talk.hit, ids: caughtOf(st, talk.tokens, talk.hit.tokens) }} openStat={k => look({ name: '', ref: k })} onPick={c => { look({ name: c.name, ref: refOf(c), side: c.pc ? 'pc' : 'foe' }); send({ vdm: 'go', fight: c.id, token: c.token }); }} />
    </div>
  );
}

function Party({ combat, players, talk, look }) {
  const { send, tokens } = talk, [, tick] = useState(0);
  useEffect(() => combat.subscribe(() => tick(x => x + 1)), [combat]);
  const st = combat.get(), on = p => tokens.some(t => t.side === 'pc' && (t.ref === 'note:' + p.path || t.name.toLowerCase() === p.name.toLowerCase())), off = players.filter(p => !on(p));
  if (!players.length) return <p class="muted">No players yet. Add a note in the Players folder.</p>;
  return (
    <>
      {off.length > 0 && <button class="chipb go bs-all" id="bsParty" onClick={() => send({ vdm: 'place', creatures: off.map(p => fromPlayer(p, st)) })}>Put {off.length === players.length ? 'the party' : off.length === 1 ? off[0].name : 'the other ' + off.length} on the map</button>}
      <ul class="bs-list">{players.map(p => { const it = fromPlayer(p, st), here = on(p); return (
        <li key={p.path} data-pc={p.name} {...carry(send, () => fromPlayer(p, combat.get()))}>
          <Grip /><button class="bs-n" title="Show the note" onClick={() => { look(it); if (here) { const t = tokens.find(x => x.ref === it.ref || x.name === p.name); if (t) send({ vdm: 'go', token: t.id }); } }}><b>{p.name}</b><small>{[p.klass, p.level != null ? 'level ' + p.level : ''].filter(Boolean).join(' · ')}</small></button>
          <span class="stat">{it.max ? it.hp : '–'}<small>HP</small></span><span class="stat">{p.ac ?? '–'}<small>AC</small></span>
          {here ? <span class="bs-on">on the map</span> : <button class="chipb" onClick={() => send({ vdm: 'arm', creature: it })}>Place</button>}
        </li>); })}</ul>
    </>
  );
}

function Creatures({ combat, store, talk, look }) {
  const srd = useSrd(), { send } = talk, [q, setQ] = useState(''), [n, setN] = useState(1);
  const list = useMemo(() => (srd ? searchMonsters(srd, { q }).slice(0, 80) : []), [srd, q]), k = q.trim().toLowerCase();
  const npcs = store.byType('npc').filter(x => k && x.name.toLowerCase().includes(k)).slice(0, 12);
  const many = c => Array.from({ length: n }, () => c);
  return (
    <>
      <div class="addc"><input id="bsFind" type="search" value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Find a monster or one of your NPCs" aria-label="Find a creature" autocomplete="off" /><input class="num" type="number" min="1" max="20" value={n} onInput={e => setN(Math.max(1, Math.min(20, +e.currentTarget.value || 1)))} aria-label="How many" title="How many are dragged at once" /></div>
      {!srd && <p class="muted">Loading…</p>}
      <ul class="bs-list">
        {npcs.map(x => <li key={x.path} data-cr={x.name} {...carry(send, () => fromNpc(x))}><Grip /><button class="bs-n" onClick={() => look(fromNpc(x))}><b>{x.name}</b><small>Your note</small></button><button class="chipb" onClick={() => send({ vdm: 'arm', creature: fromNpc(x) })}>Place</button></li>)}
        {list.map(m => <li key={m.key} data-cr={m.n} {...carry(send, () => many(fromMonster(m)))}><Grip /><button class="bs-n" onClick={() => look(fromMonster(m))}><b>{m.n}</b><small>{m.cr != null ? 'CR ' + crLabel(m.cr) + ' · ' : ''}{m.t}{m.mine ? ' · yours' : ''}</small></button>
          <button class="chipb" title="Then click the map" onClick={() => send({ vdm: 'arm', creature: fromMonster(m) })}>Place</button><button class="chipb" title="Straight into the fight" onClick={() => combat.act(st => E.addCombatant(st, { ...combatSpec(m), init: 'roll', count: n }))}>Fight</button></li>)}
        {srd && !list.length && !npcs.length && <li class="muted">Nothing by that name.</li>}
      </ul>
    </>
  );
}

/* the map that a session note names */
export function SessionMap({ store, note, toast, here = '' }) {
  const [maps, setMaps] = useState(mapsNow());
  useEffect(() => { let on = true; atlasMaps().then(m => { if (on) setMaps(m); }); return () => { on = false; }; }, [note && note.path]);
  const mine = mapsFor(maps, store.name), now = mapOfNote(note, maps), gone = !now && note.fm && note.fm.map && maps.length > 0;
  const set = async id => {
    if (!store.editing) { toast('vdm is read-only here, so the session cannot be changed.', { label: 'Turn editing on', run: () => { store.setEditing(true); toast('Editing is on.'); set(id); } }); return; }
    const m = maps.find(x => x.id === id);
    try { await store.setProps(note.path, { map: m ? m.name : '', mapid: m ? m.id : '' }); } catch (e) { toast('Could not save: ' + e.message); }
  };
  return (
    <span class="sess-map">
      <select class="sess-pick" aria-label="The map this session starts on" title="The map this session starts on" value={now ? now.id : ''} onChange={e => set(e.currentTarget.value)}>
        <option value="">{gone ? '“' + note.fm.map + '” is gone' : 'No map'}</option>{now && !mine.includes(now) && <option value={now.id}>{now.name}</option>}{mine.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {here && (!now || now.id !== here) && maps.some(m => m.id === here) && <button class="chipb" id="bsUseMap" title="Start opens this map from now on" onClick={() => set(here)}>Use this map</button>}
    </span>
  );
}

function Notes({ store, note, setSessionPath, toast, onOpen, here }) {
  const sessions = store.byType('session'), clocks = clocksOf(store).clocks.length > 0 && <details class="bs-ck" open><summary>Clocks</summary><ClocksPanel store={store} toast={toast} /></details>;
  if (!note) return <>{clocks}<p class="muted">No session notes yet. Start one in the Planner.</p></>;
  return (
    <>
      <div class="bs-sess"><select class="sess-pick" id="bsSess" aria-label="Which session" value={note.path} onChange={e => setSessionPath(e.currentTarget.value)}>{sessions.map(s => <option key={s.path} value={s.path}>{s.name}</option>)}</select></div>
      <div class="bs-sess"><small>Starts on</small><SessionMap store={store} note={note} toast={toast} here={here} /></div>
      {clocks}
      <article class="bs-note" key={note.path}><Editor key={note.path} note={note} store={store} toast={toast} onOpen={onOpen} /></article>
    </>
  );
}

/* what the picked token is */
function Who({ it, store, toast, talk, fold, setFold, go, onOpen }) {
  const srd = useSrd(), [q, setQ] = useState(null), top = useRef();
  const found = it.note ? { note: store.note(it.note) } : whoIs(it, { note: store.note, byName: store.byName, book: srd });
  const name = it.name || (found && (found.mon ? found.mon.n : found.note && found.note.name)) || 'This token';
  const mon = found && found.mon, note = found && found.note, key = note ? note.path : mon ? mon.key : '';
  useEffect(() => { if (top.current) top.current.scrollTop = 0; setQ(null); }, [key, it.id]);
  const html = useMemo(() => (mon && !note ? renderBlock(statBlockMarkdown(mon), null) : ''), [mon, note]);
  const k = (q || '').trim().toLowerCase(), can = q === null ? [] : [...store.all().filter(n => !['session', 'root'].includes(n.type) && k && n.name.toLowerCase().includes(k)).slice(0, 6).map(n => ({ ref: 'note:' + n.path, t: n.name, s: 'Your note' })), ...(srd && k.length > 1 ? searchMonsters(srd, { q: k }).slice(0, 6).map(m => ({ ref: m.key, t: m.n, s: 'Monster' })) : [])];
  const pick = ref => { talk.send({ vdm: 'ref', token: it.id, ref }); setQ(null); };
  const kind = note ? 'Note' : mon ? 'Stat block' : '';
  return (
    <section class={'bs-who' + (fold ? ' fold' : '')} aria-label={'About ' + name}>
      <header><button class="bs-fold" aria-expanded={!fold} onClick={() => setFold(!fold)} title={fold ? 'Show it' : 'Fold it away'}><i aria-hidden="true" /><b>{name}</b><small>{kind}</small></button>
        {!fold && it.id && found && q === null && <button class="link" onClick={() => setQ('')} title="Say which note or creature this token is">Not right?</button>}
        {!fold && note && <button class="link" onClick={() => go('notes', note.path)}>Open page</button>}</header>
      {!fold && <div class="bs-who-b" ref={top}>
        {(q !== null || !found) && it.id && <div class="bs-pick">{!found && q === null && <p>vdm has no note or monster called “{name}”.</p>}
          <input type="search" value={q || ''} onInput={e => setQ(e.currentTarget.value)} placeholder="Which note or monster is it?" aria-label="Which note or monster is it" />
          {can.map(c => <button key={c.ref} class="row" data-pick={c.t} onClick={() => pick(c.ref)}>{c.t}<small>{c.s}</small></button>)}</div>}
        {!found && !it.id && <p class="muted">Nothing is written about this one yet.</p>}
        {note && <article class="bs-note" key={note.path}><Editor key={note.path} note={note} store={store} toast={toast} onOpen={onOpen} /></article>}
        {mon && !note && <><div class="statcard" dangerouslySetInnerHTML={{ __html: html }} />{mon.src === 'srd' && <p class="credit">{SRD_CREDIT}</p>}</>}
      </div>}
    </section>
  );
}

/* the note of a room or a pin; without one, it is made or picked here */
function Place({ p, store, toast, talk, fold, setFold, go, onOpen }) {
  const [q, setQ] = useState(''), box = useRef(), found = noteOf(p.note, store), note = found && found.note, heading = found ? found.heading : '';
  useEffect(() => { // to its part of a longer note, once that is drawn
    const el = box.current; if (!el || fold) return undefined; el.scrollTop = 0; if (!heading) return undefined;
    let n = 0, t = 0; const look = () => { const h = [...el.querySelectorAll('.blk[class*=" h"]')].find(x => x.textContent.trim().toLowerCase().endsWith(heading.toLowerCase())); if (h) el.scrollTop += h.getBoundingClientRect().top - el.getBoundingClientRect().top - 6; else if (n++ < 15) t = setTimeout(look, 80); };
    look(); return () => clearTimeout(t);
  }, [note && note.path, heading, fold]);
  const k = q.trim().toLowerCase(), can = k ? store.all().filter(n => !['session', 'root'].includes(n.type) && n.name.toLowerCase().includes(k)).sort((a, b) => (+b.name.toLowerCase().startsWith(k)) - (+a.name.toLowerCase().startsWith(k)) || a.name.localeCompare(b.name)).slice(0, 8) : [];
  const link = path => { setQ(''); talk.send({ vdm: 'notes', list: [{ at: p.id, path }] }); }, kind = p.kind === 'pin' ? 'Pin' : 'Room', lost = p.note && !note;
  return (
    <section class={'bs-who' + (fold ? ' fold' : '')} aria-label={'About ' + placeName(p)} data-place={p.id}>
      <header><button class="bs-fold" aria-expanded={!fold} onClick={() => setFold(!fold)} title={fold ? 'Show it' : 'Fold it away'}><i aria-hidden="true" /><b>{placeName(p)}</b><small>{kind}</small></button>
        {!fold && note && <button class="link" id="bsUnlink" title={'The note stays; this ' + kind.toLowerCase() + ' no longer leads to it'} onClick={() => link('')}>Unlink</button>}
        {!fold && note && <button class="link" onClick={() => go('notes', note.path)}>Open page</button>}</header>
      {!fold && <div class="bs-who-b" ref={box}>
        {!note && <div class="bs-pick"><p>{lost ? 'Its note “' + p.note.replace(/#.*$/, '').split('/').pop().replace(/\.md$/, '') + '” is not in this campaign. It may have been renamed.' : 'No note yet.'}</p>
          <p><button class="chipb go" id="bsMake" onClick={() => talk.make(p)}>Make a note</button></p>
          <input type="search" value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Or link one you have" aria-label="Link a note you have" />
          {can.map(n => <button key={n.path} class="row" data-pick={n.name} onClick={() => link(n.path)}>{n.name}<small>{n.folder || ''}</small></button>)}</div>}
        {note && <article class="bs-note" key={note.path}><Editor key={note.path} note={note} store={store} toast={toast} onOpen={onOpen} /></article>}
      </div>}
    </section>
  );
}

export function Beside({ store, combat, toast, talk, tab, setTab, onClose, sessionPath, setSessionPath, go, here, nudge }) {
  const { tokens, picked: id, place } = talk, picked = id && tokens.find(t => t.id === id);
  const note = store.note(sessionPath) || store.byType('session')[0], players = playersOf(store);
  const [who, setWho] = useState(null);
  const [fold, setFold0] = useState(() => { try { return localStorage.getItem('vdm:beside:fold') === '1'; } catch (e) { return false; } });
  const setFold = v => { setFold0(v); try { localStorage.setItem('vdm:beside:fold', v ? '1' : ''); } catch (e) { /* storage off */ } };
  const look = it => { setWho(it); if (fold) setFold(false); };
  useEffect(() => { if (picked) setWho({ id: picked.id, name: picked.name, ref: picked.ref, side: picked.side }); else if (place) setWho({ place }); else if (who && (who.id || who.place)) setWho(null); }, [id, picked && picked.ref, picked && picked.name, place && JSON.stringify(place)]);
  useEffect(() => { if (nudge && fold) setFold(false); if (nudge && place && !picked) setWho({ place }); }, [nudge]);
  const openLink = name => { const n = store.byName(name); if (n) look({ name: n.name, note: n.path }); else toast('There is no note called “' + name + '” yet.'); };
  return (
    <aside class="beside" aria-label="The session">
      <header class="bs-top"><div class="bs-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" id={'bs-' + k} aria-selected={tab === k} class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div><button class="x" id="bsClose" aria-label="Close the session beside the map" title="Close (W on the map)" onClick={onClose}>×</button></header>
      <div class="bs-body" data-tab={tab} key={tab}>
        {tab === 'fight' && <Fight combat={combat} players={players} store={store} note={note} toast={toast} talk={talk} look={look} picked={picked} />}
        {tab === 'party' && <Party combat={combat} players={players} talk={talk} look={look} />}
        {tab === 'creatures' && <Creatures combat={combat} store={store} talk={talk} look={look} />}
        {tab === 'notes' && <Notes store={store} note={note} setSessionPath={setSessionPath} toast={toast} onOpen={openLink} here={here} />}
      </div>
      {who && who.place && <Place key={who.place.id} p={who.place} store={store} toast={toast} talk={talk} fold={fold} setFold={setFold} go={go} onOpen={openLink} />}
      {who && !who.place && <Who it={who} store={store} toast={toast} talk={talk} fold={fold} setFold={setFold} go={go} onOpen={openLink} />}
    </aside>
  );
}
