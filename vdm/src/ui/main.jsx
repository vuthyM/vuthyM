import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { linkedNote, inCampaign } from '../lib/link.js';
import { App } from './app.jsx';
import { Welcome } from './welcome.jsx';
import { startInstallSupport } from '../lib/install.js';
import { apply as applyBackground } from '../lib/background.js';
import { renderBlock } from '../lib/render.js';
import './styles.css';

startInstallSupport();
applyBackground().catch(() => {});
/* once the page is up and quiet, run the note renderer once on a sample so the first real note does not pay for starting it */
(window.requestIdleCallback || (f => setTimeout(f, 800)))(() => { try { renderBlock('# a\n\n- [ ] b **c** [[x]]\n\n> [!note] d\n> e', () => null); } catch (e) { /* ignore */ } });

function Root() {
  const [store, setStore] = useState(null);
  const open = s => { window.__vdm = { store: s }; setStore(s); };
  // a link to a note of another campaign: on a server that campaign is opened by itself
  useEffect(() => {
    const go = () => { const p = linkedNote(), info = window.__DMF_SERVER__; if (p && store && info && info.hosted && !inCampaign(p, store.name)) { window.__vdm = null; setStore(null); } };
    window.addEventListener('hashchange', go); return () => window.removeEventListener('hashchange', go);
  }, [store]);
  return store ? <App store={store} onSwitch={() => { try { localStorage.removeItem('vdm:camp|' + store.vaultName); } catch (e) { /* storage off */ } window.__vdm = null; setStore(null); }} /> : <Welcome onOpen={open} />;
}
render(<Root />, document.getElementById('root'));
