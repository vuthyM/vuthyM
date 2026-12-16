/* What the notes engine costs, apart from the browser: opening a campaign, and what every save and every keystroke-pause costs. */
import { MemoryVault } from '../../dmforge-v2/src/core/vault.js';
import { openCampaignStore } from '../src/lib/store.js';
import { parseBlocks, serializeBlocks } from '../src/lib/blocks.js';
import { bigVault } from './gen.mjs';
globalThis.localStorage = (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })();
const ms = f => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const time = async f => { const t = performance.now(); const r = await f(); return [performance.now() - t, r]; };
const fmt = x => x.toFixed(1).padStart(8) + ' ms';
const sizes = (process.argv[2] || '300,1500,5000').split(',').map(Number);
for (const n of sizes) {
  const { files } = bigVault(n);
  const bytes = Object.values(files).reduce((a, t) => a + t.length, 0);
  console.log('\n=== ' + n + ' notes, ' + (bytes / 1e6).toFixed(1) + ' MB of text');
  for (const latency of [0, 8]) {
    const v = new MemoryVault(files, 'Big');
    if (latency) { const rt = v.readText.bind(v); v.readText = async p => { await new Promise(r => setTimeout(r, latency)); return rt(p); }; }
    const [open, s] = await time(() => openCampaignStore(v, 'Big', { vaultId: 'b' + n + latency }));
    console.log('open campaign' + (latency ? ' (server, ' + latency + 'ms per note)' : ' (instant disk)').padEnd(34), fmt(open));
    if (latency) continue;
    s.setEditing(true);
    const sess = s.byType('session')[0];
    const [one] = await time(() => s.writeBody(sess.path, sess.body + '\nmore\n'));
    console.log('one save (rebuild the whole index)'.padEnd(54), fmt(one));
    const [many] = await time(async () => { for (let i = 0; i < 20; i++) await s.writeBody(sess.path, sess.body + '\nx' + i + '\n'); });
    console.log('20 saves in a row, each'.padEnd(54), fmt(many / 20));
    const [grp] = ms(() => { const k = ''; return ['session', 'plot', 'npc', 'player', 'location', 'faction', 'item'].map(t => [t, s.all().filter(x => x.type === t && (!k || x.name.includes(k)))]); });
    console.log('sidebar grouping'.padEnd(54), fmt(grp));
    const [bl] = ms(() => { let c = 0; for (const x of s.all().slice(0, 200)) c += s.backlinks(x).length; return c; });
    console.log('backlinks for 200 notes'.padEnd(54), fmt(bl));
    const [fnd] = ms(() => s.all().filter(x => x.name.toLowerCase().includes('aldric 4')).length);
    console.log('quick find (filter names)'.padEnd(54), fmt(fnd));
    const [by] = ms(() => { for (let i = 0; i < 400; i++) s.byName('Note ' + (i * 3) + ' Aldric'); });
    console.log('400 name look-ups (per link on a page)'.padEnd(54), fmt(by));
    const [ser] = ms(() => serializeBlocks(parseBlocks(sess.body)));
    console.log('parse + serialise a session'.padEnd(54), fmt(ser));
  }
}
