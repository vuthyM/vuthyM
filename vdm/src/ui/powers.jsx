import { useEffect, useRef, useState } from 'preact/hooks';
import { isDown, E } from '../lib/combatx.js';
import { attacksOf, rollParts } from '../../../dmforge-v2/src/core/powers.js';
import { DOES, HELPLESS } from '../../../dmforge-v2/src/core/conditions.js';
import { monsterByKey } from '../lib/monsterbook.js';

/* What a boss can do and what has to be remembered: legendary actions, uses that are counted, attacks rolled from the stat block, when a condition ends, who is surprised.
   Whatever is counted or rolled here can be changed by hand. */
let live = null;                                           // the fight as it stands, for the lists inside a card (a card itself is only drawn again when its creature changes)
export const setLive = st => { live = st; };
const attacksFor = c => { const m = c.mon && monsterByKey(c.mon); return m ? attacksOf(m) : []; };
const sign = n => (n < 0 ? '−' + -n : '+' + n);

const Pips = ({ n, max, label, onTake, onBack }) => <span class="pw-pips" role="group" aria-label={n + ' of ' + max + ' left'}>{Array.from({ length: Math.min(max, 10) }, (_, i) => <button key={i} class={i < n ? 'full' : ''} aria-label={i < n ? 'Use one: ' + label : 'Give one back: ' + label} title={i < n ? 'Use one' : 'Give one back'} onClick={i < n ? onTake : onBack} />)}{max > 10 && <small>{n}/{max}</small>}</span>;

/* on a card: what is counted for this creature, and its attacks while it is its turn */
export function Powers({ c, act, now, open, setOpen, onAttack }) {
  const uses = c.uses || [], lair = !!c.lair || (c.leg && c.leg.lair) || uses.some(u => u.lair), atks = (now || open) && !isDown(c) ? attacksFor(c) : [];
  const [text, setText] = useState(''), [bad, setBad] = useState(false);
  if (!c.leg && !uses.length && !atks.length && !open) return null;
  const add = e => { e.preventDefault(); let ok = false; act(st => { ok = E.addUse(st, c.id, text); }); if (ok) { setText(''); setBad(false); } else setBad(true); };
  return (
    <div class={'powers' + (open ? ' conds' : '')}>
      {atks.length > 0 && <div class="pw-atk" role="group" aria-label={'Attacks of ' + c.name}>{atks.map((a, i) => <button key={i} data-atk={a.name} onClick={() => onAttack(c.id, i)} title={(a.save ? a.save + ' save, DC ' + a.dc : sign(a.hit) + ' to hit') + ': ' + a.parts.map(p => (p.dice || p.n) + ' ' + p.type + (p.cond ? ' ' + p.cond : '')).join(' + ')}>{a.name} <small>{a.save ? 'DC ' + a.dc : sign(a.hit)}</small></button>)}</div>}
      {c.leg && <div class="pw-row" data-leg><span>Legendary actions</span><Pips n={c.leg.n} max={c.leg.max} label="legendary action" onTake={() => act(st => E.legendary(st, c.id, -1))} onBack={() => act(st => E.legendary(st, c.id, 1))} />{open && <button class="x" aria-label="Do not count legendary actions" onClick={() => act(st => E.dropUse(st, c.id, 'leg'))}>×</button>}</div>}
      {uses.map((u, i) => (
        <div class={'pw-row' + (u.left ? '' : ' spent')} key={u.name} data-use={u.name}><span>{u.name}</span>
          {u.kind === 'recharge'
            ? <><button class={'pw-re' + (u.left ? ' full' : '')} onClick={() => act(st => E.useAbility(st, c.id, i))} title={u.left ? 'Mark it as used' : 'Make it ready'}>{u.left ? 'Ready' : 'Used'}</button><small>{u.rolled ? 'rolled ' + u.rolled : u.n >= 6 ? 'back on a 6' : 'back on ' + u.n + ' to 6'}</small>{!u.left && <button class="pw-die" title="Roll now. By itself it is rolled when its turn starts" onClick={() => act(st => E.rollRecharge(st, c.id, i))}>Roll</button>}</>
            : <Pips n={u.left} max={u.n} label={u.name} onTake={() => act(st => E.useAbility(st, c.id, i, -1))} onBack={() => act(st => E.useAbility(st, c.id, i, 1))} />}
          {open && <button class="x" aria-label={'Do not count ' + u.name} onClick={() => act(st => E.dropUse(st, c.id, i))}>×</button>}
        </div>
      ))}
      {lair && <button class={'cond' + (c.lair ? ' on' : '')} data-lair aria-pressed={!!c.lair} title="In its lair it has one legendary action and one Legendary Resistance more" onClick={() => act(st => E.setLair(st, c.id, !c.lair))}>In its lair</button>}
      {open && <form class="pw-add" onSubmit={add}><input value={text} class={bad ? 'bad' : ''} onInput={e => { setText(e.currentTarget.value); setBad(false); }} placeholder="Fire Breath 5-6 or Misty Step 3" aria-label="Count something: a name and how often a day, or 5-6 for a recharge" autocomplete="off" /><button class="q">Count</button></form>}
    </div>
  );
}

