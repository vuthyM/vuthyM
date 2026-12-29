import { useEffect, useState } from 'preact/hooks';
import { agoText, bytesText, inText, lowDisk, serverWarning } from '../../../dmforge-v2/src/core/serverinfo.js';

/* The one place to look after it all: which version this is, updates, and one backup of the notes and the maps together. */
export const canAsk = store => !!(store.vault && store.vault.hosted && store.vault.status);
export function useServer(store) {
  const [info, setInfo] = useState(null), ask = () => (canAsk(store) ? store.vault.status().then(i => { setInfo(i); return i; }) : Promise.resolve(null));
  useEffect(() => { let t = 0; if (canAsk(store)) { const look = () => { ask().catch(() => {}); t = setTimeout(look, 30 * 60000); }; t = setTimeout(look, 1500); } return () => clearTimeout(t); }, [store]);
  return [info, ask];
}
/* what needs a look, or that this page is older than the server. '' when all is well */
export const needsLook = info => { if (!info) return ''; const w = serverWarning(info); return w || (stale(info) ? 'There is a newer vdm. Reload the page to use it.' : ''); };
const stale = info => !!info.vdm && info.vdm !== __VDM_VERSION__;
const did = (u, at) => (!u ? 'Nothing installed yet' : u.state === 'ok' ? 'Installed ' + u.version + ' ' + agoText(u.at) : u.state === 'building' ? 'Installing ' + u.version + '…' : u.version + ' did not install. The version before it is running.') + (at ? '. Looked ' + agoText(at) + '.' : '.');

export function ServerDialog({ store, info, ask, toast, onClose }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  useEffect(() => { ask().catch(e => setErr(e.message)); }, []);
  const held = info && info.hold_until > Date.now(), maps = info && info.maps && info.maps.configured ? info.maps : null, bk = (info && info.backup) || {}, bm = (bk.maps && bk.maps.last) || null;
  const hold = async h => { setBusy('hold'); try { await store.vault.hold(h); await ask(); toast(h ? 'Nothing is installed for ' + h + ' hours.' : 'Updates are on again.'); } catch (e) { toast('Could not change that: ' + e.message); } setBusy(''); };
  const now = async () => { setBusy('backup'); try { const r = await store.vault.backupNow(); await ask(); toast(r.maps && !r.maps.ok ? 'The notes are backed up. The maps are not: ' + r.maps.error : 'Backed up: your notes' + (r.maps ? ' and ' + r.maps.maps + (r.maps.maps === 1 ? ' map' : ' maps') : '') + '.'); } catch (e) { toast('Could not make a backup: ' + e.message); } setBusy(''); };
  const said = (b, what) => (!b ? 'none yet' : b.ok ? agoText(b.at) + (what ? ', ' + what : '') + ', ' + bytesText(b.bytes) : 'failed ' + agoText(b.at) + ': ' + (b.error || 'no reason given'));
  const Row = ({ t, id, bad, children, act }) => <div class={'frow srv' + (bad ? ' bad' : '')} id={id}><span class="fname"><b>{t}</b><small>{children}</small></span>{act}</div>;
  const behind = maps && maps.version && info.vdm && maps.version !== info.vdm;
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal wide" role="dialog" aria-label="Version, updates and backups" id="vdmServer" tabIndex={-1} ref={el => el && !el._f && (el._f = 1, el.focus())}>
        <h2>Version, updates and backups</h2>
        {!info && <p class="muted">{err || 'Asking the server…'}</p>}
        {info && <div class="frows">
          <Row t={'vdm ' + (info.vdm || __VDM_VERSION__)} id="srvVersion" act={stale(info) && <button class="chipb go" id="srvReload" onClick={() => location.reload()}>Reload</button>}>{stale(info) ? 'This page is still ' + __VDM_VERSION__ + '.' : !maps ? 'The newest this server has.' : !maps.version ? 'The maps do not answer right now.' : behind ? 'The maps are at ' + maps.version + '. They catch up by themselves within a few minutes.' : 'Notes and maps, all one version.'}</Row>
          <details class="srv-new" id="srvNew"><summary>What's new</summary>{__VDM_NEWS__.map(r => <div key={r.version}><b>{r.version} · {r.title}</b><ul>{r.changes.map(([k, t], i) => <li key={i}>{t}</li>)}</ul></div>)}</details>
          <Row t="Updates" id="srvUpdates" bad={['failed', 'rolled-back'].includes((info.update || {}).state) || (maps && ['failed', 'rolled-back'].includes((maps.update || {}).state))}
            act={held ? <button class="chipb go" id="srvResume" disabled={!!busy} onClick={() => hold(0)}>Updates on again</button> : <button class="chipb" id="srvHold" title="For a game night: nothing changes under you" disabled={!!busy} onClick={() => hold(8)}>Hold for 8 hours</button>}>
            {held ? 'On hold for ' + inText(info.hold_until) + ' more, the maps too.' : <>{did(info.update, info.checked_at)}{maps && maps.update && maps.update.state !== 'ok' && <><br />Maps: {did(maps.update, maps.checked_at)}</>}</>}</Row>
          <Row t="Backup" id="srvBackup" bad={(bk.last && !bk.last.ok) || (bm && !bm.ok)} act={<button class="chipb" id="srvBackupNow" disabled={!!busy} onClick={now}>{busy === 'backup' ? 'Backing up…' : 'Back up now'}</button>}>
            Notes: {said(bk.last)}.{maps && <><br />Maps: {said(bm, bm && bm.ok ? bm.maps + (bm.maps === 1 ? ' map' : ' maps') : '')}.</>}<br />By itself every night at {bk.hour ?? 3}:00, on the server's own disk.</Row>
          <Row t="A copy for yourself" id="srvCopy" act={<a class="chipb go" id="srvAll" href="/api/backup-download?kind=all" download>Download everything</a>}>One file with every note and picture{maps ? ', and every map with its pictures and sounds' : ''}. Keep one somewhere else now and then: the server has only one disk.</Row>
          <Row t="Room on the server" bad={lowDisk(info.disk)}>{info.disk ? bytesText(info.disk.free) + ' free of ' + bytesText(info.disk.total) : 'Not known'}. {info.notes} notes, {info.images} pictures{maps && maps.count != null ? ', ' + maps.count + (maps.count === 1 ? ' map' : ' maps') : ''}.</Row>
          <Row t="DM Forge" id="srvOld" act={<a class="chipb" href="/dmforge">Open</a>}>The older page, with what vdm does not have: the character creator, the graph and a few more. The same notes.</Row>
        </div>}
        <div class="mrow"><button class="chip go" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
