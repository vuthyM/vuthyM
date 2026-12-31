import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fxOn, hpFx } from './fx.js';
import { memo, shallowSame } from './memo.js';
import { CONDITIONS, isDown, isBloodied, deathState, groupsOf, moveInit, parseHpEntry, applyHp, hpTone, initials, hue, E } from '../lib/combatx.js';
import { searchMonsters, combatSpec, crLabel } from '../../../dmforge-v2/src/core/monsters.js';
import { useSrd } from './panels.jsx';
import { Several, Defence } from './several.jsx';
import { Powers, Between, Due, CondHelp, Surprise, Attack, attacksFor, endSays, setLive } from './powers.jsx';
import { heroSpec } from '../lib/heroes.js';
import { party, joinAs } from '../lib/party.js';
import { walked, metres } from '../lib/walked.js';
import { monsterByKey } from '../lib/monsterbook.js';
import { parseEncounters, resolveItems } from '../../../dmforge-v2/src/core/encounters.js';

/* Combat, made to be read at a glance and run with one hand:
   - the turn order is a row of cards across the top; the one whose turn it is glows; drag a card to change the order
   - every creature is a card with a big health bar: type -7 and press Enter to hurt it, +5 to heal, t3 for temporary hit points
   - creatures of one kind are stacked into one card (3 goblins), each with its own bar
   - one big Next turn button, and every change can be undone */

function Bar({ c, onFocus }) {
  const pct = c.maxHp ? Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100)) : 0;
  const host = useRef(), prev = useRef(c.hp);
  useEffect(() => { const d = c.hp - prev.current; prev.current = c.hp; if (d && host.current) hpFx(host.current, d, c.maxHp); }, [c.hp]);
  return (
    <div ref={host} class={'hpbar ' + hpTone(c)} onClick={onFocus} role="img" aria-label={c.name + ' has ' + c.hp + ' of ' + c.maxHp + ' hit points'}>
      <b class="ghost" style={{ width: pct + '%' }} />
      <i style={{ width: pct + '%' }} />
      <span>{c.hp}{c.temp ? <em> +{c.temp}</em> : null}<small> / {c.maxHp}</small></span>
    </div>
  );
}

function HpInput({ c, act, inputRef }) {
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  const go = e => {
    e.preventDefault();
    const entry = parseHpEntry(v);
    if (!entry) { setBad(true); return; }
    setBad(false); act(st => applyHp(st, c.id, entry)); setV('');
  };
  return (
    <form class="hpform" onSubmit={go}>
      <input ref={inputRef} data-hp-in={c.id} class={bad ? 'bad' : ''} value={v} onInput={e => { setV(e.currentTarget.value); setBad(false); }} placeholder="-7  +5  t3" aria-label={'Hit points for ' + c.name + ': minus to hurt, with ! for a critical hit, plus to heal, t for temporary'} title="-7 hurts, -7! is a critical hit, -7 fire looks at resistances, -7 half is a save made, +5 heals, t3 gives temporary hit points" inputMode="text" autocomplete="off" />
      <button type="button" class="q" title="Take 1" onClick={() => act(st => E.damage(st, c.id, 1))}>−1</button>
      <button type="button" class="q" title="Heal 1" onClick={() => act(st => E.heal(st, c.id, 1))}>+1</button>
    </form>
  );
}