/* on others' turns: who can still take a legendary action, by name */
export function Between({ state, act }) {
  const cur = state.combatants[state.turn];
  const list = state.opened ? state.combatants.filter(c => c.leg && c.leg.n > 0 && c !== cur && !(cur && c.id === cur.id) && !isDown(c) && !c.conds.includes('Incapacitated')) : [];
  if (!list.length) return null;
  return <div class="between" id="cbBetween">{list.map(c => (
    <div key={c.id}><span><b>{c.name}</b> after this turn, {c.leg.n} left:</span>
      {(c.leg.acts || []).map(a => { const did = a.once && (c.leg.did || []).includes(a.name); return <button key={a.name} data-la={a.name} disabled={did || a.cost > c.leg.n} title={did ? 'Once until its next turn' : ''} onClick={() => act(st => E.legendaryAct(st, c.id, a.name))}>{a.name}{a.cost > 1 ? ' (' + a.cost + ')' : ''}</button>; })}
      {!(c.leg.acts || []).length && <button onClick={() => act(st => E.legendary(st, c.id, -1))}>Use one</button>}
    </div>))}</div>;
}

/* what ends now, or is to be saved against; it goes on until the DM says so */
export function Due({ state, act }) {
  const due = E.dueOf(state), name = d => state.combatants.find(c => c.id === d.id).name;
  if (!due.length) return null;
  return <div class="dues" id="cbDue" role="status">{due.map(d => (
    <div key={d.id + d.k}>
      <span>{d.save !== undefined ? <><b>{name(d)}</b>: save against <b>{d.k}</b>{d.save ? ', ' + d.save : ''}</> : <><b>{d.k}</b> on <b>{name(d)}</b> ends now</>}</span>
      <button class="go" onClick={() => act(st => E.settle(st, d.id, d.k, true))}>{d.save !== undefined ? 'Saved' : 'It ended'}</button>
      <button onClick={() => act(st => E.settle(st, d.id, d.k, false))}>{d.save !== undefined ? 'Failed' : 'It goes on'}</button>
    </div>))}</div>;
}

