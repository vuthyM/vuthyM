import { useEffect, useRef, useState } from 'preact/hooks';
import { S, set, useApp, getIndex } from './store.js';
import { setSection, goto, openTab, wantsNewTab, claudeOn, isFav, toggleFav, moveFav, updateSetting, currentSessionPath, setCurrentSession, setSessionMode } from './actions.js';
import { openLibrary } from './libraryactions.js';
import { openWorkshop } from './ideasactions.js';
import { Icon } from './icons.jsx';
import { PopMenu } from './popmenu.jsx';
import { buildGroups, pinnedItems, TYPE_ICON } from './sidebar.jsx';
import { MODES, modeOf, shellId, shellFromQuery, COCKPIT_MIN_WIDTH } from '../core/modes.js';

/* The Cockpit layout: no sidebar. A mode bar along the top (Today, Plan, Run, Fight, World, Library) and, inside Plan, World and
   Library, a row of the pages in that mode. Every control keeps the id it has in the Classic sidebar (#navCombat, #navParty, ...),
   so anything that finds them by id works in both. Nothing here changes a note or the way anything is saved. */

/* ---------------------------------------------------------------- is it on? */
let queryDone = false;
function applyQuery() {
  if (queryDone) return;
  queryDone = true;
  const q = shellFromQuery(typeof location !== 'undefined' ? location.search : '');
  if (q && shellId(S.settings.shell) !== q) updateSetting('shell', q);
}
const WIDE = '(min-width:' + COCKPIT_MIN_WIDTH + 'px)';
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), f = () => setWide(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return wide;
}
/* true when the Cockpit is chosen. At any width: below 1024 pixels the mode bar moves to the bottom of the window (see cockpit.css) */
export function useCockpit() {
  const s = useApp();
  const wide = useWide();
  applyQuery();
  const forced = typeof window !== 'undefined' && window.__DMF_SHELL__;           // the browser tests set this to run a whole suite on one layout (wide windows only, so the phone checks of the Classic suites stay Classic)
  if (forced) return wide && shellId(forced) === 'cockpit';
  return shellId(s.settings.shell) === 'cockpit';
}

/* ---------------------------------------------------------------- where are we? */
const last = {};                       // the page last opened in each mode, so a mode opens where you left it
function nowMode(s, idx) {
  const tab = s.tabs.find(t => t.id === s.activeTab) || {};
  const n = !tab.asset && s.selected ? idx.byPath.get(s.selected) : null;
  return modeOf({ section: s.section, noteType: n && n.type, noteIsLive: !!n && n.path === currentSessionPath(), asset: !!tab.asset });
}

/* the pages of Plan, World and Library: the same pages as the Classic sidebar, regrouped */
function pagesOf(s, idx) {
  const g = buildGroups(s, idx);
  const party = pinnedItems(s).find(i => i.key === 'party');
  const find = (list, key) => list.find(i => i.key === key);
  const ref = k => find(g.ref, k);
  return {
    plan: g.story,
    world: [party, find(g.table, 'player'), ...g.world].filter(Boolean),
    library: [ref('rules'), ref('monsters'), ref('graph'), find(g.table, 'generate'),
      { key: '@characters', label: 'Characters', icon: 'id', navId: 'navCharacters', title: 'Your Character Library: characters that belong to no campaign' },
      { key: '@workshop', label: 'Workshop', icon: 'wand', navId: 'navWorkshop', title: 'The Workshop: one-shots and campaign ideas, apart from any campaign' }].filter(Boolean),
  };
}

