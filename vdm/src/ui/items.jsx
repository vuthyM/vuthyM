import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadSrdItems, srdItemsLoaded, searchSrdItems, itemFromSrd, rollItem, itemMarkdown, itemFileName, KINDS, RARITY, KIND_NAME } from '../../../dmforge-v2/src/core/itemlib.js';
import { splitFrontmatter } from '../../../dmforge-v2/src/core/frontmatter.js';
import { withoutState } from '../../../dmforge-v2/src/core/libimport.js';
import { renderBlock } from '../lib/render.js';

/* Magic items: the 265 of the free rules, or one made up on the spot. `use` = [{ label, go?, run(text, item) }]: what can be done with the one on show. */
export const itemText = it => itemMarkdown({ ...it, name: itemFileName(it) || 'Magic item' });
export const campaignItem = it => withoutState(itemText(it));

export function ItemFinder({ use }) {
  const [, tick] = useState(0), all = srdItemsLoaded();
  useEffect(() => { if (!srdItemsLoaded()) loadSrdItems().then(() => tick(x => x + 1)).catch(() => {}); }, []);
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [rarity, setRarity] = useState(''), [sel, setSel] = useState(null), [variant, setVariant] = useState(''), [rolled, setRolled] = useState(null);
  const list = useMemo(() => (all ? searchSrdItems(all, { q, kind, rarity }) : []), [all, q, kind, rarity]);
  const kinds = sel && (sel.v || []).length ? sel.v : [], it = rolled || (sel ? itemFromSrd(sel, kinds.length ? variant || kinds[0] : '') : null);
  const html = useMemo(() => (it ? renderBlock(splitFrontmatter(campaignItem(it)).body.replace(/^\s*# .*\n/, ''), null) : ''), [sel, variant, rolled]);
  const roll = () => { setSel(null); setRolled(rollItem({ rarity: rarity && rarity !== 'Artifact' ? rarity : ['Common', 'Uncommon', 'Uncommon', 'Rare', 'Rare', 'Very rare', 'Legendary'][Math.floor(Math.random() * 7)] })); };
  return (
    <div class="comp items">
      <div class="comp-l">
        <input type="search" value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Search magic items" aria-label="Search magic items" />
        <div class="it-f"><select class="sess-pick" aria-label="Kind" value={kind} onChange={e => setKind(e.currentTarget.value)}><option value="">Any kind</option>{KINDS.slice(0, 9).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select class="sess-pick" aria-label="Rarity" value={rarity} onChange={e => setRarity(e.currentTarget.value)}><option value="">Any rarity</option>{RARITY.map(r => <option key={r}>{r}</option>)}</select></div>
        <div class="comp-list">{!all && <p class="muted">Loading…</p>}{list.map(x => <button key={x.n} class={sel === x ? 'on' : ''} data-item={x.n} onClick={() => { setRolled(null); setVariant(''); setSel(x); }}><span>{x.n}</span><small>{x.r}</small></button>)}{all && !list.length && <p class="muted">Nothing by that name.</p>}</div>
        <button class="chipb" id="itemRoll" title="An item nobody has seen before" onClick={roll}>🎲 Make one up</button>
      </div>
      <div class="comp-r">
        {it ? <><h4 class="it-n" id="itemName">{it.name}</h4>
          {kinds.length > 0 && <select class="sess-pick" aria-label="Which one" value={variant || kinds[0]} onChange={e => setVariant(e.currentTarget.value)}>{kinds.map(v => <option key={v}>{v}</option>)}</select>}
          <div class="statcard" dangerouslySetInnerHTML={{ __html: html }} />
          <div class="comp-add">{use.map(u => <button key={u.label} class={'chipb' + (u.go ? ' go' : '')} data-use={u.label} onClick={() => u.run(it)}>{u.label}</button>)}</div></>
          : <p class="muted">Pick an item to read it, or make one up{rarity ? ' (' + rarity.toLowerCase() + ')' : ''}.</p>}
      </div>
    </div>
  );
}
export { KIND_NAME };