/* a condition that was tapped: what it does, when it ends, and taking it off */
const same = (a, b) => !!a && a.when === b.when && a.who === b.who && a.left === (b.left || 1) && (a.save !== undefined) === (b.save !== undefined);
export function CondHelp({ c, k, act, setOpen }) {
  const cur = live && live.opened ? live.combatants[live.turn] : null, e = (c.ends || {})[k], [dc, setDc] = useState((e && e.save) || ''), [spell, setSpell] = useState(c.spell || '');
  const set = end => act(st => { E.setEnd(st, c.id, k, same(e, end) ? null : end); const x = st.combatants.find(y => y.id === c.id), o = x.ends && x.ends[k]; if (o) o.by = (st.combatants.find(y => y.id === o.who) || {}).name || ''; });
  const whos = [[c.id, 'its'], ...(cur && cur.id !== c.id ? [[cur.id, cur.name + '’s']] : [])];
  return (
    <div class="condpop helpbox" role="group" aria-label={k}>
      {(DOES[k] || ['Your own note on ' + c.name + '.']).map((l, i) => <p key={i}>{l}</p>)}
      {k === 'Concentrating' ? <form class="pw-add" onSubmit={ev => { ev.preventDefault(); act(st => E.nameSpell(st, c.id, spell)); setOpen(''); }}><input value={spell} onInput={ev => setSpell(ev.currentTarget.value)} placeholder="On which spell?" aria-label="The spell it concentrates on" autocomplete="off" maxLength="60" /><button class="q">Keep</button><button type="button" class="q" data-newspell title="Another spell: the one before ends" onClick={() => { act(st => E.concentrate(st, c.id, spell === c.spell ? '' : spell)); setOpen(''); }}>New spell</button></form>
        : k === 'Exhaustion' ? null : <>
          <p class="lab">Remind me when it ends</p>
          {whos.map(([id, w]) => [['start', 'Start of ' + w + ' next turn'], ['end', 'End of ' + w + ' next turn']].map(([when, l]) => { const v = { when, who: id }; return <button key={id + when} data-end={when + (id === c.id ? '' : ':cur')} class={same(e, v) ? 'on' : ''} onClick={() => set(v)}>{l}</button>; }))}
          <button data-end="minute" class={e && e.save === undefined && e.left > 1 ? 'on' : ''} onClick={() => set({ when: 'start', who: cur ? cur.id : c.id, left: 10 })}>After 1 minute</button>
          <button data-end="save" class={e && e.save !== undefined ? 'on' : ''} onClick={() => set({ when: 'end', who: c.id, save: dc })}>Save at the end of its turns</button>
          <input class="dc" value={dc} onInput={ev => setDc(ev.currentTarget.value)} onChange={() => e && e.save !== undefined && act(st => E.setEnd(st, c.id, k, { when: 'end', who: c.id, save: dc }))} placeholder="WIS DC 15" aria-label="Which save, and its DC" maxLength="20" />
        </>}
      <button class="off" data-off onClick={() => { act(st => (k === 'Exhaustion' ? E.setExhaustion(st, c.id, 0) : E.toggleCondition(st, c.id, k))); setOpen(''); }}>Take it off</button>
    </div>
  );
}
export const endSays = e => (!e ? '' : e.save !== undefined ? (e.save || 'save') : e.left > 1 ? e.left + ' rounds' : (e.when === 'start' ? 'to ' : 'to end of ') + (e.by || 'its') + (e.by ? '’s' : '') + ' turn');

/* before the first turn: who did not see it coming */
export function Surprise({ state, act, onClose }) {
  const foes = state.combatants.filter(c => !c.pc), party = state.combatants.filter(c => c.pc), all = l => l.length > 0 && l.every(c => c.sur), set = (l, on) => act(st => { for (const c of l) E.setSurprised(st, c.id, on); });
  return (
    <div class="several" id="cbSurpriseBox" role="group" aria-label="Who is surprised">
      <div class="sv-top"><span>Surprised: disadvantage on initiative. Creatures are rolled again; players roll twice and take the lower.</span><button type="button" class="x" aria-label="Close" onClick={onClose}>×</button></div>
      <div class="sv-quick">{foes.length > 1 && <button class={all(foes) ? 'on' : ''} onClick={() => set(foes, !all(foes))}>All enemies</button>}{party.length > 1 && <button class={all(party) ? 'on' : ''} onClick={() => set(party, !all(party))}>The party</button>}</div>
      <div class="sv-types">{state.combatants.map(c => <button key={c.id} data-sur={c.name} aria-pressed={!!c.sur} class={c.sur ? 'on' : ''} onClick={() => set([c], !c.sur)}>{c.name}</button>)}</div>
    </div>
  );
}

