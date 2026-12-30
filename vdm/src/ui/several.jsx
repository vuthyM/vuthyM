import { useEffect, useRef, useState } from 'preact/hooks';
import { DAMAGE, isDown, stanceOf, takes, E } from '../lib/combatx.js';
import { rollExpr } from '../../../dmforge-v2/src/core/dice.js';

/* One spell or breath on several at once: how much, of what, and for each creature all of it, half (it made its save) or none. What it comes to for each stands beside it
   before anything happens, resistances and all; it is dealt as one step for Undo. hit: { n, ids } is who the map says it caught. */
export const STANCE = { r: 'resists', i: 'immune', v: 'vulnerable', a: 'absorbs' };
const up1 = s => s[0].toUpperCase() + s.slice(1);
const PARTS = [['', 'None'], ['half', 'Half'], ['full', 'Full']];

export function Several({ state, act, hit, pre, onClose, say }) {
  const [text, setText] = useState(''), [type, setType] = useState(''), [who, setWho] = useState({}), [rolled, setRolled] = useState('');
  const box = useRef(), met = useRef({ n: 0, ids: new Set() });
  const list = state.combatants.filter(c => !isDown(c)), here = list.filter(c => who[c.id]);
  useEffect(() => { if (box.current) { box.current.focus({ preventScroll: true }); box.current.closest('.several').scrollIntoView({ block: 'nearest' }); } }, [hit && hit.n]);
  useEffect(() => {                                                        // whoever the map caught is in, also one who joins the fight only now; a choice made here stays
    if (!hit) return;
    const m = met.current; if (m.n !== hit.n) { m.n = hit.n; m.ids = new Set(); }
    const add = list.filter(c => hit.ids.includes(c.id) && !m.ids.has(c.id)); if (!add.length && m.ids.size) return;
    const fresh = !m.ids.size; add.forEach(c => m.ids.add(c.id));
    setWho(w => ({ ...(fresh ? {} : w), ...Object.fromEntries(add.map(c => [c.id, 'full'])) }));
  }, [hit && hit.n, hit && hit.ids.join()]);
  useEffect(() => { if (pre) { setText(pre.text); setType(pre.type); setRolled(''); setWho({}); } }, [pre && pre.n]);
  const n = /^\s*\d{1,4}\s*$/.test(text) ? +text : 0, dice = !n && rollable(text);
  const set = (ids, v) => setWho(w => { const o = { ...w }; for (const id of ids) if (v) o[id] = v; else delete o[id]; return o; });
  const roll = () => { const r = rollExpr(text); if (r) { setRolled(text.trim() + ' = ' + r.total); setText(String(r.total)); } };
  const go = e => {
    e.preventDefault();
    if (dice) return roll();
    if (!n || !here.length) return;
    const told = here.map(c => { const t = takes(c, n, { type, save: who[c.id] }); return c.name + ' ' + (t.heal ? '+' + t.heal : '−' + t.n); });
    act(st => {
      E.damageAll(st, here.map(c => ({ id: c.id, save: who[c.id] })), n, { type });
      const by = pre && st.combatants.find(c => c.id === pre.id), i = by ? (by.uses || []).findIndex(u => u.name === pre.name && u.left > 0) : -1; if (i >= 0) E.useAbility(st, by.id, i);      // the breath is used
    });
    if (say) say(n + (type ? ' ' + type : '') + ' damage. ' + told.slice(0, 6).join(', ') + (told.length > 6 ? ' and ' + (told.length - 6) + ' more' : '') + '.');
    onClose();
  };
  const foes = list.filter(c => !c.pc).map(c => c.id), party = list.filter(c => c.pc).map(c => c.id), all = ids => ids.length > 0 && ids.every(id => who[id]);
  return (
    <form class="several" id="cbSeveralBox" onSubmit={go} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }} aria-label="Damage to several at once">
      <div class="sv-top">
        <input ref={box} id="svN" class="sv-n" value={text} onInput={e => { setText(e.currentTarget.value); setRolled(''); }} placeholder="27 or 8d6" aria-label="Damage: a number, or dice to roll" autocomplete="off" maxLength="12" />
        {dice ? <button type="button" class="chipb go" id="svRoll" onClick={roll}>Roll</button> : null}
        {rolled && <small class="muted">{rolled}</small>}
        <button type="button" class="x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {pre && <p class="sv-pre" id="svPre"><b>{pre.who}: {pre.name}</b> {pre.save} save, DC {pre.dc}{pre.half ? ', half if they make it' : ', nothing if they make it'}{pre.more.length ? '. Then deal ' + pre.more.map(p => (p.dice || p.n) + ' ' + p.type).join(' and ') + ' as well' : ''}</p>}
      <div class="sv-types" role="group" aria-label="Type of damage">{DAMAGE.map(t => <button key={t} type="button" data-type={t} aria-pressed={type === t} class={type === t ? 'on' : ''} onClick={() => setType(type === t ? '' : t)}>{up1(t)}</button>)}</div>
      <div class="sv-quick">
        {foes.length > 0 && <button type="button" id="svFoes" aria-pressed={all(foes)} class={all(foes) ? 'on' : ''} onClick={() => set(foes, all(foes) ? '' : 'full')}>All enemies</button>}
        {party.length > 0 && <button type="button" id="svParty" aria-pressed={all(party)} class={all(party) ? 'on' : ''} onClick={() => set(party, all(party) ? '' : 'full')}>The party</button>}
        {here.length > 1 && <><span class="grow" /><button type="button" onClick={() => set(here.map(c => c.id), 'full')}>All full</button><button type="button" onClick={() => set(here.map(c => c.id), 'half')}>All half</button></>}
      </div>
      <ul class="sv-list">{list.map(c => {
        const save = who[c.id] || '', t = save ? takes(c, n, { type, save }) : null, s = stanceOf(c.def, type) || stanceOf(c.def, 'all') || (c.conds.includes('Petrified') ? 'r' : ''), left = t && Math.max(0, c.hp - Math.max(0, t.n - (c.temp || 0)));
        return (
          <li key={c.id} data-sv={c.id} class={save ? 'on' : ''}>
            <button type="button" class="sv-who" onClick={() => set([c.id], save ? '' : 'full')} title={save ? 'Leave it out' : 'It is hit'}><b>{c.name}</b>{s && <small class={'st ' + s}>{STANCE[s]}</small>}</button>
            <span class="sv-seg" role="group" aria-label={'How much ' + c.name + ' takes'}>{PARTS.map(([v, l]) => <button key={v} type="button" aria-pressed={save === v} class={save === v ? 'on' : ''} title={v === 'half' ? 'It made its save' : v ? 'All of it' : 'Not hit, or nothing on a save'} onClick={() => set([c.id], v)}>{l}</button>)}</span>
            <span class="sv-res">{t && n ? <><b class={t.heal ? 'up' : ''}>{t.heal ? '+' + t.heal : '−' + t.n}</b><small>{t.heal ? Math.min(c.maxHp, c.hp + t.heal) : left || (c.pc ? 'down' : 'dead')}{left || t.heal ? ' left' : ''}</small></> : null}</span>
          </li>
        );
      })}</ul>
      <button class="big" id="svGo" disabled={!dice && (!n || !here.length)}>{dice ? 'Roll ' + text.trim() : !n ? 'How much damage?' : !here.length ? 'Pick who is hit' : 'Deal ' + n + (type ? ' ' + type : '') + ' to ' + here.length}</button>
    </form>
  );
}
const rollable = s => /^\s*\d{0,2}d\d{1,3}\s*([+-]\s*\d+)?\s*$/i.test(s);