/* what somebody does on their turn: from here, from the map or from their own phone. It goes by itself when their next turn begins. */
const SLOTS = [['action', 'Action'], ['bonus', 'Bonus action'], ['extra', 'Extra']];
function Doing({ c, act }) {
  const [as, setAs] = useState('action');
  return (
    <div class="condpop doing" role="menu">
      <div class="slots" role="group" aria-label="What it uses">{SLOTS.map(([k, n]) => <button key={k} aria-pressed={as === k} class={as === k ? 'sel' : ''} onClick={() => setAs(k)}>{n}</button>)}</div>
      {Object.entries(E.ACTS).map(([k, n]) => { const on = (c.did || []).some(d => d.k === k && d.as === as); return <button key={k} data-act={k} role="menuitemcheckbox" aria-checked={on} class={on ? 'did' : ''} onClick={() => act(st => (on ? E.dropAct(st, c.id, k, as) : E.takeAct(st, c.id, k, as)))}>{n}</button>; })}
      {c.conds.includes('Prone') && <button data-act="stand" title="Costs half the speed" onClick={() => act(st => E.takeAct(st, c.id, 'stand', 'move'))}>Stand up</button>}
    </div>
  );
}
function Walked({ c }) {
  const [w, setW] = useState(walked.get());
  useEffect(() => { setW(walked.get()); return walked.subscribe(() => setW(walked.get())); }, []);
  return w.of === c.id && w.used > 0 ? <span class="cond two walked" title="On the map, in this turn"><span class="cn">Moved {metres(w.used)}</span><button class="off" aria-label={'Give ' + c.name + ' the movement back'} title="Give the movement back" onClick={() => walked.giveBack()}>×</button></span> : null;
}
function OwnCond({ c, act }) {
  const [v, setV] = useState('');
  return <form class="own" onSubmit={e => { e.preventDefault(); const k = v.trim().slice(0, 40); if (k && !c.conds.includes(k)) act(st => E.toggleCondition(st, c.id, k)); setV(''); }}><input value={v} onInput={e => setV(e.currentTarget.value)} placeholder="Something else: Blessed" aria-label={'Another effect on ' + c.name} autocomplete="off" maxLength="40" /></form>;
}
function Conds({ c, act, open, setOpen, line = true, calm = false }) {
  return (<>
    <div class="conds">
      {isBloodied(c) && <span class="cond is" title="Half the hit points or fewer">Bloodied</span>}
      {c.conds.map(k => (k === 'Exhaustion' ? <span key={k} class="cond on lev" title={'Level ' + E.exhaustion(c) + ' of 6: −' + 2 * E.exhaustion(c) + ' on every d20 roll, −' + 1.5 * E.exhaustion(c) + ' m speed. The sixth is death.'}>
        <button aria-label="One level of Exhaustion less" onClick={() => act(st => E.setExhaustion(st, c.id, E.exhaustion(c) - 1))}>−</button><button class="cn" title="What it does" onClick={() => setOpen(open === 'is:' + k ? '' : 'is:' + c.id + ':' + k)}>Exhaustion {E.exhaustion(c)}</button><button aria-label="One level of Exhaustion more" onClick={() => act(st => E.setExhaustion(st, c.id, E.exhaustion(c) + 1))}>+</button></span>
        : <span key={k} class={'cond on two' + (open === 'is:' + k ? ' sel' : '')} data-cond={k}><button class="cn" aria-expanded={open === 'is:' + k} title="What it does, and when it ends" onClick={() => setOpen(open === 'is:' + k ? '' : 'is:' + c.id + ':' + k)}>{k}{k === 'Concentrating' && c.spell ? <small>{c.spell}</small> : (c.ends || {})[k] ? <small>{endSays(c.ends[k])}</small> : null}</button><button class="off" aria-label={'Remove ' + k} title={'Remove ' + k} onClick={() => act(st => E.toggleCondition(st, c.id, k))}>×</button></span>))}
      <button class={'cond add' + (open && open !== 'do' ? ' on' : '')} aria-label={'Add a condition to ' + c.name} aria-expanded={open === true} onClick={() => setOpen(open === true ? '' : c.id)}>＋</button>
      {(c.did || []).map((d, i) => <span key={d.k + d.as + i} class="cond two did" data-did={d.k}><span class="cn">{E.actName(d.k)}{d.as === 'bonus' ? <> <small>bonus</small></> : d.as === 'extra' ? <> <small>extra</small></> : null}</span><button class="off" aria-label={'Take back ' + E.actName(d.k)} title="Take it back" onClick={() => act(st => E.dropAct(st, c.id, d.k, d.as))}>×</button></span>)}
      <Walked c={c} />
      {!calm && <button class={'cond doadd' + (open === 'do' ? ' on' : '')} data-do aria-expanded={open === 'do'} title="Dash, Disengage, Dodge and the rest. It goes when the next turn begins" onClick={() => setOpen(open === 'do' ? '' : 'do:' + c.id)}>Actions</button>}
      {open === 'do' && <Doing c={c} act={act} />}
      {!calm && <button class={'cond react' + (c.reaction ? ' on' : '')} title="Reaction used" onClick={() => act(st => E.toggleReaction(st, c.id))}>↺ Reaction</button>}
      {open === true && (
        <div class="condpop" role="menu">
          {CONDITIONS.map(k => <button key={k} role="menuitemcheckbox" aria-checked={c.conds.includes(k)} class={(c.conds.includes(k) ? 'on' : '') + ((c.ci || []).includes(k) ? ' imm' : '')} title={(c.ci || []).includes(k) ? 'Immune to this' : ''} onClick={() => act(st => (k === 'Concentrating' && !c.conds.includes(k) ? E.concentrate(st, c.id) : E.toggleCondition(st, c.id, k)))}>{k}</button>)}
          <OwnCond c={c} act={act} />
          {!calm && <button class="more" data-defs onClick={() => setOpen('def:' + c.id)}>Resistances…</button>}
          {!c.pc && <button class="more" data-pw onClick={() => setOpen('pw:' + c.id)}>Attacks and uses…</button>}
        </div>
      )}
      {typeof open === 'string' && open.startsWith('is:') && c.conds.includes(open.slice(3)) && <CondHelp key={open} c={c} k={open.slice(3)} act={act} setOpen={setOpen} />}
    </div>
    {!calm && <Defence c={c} act={act} open={open === 'def'} setOpen={setOpen} line={line} />}
  </>);
}

