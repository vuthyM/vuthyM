/* Preferences on the server, step one: runs in the page's head, before anything else reads the browser's storage.

   The server has put its saved preferences in window.__DMF_PREFS__ ({ version, data: { key: value } }; see server/dmforge_hosted.py, /prefs.js).
   This copies them into this browser's localStorage so the theme, settings, favourites and the rest are already right when the app starts,
   with no flash of the wrong colours. It is a plain script (no imports) so it can sit inline in the page; the app's own half
   (src/ui/prefs.js) notices changes afterwards and sends them to the server.

   The rules, in order:
     * a key the server has wins over this browser's copy, unless this browser has a change of its own still waiting to be sent
     * the first time this browser ever links up, anything of its own that the server replaces is kept aside ("backup") so it can be put back
     * a copy of the preferences older than what this browser has already seen is ignored
     * a key this browser got from the server earlier and the server no longer has was removed elsewhere, so it is removed here
     * a key only this browser has (never seen by the server) is queued to be sent up
   Not synced: the same "moment, not preference" keys the settings file leaves out (a fight in progress, the timer, ...) and anything about
   this one device. Keep SKIP in step with SKIP in core/settingsbundle.js (a test checks it). */
(function (root) {
  var KP = 'dmforge:prefs:';
  var OUT = KP + 'outbox', VER = KP + 'ver', KNOWN = KP + 'known', BACKUP = KP + 'backup';
  var SKIP = ['dmforge:combat:', 'dmforge:timer:', 'dmforge:live:', 'dmforge:logsession:', 'dmforge:encounter:', 'dmforge:mode:', 'dmforge:seq:', 'dmforge:device', 'dmforge:ideas-run|', KP];

  function syncable(k) {
    if (typeof k !== 'string' || k.indexOf('dmforge:') !== 0) return false;
    for (var i = 0; i < SKIP.length; i++) if (k.indexOf(SKIP[i]) === 0) return false;
    return k.length <= 300;
  }
  function read(ls, k, dflt) { try { var v = JSON.parse(ls.getItem(k)); return v == null ? dflt : v; } catch (e) { return dflt; } }

  /* P: { version, data }.  ls: a localStorage.  Returns what it did, for tests. */
  function apply(P, ls) {
    var did = { set: [], removed: [], queued: [], kept: [] };
    if (!P || typeof P.version !== 'number' || !P.data || typeof P.data !== 'object') return did;
    // a copy older than what this browser has already seen (the page was kept for offline use, and the server has moved on since) says nothing true
    var seen = parseInt(ls.getItem(VER), 10);
    if (!isNaN(seen) && P.version < seen) return did;
    var out = read(ls, OUT, null) || {};
    out.set = out.set || {}; out.remove = out.remove || [];
    var known = read(ls, KNOWN, []);
    var firstTime = ls.getItem(VER) === null;
    var data = P.data;
    var backup = firstTime ? {} : read(ls, BACKUP, {});
    var k;
    for (k in data) {
      if (!Object.prototype.hasOwnProperty.call(data, k) || typeof data[k] !== 'string') continue;
      if (k.indexOf('idb:') === 0) continue;                                  // kept in IndexedDB by the app, read from __DMF_PREFS__ when needed
      if (out.set[k] !== undefined || out.remove.indexOf(k) >= 0) { did.kept.push(k); continue; }
      var cur = ls.getItem(k);
      if (cur !== data[k]) {
        if (firstTime && cur !== null && syncable(k)) backup[k] = cur;
        ls.setItem(k, data[k]); did.set.push(k);
      }
    }
    for (var i = 0; i < known.length; i++) {
      k = known[i];
      if (k.indexOf('idb:') === 0 || data[k] !== undefined || out.set[k] !== undefined) continue;
      if (ls.getItem(k) !== null) { ls.removeItem(k); did.removed.push(k); }
    }
    for (var j = 0; j < ls.length; j++) {
      k = ls.key(j);
      if (syncable(k) && data[k] === undefined && known.indexOf(k) < 0 && out.set[k] === undefined) { out.set[k] = ls.getItem(k); did.queued.push(k); }
    }
    ls.setItem(VER, String(P.version));
    ls.setItem(KNOWN, JSON.stringify(Object.keys(data)));
    ls.setItem(OUT, JSON.stringify(out));
    if (firstTime) ls.setItem(BACKUP, JSON.stringify(backup));
    return did;
  }

  var api = { apply: apply, syncable: syncable, SKIP: SKIP, KEYS: { OUT: OUT, VER: VER, KNOWN: KNOWN, BACKUP: BACKUP } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  try {
    root.__dmfPrefsBoot = api;
    if (root.__DMF_SERVER__ && root.__DMF_SERVER__.hosted && root.localStorage) apply(root.__DMF_PREFS__, root.localStorage);
  } catch (e) { /* storage unavailable: the app works with what it has */ }
})(typeof window !== 'undefined' ? window : globalThis);
