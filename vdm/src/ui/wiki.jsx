import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fieldDefs, getField } from '../../../dmforge-v2/src/core/schema.js';
import { renderBlock } from '../lib/render.js';
import { segments } from '../lib/spoilers.js';
import { TYPE_LABEL } from '../lib/store.js';
import { fillMaps } from './mapcard.jsx';
import { showMap } from '../lib/mapblock.js';

/* The wiki: every note as a page you read. Nothing here can change a note (no editing, no ticking boxes). The DM's secrets are folded away behind a warning:
   open one and you are asked once for the page; after that, each secret on that page opens with a click. */
const KIND_ORDER = ['npc', 'player', 'location', 'faction', 'plot', 'item', 'map', 'session'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => String(s).replace(/<[^>]*>/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const kindName = t => TYPE_LABEL[t].plural;
const oneName = t => TYPE_LABEL[t].one;

/* the rendered HTML of one part, with the headings given an anchor and the boxes made inert */
const pageHtml = (text, byName) => renderBlock(text, byName)
  .replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (m, l, inner) => '<h' + l + ' data-h="' + esc(slug(inner)) + '">' + inner + '</h' + l + '>')
  .replace(/<input /g, '<input disabled ');

function Secret({ html, acked, onAck }) {
  const [step, setStep] = useState(acked ? 'shut' : 'shut');         // shut -> warn (first one on the page) -> open
  const open = step === 'open';
  const click = () => { if (step === 'shut') { if (acked) setStep('open'); else setStep('warn'); } };
  if (open) return <section class="spoil open" data-spoil="open"><button class="spoil-hide" onClick={() => setStep('shut')}>Hide again</button><div class="md" ref={el => fillMaps(el)} dangerouslySetInnerHTML={{ __html: html }} /></section>;
  if (step === 'warn') return (
    <section class="spoil warn" data-spoil="warn" role="alert">
      <b>Spoiler warning</b>
      <p>This is for the DM only. If players are looking at this screen, do not open it.</p>
      <button class="chip go" data-ack onClick={() => { onAck(); setStep('open'); }}>I understand, show the secrets on this page</button>
      <button class="chip" onClick={() => setStep('shut')}>Not now</button>
    </section>
  );
  return <button class="spoil shut" data-spoil="shut" onClick={click}><span aria-hidden="true">🔒</span> DM only. Click to show.</button>;
}

function Chips({ notes, go }) {
  return <div class="wchips">{notes.map(n => <button key={n.path} class="wchip" data-wpage={n.path} onClick={() => go(n.path)}><span>{n.name}</span><em>{oneName(n.type)}</em></button>)}</div>;
}

function Infobox({ note, store, go }) {
  const rows = fieldDefs(note.type).map(f => ({ f, v: getField(note, f).value })).filter(r => r.v);
  if (!rows.length) return null;
  return (
    <aside class="winfo" aria-label="Facts">
      <h3>{oneName(note.type)}</h3>
      <dl>{rows.map(({ f, v }) => (
        <div key={f.key} class="wfact"><dt>{f.label}</dt><dd>{(f.kind === 'link' || f.kind === 'links') ? String(v).split(',').map(x => x.trim()).filter(Boolean).map((x, i) => { const t = store.byName(x); return <span key={x + i}>{i ? ', ' : ''}{t ? <a class="wl" href="#" data-wpage={t.path} onClick={e => { e.preventDefault(); go(t.path); }}>{x}</a> : x}</span>; }) : v}</dd></div>
      ))}</dl>
    </aside>
  );
}

function Page({ note, store, go, acked, onAck }) {
  const byName = useMemo(() => n => store.byName(n), [store]);
  const parts = useMemo(() => segments(String(note.body || '').replace(new RegExp('^\\s*#\\s+' + note.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\n', 'i'), '')).map(p => ({ ...p, html: pageHtml(p.text, byName) })), [note.body, byName]);
  const heads = useMemo(() => { const out = []; for (const p of parts) if (!p.secret) for (const m of p.html.matchAll(/<h([2-3]) data-h="([^"]*)">([\s\S]*?)<\/h\1>/g)) out.push({ l: +m[1], id: m[2], t: m[3].replace(/<[^>]*>/g, '') }); return out; }, [parts]);
  const nSecret = parts.filter(p => p.secret).length;
  const out = useMemo(() => note.links.map(l => store.byName(l)).filter((n, i, a) => n && n.path !== note.path && a.indexOf(n) === i), [note.path, note.links]);
  const back = store.backlinks(note);
  const root = useRef();
  const click = e => {
    const wl = e.target.closest && e.target.closest('.wl[data-wl]'); if (wl) { e.preventDefault(); const n = store.byName(wl.dataset.wl); if (n) go(n.path); return; }
    const mp = e.target.closest && e.target.closest('.mapfig[data-map]'); if (mp && mp.dataset.map) { showMap(mp.dataset.map); return; }
    if (e.target.closest && e.target.closest('input[type=checkbox]')) e.preventDefault();
  };
  const jump = id => { const el = root.current && root.current.querySelector('[data-h="' + id + '"]'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return (
    <article class="wpage" ref={root} onClick={click}>
      <div class="wcrumb"><button class="linkb" onClick={() => go('kind:' + note.type)}>{kindName(note.type)}</button> › <span>{note.name}</span></div>
      <h1>{note.name}</h1>
      <Infobox note={note} store={store} go={go} />
      {heads.length >= 3 && <nav class="wtoc" aria-label="Contents"><h3>Contents</h3><ol>{heads.map((h, i) => <li key={i} class={'l' + h.l}><button onClick={() => jump(h.id)}>{h.t}</button></li>)}</ol></nav>}
      {nSecret > 0 && <p class="wnote muted">{nSecret === 1 ? 'One part of this page is' : nSecret + ' parts of this page are'} for the DM only and folded away.</p>}
      <div class="wbody">
        {parts.map((p, i) => p.secret ? <Secret key={note.path + ':' + i} html={p.html} acked={acked} onAck={onAck} /> : <div key={i} class="md" ref={el => fillMaps(el)} dangerouslySetInnerHTML={{ __html: p.html }} />)}
        {!parts.length && <p class="muted">Nothing is written on this page yet.</p>}
      </div>
      {out.length > 0 && <section class="wlinks"><h3>Links from this page</h3><Chips notes={out} go={go} /></section>}
      {back.length > 0 && <section class="wlinks" aria-label="Mentioned in"><h3>Mentioned in</h3><Chips notes={back} go={go} /></section>}
    </article>
  );
}

function Front({ store, go, kinds }) {
  return (
    <article class="wpage wfront">
      <h1>{store.name}</h1>
      <p class="muted">Everything you have written, as pages you can read and follow. Nothing here can be changed.</p>
      <div class="wkinds">{kinds.map(([t, list]) => (
        <section key={t} class="wkind"><h3><button class="linkb" onClick={() => go('kind:' + t)}>{kindName(t)}</button> <small>{list.length}</small></h3>
          <ul>{list.slice(0, 6).map(n => <li key={n.path}><button onClick={() => go(n.path)}>{n.name}</button></li>)}</ul>{list.length > 6 && <button class="linkb more" onClick={() => go('kind:' + t)}>All {list.length}…</button>}</section>
      ))}</div>
    </article>
  );
}

export function Wiki({ store, target }) {
  const [cur, setCur] = useState(target || '');        // '' = the front page, 'kind:npc' = a list, otherwise a note's path
  const [trail, setTrail] = useState([]);
  const [q, setQ] = useState('');
  const [acks, setAcks] = useState({});
  const [, tick] = useState(0);
  useEffect(() => store.subscribe(() => tick(x => x + 1)), [store]);
  useEffect(() => { if (target) setCur(target); }, [target]);
  const notes = store.all().filter(n => n.type !== 'root' && n.type !== 'home');
  const kinds = useMemo(() => {
    const ts = [...new Set(notes.map(n => n.type))].sort((a, b) => { const i = KIND_ORDER.indexOf(a), j = KIND_ORDER.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b); });
    return ts.map(t => [t, notes.filter(n => n.type === t).sort((a, b) => a.name.localeCompare(b.name))]);
  }, [notes.length, store.index]);
  const go = p => { setTrail(t => [...t.slice(-40), cur]); setCur(p); setQ(''); };
  const back = () => { setTrail(t => { if (!t.length) return t; setCur(t[t.length - 1]); return t.slice(0, -1); }); };
  const found = useMemo(() => {
    const k = q.trim().toLowerCase(); if (!k) return null;
    const byName = notes.filter(n => n.name.toLowerCase().includes(k));
    const byText = notes.filter(n => !byName.includes(n) && String(n.body).toLowerCase().includes(k)).slice(0, 40);
    return [...byName.sort((a, b) => (+b.name.toLowerCase().startsWith(k)) - (+a.name.toLowerCase().startsWith(k)) || a.name.localeCompare(b.name)), ...byText].slice(0, 80)
      .map(n => { const i = String(n.body).toLowerCase().indexOf(k); return { n, snip: !n.name.toLowerCase().includes(k) && i >= 0 ? '…' + String(n.body).slice(Math.max(0, i - 30), i + 60).replace(/\s+/g, ' ').trim() + '…' : '' }; });
  }, [q, notes.length]);
  const note = cur && !cur.startsWith('kind:') ? store.note(cur) : null;
  const kind = cur.startsWith('kind:') ? cur.slice(5) : '';
  const list = kind ? (kinds.find(k => k[0] === kind) || [kind, []])[1] : [];
  return (
    <main class="wiki" id="vdmWiki">
      <aside class="wrail" aria-label="Browse the wiki">
        <div class="wtop"><button class="chip" id="wikiBack" disabled={!trail.length} onClick={back} aria-label="Back" title="Back">←</button><button class="chip" id="wikiHome" onClick={() => go('')} title="Front page">Wiki</button>
          <input class="find" type="search" id="wikiSearch" placeholder="Search the wiki" aria-label="Search the wiki" value={q} onInput={e => setQ(e.currentTarget.value)} /></div>
        <div class="wikilist">
          {found ? (found.length ? found.map(({ n, snip }) => <button key={n.path} class={'row' + (n.path === cur ? ' on' : '')} data-wpage={n.path} onClick={() => go(n.path)}><span>{n.name}</span><small>{oneName(n.type)}{snip ? ' · ' + snip : ''}</small></button>) : <p class="muted wnone">Nothing matches “{q}”.</p>)
            : kinds.map(([t, l]) => <section key={t}><h4><button class="linkb" onClick={() => go('kind:' + t)}>{kindName(t)}</button> <small>{l.length}</small></h4>{(kind === t || (note && note.type === t)) && l.map(n => <button key={n.path} class={'row' + (n.path === cur ? ' on' : '')} data-wpage={n.path} onClick={() => go(n.path)}>{n.name}</button>)}</section>)}
        </div>
      </aside>
      <div class="wmain">
        {note ? <Page key={note.path} note={note} store={store} go={go} acked={!!acks[note.path]} onAck={() => setAcks(a => ({ ...a, [note.path]: true }))} />
          : kind ? <article class="wpage"><div class="wcrumb"><button class="linkb" onClick={() => go('')}>Wiki</button> › <span>{kindName(kind)}</span></div><h1>{kindName(kind)}</h1><Chips notes={list} go={go} />{!list.length && <p class="muted">Nothing here yet.</p>}</article>
          : <Front store={store} go={go} kinds={kinds} />}
      </div>
    </main>
  );
}
