import { useEffect, useRef, useState } from 'preact/hooks';
import { S, set, useApp, getIndex } from './store.js';
import { updateSetting, setSection, goto, openTab, closeTab, activateTab, currentSessionPath, setCurrentSession, saveNoteEdit, toggleLive, setLive } from './actions.js';
import { sessionMode, setSessionMode, SESSION_MODES } from './actions.js';
import { Icon } from './icons.jsx';
import { PopMenu } from './popmenu.jsx';
import { TabCtx, tabTitle } from './tabs.jsx';
import { Sidebar, buildGroups } from './sidebar.jsx';
import { Workspace } from './workspace.jsx';
import { CombatPage } from './combat.jsx';
import { PartyPage } from './party.jsx';
import { DicePanel } from './dice.jsx';
import { MonsterLibrary } from './monsters.jsx';
import { RulesPage } from './rules.jsx';
import { ClocksPage } from './clocks.jsx';
import { SecretsPage } from './secrets.jsx';
import { LivePanel } from './prep40.jsx';
import { EditableBody } from './editbody.jsx';
import { Markdown, Empty } from './common.jsx';
import { shellId } from '../core/modes.js';
import { TYPES, typeInfo } from '../core/schema.js';

/* The Tome layout: built like a campaign book instead of a file browser. No sidebar of pages. A slim rail of your sessions on the left,
   a top bar of the campaign and the notes you have open, and three places to be, chosen from the pill along the bottom:
     Planner   your session notes written on the left, a bench of tool panels (tracker, party, dice, compendium...) on the right
     Campaign  the whole world: every list, map and page, in tabs, side by side
     Journal   the book: a contents page and the notes laid out as pages
   Everything still opens the same pages and saves the same way; only the way they are laid out is new. */

export const useTome = () => { const s = useApp(); return shellId(s.settings.shell) === 'tome'; };
const MODE_LABEL = { campaign: 'Campaign', planner: 'Planner', journal: 'Journal' };
const MODE_ICON = { campaign: 'map', planner: 'file', journal: 'book' };

/* ---------------------------------------------------------------- panels */
const Hosted = ({ section, children }) => <TabCtx.Provider value={{ id: 'tm-' + section, section, pane: 0 }}>{children}</TabCtx.Provider>;
const PANELS = {
  tracker: { title: 'Tracker', body: () => <Hosted section="combat"><CombatPage /></Hosted> },
  party: { title: 'Party', body: () => <Hosted section="party"><PartyPage /></Hosted> },
  dice: { title: 'Dice', body: () => <DicePanel /> },
  compendium: { title: 'Compendium', tall: true, body: () => <MonsterLibrary /> },
  rules: { title: 'Rules', wide: true, body: () => <Hosted section="rules"><RulesPage /></Hosted> },
  clocks: { title: 'Clocks', body: () => <Hosted section="clocks"><ClocksPage /></Hosted> },
  secrets: { title: 'Secrets', body: () => <Hosted section="secrets"><SecretsPage /></Hosted> },
  live: { title: 'Live', wide: true, body: ({ note }) => (note ? <LivePanel note={note} /> : <Empty title="No session">Make a session to use this.</Empty>) },
};
const PRESETS = [
  ['Prep', ['live', 'secrets', 'clocks', 'compendium']],
  ['Run', ['live', 'tracker', 'dice', 'clocks']],
  ['Fight', ['tracker', 'party', 'dice', 'compendium']],
  ['Blank', []],
];
const DEFAULT_WS = [{ id: 'w1', name: 'Fight', panels: ['tracker', 'party', 'dice', 'compendium'] }];
const wsList = s => (Array.isArray(s.settings.tmWs) && s.settings.tmWs.length ? s.settings.tmWs : DEFAULT_WS);
const saveWs = (list, on) => { updateSetting('tmWs', list); if (on) updateSetting('tmWsOn', on); };