/* damage to somebody who is concentrating: the save that is due, with its DC */
function Hold({ c, act }) {
  if (!c.saves || !c.saves.length) return null;
  return (
    <div class="death hold">
      <strong>Concentration: CON save, DC {c.saves[0]}</strong>{c.saves.length > 1 && <small>and {c.saves.length - 1} more</small>}
      <button title="They keep the spell" onClick={() => act(s => E.holdSave(s, c.id, true))}>Kept</button>
      <button title="The spell ends" onClick={() => act(s => E.holdSave(s, c.id, false))}>Lost</button>
    </div>
  );
}
/* it has just been brought to 0: a melee attack may leave it alive */
function Fell({ c, act }) {
  if (c.pc || c.hp > 0 || !c.was) return null;
  return <div class="death fell"><button data-ko title="With a melee attack: it is Unconscious at 1 hit point instead" onClick={() => act(s => E.knockOut(s, c.id))}>Knocked out, not dead</button></div>;
}
function Death({ c, act }) {
  if (!c.pc || c.hp > 0) return null;
  const st = deathState(c), d = c.ds || { s: 0, f: 0 };
  return (
    <div class={'death ' + st}>
      <strong>{st === 'dead' ? 'Dead' : st === 'stable' ? 'Stable' : 'Dying'}</strong>
      <span class="pips" aria-label={d.s + ' successes'}>{[0, 1, 2].map(i => <i key={i} class={i < d.s ? 'ok' : ''} />)}</span>
      {st === 'dying' && <button title="Death save made" onClick={() => act(s => E.deathSave(s, c.id, 'success'))}>✓</button>}
      {st === 'dying' && <button title="Death save failed" onClick={() => act(s => E.deathSave(s, c.id, 'fail'))}>✗</button>}
      <span class="pips f" aria-label={d.f + ' failures'}>{[0, 1, 2].map(i => <i key={i} class={i < d.f ? 'bad' : ''} />)}</span>
      {st === 'dying' && <><button title="Natural 1: two failures" onClick={() => act(s => E.deathSave(s, c.id, 'nat1'))}>1</button>
        <button title="Natural 20: awake with 1 hit point" onClick={() => act(s => E.deathSave(s, c.id, 'nat20'))}>20</button></>}
    </div>
  );
}