export function CockpitBar({ search, trail, tools, leave, reload }) {
  const s = useApp();
  const idx = getIndex();
  const [campOpen, setCampOpen] = useState(false);
  const campRef = useRef();
  useEffect(() => {
    if (!campOpen) return;
    const off = e => { if (campRef.current && !campRef.current.contains(e.target)) setCampOpen(false); };
    const esc = e => { if (e.key === 'Escape') setCampOpen(false); };
    window.addEventListener('mousedown', off); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', esc); };
  }, [campOpen]);

  const mode = nowMode(s, idx);
  const pages = pagesOf(s, idx);
  const onAsset = !!(s.tabs.find(t => t.id === s.activeTab) || {}).asset;
  const sp = currentSessionPath();
  const live = sp ? idx.byPath.get(sp) : null;

  const openPage = (it, e) => {
    if (it.key === '@characters') { openLibrary('app'); return; }
    if (it.key === '@workshop') { openWorkshop('app'); return; }
    if (it.key === 'monsters') { set({ dialog: { kind: 'monsters' } }); return; }
    if (wantsNewTab(e)) openTab({ section: it.key }); else setSection(it.key);
  };
  const goMode = (id, e) => {
    if (id === 'today') return setSection('overview');
    if (id === 'fight') return setSection('combat');
    if (id === 'run') { if (live) { setSessionMode(live.path, 'run'); goto(live.path, { newTab: wantsNewTab(e) }); } return; }
    const list = pages[id] || [];
    const remembered = list.find(i => i.key === last[id]);
    const first = id === 'library' ? (list.find(i => i.key === 'rules') || list[0]) : list[0];
    const it = remembered || first;
    if (it) openPage(it, e);
  };
  /* a mode opens the page you last used in it (not the ones that open a screen or a dialog of their own) */
  const pick = (it, e) => { const m = Object.keys(pages).find(k => pages[k].includes(it)); if (m && !it.key.startsWith('@') && it.key !== 'monsters') last[m] = it.key; openPage(it, e); };

  const star = (id, label) => (
    <span class={'nav-star ck-star' + (isFav(id) ? ' is' : '')} role="button" tabindex="0" data-star={id} aria-label={(isFav(id) ? 'Unpin ' : 'Pin ') + label + (isFav(id) ? ' from Favourites' : ' to Favourites')} title={isFav(id) ? 'Unpin from Favourites' : 'Pin to Favourites'}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); toggleFav(id); } }}
      onClick={e => { e.stopPropagation(); e.preventDefault(); toggleFav(id); }}><Icon name="star" size={14} fill={isFav(id)} /></span>
  );
  const modeBtn = m => {
    const on = mode === m.id;
    const ids = { today: 'navOverview', run: 'navSession', fight: 'navCombat', plan: 'modePlan', world: 'modeWorld', library: 'modeLibrary' };
    const off = m.id === 'run' && !live;
    return (
      <button key={m.id} id={ids[m.id]} class={'ck-mode' + (on ? ' on' : '')} aria-current={on && !onAsset ? 'page' : on ? 'true' : undefined} disabled={off}
        data-session={m.id === 'run' && live ? live.path : undefined} title={off ? 'No session yet: make one in Plan' : m.id === 'run' && live ? 'Run: ' + live.name : m.hint} onClick={e => goMode(m.id, e)}>
        <Icon name={m.icon} size={17} /><span>{m.label}</span>
        {m.id === 'fight' && s.combat ? <span class="ck-badge">R{s.combat.round}</span> : null}
      </button>
    );
  };

  /* Favourites: pinned pages and notes, in one menu (no dragging needed: the star on a page pins it) */
  const all = [...pinnedItems(s), ...Object.values(buildGroups(s, idx)).flat()];
  const metaFor = id => {
    if (id.startsWith('sec:')) { const it = all.find(i => i.key === id.slice(4)); return it ? { id, label: it.label, icon: it.icon, go: e => openPage(it, e), current: s.section === it.key && !onAsset } : null; }
    if (id.startsWith('note:')) { const n = idx.byPath.get(id.slice(5)); return n ? { id, label: n.name, icon: TYPE_ICON[n.type] || 'file', go: e => goto(n.path, { newTab: wantsNewTab(e) }), current: s.selected === n.path && !onAsset } : null; }
    return null;
  };
  const favs = s.favs.map(metaFor).filter(Boolean);
  const camp = s.campaign;
  const sessions = (idx.byType.session || []).slice(0, 7);
  const short = n => n.name.replace(/^\d{4}-\d{2}-\d{2}\s+/, '');
  const PAGE_NAME = { history: 'What has changed', settings: 'Settings', cheatsheet: 'Cheat sheet' };
  const ctxRow = () => {
    if (mode === 'today') {
      const next = (idx.byType.session || [])[0];
      return (<>
        <span class="ck-ctx-t">{next ? <>Next up <strong>{short(next)}</strong></> : <>No session yet</>}</span>
        {next && <button class="ck-tab" id="ckOpenNext" onClick={e => goto(next.path, { newTab: wantsNewTab(e) })}><Icon name="book" size={15} /><span>Open session</span></button>}
        <button class="ck-tab" id="ckNewSession" onClick={() => set({ dialog: { kind: 'newSession' } })}><Icon name="plus" size={15} /><span>New session</span></button>
      </>);
    }
    if (mode === 'run') {
      return (<>
        <nav class="ck-sub" aria-label="Sessions">
          {sessions.map(n => { const on = n.path === sp; return <button key={n.path} class={'ck-tab' + (on ? ' on' : '')} data-runsession={n.path} aria-current={on && s.selected === n.path ? 'page' : undefined} title={n.name} onClick={e => { setCurrentSession(n.path); goto(n.path, { newTab: wantsNewTab(e) }); }}><Icon name="book" size={15} /><span>{short(n)}</span></button>; })}
        </nav>
        <button class="ck-tab ck-manage" id="ckAllSessions" onClick={() => setSection('session')}><Icon name="lines" size={14} /><span>All sessions</span></button>
      </>);
    }
    if (mode === 'fight') {
      const c = s.combat, cur = c && c.combatants[c.turn];
      return (<span class="ck-ctx-t" id="ckFightLine">{c ? <>Round <strong>{c.round}</strong>{cur ? <> · <strong>{cur.name}</strong>’s turn</> : null} · {c.combatants.length} in the fight</> : 'No fight in progress'}</span>);
    }
    return <span class="ck-ctx-t">{PAGE_NAME[s.section] || ''}</span>;
  };

  return (
    <header class="ck-top">
      <div class="ck-row topbar">
        <div class="ck-brand" ref={campRef}>
          <button class="ck-camp" id="campMenuBtn" aria-haspopup="menu" aria-expanded={campOpen} title={s.vault.name + ' / ' + camp.path} onClick={() => setCampOpen(!campOpen)}>
            <span class="brand-mark">D</span>
            <span class="ck-camp-text"><span class="name">{camp.name}</span><span class="path">{s.vault.name}</span></span><Icon name="chev" size={15} />
          </button>
          {(
            <div class="pop camp-pop ck-camp-pop" role="menu" hidden={!campOpen}>
              <button class="pop-item" id="campSwitch" role="menuitem" onClick={() => { setCampOpen(false); leave(); }}><Icon name="swap" size={16} />Switch campaign</button>
              <button class="pop-item" id="campReload" role="menuitem" onClick={() => { setCampOpen(false); reload(); }}><Icon name="shuffle" size={16} />Reload from vault</button>
              <button class="pop-item" id="campMapping" role="menuitem" onClick={() => { setCampOpen(false); set({ screen: 'mapping', mappingBack: 'app' }); }}><Icon name="map" size={16} />Edit folder mapping</button>
              <div class="pop-sep" />
              <button class="pop-item" id="appVersion" role="menuitem" title="See what changed in every version" onClick={() => { setCampOpen(false); setSection('history'); }}><Icon name="history" size={16} />DM Forge v{__DMF_VERSION__}<span class="pop-hint">what changed</span></button>
            </div>
          )}
        </div>
        <nav class="ck-modes" aria-label="Modes">{MODES.map(modeBtn)}</nav>
        {s.settings.ckParty !== false && <button class={'ck-party' + (s.section === 'party' && !onAsset && !s.selected ? ' on' : '')} id="ckPartyBtn" title="Party: who is here, their numbers, the encounter budget" aria-current={s.section === 'party' && !onAsset ? 'page' : undefined} onClick={e => (wantsNewTab(e) ? openTab({ section: 'party' }) : setSection('party'))}><Icon name="party" size={17} /><span>Party</span></button>}
        {trail}
        {search}
        <PopMenu id="ckFavsMenu" icon="star" title="Favourites" btnClass="tb-icon ck-favs-btn">
          {({ close }) => (
            <div id="navFavs">
              <div class="pop-label">Favourites</div>
              {favs.map((f, i) => (
                <div class="ck-fav" key={f.id}>
                  <button class="pop-item nav-fav" data-favid={f.id} role="menuitem" aria-current={f.current ? 'page' : undefined} onClick={e => { close(); f.go(e); }}><Icon name={f.icon} size={16} /><span class="ck-fav-name">{f.label}</span></button>
                  <button class="ck-fav-x" aria-label={'Move ' + f.label + ' up'} title="Move up" disabled={i === 0} onClick={() => moveFav(f.id, i - 1)}><Icon name="chev" size={13} /></button>
                  <button class="ck-fav-x nav-unpin" aria-label={'Unpin ' + f.label} title="Unpin" onClick={() => toggleFav(f.id)}><Icon name="x" size={13} /></button>
                </div>
              ))}
              {!favs.length && <div class="pop-item muted small">Click the star on a page to pin it here.</div>}
            </div>
          )}
        </PopMenu>
        <div class="ck-tools">{tools}</div>
        <button class="tb-icon ck-menu" id="navSettings" aria-label="Menu" title="Menu: settings, backups, history" onClick={() => set({ dialog: { kind: 'menu' } })}><Icon name="gear" size={18} /><span class="sr">Menu</span>{claudeOn() && <><span class="sr">Claude on</span><span class="ck-dot" title="Claude on" /></>}</button>
      </div>
      {/* the pages of every mode are always in the page (the ones not in view are hidden), as the Classic sidebar keeps its folded groups, so anything that looks for a page by its id or name finds it */}
      {['plan', 'world', 'library'].map(id => (
        <div class="ck-sub-row" key={id} data-mode={id} hidden={mode !== id}>
          <nav class="ck-sub" aria-label={MODES.find(m => m.id === id).label + ' pages'}>
            {pages[id].map(it => {
              const here = mode === id && s.section === it.key && !onAsset && !it.key.startsWith('@');
              return (
                <button key={it.key} id={it.navId} class={'ck-tab' + (here ? ' on' : '')} aria-current={here ? 'page' : undefined} title={it.title} onClick={e => pick(it, e)}>
                  <Icon name={it.icon} size={16} /><span>{it.label}</span>
                  {it.badge ? <span class="ck-count">{it.badge}</span> : it.count != null ? <span class="ck-count">{it.count}</span> : null}
                  {!it.key.startsWith('@') && star('sec:' + it.key, it.label)}
                </button>
              );
            })}
          </nav>
          {id === 'world' && <button class="ck-tab ck-manage" id="manageCats" onClick={() => set({ dialog: { kind: 'categories' } })}><Icon name="plus" size={14} /><span>Categories</span></button>}
        </div>
      ))}
      {/* Today, Run and Fight have no list of pages, but the row stays (same height) so the page does not jump when you change mode */}
      <div class="ck-sub-row ck-ctx" data-mode={mode || 'none'} hidden={['plan', 'world', 'library'].includes(mode)}>
        {ctxRow()}
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------- from the Character Library and the Workshop (their own screens) */
export function openModeFromAnywhere(id, e) {
  S.screen = 'app';
  const idx = getIndex();
  const pages = pagesOf(S, idx);
  if (id === 'today') return setSection('overview');
  if (id === 'fight') return setSection('combat');
  if (id === 'run') { const p = currentSessionPath(); if (p) { setSessionMode(p, 'run'); goto(p, { newTab: wantsNewTab(e) }); } else setSection('overview'); return; }
  const list = pages[id] || [];
  const it = list.find(i => i.key === last[id]) || (id === 'library' ? list.find(i => i.key === 'rules') : null) || list[0];
  if (!it) return setSection('overview');
  if (it.key === 'monsters') { setSection('overview'); set({ dialog: { kind: 'monsters' } }); return; }
  setSection(it.key);
}
/* a row of the six modes at the top of a screen that is not part of the main window, so the Cockpit's way around is never lost */
export function ModeStrip({ onLeave }) {
  const on = useCockpit();
  const s = useApp();
  if (!on || !s.campaign) return null;
  return (
    <nav class="ck-strip-modes" id="modeStrip" aria-label="Modes">
      {MODES.map(m => <button key={m.id} class="ck-mode" data-mode={m.id} title={m.hint} onClick={e => { if (onLeave) onLeave(); openModeFromAnywhere(m.id, e); }}><Icon name={m.icon} size={16} /><span>{m.label}</span></button>)}
    </nav>
  );
}
