import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, getIndex, set } from './store.js';
import { partyRows, absentOf } from '../core/party.js';
import { castOf } from '../core/cast.js';
import { summarize } from '../core/markdown.js';
import { currentSessionPath, setNoteProp, setPresence, goto, wantsNewTab } from './actions.js';
import { useCockpit } from './cockpit.jsx';

/* Table mode on the Cockpit: the session stays big, and two soft cards float over it: who is at the table (name, hit points, armour class,
   passive perception, level) and the NPCs (tonight's cast, or anyone you search for). Drag a card by its top, pull its corner to resize.
   They stay where you put them while the notes scroll, and where you left them next time. */
const KEY = 'dmforge:tablecards';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const keep = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function Floater({ id, title, start, children, onClose }) {
  const ref = useRef();
  const [pos, setPos] = useState(() => (load()[id] || start()));
  const save = p => { const all = load(); all[id] = p; keep(all); };
  const drag = e => {
    if (e.target.closest('button,input,a')) return;
    const el = ref.current, r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = ev => setPos(p => ({ ...p, x: clamp(ev.clientX - dx, 4, innerWidth - 80), y: clamp(ev.clientY - dy, 4, innerHeight - 50) }));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setPos(p => { save(p); return p; }); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  const sized = () => { const el = ref.current; if (!el) return; const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); setPos(p => { if (Math.abs(p.w - w) < 3 && Math.abs(p.h - h) < 3) return p; const n = { ...p, w, h }; save(n); return n; }); };
  return (
    <section class="tc" id={'tc-' + id} ref={ref} aria-label={title} style={`left:${pos.x}px;top:${pos.y}px;width:${pos.w}px;height:${pos.h}px`} onPointerUp={sized}>
      <header class="tc-head" onPointerDown={drag}><h3>{title}</h3><button class="tc-x" aria-label={'Hide the ' + title + ' card'} onClick={onClose}>×</button></header>
      <div class="tc-body">{children}</div>
    </section>
  );
}

function PartyCard() {
  useApp();
  const idx = getIndex();
  const path = currentSessionPath();
  const session = idx.byPath.get(path);
  const rows = partyRows(idx, absentOf(session ? session.fm : {}));
  const num = (r, f, label) => <input class="tc-num" type="number" aria-label={label + ' for ' + r.name} data-pt={f} value={r[f] ?? ''} onChange={e => setNoteProp(r.path, f, e.currentTarget.value)} />;
  if (!rows.length) return <p class="tc-empty">No players yet. Add them under Players.</p>;
  return (
    <ul class="tc-list" id="tcPartyList">
      <li class="tc-cols" aria-hidden="true"><span /><span>Name</span><span>HP</span><span>AC</span><span title="Passive Perception">PP</span><span>Lv</span></li>
      {rows.map(r => (
        <li key={r.path} class={'tc-row' + (r.here ? '' : ' away')} data-player={r.name}>
          <input type="checkbox" checked={r.here} disabled={!session} aria-label={r.name + ' is here'} onChange={e => setPresence(path, r.name, e.currentTarget.checked)} />
          <a href="#" class="tc-name" onClick={e => { e.preventDefault(); goto(r.path, { newTab: true }); }}>{r.name}</a>
          {num(r, 'hp', 'Max HP')}{num(r, 'ac', 'AC')}{num(r, 'perception', 'Passive Perception')}{num(r, 'level', 'Level')}
        </li>
      ))}
    </ul>
  );
}

function NpcCard() {
  useApp();
  const idx = getIndex();
  const session = idx.byPath.get(currentSessionPath());
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  const cast = session ? castOf(idx, session).npcs : [];
  const text = q.trim().toLowerCase();
  const list = text ? (idx.byType.npc || []).filter(n => n.name.toLowerCase().includes(text)).slice(0, 12) : cast;
  return (
    <>
      <input class="tc-search" id="tcNpcSearch" type="search" placeholder="Find an NPC" aria-label="Find an NPC" value={q} onInput={e => setQ(e.currentTarget.value)} />
      <div class="tc-sub">{text ? 'Matches' : 'Tonight’s cast'}</div>
      {list.length === 0 ? <p class="tc-empty">{text ? 'Nobody by that name.' : 'No NPCs linked in this session yet.'}</p> : (
        <ul class="tc-list" id="tcNpcList">{list.map(n => (
          <li key={n.path} class="tc-npc">
            <button class="tc-npc-b" aria-expanded={open === n.path} onClick={() => setOpen(open === n.path ? '' : n.path)}>{n.name}</button>
            {open === n.path && <div class="tc-npc-d">{summarize(n.body || '', 420) || 'No notes yet.'} <a href="#" onClick={e => { e.preventDefault(); goto(n.path, { newTab: true }); }}>Open</a></div>}
          </li>
        ))}</ul>
      )}
    </>
  );
}

export function TableCards() {
  const s = useApp();
  const ck = useCockpit();
  const [hide, setHide] = useState({});
  const on = ck && s.tableCards;
  useEffect(() => { document.documentElement.classList.toggle('tc-on', !!on); return () => document.documentElement.classList.remove('tc-on'); }, [on]);
  if (!ck || !s.tableCards) return null;
  const W = typeof innerWidth === 'number' ? innerWidth : 1440, H = typeof innerHeight === 'number' ? innerHeight : 900;
  return (
    <div class="tc-layer" id="tableCards">
      {!hide.party && <Floater id="party" title="Party" start={() => ({ x: Math.max(8, W - 422), y: 150, w: 380, h: Math.min(300, H - 200) })} onClose={() => setHide({ ...hide, party: true })}><PartyCard /></Floater>}
      {!hide.npc && <Floater id="npc" title="NPCs" start={() => ({ x: Math.max(8, W - 422), y: Math.min(H - 330, 470), w: 380, h: 300 })} onClose={() => setHide({ ...hide, npc: true })}><NpcCard /></Floater>}
      {(hide.party || hide.npc) && <button class="tc-back" id="tcShow" onClick={() => setHide({})}>Show the cards</button>}
    </div>
  );
}