/* what a creature resists, for one that was in the fight before 3.6.0; undefined as long as the monster book is not there yet */
const defFor = (c, players) => { const m = c.mon && monsterByKey(c.mon), p = c.pc && players.find(x => x.name === c.name); return m ? combatSpec(m).def : p ? p.def || null : c.mon ? undefined : null; };
const openOf = (at, id) => (at === id ? true : at === 'def:' + id ? 'def' : at === 'pw:' + id ? 'pw' : at === 'do:' + id ? 'do' : at.startsWith('is:' + id + ':') ? 'is:' + at.slice(id.length + 4) : false);
const Card = memo(function Card({ c, now, act, open, setCondFor, openStat, refs, onPick, picked, onAttack }) {
  return (
    <article class={'cc' + (now ? ' now' : '') + (picked ? ' picked' : '') + (isDown(c) ? ' down' : '') + (c.pc ? ' pc' : '')} data-cid={c.id}>
      <header>
        <button class="who" onClick={() => (onPick ? onPick(c) : c.mon && openStat(c.mon))} title={onPick ? 'Show it, here and on the map' : c.mon ? 'Show the stat block' : ''}>{c.name}</button>
        {c.ac != null && <span class="ac" title="Armour class">{c.ac}</span>}
        <button class="x" aria-label={'Remove ' + c.name} onClick={() => act(st => E.removeCombatant(st, c.id))}>×</button>
      </header>
      <Bar c={c} onFocus={() => refs.current[c.id] && refs.current[c.id].focus()} />
      <HpInput c={c} act={act} inputRef={el => { refs.current[c.id] = el; }} />
      <Death c={c} act={act} />
      <Fell c={c} act={act} />
      <Hold c={c} act={act} />
      <Powers c={c} act={act} now={now} open={open === 'pw'} setOpen={setCondFor} onAttack={onAttack} />
      <Conds c={c} act={act} open={open} setOpen={setCondFor} />
    </article>
  );
});

const Stack = memo(function Stack({ g, curId, act, condFor, setCondFor, openStat, refs, onPick, picked, onAttack }) {
  const [open, setOpen] = useState(true);
  const up = g.members.filter(m => !isDown(m)).length;
  const cur = curId ? { id: curId } : null, same = g.members.every(m => JSON.stringify(m.def) === JSON.stringify(g.members[0].def));      // told once for all of a kind
  return (
    <article class={'cc stack' + (g.members.some(m => cur && m.id === cur.id) ? ' now' : '')} data-stack={g.mon}>
      <header>
        <button class="who" onClick={() => openStat(g.mon)} title="Show the stat block">{g.name}</button>
        <span class="count">{up} of {g.members.length} up</span>
        <button class="x" aria-label={open ? 'Fold the stack' : 'Open the stack'} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
      </header>
      <div class="pipsrow" aria-hidden="true">{g.members.map(m => <i key={m.id} class={hpTone(m)} title={m.name + ' ' + m.hp + '/' + m.maxHp} />)}</div>
      {open && same && <Defence c={g.members[0]} ids={g.members.map(m => m.id)} at={'def:' + g.mon} act={act} open={condFor === 'def:' + g.mon} setOpen={setCondFor} />}
      {open && g.members.map(m => (
        <div key={m.id} class={'mem' + (cur && m.id === cur.id ? ' now' : '') + (picked === m.id ? ' picked' : '') + (isDown(m) ? ' down' : '')} data-cid={m.id}>
          <div class="mem-top">{onPick ? <button class="mem-n who" title="Show it, here and on the map" onClick={() => onPick(m)}>{m.name}</button> : <span class="mem-n">{m.name}</span>}{m.ac != null && <span class="ac sm">{m.ac}</span>}<button class="x" aria-label={'Remove ' + m.name} onClick={() => act(st => E.removeCombatant(st, m.id))}>×</button></div>
          <Bar c={m} onFocus={() => refs.current[m.id] && refs.current[m.id].focus()} />
          <HpInput c={m} act={act} inputRef={el => { refs.current[m.id] = el; }} />
          <Fell c={m} act={act} />
          <Hold c={m} act={act} />
          <Powers c={m} act={act} now={!!cur && m.id === cur.id} open={openOf(condFor, m.id) === 'pw'} setOpen={setCondFor} onAttack={onAttack} />
          <Conds c={m} act={act} open={openOf(condFor, m.id)} setOpen={setCondFor} line={!same} />
        </div>
      ))}
    </article>
  );
}, (a, b) => shallowSame({ ...a, g: 0 }, { ...b, g: 0 }) && a.g.mon === b.g.mon && a.g.name === b.g.name && a.g.members.length === b.g.members.length && a.g.members.every((m, i) => m === b.g.members[i]));

