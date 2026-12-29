import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { readyToLevel, fresh, setLevel, view, levelledText, AB } from '../lib/levels.js';
import { together } from '../lib/together.js';
import { derive, scores, signed, slotsText } from '../../../dmforge-v2/src/core/character.js';
import { featsFor, expertiseChoices, hpAverage, hitDie, MAX_LEVEL } from '../../../dmforge-v2/src/core/levelup.js';
import { searchSpells } from '../../../dmforge-v2/src/core/spells.js';

/* Level up: what the new level gives, and the choices it asks for. Nothing changes until the button at the end. */
const first = t => { const f = String(t || '').replace(/\|.*\|/g, ' ').replace(/\s+/g, ' ').trim(), m = /^(.+?[.!?])(\s|$)/.exec(f); return m ? m[1] : f; };
export function LevelUp({ note, shelf, toast, onClose }) {
  const began = useRef(note.text), [got, setGot] = useState(null), [lu, setLu] = useState(null), [q, setQ] = useState(''), [lv, setLv] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; readyToLevel(note).then(g => { if (on) { setGot(g); setLu(fresh(g.c)); } }).catch(e => { toast(e.message); onClose(); }); return () => { on = false; }; }, []);
  const v = useMemo(() => (got && lu ? view(got.data, got.c, lu) : null), [got, lu]);
  const box = inner => <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}><div class="modal wide lvl" role="dialog" aria-label={'Level up ' + note.name} tabIndex={-1} ref={el => el && !el._f && (el._f = 1, el.focus())}>{inner}</div></div>;
  if (!v) return box(<p class="muted">Opening the rules…</p>);
  const { data, spells, c } = got, { pv, wrong, spells: si, after } = v, set = patch => setLu(x => ({ ...x, ...patch })), asi = (l, e) => set({ asi: { ...lu.asi, [l]: e } });
  const a = derive(data, c), b = derive(data, after), avg = hpAverage(data, c), die = hitDie(data, c), has = scores(c);
  const save = async () => {
    setBusy(true);
    try { const r = levelledText(data, c, lu, spells), old = began.current, now = await shelf.save(note.path, r.text, { from: old, merge: (b, m, t) => together(b, m, t, { mine: true }) }); onClose(); toast(c.name + ' is level ' + r.c.level + ' now.', { label: 'Undo', run: () => shelf.save(note.path, old, { from: now.text }).then(() => toast('Back at level ' + c.level + '.')).catch(e => toast('Could not put it back: ' + e.message)) }); }
    catch (e) { setBusy(false); toast(e.readOnly ? 'Turn editing on first.' : 'Could not save: ' + e.message); }
  };
  const pick = sp => { const k = sp.lv === 0 ? 'cantrips' : 'prepared', cap = sp.lv === 0 ? si.cantrips : si.prepared, now = lu[k]; if (now.includes(sp.n)) set({ [k]: now.filter(n => n !== sp.n) }); else if (now.length < cap) set({ [k]: [...now, sp.n] }); else toast('That is all ' + cap + '. Take one out first.'); };
  const mine = si ? spells.filter(s => s.cl.includes(c.cls) && s.lv <= si.maxLvl) : [], shown = si ? searchSpells(mine, { q, level: lv }) : [];
  return box(<>
    <h2>{c.name}: level {c.level} to <span class="lvl-to"><button class="chipb" aria-label="One level less" disabled={lu.to <= c.level + 1} onClick={() => setLu(setLevel(lu, c, lu.to - 1))}>−</button> <b id="lvlTo">{lu.to}</b> <button class="chipb" aria-label="One level more" disabled={lu.to >= MAX_LEVEL} onClick={() => setLu(setLevel(lu, c, lu.to + 1))}>＋</button></span></h2>
    <div class="lvl-b">
      <p class="lvl-ab"><span>Hit points <b>{a.hp}</b> → <b id="lvlHp">{b.hp}</b></span>{a.ac !== b.ac && <span>Armour class <b>{a.ac}</b> → <b>{b.ac}</b></span>}{a.p !== b.p && <span>Proficiency <b>{signed(a.p)}</b> → <b>{signed(b.p)}</b></span>}{AB.filter(x => a.s[x] !== b.s[x]).map(x => <span key={x}>{x} <b>{a.s[x]}</b> → <b>{b.s[x]}</b></span>)}</p>
      <h3>New</h3>
      {pv.gained.map((f, i) => <p key={i} class="lvl-f"><b>{f.name}</b> {first(f.desc)}</p>)}{!pv.gained.length && <p class="muted">No new features, but more hit points.</p>}{pv.newSub && <p class="lvl-f"><b>{c.sub}</b> starts at level 3.</p>}
      <h3>Hit points</h3>
      {pv.levels.map(l => <div class="lvl-r" key={l} data-hp={l}><span>Level {l}</span><button class={'cap' + (lu.hp[l] === undefined ? ' on' : '')} onClick={() => { const hp = { ...lu.hp }; delete hp[l]; set({ hp }); }}>Average ({avg})</button><button class="cap" onClick={() => set({ hp: { ...lu.hp, [l]: 1 + Math.floor(Math.random() * die) } })}>Roll d{die}</button><input type="number" min="1" max={die} aria-label={'What was rolled for level ' + l} placeholder="rolled" value={lu.hp[l] ?? ''} onInput={e => { const t = e.currentTarget.value, hp = { ...lu.hp }; if (t === '') delete hp[l]; else hp[l] = Number(t); set({ hp }); }} /><small>{signed(pv.conMod)} from Constitution</small></div>)}
      {pv.asi.map(x => { const e = lu.asi[x.lvl], plus = (e && e.plus) || {}, used = AB.reduce((t, k) => t + (plus[k] || 0), 0), feats = featsFor(data, x.boon), put = (k, n) => { const p = { ...plus }; if (n) p[k] = n; else delete p[k]; asi(x.lvl, { ...e, plus: p }); };
        return <section key={x.lvl} data-asi={x.lvl}><h3>{x.boon ? 'Epic boon' : 'Ability scores or a feat'} <small>level {x.lvl}{x.lvl <= c.level ? ', still to choose' : ''}</small></h3>
          <div class="kinds">{!x.boon && <button class={'cap' + (e && e.k === 'asi' ? ' on' : '')} onClick={() => asi(x.lvl, { k: 'asi', plus: {} })}>Ability scores</button>}<button class={'cap' + (e && e.k === 'feat' ? ' on' : '')} onClick={() => asi(x.lvl, { k: 'feat', feat: '', plus: {}, boon: x.boon })}>{x.boon ? 'A boon' : 'A feat'}</button></div>
          {e && e.k === 'asi' && <><div class="lvl-s">{AB.map(k => <span key={k}><small>{k}</small><b>{has[k]}{plus[k] ? ' → ' + Math.min(20, has[k] + plus[k]) : ''}</b><i><button class="chipb" aria-label={'Less ' + k} disabled={!plus[k]} onClick={() => put(k, plus[k] - 1)}>−</button><button class="chipb" aria-label={'More ' + k} disabled={used >= 2 || has[k] + (plus[k] || 0) >= 20} onClick={() => put(k, (plus[k] || 0) + 1)}>＋</button></i></span>)}</div><p class="muted">{used} of 2 points used.</p></>}
          {e && e.k === 'feat' && <><select class="sess-pick" aria-label="Which feat" value={e.feat} onChange={ev => asi(x.lvl, { ...e, feat: ev.currentTarget.value })}><option value="">Choose…</option>{feats.map(f => <option key={f.n}>{f.n}</option>)}</select>{e.feat && <p class="muted">{first((feats.find(f => f.n === e.feat) || {}).desc)}</p>}{x.boon && <div class="kinds"><small>And +1 to</small>{AB.map(k => <button key={k} class={'cap' + (plus[k] ? ' on' : '')} onClick={() => asi(x.lvl, { ...e, plus: plus[k] ? {} : { [k]: 1 } })}>{k}</button>)}</div>}</>}
        </section>; })}
      {pv.expertise > 0 && <section id="lvlExpert"><h3>Expertise <small>{lu.expertise.length} of {pv.expertise}</small></h3><div class="kinds">{expertiseChoices(data, { ...c, level: lu.to }).map(n => <button key={n} class={'cap' + (lu.expertise.includes(n) ? ' on' : '')} onClick={() => set({ expertise: lu.expertise.includes(n) ? lu.expertise.filter(y => y !== n) : lu.expertise.length < pv.expertise ? [...lu.expertise, n] : lu.expertise })}>{n}</button>)}</div></section>}
      {si && <section id="lvlSpells"><h3>Spells <small>{si.cantrips > 0 ? 'cantrips ' + lu.cantrips.length + ' of ' + si.cantrips + ', ' : ''}prepared {lu.prepared.length} of {si.prepared} · slots {slotsText(si)}</small></h3>
        <div class="lvl-r"><input type="search" placeholder="Search spells" aria-label="Search spells" value={q} onInput={e => setQ(e.currentTarget.value)} /><select class="sess-pick" aria-label="Spell level" value={lv} onChange={e => setLv(e.currentTarget.value)}><option value="">All levels</option>{[...new Set(mine.map(s => s.lv))].sort((x, y) => x - y).map(l => <option key={l} value={l}>{l ? 'Level ' + l : 'Cantrips'}</option>)}</select></div>
        <div class="lvl-sp">{shown.map(s => <label key={s.n}><input type="checkbox" checked={(s.lv ? lu.prepared : lu.cantrips).includes(s.n)} onChange={e => { pick(s); e.currentTarget.checked = (s.lv ? lu.prepared : lu.cantrips).includes(s.n); }} /><span>{s.n}</span><small>{s.lv ? 'level ' + s.lv : 'cantrip'}</small></label>)}{!shown.length && <p class="muted">No spell by that name.</p>}</div></section>}
    </div>
    <div class="mrow">{wrong.length > 0 && <span class="muted lvl-w" id="lvlWrong">{wrong[0]}</span>}<button class="chip" onClick={onClose}>Cancel</button><button class="chip go" id="lvlGo" disabled={busy || wrong.length > 0} onClick={save}>Level up to {lu.to}</button></div>
  </>);
}