function Bench({ note }) {
  const s = useApp();
  const list = wsList(s);
  const on = list.find(w => w.id === s.settings.tmWsOn) || list[0];
  const live = !!note && s.live === note.path;
  const patch = (id, fn) => saveWs(list.map(w => (w.id === id ? fn(w) : w)));
  const addTab = ([name, panels]) => { const id = 'w' + Date.now().toString(36); saveWs([...list, { id, name, panels: [...panels] }], id); };
  const closeWs = id => { const rest = list.filter(w => w.id !== id); saveWs(rest.length ? rest : DEFAULT_WS, (rest[0] || DEFAULT_WS[0]).id); };
  const start = () => {
    if (!note) { set({ dialog: { kind: 'newSession' } }); return; }
    if (!live) setLive(note.path);
    setSessionMode(note.path, 'run');
    if (!on.panels.includes('live')) patch(on.id, w => ({ ...w, panels: ['live', ...w.panels] }));
  };
  return (
    <section class="tm-bench" aria-label="Tools">
      <div class="tm-benchbar">
        <div class="tm-wtabs" role="tablist">
          {list.map(w => (
            <span key={w.id} class={'tm-wtab' + (w.id === on.id ? ' on' : '')}>
              <button role="tab" aria-selected={w.id === on.id} data-ws={w.id} onClick={() => updateSetting('tmWsOn', w.id)}>{w.name}</button>
              {list.length > 1 && w.id === on.id && <button class="tm-x" aria-label={'Close the ' + w.name + ' tab'} onClick={() => closeWs(w.id)}><Icon name="x" size={12} /></button>}
            </span>
          ))}
          <PopMenu id="tmAddTab" icon="plus" text="Tab" title="Add a tab of tools" align="left" btnClass="tm-addtab">
            {({ close }) => PRESETS.map(p => <button key={p[0]} class="pop-item" role="menuitem" onClick={() => { close(); addTab(p); }}>{p[0]}{p[1].length ? <span class="muted small"> {p[1].map(x => PANELS[x].title).join(', ')}</span> : null}</button>)}
          </PopMenu>
        </div>
        <span class="tm-spacer" />
        <PopMenu id="tmAddTool" icon="plus" text="Add a tool" title="Put a tool on this tab" align="right" btnClass="tm-addtool">
          {({ close }) => Object.keys(PANELS).filter(k => !on.panels.includes(k)).map(k => <button key={k} class="pop-item" role="menuitem" data-tool={k} onClick={() => { close(); patch(on.id, w => ({ ...w, panels: [...w.panels, k] })); }}>{PANELS[k].title}</button>)}
        </PopMenu>
        <button class={'tm-start' + (live ? ' on' : '')} id="tmStart" onClick={start}>{live ? 'Session running' : 'Start session'}</button>
      </div>
      <div class="tm-panels">
        {on.panels.filter(k => PANELS[k]).map(k => (
          <article key={on.id + k} class={'tm-panel' + (PANELS[k].wide ? ' wide' : '') + (PANELS[k].tall ? ' tall' : '')} data-panel={k}>
            <header><h3>{PANELS[k].title}</h3><button class="tm-x" aria-label={'Remove ' + PANELS[k].title} onClick={() => patch(on.id, w => ({ ...w, panels: w.panels.filter(x => x !== k) }))}><Icon name="x" size={14} /></button></header>
            <div class="tm-panel-body">{PANELS[k].body({ note })}</div>
          </article>
        ))}
        {!on.panels.length && <div class="tm-emptybench">An empty bench. Choose <strong>Add a tool</strong> to put the tracker, party, dice or compendium here.</div>}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- the session, written on the left */
function Pad({ note }) {
  const s = useApp();
  const mode = sessionMode(note);
  const [text, setText] = useState(note.body);
  const saved = useRef(note.body);
  const timer = useRef(0);
  const [read, setRead] = useState(() => { try { return localStorage.getItem('dmforge:tmRead') === '1'; } catch (e) { return false; } });
  const idx = getIndex();
  const flush = v => { clearTimeout(timer.current); if (v !== saved.current) { saved.current = v; saveNoteEdit(note.path, { fmChanges: {}, body: v }); } };
  useEffect(() => { if (note.body !== saved.current) { saved.current = note.body; setText(note.body); } }, [note.body]);
  useEffect(() => () => flush(text), []);
  const input = e => { const v = e.currentTarget.value; setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => flush(v), 900); };
  const toggle = () => { const r = !read; setRead(r); try { localStorage.setItem('dmforge:tmRead', r ? '1' : '0'); } catch (e) { /* storage unavailable */ } if (r) flush(text); };
  return (
    <section class="tm-pad" aria-label="Session notes">
      <div class="tm-padhead">
        <h2 id="tmPadTitle" title="Double-click to rename" onDblClick={() => set({ dialog: { kind: 'rename', path: note.path } })}>{note.name}</h2>
        <div class="tm-padtools">
          <span class="tm-modes" role="tablist" aria-label="What you are doing with this session">
            {SESSION_MODES.map(([k, label]) => <button key={k} role="tab" class={mode === k ? 'on' : ''} aria-selected={mode === k} data-mode={k} onClick={() => setSessionMode(note.path, k)}>{label}</button>)}
          </span>
          <button class="tm-chip" id="tmRead" aria-pressed={read} onClick={toggle} title={read ? 'Back to writing' : 'Read it as a page: tick boxes, follow links'}>{read ? 'Write' : 'Read'}</button>
          <button class="tm-chip" id="tmOpenFull" onClick={() => { updateSetting('tmMode', 'campaign'); goto(note.path); }} title="Open this session as a full page in Campaign">Open</button>
        </div>
      </div>
      {read
        ? <div class="tm-read">{note.body.trim() ? <EditableBody note={note} idx={idx} rev={s.dataRev} fallback={<Markdown body={note.body} index={idx} rev={s.dataRev} ctx={note.path} />} jump={s.jump} /> : <p class="muted">Nothing written yet.</p>}</div>
        : <textarea class="tm-write" id="tmWrite" value={text} spellcheck placeholder="Keep writing. Use [[Name]] to link a note, - [ ] for a thing to tick." aria-label="Session notes" onInput={input} onBlur={() => flush(text)} />}
    </section>
  );
}

function Rail({ cur }) {
  const idx = getIndex();
  const sessions = [...(idx.byType.session || [])].reverse();
  return (
    <nav class="tm-rail" aria-label="Sessions">
      <span class="tm-raillabel">Plan</span>
      <div class="tm-sessions">
        {sessions.map((n, i) => <button key={n.path} class={'tm-sess' + (n.path === cur ? ' on' : '')} data-session={n.path} title={n.name} onClick={() => setCurrentSession(n.path)}>{n.snum != null ? n.snum : i + 1}</button>)}
      </div>
      <button class="tm-sess tm-newsess" id="tmNewSession" title="New session" aria-label="New session" onClick={() => set({ dialog: { kind: 'newSession' } })}>+</button>
    </nav>
  );
}

function Planner() {
  const idx = getIndex();
  const cur = currentSessionPath();
  const note = cur ? idx.byPath.get(cur) : null;
  return (
    <div class="tm-planner">
      <Rail cur={cur} />
      {note ? <Pad key={note.path} note={note} /> : <section class="tm-pad"><Empty title="No session yet">Make one to write your plan here.<div style="margin-top:10px"><button class="btn btn-primary" onClick={() => set({ dialog: { kind: 'newSession' } })}>+ New session</button></div></Empty></section>}
      <Bench note={note} />
    </div>
  );
}

/* ---------------------------------------------------------------- the journal: a contents page and the notes as pages */
const RIB = [['story', 'Story'], ['world', 'World'], ['table', 'Table'], ['ref', 'Reference']];
const GROUP_OF = t => (t === 'session' || t === 'plot' ? 'story' : t === 'player' ? 'table' : t === 'rules' || t === 'monster' ? 'ref' : 'world');
function Journal() {
  const s = useApp();
  const idx = getIndex();
  const [q, setQ] = useState('');
  const [rib, setRib] = useState('');
  const [pick, setPick] = useState(() => { try { return localStorage.getItem('dmforge:tmJournal') || ''; } catch (e) { return ''; } });
  const all = idx.notes.filter(n => n.type !== 'root').slice().sort((a, b) => a.name.localeCompare(b.name));
  const list = all.filter(n => (!rib || GROUP_OF(n.type) === rib) && (!q || n.name.toLowerCase().includes(q.toLowerCase())));
  const note = idx.byPath.get(pick) || (all.find(n => n.type === 'npc') || all[0]);
  const choose = n => { setPick(n.path); try { localStorage.setItem('dmforge:tmJournal', n.path); } catch (e) { /* storage unavailable */ } };
  const label = n => (typeInfo(n.type) || { label: 'Notes' }).label;
  return (
    <div class="tm-journal nv-card">
      <div class="nv-spread">
        <div class="nv-left tome-page">
          <div class="nv-run" aria-hidden="true"><span>Contents</span><em>{list.length} notes</em></div>
          <h2 class="tm-contents-title">Contents</h2>
          <input class="tm-find" type="search" placeholder="Find a note" aria-label="Find a note" value={q} onInput={e => setQ(e.currentTarget.value)} />
          <ul class="tm-toc">
            {list.map(n => <li key={n.path}><button class={'nv-lead' + (note && n.path === note.path ? ' on' : '')} data-jnote={n.path} onClick={() => choose(n)}><span>{n.name}</span><i aria-hidden="true" /><em>{label(n)}</em></button></li>)}
            {!list.length && <li class="muted">Nothing matches.</li>}
          </ul>
        </div>
        <div class="nv-right tome-page" key={note ? note.path : 'none'}>
          {note ? <>
            <div class="nv-run" aria-hidden="true"><span>{note.name}</span><em>{label(note)}</em></div>
            <h1>{note.name}</h1>
            <div class="small muted">{note.rel}</div>
            {note.body.trim() ? <EditableBody note={note} idx={idx} rev={s.dataRev} fallback={<Markdown body={note.body} index={idx} rev={s.dataRev} ctx={note.path} />} jump={s.jump} /> : <p class="muted">No text yet.</p>}
            <p class="tm-openrow"><button class="btn btn-sm" onClick={() => { updateSetting('tmMode', 'campaign'); goto(note.path); }}>Open in Campaign to edit</button></p>
          </> : <Empty title="An empty book">Make a note and it appears here.</Empty>}
        </div>
      </div>
      <nav class="nv-ribbons" aria-label="Bookmarks">
        {RIB.map(([g, l]) => <button key={g} type="button" class={'nv-ribbon r-' + g + (rib === g ? ' here' : '')} data-jribbon={g} aria-pressed={rib === g} onClick={() => setRib(rib === g ? '' : g)}>{l}</button>)}
      </nav>
    </div>
  );
}

/* ---------------------------------------------------------------- the whole layout */
export function TomeShell({ search, tools, leave, reload, render }) {
  const s = useApp();
  const mode = ['campaign', 'journal'].includes(s.settings.tmMode) ? s.settings.tmMode : 'planner';
  const setMode = m => updateSetting('tmMode', m);
  const sig = s.activeTab + '|' + s.section + '|' + s.selected;
  const first = useRef(sig);
  useEffect(() => { if (mode === 'planner' && first.current !== sig) setMode('campaign'); first.current = sig; }, [sig]);
  useEffect(() => { first.current = sig; }, [mode]);
  return (
    <div class="tm-frame">
      <header class="tm-top">
        <PopMenu id="tmCampaign" icon="chev" text={s.campaign ? s.campaign.name : 'Campaign'} title="Campaign menu" align="left" btnClass="tm-camp">
          {({ close }) => <>
            <button class="pop-item" role="menuitem" onClick={() => { close(); leave(); }}>Switch campaign</button>
            <button class="pop-item" role="menuitem" onClick={() => { close(); reload(); }}>Reload from the vault</button>
            <button class="pop-item" role="menuitem" onClick={() => { close(); setSection('settings'); setMode('campaign'); }}>Settings</button>
            <button class="pop-item" role="menuitem" onClick={() => { close(); setSection('history'); setMode('campaign'); }}>What changed in each version</button>
          </>}
        </PopMenu>
        <div class="tm-tabs" role="tablist">
          {s.tabs.map(t => (
            <span key={t.id} class={'tm-tab' + (t.id === s.activeTab && mode === 'campaign' ? ' on' : '')}>
              <button role="tab" onClick={() => { activateTab(t.id); setMode('campaign'); }}>{tabTitle(t)}</button>
              {s.tabs.length > 1 && <button class="tm-x" aria-label={'Close ' + tabTitle(t)} onClick={() => closeTab(t.id)}><Icon name="x" size={12} /></button>}
            </span>
          ))}
        </div>
        <span class="tm-spacer" />
        <div class="tm-search">{search}</div>
        <div class="tm-tools">{tools}</div>
      </header>
      <main class={'tm-stage tm-at-' + mode}>
        {mode === 'planner' && <Planner />}
        {mode === 'campaign' && <div class="tm-campaign"><Sidebar reload={reload} leave={leave} onNavigate={() => {}} /><div class="main"><Workspace render={render} /></div></div>}
        {mode === 'journal' && <Journal />}
      </main>
      <nav class="tm-pill" aria-label="Where to work">
        {Object.keys(MODE_LABEL).map(m => <button key={m} id={'tmMode-' + m} class={mode === m ? 'on' : ''} aria-current={mode === m ? 'page' : undefined} onClick={() => setMode(m)}><Icon name={MODE_ICON[m]} size={16} />{MODE_LABEL[m]}</button>)}
      </nav>
    </div>
  );
}