function Ribbon({ state, act }) {
  const [drag, setDrag] = useState('');
  const [edit, setEdit] = useState('');
  const cur = state.combatants[state.turn];
  const next = state.combatants.find((c, i) => i > state.turn && !isDown(c)) || state.combatants.find(c => !isDown(c) && c !== cur);
  const rib = useRef(), mark = useRef(), seen = useRef({ id: '', placed: false });
  /* the gold marker slides from one creature to the next (and the row scrolls to keep it in view) */
  useLayoutEffect(() => {
    const r = rib.current, m = mark.current; if (!r || !m) return;
    const el = cur && r.querySelector('[data-rid="' + cur.id + '"]');
    if (!el) { m.style.opacity = '0'; seen.current.placed = false; return; }
    const s = seen.current, first = !s.placed;
    if (first) m.style.transition = 'none';
    m.style.width = el.offsetWidth + 'px'; m.style.height = el.offsetHeight + 'px'; m.style.transform = 'translate(' + el.offsetLeft + 'px,' + (el.offsetTop - 3) + 'px)'; m.style.opacity = '1';
    if (first) { void m.offsetWidth; m.style.transition = ''; s.placed = true; }
    const order = state.combatants.map(c => c.id).join(); if (s.order !== undefined && (s.id !== cur.id || s.order !== order)) { const left = el.offsetLeft - (r.clientWidth - el.offsetWidth) / 2; if (el.offsetLeft < r.scrollLeft || el.offsetLeft + el.offsetWidth > r.scrollLeft + r.clientWidth) r.scrollTo({ left: Math.max(0, left), behavior: fxOn() ? 'smooth' : 'auto' }); }
    s.id = cur.id; s.order = order;
  });
  return (
    <div class="ribbon" ref={rib} role="list" aria-label="Turn order">
      <span class="rmark" ref={mark} aria-hidden="true" />
      {state.combatants.map((c, i) => (
        <div key={c.id} role="listitem" draggable="true" data-rid={c.id} class={'rc' + (cur && c.id === cur.id ? ' now' : '') + (next && c.id === next.id ? ' next' : '') + (isDown(c) ? ' down' : '') + (drag === c.id ? ' dragging' : '') + (c.pc ? ' pc' : '')}
          onDragStart={e => { setDrag(c.id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.id); } catch (x) { /* some browsers */ } }}
          onDragEnd={() => setDrag('')}
          onDragOver={e => { if (drag) e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); if (drag && drag !== c.id) { const from = state.combatants.findIndex(x => x.id === drag); act(st => moveInit(st, drag, from < i ? i : i)); } setDrag(''); }}>
          <span class="face" style={{ '--h': hue(c.mon || c.name) }}>{initials(c.name)}</span>
          <span class="rn">{c.name}</span>
          {edit === c.id
            ? <input class="init-in" ref={el => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }} type="number" value={c.init} onBlur={() => setEdit('')} onKeyDown={e => { if (e.key === 'Enter') { act(st => E.setInit(st, c.id, e.currentTarget.value)); setEdit(''); } if (e.key === 'Escape') setEdit(''); }} />
            : <button class={'init' + (c.pc && !c.init ? ' unset' : '')} title="Initiative (click to change)" onClick={() => setEdit(c.id)}>{c.pc && !c.init ? 'init?' : String(c.init)}</button>}
          <span class={'mini ' + hpTone(c)}><i style={{ width: (c.maxHp ? Math.max(0, Math.min(100, c.hp / c.maxHp * 100)) : 0) + '%' }} /></span>
        </div>
      ))}
    </div>
  );
}

export function AddCreature({ act, players }) {
  const srd = useSrd();
  const [q, setQ] = useState('');
  const [n, setN] = useState(1);
  const hits = useMemo(() => (srd && q.trim().length >= 2 ? searchMonsters(srd, { q }).slice(0, 7) : []), [srd, q]);
  const add = m => { act(st => E.addCombatant(st, { ...combatSpec(m), init: 'roll', count: n })); setQ(''); setN(1); };
  return (
    <div class="addc">
      <input id="cbAdd" value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Add a creature: type its name" aria-label="Add a creature" autocomplete="off" />
      <input class="num" type="number" min="1" max="30" value={n} onInput={e => setN(Math.max(1, Math.min(30, +e.currentTarget.value || 1)))} aria-label="How many" />
      {hits.length > 0 && (
        <div class="addres" role="listbox">
          {hits.map(m => <button key={m.key} role="option" data-add={m.key} onClick={() => add(m)}><span>{m.n}</span><small>CR {crLabel(m.cr)} · {m.t}</small></button>)}
        </div>
      )}
    </div>
  );
}