/* one attack of a creature: the d20 (rolled here, or typed in from the table), against whom, and the damage of the stat block; a natural 20 rolls the dice twice */
export function Attack({ state, at, act, say, onClose }) {
  const c = state.combatants.find(x => x.id === at.id), a = c && attacksFor(c)[at.i];
  const [mode, setMode] = useState(''), [die, setDie] = useState(null), [who, setWho] = useState(''), [crit, setCrit] = useState(null), [got, setGot] = useState(null), [extra, setExtra] = useState(false), box = useRef();
  const d20 = () => 1 + Math.floor(Math.random() * 20);
  const parts = a ? a.parts.filter(p => !p.cond || extra) : [], t = state.combatants.find(x => x.id === who), isCrit = crit === null ? !!die && die.n === 20 : crit;
  const damage = (k = isCrit, list = parts) => setGot(rollParts(list, k));
  const roll = (m = mode) => { const l = m ? [d20(), d20()] : [d20()], n = m === 'dis' ? Math.min(...l) : Math.max(...l); setDie({ n, l }); setCrit(null); damage(n === 20); };
  useEffect(() => { setDie(null); setGot(null); setCrit(null); setExtra(false); setWho(''); if (box.current) box.current.scrollIntoView({ block: 'nearest' }); }, [at.id, at.i, at.n]);
  if (!c || !a) return null;
  const list = state.combatants.filter(x => x.id !== c.id && !isDown(x)).sort((x, y) => (x.pc === c.pc) - (y.pc === c.pc)), total = die ? die.n + a.hit : null;
  const hits = x => (die.n === 20 ? true : die.n === 1 ? false : x.ac == null ? null : total >= x.ac), sum = got ? got.reduce((s, p) => s + p.n, 0) : 0;
  const go = () => { act(st => E.hitWith(st, who, got, { crit: isCrit, by: c.name + ', ' + a.name })); if (say) say(c.name + ', ' + a.name + ': ' + got.map(p => p.n + ' ' + p.type).join(' + ') + ' to ' + t.name + '.'); setDie(null); setGot(null); setCrit(null); setWho(''); };
  return (
    <div class="several attack" id="cbAttackBox" ref={box} role="group" aria-label={c.name + ', ' + a.name}>
      <div class="sv-top"><b>{c.name}: {a.name}</b><small class="muted">{sign(a.hit)} to hit</small><button type="button" class="x" aria-label="Close" onClick={onClose}>×</button></div>
      <div class="sv-quick at-roll">
        <button class="on" id="atRoll" onClick={() => roll()}>{die ? 'Roll again' : 'Roll d20'}</button>
        {[['adv', 'Advantage'], ['dis', 'Disadvantage']].map(([k, l]) => <button key={k} aria-pressed={mode === k} class={mode === k ? 'on' : ''} onClick={() => { const m = mode === k ? '' : k; setMode(m); }}>{l}</button>)}
        <input id="atDie" class="dc" inputMode="numeric" value={die ? String(die.n) : ''} onInput={e => { const n = Math.round(+e.currentTarget.value); if (n >= 1 && n <= 20) { setDie({ n, l: [n] }); setCrit(null); damage(n === 20); } else { setDie(null); setGot(null); } }} placeholder="or type it" aria-label="The number on the d20" />
        {die && <span class="at-sum" id="atSum">{die.l.length > 1 ? die.l.join(' and ') + ', ' : ''}<b>{total}</b> to hit{die.n === 20 ? ', critical' : die.n === 1 ? ', a miss' : ''}</span>}
      </div>
      {die && <>
        <div class="sv-types" role="group" aria-label="Whom it hits">{list.map(x => { const h = hits(x); return <button key={x.id} data-at={x.name} aria-pressed={who === x.id} class={(who === x.id ? 'on' : '') + (h === false ? ' miss' : '')} onClick={() => setWho(who === x.id ? '' : x.id)}>{x.name}{x.ac != null ? <small> {h ? 'hit' : 'miss'}, AC {x.ac}</small> : null}</button>; })}</div>
        {a.parts.some(p => p.cond) && <div class="sv-quick">{a.parts.filter(p => p.cond).map((p, i) => <button key={i} class={extra ? 'on' : ''} onClick={() => { setExtra(!extra); damage(isCrit, a.parts.filter(q => !q.cond || !extra)); }}>+{p.dice || p.n} {p.type} {p.cond}</button>)}</div>}
        {got && got.length > 0 && <div class="sv-quick at-dmg"><button aria-pressed={isCrit} class={isCrit ? 'on' : ''} id="atCrit" title="The damage dice are rolled twice" onClick={() => { setCrit(!isCrit); damage(!isCrit); }}>Critical hit</button><span id="atDmg">{got.map((p, i) => <span key={i}>{i ? ' + ' : ''}<b>{p.n}</b> {p.type}</span>)}</span><button onClick={() => damage()}>Roll damage again</button></div>}
        {t && HELPLESS.some(k => t.conds.includes(k)) && !isCrit && <p class="muted">{t.name} is {HELPLESS.find(k => t.conds.includes(k))}: a hit from within 1.5 m is a critical hit.</p>}
        <button class="big" id="atGo" disabled={!t || !got || !got.length} onClick={go}>{!t ? 'Whom does it hit?' : got && got.length ? 'Deal ' + sum + ' to ' + t.name : 'This attack has no damage'}</button>
      </>}
    </div>
  );
}
export { attacksFor };
