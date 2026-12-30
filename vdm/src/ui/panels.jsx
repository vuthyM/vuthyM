import { bodyOfNote, eyesOfNote } from '../lib/eyes.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fxLevel, pulse, sparks } from './fx.js';
import { defenceOfNote, heroSpec } from '../lib/heroes.js';
import { party, joinAs } from '../lib/party.js';
import { searchMonsters, statBlockMarkdown, crLabel, combatSpec, SRD_CREDIT } from '../../../dmforge-v2/src/core/monsters.js';
import { rollDice } from '../../../dmforge-v2/src/core/roller.js';
import { E } from '../lib/combatx.js';
import { book, loadBook } from '../lib/monsterbook.js';
import { renderBlock } from '../lib/render.js';

/* every creature: the monster book, and the campaign's own (lib/monsterbook.js) */
export function useSrd() {
  const [, tick] = useState(0);
  useEffect(() => { if (!book()) loadBook().then(() => tick(x => x + 1)).catch(() => {}); }, []);
  return book();
}

const num = v => { const m = /-?\d+/.exec(String(v ?? '')); return m ? +m[0] : null; };
export const playersOf = store => store.all().filter(n => n.type === 'player').map(n => ({ path: n.path, name: n.name, hp: num(n.fm.hp), ac: num(n.fm.ac), level: num(n.fm.level), klass: String(n.fm.class || ''), eyes: eyesOfNote(n.fm), body: bodyOfNote(n.fm), def: defenceOfNote(n.fm) })).map(p => ({ ...p, now: party.now(p) }));     // now: how they are, after what happened to them

export function PartyPanel({ players, combat }) {
  const add = async p => { await party.ready(); combat.act(st => { if (!st.combatants.some(c => c.pc && c.name === p.name)) joinAs(st, heroSpec(p), party.get(p.name)); }); };
  const [, tick] = useState(0); useEffect(() => party.subscribe(() => tick(x => x + 1)), []);
  if (!players.length) return <p class="muted">No players yet. Add a note in the Players folder.</p>;
  return (
    <ul class="party">
      {players.map(p => (
        <li key={p.path}><div><b>{p.name}</b><small>{[p.klass, p.level != null ? 'level ' + p.level : ''].filter(Boolean).join(' · ')}</small></div>
          <span class="stat" title="Hit points">{p.hp == null ? '–' : party.now(p).hp}{p.hp != null && party.now(p).hp !== p.hp && <i> / {p.hp}</i>}<small>HP</small></span><span class="stat" title="Armour class">{p.ac ?? '–'}<small>AC</small></span>
          <button class="chipb" onClick={() => add(p)}>Add to fight</button></li>
      ))}
    </ul>
  );
}

const DIE = [4, 6, 8, 10, 12, 20, 100];