/* no fight: how the party is. The next fight begins like this. Hit points and conditions are changed as on a card in a fight */
function PartyNow({ players }) {
  const [, tick] = useState(0), [condFor, setCondFor] = useState(''), refs = useRef({});
  useEffect(() => party.subscribe(() => tick(x => x + 1)), []);
  if (!players.length) return null;
  const hurt = players.some(p => party.get(p.name));
  return (
    <section class="pnow" aria-label="The party now" onClick={e => { if (!e.composedPath().some(n => n.classList && n.classList.contains('conds'))) setCondFor(''); }}>
      <div class="pnow-top"><h4>The party now</h4>
        {party.rested ? <button class="chipb" id="cbUnrest" onClick={() => party.undoRest()}>Undo the rest</button>
          : <button class="chipb" id="cbRest" disabled={!hurt} title={hurt ? 'All hit points back, one level of Exhaustion less, no temporary hit points and no concentration' : 'Everybody is at full strength'} onClick={() => party.rest(players)}>Long rest</button>}</div>
      <div class="cards">{players.map(p => { const c = party.card(p), act = fn => party.act(p, fn); return (
        <article key={p.path} class="cc pc" data-hero={p.name}>
          <header><span class="who">{p.name}</span>{p.ac != null && <span class="ac" title="Armour class">{p.ac}</span>}</header>
          <Bar c={c} onFocus={() => refs.current[c.id] && refs.current[c.id].focus()} />
          <HpInput c={c} act={act} inputRef={el => { refs.current[c.id] = el; }} />
          <Death c={c} act={act} />
          <Hold c={c} act={act} />
          <Conds c={c} act={act} open={openOf(condFor, c.id)} setOpen={setCondFor} calm />
        </article>); })}</div>
    </section>
  );
}