/* what a creature does with damage, in one line, and a small list to change it by hand */
export function Defence({ c, open, setOpen, act, ids, at = 'def:' + c.id, line = true }) {
  const d = c.def, of = k => (d && d[k]) || [];
  const says = [['a', 'Absorbs'], ['i', 'Immune'], ['r', 'Resists'], ['v', 'Vulnerable']].map(([k, w]) => { const l = of(k).filter(t => k !== 'i' || !of('a').includes(t)); return l.length ? w + ': ' + l.map(t => (t === 'all' ? 'all damage' : t)).join(', ') : ''; }).filter(Boolean).concat((d && d.notes) || []);
  if (!open && !(line && says.length)) return null;
  return (
    <div class="conds defs">
      {line && says.length > 0 && <button class="defline" aria-expanded={open} title="Click to change it" onClick={() => setOpen(open ? '' : at)}>{says.map((s, i) => <span key={i} class={'d-' + s[0].toLowerCase()}>{s}</span>)}</button>}
      {open && <div class="condpop deff" role="group" aria-label={'What ' + c.name + ' does with each type of damage'}>
        <p>Click: resists, immune, vulnerable, none.</p>
        {[...DAMAGE, 'all'].map(t => { const s = stanceOf(d, t); return <button key={t} data-def={t} class={s ? 'on ' + s : ''} onClick={() => act(st => { for (const id of ids || [c.id]) E.setStance(st, id, t, NEXT[s]); })}>{t === 'all' ? 'All damage' : up1(t)}{s ? ': ' + STANCE[s] : ''}</button>; })}
      </div>}
    </div>
  );
}
const NEXT = { '': 'r', r: 'i', i: 'v', v: '', a: 'r' };