/* The dice tumble: the roll is made first (see roller.js), then the dice hop, spin and land on their numbers. The numbers flickering past are only for show. */
const SHAPE = { 4: '50,6 95,90 5,90', 6: '14,14 86,14 86,86 14,86', 8: '50,3 94,50 50,97 6,50', 10: '50,3 94,38 50,97 6,38', 12: '50,4 96,38 78,94 22,94 4,38', 100: '50,3 94,38 50,97 6,38' };
const HEX = '50,3 93,27 93,73 50,97 7,73 7,27';
function facesOf(r) {
  const out = [];
  for (const p of r.parts) {
    if (p.kind !== 'dice') continue;
    const left = p.used.slice();
    for (const v of p.rolls) { const i = left.indexOf(v); if (i >= 0) { left.splice(i, 1); out.push({ sides: p.sides, value: v }); } else out.push({ sides: p.sides, value: v, dim: true }); }
  }
  return out.slice(0, 8);
}
function Die({ f, ms, delay, small }) {
  const el = useRef();
  const [shown, setShown] = useState(ms ? 1 + Math.floor(Math.random() * f.sides) : f.value);
  const [landed, setLanded] = useState(!ms);
  useEffect(() => {
    if (!ms) return undefined;
    const full = fxLevel() === 'full', h = full ? 38 : 12;
    const a = pulse(el.current, [
      { transform: 'translateY(0) rotate(0deg) scale(1)' },
      { transform: 'translateY(' + -h + 'px) rotate(200deg) scale(1.12)', offset: .28 },
      { transform: 'translateY(0) rotate(400deg) scale(.96,1.04)', offset: .52 },
      { transform: 'translateY(' + -h * .3 + 'px) rotate(500deg) scale(1.02)', offset: .72 },
      { transform: 'translateY(0) rotate(560deg) scale(1.06,.94)', offset: .88 },
      { transform: 'translateY(0) rotate(560deg) scale(1)' }], { duration: ms, delay, easing: 'cubic-bezier(.35,.1,.4,1)' });
    const t0 = performance.now() + delay; let prev = 0, raf = 0, stop = false;
    const tick = () => {
      if (stop) return;
      const e = performance.now() - t0, p = e / ms;
      if (p >= .86) { setShown(f.value); setLanded(true); return; }
      if (e > 0 && e - prev > 40 + p * 150) { prev = e; setShown(1 + Math.floor(Math.random() * f.sides)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); if (a && a.cancel) a.cancel(); };
  }, []);
  const crit = landed && f.sides === 20 && f.value === 20 && !f.dim, fumble = landed && f.sides === 20 && f.value === 1 && !f.dim;
  useEffect(() => {
    if (crit) sparks(el.current);
    if (fumble) pulse(el.current, [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px) rotate(-3deg)' }, { transform: 'translateX(6px) rotate(3deg)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }], { duration: 460 });
  }, [crit, fumble]);
  return (
    <span ref={el} class={'die' + (small ? ' sm' : '') + (f.dim ? ' lost' : '') + (crit ? ' crit' : '') + (fumble ? ' fumble' : '')} data-sides={f.sides} data-value={f.value}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><polygon class="face" points={f.sides === 20 ? HEX : (SHAPE[f.sides] || HEX)} />{f.sides === 20 && <g class="edge"><polygon points="50,24 78,70 22,70" /><path d="M50 24V3M50 24L7 27M50 24L93 27M22 70L7 27M22 70L7 73M22 70L50 97M78 70L93 27M78 70L93 73M78 70L50 97" /></g>}</svg>
      <b>{shown}</b>
    </span>
  );
}
function Faces({ item }) {
  const faces = facesOf(item.r);
  if (!faces.length) return null;
  const lvl = fxLevel(), ms = lvl === 'off' ? 0 : lvl === 'subtle' ? 420 : 950;
  return <div class="dfaces" aria-hidden="true">{faces.map((f, i) => <Die key={item.id + ':' + i} f={f} ms={ms} delay={ms ? i * 110 : 0} small={faces.length > 3} />)}</div>;
}
const settleMs = r => { const n = Math.min(8, r.parts.reduce((k, p) => k + (p.kind === 'dice' ? p.rolls.length : 0), 0)); const lvl = fxLevel(); return lvl === 'off' ? 0 : (lvl === 'subtle' ? 420 : 950) + Math.max(0, n - 1) * 110 + 60; };

export function DicePanel() {
  const [hist, setHist] = useState([]);
  const [expr, setExpr] = useState('');
  const [mode, setMode] = useState('normal');
  const [bad, setBad] = useState(false);
  const [rolling, setRolling] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const roll = e => {
    const r = rollDice(e, { mode }); if (!r) { setBad(true); return; }
    setBad(false); setHist(h => [{ id: Date.now() + Math.random(), expr: e, mode, r }, ...h].slice(0, 8));
    clearTimeout(timer.current); const ms = settleMs(r); setRolling(ms > 0); if (ms > 0) timer.current = setTimeout(() => setRolling(false), ms);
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
      {last && <Faces item={last} key={last.id} />}
      {last && <div class={'dice-res' + (last.r.crit ? ' crit' : last.r.fumble ? ' fumble' : '') + (rolling ? ' rolling' : '')} id="diceRes"><b id="diceTotal">{last.r.total}</b><small>{last.expr}{last.mode !== 'normal' ? ' · ' + (last.mode === 'adv' ? 'advantage' : 'disadvantage') : ''}</small></div>}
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