export function CombatPanel({ combat, players, openStat, session, onRan, onRecap, say, onPick, picked = '', hit = null }) {
  const srdList = useSrd();
  const encs = session ? parseEncounters(session.body).filter(e => e.items.length) : [];
  const loadEnc = enc => {
    if (!srdList) return;
    const { found, missing: miss0 } = resolveItems(enc.items, srdList);
    // a name that is not exact ("Goblin") is read as the closest creature whose name starts with it ("Goblin Warrior"), and you are told
    const missing = [], guessed = [];
    for (const it of miss0) {
      const k = it.name.toLowerCase().replace(/s$/, '');
      const c = srdList.filter(m => String(m.n).toLowerCase().startsWith(k)).sort((a, b) => String(a.n).length - String(b.n).length || (a.cr || 0) - (b.cr || 0))[0];
      if (c) { found.push({ m: c, qty: it.qty, name: it.name }); guessed.push(it.name + ' → ' + c.n); } else missing.push(it);
    }
    combat.act(st => { for (const f of found) E.addCombatant(st, { ...combatSpec(f.m), init: 'roll', count: f.qty }); });
    if (say && (missing.length || guessed.length)) say((guessed.length ? 'Read as ' + guessed.join(', ') + '. ' : '') + (missing.length ? 'Not in the monster book: ' + missing.map(m => m.qty + '× ' + m.name).join(', ') + '. Add them by name.' : ''));
    if (onRan) onRan(enc);
  };
  const encBar = encs.length > 0 && (
    <div class="encs" aria-label="Encounters in this session">{encs.map(e => <button key={e.start} class={'chipb' + (e.ran ? '' : ' go')} data-enc={e.title} title={e.items.map(i => i.qty + '× ' + i.name).join(', ') + (e.ran ? ' (ran ' + e.ran + ')' : '')} onClick={() => loadEnc(e)}>▶ {e.title}</button>)}</div>
  );
  const [, tick] = useState(0);
  useEffect(() => combat.subscribe(() => tick(x => x + 1)), [combat]);
  const raw = combat.get(), state = raw && raw.combatants.some(c => c.def === undefined) ? { ...raw, combatants: raw.combatants.map(c => (c.def === undefined ? { ...c, def: defFor(c, players) } : c)) } : raw;
  /* a fight from before 3.6.0 does not say yet what its creatures resist */
  const act = useCallback(fn => combat.act(st => { st.combatants.forEach(c => { if (c.def === undefined) c.def = defFor(c, playersRef.current); }); fn(st); }), [combat]);
  const playersRef = useRef(players); playersRef.current = players;
  const [several, setSeveral] = useState(false);
  useEffect(() => { if (hit) setSeveral(true); }, [hit && hit.n]);
  const [atk, setAtk] = useState(null), [pre, setPre] = useState(null), [sur, setSur] = useState(false), nth = useRef(0);
  const closeSeveral = () => { setSeveral(false); setPre(null); if (hit) hit.done(); }, esc = useRef(); esc.current = () => { const was = several || atk || sur; if (several) closeSeveral(); setAtk(null); setSur(false); return !!was; };
  /* an attack of the stat block: against one, or (a save) against several, with its dice and type filled in */
  const onAttack = useCallback((id, i) => {
    const st = combat.get(), c = st && st.combatants.find(x => x.id === id), a = c && attacksFor(c)[i]; if (!a) return;
    const n = ++nth.current;
    if (a.save) { setAtk(null); setPre({ n, id, name: a.name, who: c.name, text: a.parts[0].dice || String(a.parts[0].n), type: a.parts[0].type, more: a.parts.slice(1), save: a.save, dc: a.dc, half: a.half }); setSeveral(true); }
    else { setSeveral(false); setAtk({ id, i, n }); }
  }, [combat]);
  const openRef = useRef(openStat); openRef.current = openStat;
  const openStable = useCallback(id => openRef.current(id), []);
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const pickStable = useCallback(c => pickRef.current(c), []), pick = onPick ? pickStable : undefined;
  const [condFor, setCondFor] = useState('');
  const refs = useRef({});
  const can = combat.can();
  useEffect(() => {
    const k = e => {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n' || e.key === 'N') { if (combat.get() && combat.get().combatants.length) { e.preventDefault(); combat.next(); } }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [combat]);
  /* Ctrl/Cmd+Z after something was done in Combat takes that back; after a click elsewhere it belongs to the note again. In a box with something typed in it, it is the box's own. */
  const root = useRef();
  useEffect(() => {
    let mine = false;
    const down = e => { mine = !!(root.current && root.current.contains(e.target)); };
    const k = e => {
      const key = e.key.toLowerCase(), t = e.target; if (key === 'escape' && mine) { setCondFor(''); if (esc.current()) e.stopPropagation(); }
      if (!(e.metaKey || e.ctrlKey) || e.altKey || (key !== 'z' && key !== 'y') || !mine) return;
      if (t && t !== document.body && !(root.current && root.current.contains(t))) return;
      if (t && t.tagName === 'INPUT' && t.value && t.type !== 'checkbox') return;
      e.preventDefault(); if (key === 'y' || e.shiftKey) combat.redo(); else combat.undo();
    };
    window.addEventListener('pointerdown', down, true); window.addEventListener('focusin', down, true); window.addEventListener('keydown', k, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('focusin', down, true); window.removeEventListener('keydown', k, true); };
  }, [combat]);
  /* the heroes as they are: hurt from the last fight, unless they rested */
  const addParty = async () => { await party.ready(); act(st => { for (const p of playersRef.current) if (!st.combatants.some(c => c.pc && c.name === p.name)) joinAs(st, heroSpec(p), party.get(p.name)); }); };
  if (combat.away) {
    const { who, round, up } = combat.away;
    return (
      <div class="cb cb-empty">
        <h3>The fight is run from {who}</h3>
        <p>{round ? 'Round ' + round + (up ? ', ' + up + ' is up. ' : '. ') : ''}One window runs a fight at a time, so nothing is changed twice.</p>
        <button class="big" id="cbTake" onClick={() => combat.take_()}>Carry on here</button>
      </div>
    );
  }
  if (!state) {
    return (
      <div class="cb cb-empty" ref={root}>
        <h3>No fight running</h3>
        <p>Start with your party, then add the creatures.</p>
        {encBar}
        <button class="big" id="cbStart" onClick={() => { addParty(); }}>Start a fight{players.length ? ' with the party' : ''}</button>
        {combat.can().undo && <button class="link" onClick={() => combat.undo()}>Bring back the last fight</button>}
        <PartyNow players={players} />
      </div>
    );
  }
  setLive(state);
  const cur = state.combatants[state.turn];
  const groups = groupsOf(state);
  const noInit = state.combatants.some(c => c.pc && !c.init);
  return (
    <div class="cb" ref={root} onClick={e => { if (!e.composedPath().some(n => n.classList && n.classList.contains('conds'))) setCondFor(''); }}>
      <div class="cb-top">
        <div class="round"><small>Round</small><b id="cbRound" key={state.round}>{state.round}</b></div>
        <div class="up"><small>{state.opened ? 'Up now' : 'First up'}</small><b key={cur ? cur.id : ''}>{cur ? cur.name : '—'}</b></div>
        <button class="big next" id="cbNext" disabled={!state.combatants.length} onClick={() => combat.next()} title={state.opened ? 'Next turn (N)' : 'Everyone has their initiative: begin with the first (N)'}>{state.opened ? 'Next turn ▶' : 'Begin ▶'}</button>
        <div class="tools">
          <button id="cbUndo" disabled={!can.undo} onClick={() => combat.undo()} title="Undo the last change (Ctrl or Cmd+Z)">↶ Undo</button>
          <button id="cbRedo" disabled={!can.redo} onClick={() => combat.redo()} title="Redo">↷</button>
          <button id="cbSeveral" class={several ? 'on' : ''} aria-expanded={several} disabled={!state.combatants.length} onClick={() => { setAtk(null); if (several) closeSeveral(); else setSeveral(true); }} title="One spell on several creatures: all of it, half or none for each">Hit several</button>
          {!state.opened && <button id="cbSurprise" class={sur ? 'on' : ''} aria-expanded={sur} disabled={!state.combatants.length} onClick={() => setSur(!sur)} title="Who did not see it coming: disadvantage on initiative">Surprised</button>}
          <button id="cbRollFoes" onClick={() => act(st => E.rollEnemies(st))} title="Roll initiative for every creature that isn't a player">🎲 Roll enemies</button>
          {players.length > 0 && <button id="cbAddParty" onClick={addParty}>+ Party</button>}
          {onRecap && <button id="cbRecap" onClick={async () => { const md = E.summaryMarkdown(state, new Date().toISOString().slice(0, 10)); if (await onRecap(md, state.recap) === true) combat.mark('recap', md); }} title="Write who is up and who fell into the session notes">Save recap</button>}
          <button id="cbEnd" class="end" onClick={() => combat.end()} title="End the fight (Undo brings it back)">End</button>
        </div>
      </div>
      <Due state={state} act={act} />
      <Between state={state} act={act} />
      {sur && !state.opened && <Surprise state={state} act={act} onClose={() => setSur(false)} />}
      {several && <Several state={state} act={act} hit={hit} pre={pre} say={say} onClose={closeSeveral} />}
      {atk && <Attack state={state} at={atk} act={act} say={say} onClose={() => setAtk(null)} />}
      {encBar}
      <AddCreature act={act} players={players} />
      {noInit && <div class="hint">Ask the players for their initiative, then click <b>init?</b> on their card to type it in.</div>}
      <Ribbon state={state} act={act} />
      <div class="cards">
        {groups.map(g => g.kind === 'solo'
          ? <Card key={g.c.id} c={g.c} now={!!cur && g.c.id === cur.id} act={act} open={openOf(condFor, g.c.id)} setCondFor={setCondFor} openStat={openStable} refs={refs} onPick={pick} picked={picked === g.c.id} onAttack={onAttack} />
          : <Stack key={g.mon} g={g} curId={cur && g.members.some(m => m.id === cur.id) ? cur.id : ''} act={act} condFor={condFor === 'def:' + g.mon || g.members.some(m => openOf(condFor, m.id)) ? condFor : ''} setCondFor={setCondFor} openStat={openStable} refs={refs} onPick={pick} picked={g.members.some(m => m.id === picked) ? picked : ''} onAttack={onAttack} />)}
      </div>
      {state.log && state.log.length > 0 && <div class="clog" aria-label="What just happened">{state.log.filter(l => l.text).slice(-3).reverse().map((l, i) => <div key={i}><small>R{l.r}</small> {l.text}</div>)}</div>}
    </div>
  );
}
