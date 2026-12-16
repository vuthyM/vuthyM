import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCampaignFast } from '../src/lib/bulkopen.js';
import { openCampaignStore, campaignFolders } from '../src/lib/store.js';
import { MemoryVault } from '../../dmforge-v2/src/core/vault.js';

globalThis.localStorage = (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })();

/* a stand-in for a DM Forge server vault: the same members the real one has, answering the bulk request from a table of notes */
function fakeServer(notes) {
  const cache = new Map();
  const v = {
    kind: 'http', hosted: true, name: 'fake', versions: new Map(), calls: [], online: true,
    cache: { get: async (k, p) => cache.get(k + '|' + p), put: async (k, p, x) => { cache.set(k + '|' + p, structuredClone(x)); return true; } },
    notes,                                                       // path -> { v, t }
    async _call(op, path, init = {}) {
      this.calls.push(op);
      if (!this.online) { const e = new Error('offline'); e.offline = true; throw e; }
      if (op === 'bulk') {
        if (this.noBulk) { const e = new Error('Not found'); e.status = 404; throw e; }
        const have = JSON.parse(init.body).have || {};
        const pre = path + '/'; const files = Object.keys(this.notes).filter(p => p.startsWith(pre)); const nn = {}, vers = {};
        for (const p of files) { vers[p] = this.notes[p].v; if (have[p] !== this.notes[p].v) nn[p] = this.notes[p]; }
        const dirs = [...new Set(files.map(p => p.slice(0, p.lastIndexOf('/'))))];
        return { json: async () => ({ seq: 1, files, dirs, notes: nn, versions: vers, unchanged: files.length - Object.keys(nn).length }) };
      }
      throw new Error('unexpected ' + op);
    },
    async list(p) { this.calls.push('list'); const pre = p ? p + '/' : ''; const seen = new Map(); for (const k of Object.keys(this.notes)) if (k.startsWith(pre)) { const rest = k.slice(pre.length); const [first, ...more] = rest.split('/'); seen.set(first, more.length ? 'dir' : 'file'); } return [...seen].map(([name, kind]) => ({ name, kind })); },
    async readText(p) { this.calls.push('read'); return this.notes[p].t; },
    async writeText() {},
  };
  return v;
}
const table = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['Camp/NPCs/N' + i + '.md', { v: i + 1, t: '# N' + i + '\n' }]));

test('a campaign on a server opens in a single request, however many notes it has', async () => {
  const v = fakeServer(table(300));
  const c = await loadCampaignFast(v, 'Camp');
  assert.deepEqual(v.calls, ['bulk']);
  assert.equal(c.texts.size, 300); assert.equal(c.texts.get('Camp/NPCs/N7.md'), '# N7\n');
  assert.ok(c.dirs.includes('Camp/NPCs'));
});
test('the version of every note is remembered, so a later save says what it was based on', async () => {
  const v = fakeServer(table(5)); await loadCampaignFast(v, 'Camp');
  assert.equal(v.versions.get('Camp/NPCs/N3.md'), 4);
});
test('opening again asks only for what changed, and still gives every note', async () => {
  const v = fakeServer(table(50)); await loadCampaignFast(v, 'Camp'); await new Promise(r => setTimeout(r, 5));
  v.notes['Camp/NPCs/N9.md'] = { v: 99, t: '# changed\n' };
  v.notes['Camp/NPCs/New.md'] = { v: 1, t: '# New\n' };
  delete v.notes['Camp/NPCs/N0.md'];
  v.calls = [];
  const c = await loadCampaignFast(v, 'Camp');
  assert.deepEqual(v.calls, ['bulk']);
  assert.equal(c.texts.size, 50); assert.equal(c.texts.get('Camp/NPCs/N9.md'), '# changed\n'); assert.equal(c.texts.get('Camp/NPCs/New.md'), '# New\n'); assert.ok(!c.texts.has('Camp/NPCs/N0.md'));
  assert.equal(v.versions.get('Camp/NPCs/N9.md'), 99);
});
test('an older server without the bulk call falls back to the old way', async () => {
  const v = fakeServer(table(4)); v.noBulk = true;
  const c = await loadCampaignFast(v, 'Camp');
  assert.equal(c.texts.size, 4); assert.ok(v.calls.includes('read'));
});
test('with no connection, the copy kept on this computer opens the campaign', async () => {
  const v = fakeServer(table(6)); await loadCampaignFast(v, 'Camp'); await new Promise(r => setTimeout(r, 5));
  v.online = false;
  const c = await loadCampaignFast(v, 'Camp');
  assert.equal(c.texts.size, 6); assert.ok(c.fromCopy);
});
test('with no connection and no copy, the error is passed on', async () => {
  const v = fakeServer(table(2)); v.online = false;
  await assert.rejects(() => loadCampaignFast(v, 'Camp'), e => e.offline === true);
});
test('a wrong token is an error, not a silent fall back to slow requests', async () => {
  const v = fakeServer(table(2)); v._call = async () => { const e = new Error('Sign in again'); e.status = 401; e.auth = true; throw e; };
  await assert.rejects(() => loadCampaignFast(v, 'Camp'), e => e.auth === true);
});
test('a folder or a memory vault is opened as before', async () => {
  const c = await loadCampaignFast(new MemoryVault({ 'Camp/a.md': '# a\n' }, 'm'), 'Camp');
  assert.equal(c.texts.get('Camp/a.md'), '# a\n');
});
test('the campaign picker asks all the folders at once', async () => {
  const v = new MemoryVault({ 'A/x.md': '1', 'B/y.md': '2', 'C/z.md': '3' }, 'm');
  let live = 0, peak = 0; const l = v.list.bind(v); v.list = async p => { live++; peak = Math.max(peak, live); await new Promise(r => setTimeout(r, 5)); live--; return l(p); };
  const f = await campaignFolders(v); assert.equal(f.length, 3); assert.ok(peak >= 3, 'peak ' + peak);
});
test('a whole store opens through it, with the same notes the old way gave', async () => {
  const v = fakeServer(table(20)); const s = await openCampaignStore(v, 'Camp', { vaultId: 'bulk1' });
  assert.equal(s.all().length, 20);
});
