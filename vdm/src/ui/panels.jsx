import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadSrd, searchMonsters, statBlockMarkdown, crLabel, combatSpec, SRD_CREDIT } from '../../../dmforge-v2/src/core/monsters.js';
import { rollDice } from '../../../dmforge-v2/src/core/roller.js';
import { E } from '../lib/combatx.js';
import { renderBlock } from '../lib/render.js';

let srdCache = null;
export function useSrd() {
  const [list, setList] = useState(srdCache);
  useEffect(() => { if (!srdCache) loadSrd().then(l => { srdCache = l; setList(l); }).catch(() => {}); }, []);
  return list;
}
export const monsterByKey = key => (srdCache || []).find(m => m.key === key);

const num = v => { const m = /-?\d+/.exec(String(v ?? '')); return m ? +m[0] : null; };
export const playersOf = store => store.all().filter(n => n.type === 'player').map(n => ({ path: n.path, name: n.name, hp: num(n.fm.hp), ac: num(n.fm.ac), level: num(n.fm.level), klass: String(n.fm.class || '') }));

export function PartyPanel({ players, combat }) {
  const add = p => combat.act(st => { if (!st.combatants.some(c => c.pc && c.name === p.name)) E.addCombatant(st, { name: p.name, init: 0, hp: p.hp ?? 10, maxHp: p.hp ?? 10, ac: p.ac ?? null, pc: true }); });
  if (!players.length) return <p class="muted">No players yet. Add a note in the Players folder.</p>;
  return (
    <ul class="party">
      {players.map(p => (
        <li key={p.path}><div><b>{p.name}</b><small>{[p.klass, p.level != null ? 'level ' + p.level : ''].filter(Boolean).join(' · ')}</small></div>
          <span class="stat" title="Hit points">{p.hp ?? '–'}<small>HP</small></span><span class="stat" title="Armour class">{p.ac ?? '–'}<small>AC</small></span>
          <button class="chipb" onClick={() => add(p)}>Add to fight</button></li>
      ))}
    </ul>
  );
}

const DIE = [4, 6, 8, 10, 12, 20, 100];
export function DicePanel() {
  const [hist, setHist] = useState([]);
  const [expr, setExpr] = useState('');
  const [mode, setMode] = useState('normal');
  const [bad, setBad] = useState(false);
  const roll = e => {
    const r = rollDice(e, { mode }); if (!r) { setBad(true); return; }
    setBad(false); setHist(h => [{ id: Date.now() + Math.random(), expr: e, mode, r }, ...h].slice(0, 8));
  };
  const last = hist[0];
  return (
    <div class="dice">
      <div class="dice-row" role="group" aria-label="Roll one die">{DIE.map(d => <button key={d} data-die={d} onClick={() => roll('d' + d)}>d{d}</button>)}</div>
      <div class="dice-row modes" role="radiogroup" aria-label="Advantage or disadvantage">
        {[['normal', 'Normal'], ['adv', 'Advantage'], ['dis', 'Disadvantage']].map(([v, l]) => <button key={v} role="radio" aria-checked={mode === v} class={mode === v ? 'on' : ''} onClick={() => setMode(v)}>{l}</button>)}
      </div>
      <form class="dice-form" onSubmit={e => { e.preventDefault(); if (expr.trim()) roll(expr); }}>
        <input id="diceExpr" value={expr} onInput={e => { setExpr(e.currentTarget.value); setBad(false); }} placeholder="2d6+3  d20+5  4d6kh3" class={bad ? 'bad' : ''} aria-label="Dice expression" />
        <button class="chipb go" type="submit">Roll</button>
      </form>
      {last && <div class={'dice-res' + (last.r.crit ? ' crit' : last.r.fumble ? ' fumble' : '')} id="diceRes"><b id="diceTotal">{last.r.total}</b><small>{last.expr}{last.mode !== 'normal' ? ' · ' + (last.mode === 'adv' ? 'advantage' : 'disadvantage') : ''}</small></div>}
      {hist.length > 1 && <ul class="dice-hist">{hist.slice(1).map(h => <li key={h.id}><b>{h.r.total}</b> <small>{h.expr}</small></li>)}</ul>}
    </div>
  );
}

export function CompendiumPanel({ combat, selected, setSelected }) {
  const srd = useSrd();
  const [q, setQ] = useState('');
  const [n, setN] = useState(1);
  const list = useMemo(() => (srd ? searchMonsters(srd, { q }).slice(0, 60) : []), [srd, q]);
  const m = selected && (srd || []).find(x => x.key === selected);
  const html = useMemo(() => (m ? renderBlock(statBlockMarkdown(m), null) : ''), [m]);
  const add = () => combat.act(st => E.addCombatant(st, { ...combatSpec(m), init: 'roll', count: n }));
  return (
    <div class="comp">
      <div class="comp-l">
        <input value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Search monsters" aria-label="Search monsters" />
        <div class="comp-list">{!srd && <p class="muted">Loading…</p>}{list.map(x => <button key={x.key} class={x.key === selected ? 'on' : ''} data-mon={x.key} onClick={() => setSelected(x.key)}><span>{x.n}</span><small>CR {crLabel(x.cr)}</small></button>)}</div>
      </div>
      <div class="comp-r">
        {m ? <>
          <div class="statcard" dangerouslySetInnerHTML={{ __html: html }} />
          <div class="comp-add"><input class="num" type="number" min="1" max="30" value={n} onInput={e => setN(Math.max(1, Math.min(30, +e.currentTarget.value || 1)))} aria-label="How many" /><button class="chipb go" id="compAdd" onClick={add}>Add to the fight</button></div>
          {m.src === 'srd' && <p class="credit">{SRD_CREDIT}</p>}
        </> : <p class="muted">Pick a creature to see its stat block.</p>}
      </div>
    </div>
  );
}
