/* Installing vdm as an app from the browser (only on a server: the page is then at a web address that can be installed from).
   The browser decides whether vdm can be installed; when it says yes it hands over a prompt, and this keeps it until the button is pressed. */
let deferred = null; const listeners = new Set();
const tell = () => listeners.forEach(f => { try { f(canInstall()); } catch (e) { /* a listener must not break the others */ } });
export const canInstall = () => !!deferred;
export const isInstalled = () => typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || (typeof navigator !== 'undefined' && navigator.standalone === true));
export function onInstallChange(f) { listeners.add(f); return () => listeners.delete(f); }
export async function install() {
  if (!deferred) return 'unavailable';
  const p = deferred; deferred = null; tell();
  try { await p.prompt(); const r = await p.userChoice; return r && r.outcome === 'accepted' ? 'installed' : 'dismissed'; } catch (e) { return 'unavailable'; }
}
export function startInstallSupport() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; tell(); });
  window.addEventListener('appinstalled', () => { deferred = null; tell(); });
  const info = window.__DMF_SERVER__;
  // the offline worker only where there is a server to ask for it (a secure address, or this computer)
  if (info && info.hosted && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/vdm-sw.js', { scope: '/vdm' }).catch(() => { /* no worker: it still works online */ }); });
  }
}
