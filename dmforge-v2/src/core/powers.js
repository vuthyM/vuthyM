/* What a stat block says about uses and attacks, read so the fight can count and roll them: legendary actions and resistance, X/Day (spells too), recharge, attack rolls and
   saving throws with their dice. Works on the monster book's entries and on the text of a note. */
import { damageType } from './defence.js';
import { rollExpr } from './dice.js';

const plain = s => String(s || '').replace(/[*_`]+/g, '').replace(/\u2212/g, '-');
const short = s => plain(s).replace(/\s*\(.*$/, '').trim();
/* a note's entries: every line that begins with a name and a full stop, "**Rend.** Melee Attack Roll: ..." */
const lines = text => String(text || '').split('\n').map(l => /^\s*(?:[-*>]\s+)*[*_]{2,3}(.+?)[*_]{2,3}[.:]?\s*(.*)$/.exec(l)).filter(Boolean).map(m => [plain(m[1]).replace(/[.:]\s*$/, ''), plain(m[2])]);
export const entriesOf = m => (m.src === 'note' ? lines(m.text) : [...(m.tr || []), ...(m.ac_ || []), ...(m.ba || []), ...(m.re || [])].map(e => [plain(e[0]), plain(e[1]), e[1]]));

/* -> [{ name, kind: 'day' | 'recharge', n, lair? }] */
export function usesOf(m) {
  const out = (m.uses || []).map(u => ({ name: u[0], kind: u[1], n: u[2] })), put = u => { if (!out.some(o => o.name.toLowerCase() === u.name.toLowerCase())) out.push(u); };
  for (const [name, text] of entriesOf(m)) {
    const day = /\((\d+)\s*\/\s*Day(?:,? or (\d+)\s*\/\s*Day in Lair)?/i.exec(name), re = /\(Recharge (\d)(?:\s*[–-]\s*6)?\)/i.exec(name), rest = /\(Recharges? after a/i.test(name);
    if (day) { const u = { name: short(name), kind: 'day', n: +day[1], ...(day[2] ? { lair: +day[2] } : {}) }; /^Legendary Resistance/i.test(name) ? (out.some(o => o.name === u.name) || out.unshift(u)) : put(u); }
    else if (re) put({ name: short(name), kind: 'recharge', n: +re[1] });
    else if (rest) put({ name: short(name), kind: 'day', n: 1 });
    if (/^Spellcasting/i.test(name)) for (const x of (m.src === 'note' ? String(m.text) : plain(text)).matchAll(/(\d+)\s*\/\s*Day(?: Each)?\s*:[*_]*\s*([^\n]+)/gi)) for (const sp of plain(x[2]).split(/,(?![^(]*\))/)) if (short(sp)) put({ name: short(sp).slice(0, 40), kind: 'day', n: +x[1] });
  }
  return out;
}
/* -> { n, lair, acts: [{ name, cost, once }] } or null */
export function legendaryOf(m) {
  let la = m.la || [], n = la.length ? 3 : 0;
  if (m.src === 'note') {
    const t = String(m.text || ''), at = t.search(/^[ \t]*(#+[ \t]*|[*_]{2,3})Legendary Actions/im); if (at < 0) return null;
    const part = t.slice(at).split('\n').slice(1).join('\n').split(/^\s*#/m)[0], said = /Legendary Action Uses:\D*(\d)/i.exec(plain(t)) || /can take (\d) legendary actions/i.exec(plain(t));
    la = lines(part).map(([a, b]) => [a, b, +((/\(Costs (\d)/i.exec(a) || [])[1] || 1)]).filter(e => !/^Legendary Action/i.test(e[0])); n = said ? +said[1] : 3;
  }
  if (!n) return null;
  return { n, lair: usesOf(m).some(u => u.lair) ? n + 1 : 0, acts: la.map(a => ({ name: short(a[0]), cost: a[2] || 1, once: /can.t take this action again/i.test(a[1]) })) };
}

const PART = /(\d+)(?:\s*\(([^()]*\dd\d[^()]*)\))?\s+([a-z]+)\s+damage/gi;
const parts = whole => {
  const text = whole.replace(/(?:,|\s|\u2014)\s*or \d+(?: \([^()]*\))? [a-z]+ damage(?: if [^,.\u2014]*)?/gi, ' ');      // the other number, for two hands or a Bloodied swarm: that one is typed by hand
  const at = text.search(new RegExp(PART.source, 'i')); if (at < 0) return [];
  const one = text.slice(at).split(/\.\s|\.$/)[0];
  const hits = [...one.matchAll(PART)];
  return hits.map((x, i) => {                                             // "plus 2 (1d4) Slashing damage if the attack roll had Advantage": only then
    const after = one.slice(x.index + x[0].length, hits[i + 1] ? hits[i + 1].index : one.length), cond = /^\s*(if\b[^,.\u2014]*)/i.exec(after);
    return { n: +x[1], dice: (x[2] || '').replace(/\s+/g, ''), type: damageType(x[3]), ...(cond ? { cond: cond[1].trim() } : {}) };
  }).filter(p => p.type);
};
/* what it can do to others: { name, hit: 14, parts: [{ n, dice, type }] } for an attack roll, { name, save: 'Dex', dc: 21, half, parts } for a save */
export function attacksOf(m) {
  const out = [];
  for (const [name, text] of [...entriesOf(m), ...(m.src === 'note' ? [] : (m.la || []).map(e => [plain(e[0]), plain(e[1])]))]) {
    const a = /Attack(?: Roll)?:\s*\+?(-?\d+)/i.exec(text), s = /([A-Z][a-z]+) Saving Throw:\s*DC (\d+)/.exec(text) || /DC (\d+) ([A-Z][a-z]+) sav/.exec(text);
    const p = parts(a ? text.slice(a.index + a[0].length) : text);
    if (a) out.push({ name: short(name), hit: +a[1], parts: p });
    else if (s && p.length) { const [ab, dc] = /^\d/.test(s[1]) ? [s[2], s[1]] : [s[1], s[2]]; out.push({ name: short(name), save: ab.slice(0, 3), dc: +dc, half: /half (?:as much )?damage|half as much/i.test(text), parts: p }); }
  }
  return out;
}
/* a critical hit rolls all the damage dice twice; the number that is added stays */
export const critDice = dice => String(dice).replace(/(\d*)d(\d+)/gi, (_, n, d) => 2 * (+n || 1) + 'd' + d);
export function rollParts(list, crit = false, roll = rollExpr) {
  return list.map(p => { const r = p.dice ? roll(crit ? critDice(p.dice) : p.dice) : null; return { type: p.type, n: Math.max(0, r ? r.total : p.n) }; });
}
